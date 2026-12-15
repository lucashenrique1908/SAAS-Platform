import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';

export type BookingContact = { phone: string; email: string };
export type VerificationChannel = keyof BookingContact;

export abstract class PublicBookingVerificationProvider {
  abstract get available(): boolean;
  abstract sendRecoveryLink(destination: string, link: string): Promise<void>;
  abstract send(
    channel: VerificationChannel,
    destination: string,
    code: string,
    delivery?: 'sms' | 'whatsapp',
    organization?: string,
    flowHash?: string,
  ): Promise<void>;
}

@Injectable()
export class SimulatedPublicBookingVerificationProvider extends PublicBookingVerificationProvider {
  private deliveries: {
    channel: VerificationChannel | 'recovery';
    destination: string;
    code: string;
  }[] = [];

  get available() {
    return (
      ['development', 'test'].includes(process.env.NODE_ENV ?? '') &&
      process.env.PUBLIC_BOOKING_SIMULATOR === 'true'
    );
  }

  send(
    channel: VerificationChannel,
    destination: string,
    code: string,
  ): Promise<void> {
    if (!this.available)
      return Promise.reject(new ServiceUnavailableException());
    this.deliveries.push({ channel, destination, code });
    if (this.deliveries.length > 200) this.deliveries.shift();
    return Promise.resolve();
  }

  sendRecoveryLink(destination: string, link: string): Promise<void> {
    if (!this.available)
      return Promise.reject(new ServiceUnavailableException());
    this.deliveries.push({ channel: 'recovery', destination, code: link });
    if (this.deliveries.length > 200) this.deliveries.shift();
    return Promise.resolve();
  }

  takeDelivery(channel: VerificationChannel | 'recovery', destination: string) {
    if (!this.available) return undefined;
    const index = this.deliveries.findLastIndex(
      (message) =>
        message.channel === channel && message.destination === destination,
    );
    return index === -1 ? undefined : this.deliveries.splice(index, 1)[0].code;
  }
}

const CODE_MINUTES = 5;
const REUSE_MINUTES = 15;
const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5;
const MAX_PER_DESTINATION_HOUR = 5;
const MAX_PER_TENANT_HOUR = 200;

@Injectable()
export class PublicBookingIdentityService {
  constructor(
    private readonly data: DataSource,
    private readonly provider: PublicBookingVerificationProvider,
  ) {}

  assertAvailable() {
    const key = process.env.PUBLIC_BOOKING_VERIFICATION_KEY;
    if (!key || Buffer.byteLength(key) < 32 || !this.provider.available)
      throw new ServiceUnavailableException(
        'A verificação de contactos está temporariamente indisponível.',
      );
    return key;
  }

  private digest(key: string, values: readonly string[]) {
    return createHmac('sha256', key)
      .update(JSON.stringify(values))
      .digest('hex');
  }

  private contacts(
    key: string,
    organization: string,
    module: string,
    contact: BookingContact,
  ) {
    return {
      phone: this.digest(key, ['phone', organization, module, contact.phone]),
      email: this.digest(key, ['email', organization, module, contact.email]),
    };
  }

  async start(
    organization: string,
    module: string,
    contact: BookingContact,
    delivery: 'sms' | 'whatsapp' = 'sms',
  ) {
    const key = this.assertAvailable();
    const flow = randomBytes(32).toString('base64url');
    const flowHash = this.digest(key, ['flow', flow]);
    const destinations = this.contacts(key, organization, module, contact);
    const channels = ['phone', 'email'] as const;
    const codes = Object.fromEntries(
      channels.map((channel) => [
        channel,
        String(randomInt(1_000_000)).padStart(6, '0'),
      ]),
    ) as Record<VerificationChannel, string>;

    await this.data.transaction(async (manager) => {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`public-contact-verification:${organization}`],
      );
      const [limit] = await manager.query<
        { recent: boolean; destination: number; tenant: number }[]
      >(
        `
        SELECT coalesce(bool_or((phone_digest=$3 OR email_digest=$4)
          AND created_at>statement_timestamp()-make_interval(secs=>$5)),false) AS recent,
          count(*) FILTER(WHERE phone_digest=$3 OR email_digest=$4)::int AS destination,
          count(*)::int AS tenant
        FROM public_booking_verifications
        WHERE organization_id=$1 AND module_key=$2
          AND created_at>statement_timestamp()-interval '1 hour'
      `,
        [
          organization,
          module,
          destinations.phone,
          destinations.email,
          RESEND_SECONDS,
        ],
      );
      if (
        limit.recent ||
        limit.destination >= MAX_PER_DESTINATION_HOUR ||
        limit.tenant >= MAX_PER_TENANT_HOUR
      )
        throw new HttpException(
          'Aguarde antes de solicitar novos códigos.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      await manager.query(
        `
        INSERT INTO public_booking_verifications
        (organization_id,module_key,flow_hash,phone_digest,email_digest,phone_code_hash,email_code_hash,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,statement_timestamp()+make_interval(mins=>$8))
      `,
        [
          organization,
          module,
          flowHash,
          destinations.phone,
          destinations.email,
          this.digest(key, ['code', flow, 'phone', codes.phone]),
          this.digest(key, ['code', flow, 'email', codes.email]),
          CODE_MINUTES,
        ],
      );
    });

    try {
      await Promise.all(
        channels.map((channel) =>
          this.provider.send(
            channel,
            contact[channel],
            codes[channel],
            delivery,
            organization,
            flowHash,
          ),
        ),
      );
    } catch {
      await this.data.query(
        `
        UPDATE public_booking_verifications SET expires_at=least(expires_at,statement_timestamp())
        WHERE organization_id=$1 AND module_key=$2 AND flow_hash=$3
      `,
        [organization, module, flowHash],
      );
      throw new ServiceUnavailableException(
        'Não foi possível enviar os códigos.',
      );
    }
    return { flow, expiresInSeconds: CODE_MINUTES * 60 };
  }

  async verify(
    organization: string,
    module: string,
    flow: string,
    channel: VerificationChannel,
    code: string,
  ) {
    const key = this.assertAvailable();
    const flowHash = this.digest(key, ['flow', flow]);
    const expected = this.digest(key, ['code', flow, channel, code]);
    const verified = await this.data.transaction(async (manager) => {
      const [challenge] = await manager.query<
        { hash: string; attempts: number; used: boolean }[]
      >(
        `
        SELECT CASE WHEN $4='phone' THEN phone_code_hash ELSE email_code_hash END AS hash,
          CASE WHEN $4='phone' THEN phone_attempts ELSE email_attempts END AS attempts,
          CASE WHEN $4='phone' THEN phone_verified_at IS NOT NULL ELSE email_verified_at IS NOT NULL END AS used
        FROM public_booking_verifications
        WHERE organization_id=$1 AND module_key=$2 AND flow_hash=$3 AND expires_at>statement_timestamp()
        FOR UPDATE
      `,
        [organization, module, flowHash, channel],
      );
      if (!challenge || challenge.used || challenge.attempts >= MAX_ATTEMPTS)
        return false;
      const valid = timingSafeEqual(
        Buffer.from(expected, 'hex'),
        Buffer.from(challenge.hash, 'hex'),
      );
      await manager.query(
        `
        UPDATE public_booking_verifications SET
          phone_attempts=phone_attempts+CASE WHEN $4='phone' THEN 1 ELSE 0 END,
          email_attempts=email_attempts+CASE WHEN $4='email' THEN 1 ELSE 0 END,
          phone_verified_at=CASE WHEN $4='phone' AND $5 THEN statement_timestamp() ELSE phone_verified_at END,
          email_verified_at=CASE WHEN $4='email' AND $5 THEN statement_timestamp() ELSE email_verified_at END
        WHERE organization_id=$1 AND module_key=$2 AND flow_hash=$3
      `,
        [organization, module, flowHash, channel, valid],
      );
      return valid;
    });
    if (!verified)
      throw new BadRequestException('Código inválido ou expirado.');
    return { verified: true };
  }

  recoveryEmailDigest(organization: string, module: string, email: string) {
    return this.contacts(this.assertAvailable(), organization, module, {
      phone: '',
      email,
    }).email;
  }

  sendRecoveryLink(destination: string, link: string) {
    this.assertAvailable();
    return this.provider.sendRecoveryLink(destination, link);
  }

  async requireVerified(
    manager: EntityManager,
    organization: string,
    module: string,
    contact: BookingContact,
    flow?: string,
  ) {
    const key = this.assertAvailable();
    if (!flow) throw new BadRequestException('Verifique o telefone e o email.');
    const { phone, email } = this.contacts(key, organization, module, contact);
    const [identity] = await manager.query<{ id: string }[]>(
      `
      SELECT id FROM public_booking_verifications
      WHERE organization_id=$1 AND module_key=$2 AND flow_hash=$3 AND phone_digest=$4 AND email_digest=$5
        AND phone_verified_at IS NOT NULL AND email_verified_at IS NOT NULL
        AND greatest(phone_verified_at,email_verified_at)+make_interval(mins=>$6)>statement_timestamp()
    `,
      [
        organization,
        module,
        this.digest(key, ['flow', flow]),
        phone,
        email,
        REUSE_MINUTES,
      ],
    );
    if (!identity)
      throw new BadRequestException('Verifique o telefone e o email.');
    return identity.id;
  }
}
