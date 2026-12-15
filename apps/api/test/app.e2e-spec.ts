import { ModulesContainer, Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { GUARDS_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { SessionAuthGuard } from '../src/auth/guards/session-auth.guard.js';
import { OrganizationAccessGuard } from '../src/auth/guards/organization-access.guard.js';
import { PlatformAdminGuard } from '../src/auth/guards/platform-admin.guard.js';
import * as argon2 from 'argon2';
import { totpCode } from '../src/commerce/platform-mfa-crypto.js';
import { ShareWorkspaceContacts1765700000000 } from '../src/database/migrations/1765700000000-ShareWorkspaceContacts.js';
import { ExposePublicBookingAppointmentStates1765680000000 } from '../src/database/migrations/1765680000000-ExposePublicBookingAppointmentStates.js';
import { CreateDeveloperOperations1765550000000 } from '../src/database/migrations/1765550000000-CreateDeveloperOperations.js';
import { CreateDeveloperCommercialDocuments1765630000000 } from '../src/database/migrations/1765630000000-CreateDeveloperCommercialDocuments.js';
import { ExtendDeveloperTaskCollaboration1765640000000 } from '../src/database/migrations/1765640000000-ExtendDeveloperTaskCollaboration.js';
import { CreateFinanceSettlements1765570000000 } from '../src/database/migrations/1765570000000-CreateFinanceSettlements.js';
import { ExtendDeveloperClientPortal1765580000000 } from '../src/database/migrations/1765580000000-ExtendDeveloperClientPortal.js';
import { TrackDeveloperApplicationProgress1765560000000 } from '../src/database/migrations/1765560000000-TrackDeveloperApplicationProgress.js';
import { AddPublicBookingProfessionalChoice1765400000000 } from '../src/database/migrations/1765400000000-AddPublicBookingProfessionalChoice.js';
import { AddPublicBookingSocialLinks1765300000000 } from '../src/database/migrations/1765300000000-AddPublicBookingSocialLinks.js';
import { CreatePublicBookingVerification1765200000000 } from '../src/database/migrations/1765200000000-CreatePublicBookingVerification.js';
import { SimulatedPublicBookingVerificationProvider } from '../src/public-booking/public-booking-identity.service.js';
import { normalizeBookingPhone } from '../src/public-booking/public-booking.service.js';
import { GroupPublicBookingRecords1765100000000 } from '../src/database/migrations/1765100000000-GroupPublicBookingRecords.js';
import { AddBarberBookingLifecycle1765000000000 } from '../src/database/migrations/1765000000000-AddBarberBookingLifecycle.js';
import { AddPublicBookingActionLeadTimes1764900000000 } from '../src/database/migrations/1764900000000-AddPublicBookingActionLeadTimes.js';
import { BarberBookingExpiryService } from '../src/barber/barber-booking-expiry.service.js';
import { CreatePublicBooking1764800000000 } from '../src/database/migrations/1764800000000-CreatePublicBooking.js';
import { CreateEnterpriseFinance1764700000000 } from '../src/database/migrations/1764700000000-CreateEnterpriseFinance.js';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { CreateBarberPayments1764500000000 } from '../src/database/migrations/1764500000000-CreateBarberPayments.js';
import { CreateBarberNotificationSettings1764000000000 } from '../src/database/migrations/1764000000000-CreateBarberNotificationSettings.js';
import { CreateBarberNotificationQueue1764100000000 } from '../src/database/migrations/1764100000000-CreateBarberNotificationQueue.js';
import { CreateBarberNotificationTemplates1764200000000 } from '../src/database/migrations/1764200000000-CreateBarberNotificationTemplates.js';
import { AddBarberPreviousAppointmentTime1764300000000 } from '../src/database/migrations/1764300000000-AddBarberPreviousAppointmentTime.js';
import { CreateBarberWebhookInbox1764400000000 } from '../src/database/migrations/1764400000000-CreateBarberWebhookInbox.js';
import { BarberEmailProvider } from '../src/barber/barber-email-provider.js';
import { BarberNotificationWorker } from '../src/barber/barber-notification-worker.service.js';
import { ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { drain, enqueue } from '../src/notifications/verification-retry.js';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { AppModule } from './../src/app.module.js';
import { hashOpaqueToken } from './../src/auth/auth-token.utils.js';
import { TransactionalEmailService } from './../src/auth/transactional-email.service.js';
import { OrganizationMembership } from './../src/organizations/organization-membership.entity.js';
import { PreserveBarberAppointmentHistory1763900000000 } from '../src/database/migrations/1763900000000-PreserveBarberAppointmentHistory.js';

import { validatePostgresEnvironment } from '../src/config/env.validation.js';

import { localScanner } from '../src/documents/clamd.js';

const testDatabase = {
  type: 'postgres',
  host: '127.0.0.1',
  port: 5433,
  database: 'saas_auth_test',
  username: 'saas_test',
} as const;

function traceE2ESetup(stage: string) {
  if (process.env.E2E_TRACE_SETUP === 'true')
    console.info(`[E2E setup ${new Date().toISOString()}] ${stage}`);
}

async function verifyTestDatabase() {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('E2E requires NODE_ENV=test.');
  }
  loadEnv({ path: resolve(process.cwd(), '../../.env'), quiet: true });
  const config = validatePostgresEnvironment(process.env);
  expect({
    host: config.POSTGRES_HOST,
    port: config.POSTGRES_PORT,
    database: config.POSTGRES_DB,
    username: config.POSTGRES_USER,
  }).toEqual({
    host: testDatabase.host,
    port: testDatabase.port,
    database: testDatabase.database,
    username: testDatabase.username,
  });

  for (const attempt of [1, 2]) {
    const probe = new DataSource({
      ...testDatabase,
      password: config.POSTGRES_PASSWORD,
      // Cold Docker Desktop connections can exceed five seconds on this runner.
      connectTimeoutMS: 20_000,
      extra: {
        options: '-c default_transaction_read_only=on',
        query_timeout: 5_000,
      },
    });
    traceE2ESetup('read-only database connection');
    try {
      await probe.initialize();
      await expect(
        probe.query('SELECT current_database() AS db,current_user AS usr'),
      ).resolves.toEqual([
        { db: testDatabase.database, usr: testDatabase.username },
      ]);
      traceE2ESetup('read-only database identity confirmed');
      return;
    } catch (error) {
      const retryable =
        error instanceof Error &&
        /timeout|ECONNRESET|terminated unexpectedly/i.test(error.message);
      if (!retryable || attempt === 2) throw error;
      traceE2ESetup('transient connection failure, retrying read-only probe');
    } finally {
      if (probe.isInitialized) await probe.destroy();
    }
  }
}

const trustedOrigin = 'http://localhost:3000';
const validPassword = 'correct horse battery staple';

describe('Authentication and authorization (e2e)', () => {
  let app: import('@nestjs/common').INestApplication<App>;
  let dataSource: DataSource;
  const webhookSigningKey = randomBytes(32);
  const deliveredTokens = {
    verification: [] as string[],
    reset: [] as string[],
    invitations: [] as Array<{ email: string; token: string }>,
  };
  let shouldFailEmailDelivery = false;
  const barberProvider = {
    send: vi.fn<BarberEmailProvider['send']>(async () => ({
      providerId: 'barber-fake-id',
    })),
  };

  const emailProvider = {
    sendVerificationEmail: vi.fn(async (_email: string, token: string) => {
      if (shouldFailEmailDelivery) {
        throw new ServiceUnavailableException('simulated provider outage');
      }
      deliveredTokens.verification.push(token);
    }),
    sendPasswordResetEmail: vi.fn(async (_email: string, token: string) => {
      if (shouldFailEmailDelivery) {
        throw new ServiceUnavailableException('simulated provider outage');
      }
      deliveredTokens.reset.push(token);
    }),
    sendOrganizationInvitationEmail: vi.fn(
      async (email: string, token: string) => {
        if (shouldFailEmailDelivery) {
          throw new ServiceUnavailableException('simulated provider outage');
        }
        deliveredTokens.invitations.push({ email, token });
      },
    ),
  };

  beforeAll(async () => {
    await verifyTestDatabase();
    vi.stubEnv('PUBLIC_BOOKING_SIMULATOR', 'true');
    vi.stubEnv('FRONTEND_BASE_URL', trustedOrigin);
    vi.stubEnv(
      'PUBLIC_BOOKING_VERIFICATION_KEY',
      randomBytes(32).toString('hex'),
    );
    vi.stubEnv(
      'BARBER_RESEND_WEBHOOK_SECRET',
      `whsec_${webhookSigningKey.toString('base64')}`,
    );
    traceE2ESetup('Nest module compilation');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(TransactionalEmailService)
      .useValue(emailProvider)
      .overrideProvider(BarberEmailProvider)
      .useValue(barberProvider)
      .compile();

    traceE2ESetup('Nest module compiled');
    app = moduleFixture.createNestApplication({ rawBody: true });
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    dataSource = app.get(DataSource);
    expect(dataSource.options).toMatchObject({
      type: 'postgres',
      host: '127.0.0.1',
      port: 5433,
      database: 'saas_auth_test',
      username: 'saas_test',
    });
    expect(
      await dataSource.query(
        'SELECT current_database() AS db,current_user AS usr',
      ),
    ).toEqual([{ db: 'saas_auth_test', usr: 'saas_test' }]);
    traceE2ESetup('test datasource identity confirmed and migrations starting');
  }, 120_000); // Nest compilation alone took 56 s on cold Docker Desktop.

  beforeAll(async () => {
    await dataSource.runMigrations();
    traceE2ESetup(
      'migrations completed and application initialization starting',
    );
    await app.init();
    // Keep one loopback listener for Supertest. app.close() owns teardown.
    await app.listen(0, '127.0.0.1');
    // Warm every slot before the five concurrent workspace requests.
    const runners = Array.from({ length: 5 }, () =>
      dataSource.createQueryRunner(),
    );
    try {
      for (const runner of runners) {
        await runner.connect();
        expect(
          await runner.query(
            'SELECT current_database() AS db,current_user AS usr',
          ),
        ).toEqual([{ db: 'saas_auth_test', usr: 'saas_test' }]);
      }
    } finally {
      await Promise.all(runners.map((runner) => runner.release()));
    }
    traceE2ESetup('application initialized');
  }, 300_000); // A clean Docker database runs the entire migration chain once.

  beforeEach(async () => {
    shouldFailEmailDelivery = false;
    deliveredTokens.verification.length = 0;
    deliveredTokens.reset.length = 0;
    deliveredTokens.invitations.length = 0;
    emailProvider.sendVerificationEmail.mockClear();
    emailProvider.sendPasswordResetEmail.mockClear();
    emailProvider.sendOrganizationInvitationEmail.mockClear();
    await dataSource.query(
      'TRUNCATE "auth_action_tokens", "auth_sessions", "organization_memberships", "organizations", "users" CASCADE',
    );
  });

  afterAll(async () => {
    await app?.close();
    if (dataSource) expect(dataSource.isInitialized).toBe(false);
    vi.unstubAllEnvs();
  });

  function withCsrf<T extends { set: (name: string, value: string) => T }>(
    requestBuilder: T,
  ): T {
    return requestBuilder
      .set('Origin', trustedOrigin)
      .set('X-CSRF-Protection', '1');
  }

  async function register(email: string, password = validPassword) {
    return withCsrf(request(app.getHttpServer()).post('/auth/register')).send({
      email,
      password,
    });
  }

  async function verify(token: string) {
    return withCsrf(
      request(app.getHttpServer()).post('/auth/verify-email'),
    ).send({
      token,
    });
  }

  async function createVerifiedUser(
    email: string,
    plan: 'free' | 'premium' = 'free',
  ) {
    // Seed only synthetic, already verified fixtures. Registration, recovery
    // and verification tests exercise the production hashing policy separately.
    const hash = await argon2.hash(validPassword, {
      type: argon2.argon2id,
      memoryCost: 4096,
      parallelism: 1,
    });
    await dataSource.query(
      'INSERT INTO users(email,password_hash,email_verified_at) VALUES($1,$2,now())',
      [email.toLowerCase(), hash],
    );
    const agent = request.agent(app.getHttpServer());
    const login = await withCsrf(agent.post('/auth/login')).send({
      email,
      password: validPassword,
    });
    expect(login.status).toBe(200);
    if (plan === 'premium') {
      await dataSource.query(
        `INSERT INTO commercial_grants(user_id,plan_code,reason)
          SELECT id,'premium','E2E fixture for paid capabilities' FROM users WHERE email=$1`,
        [email],
      );
    }
    await withCsrf(agent.post('/organizations'))
      .send({ name: 'Example Workspace' })
      .expect(201);
    return agent;
  }

  it('checks authentication and foreign membership for every registered controller operation', async () => {
    const reflector = new Reflector();
    const session = new SessionAuthGuard(reflector, {} as never);
    const membership = vi.fn().mockResolvedValue(null);
    const org = new OrganizationAccessGuard(
      reflector,
      { findOne: membership } as never,
      { findOne: vi.fn().mockResolvedValue({ id: 'target' }) } as never,
    );
    const admin = new PlatformAdminGuard();
    const checked = new Set<string>();
    for (const module of app.get(ModulesContainer).values()) {
      for (const wrapper of module.controllers.values()) {
        const ctor = wrapper.metatype as
          import('@nestjs/common').Type<object> | undefined;
        if (!ctor) continue;
        for (const name of Object.getOwnPropertyNames(ctor.prototype)) {
          const handler = Object.getOwnPropertyDescriptor(ctor.prototype, name)
            ?.value as (() => unknown) | undefined;
          if (!handler || !Reflect.hasMetadata(METHOD_METADATA, handler))
            continue;
          const op = ctor.name + '.' + name;
          checked.add(op);
          const ctx = new ExecutionContextHost(
            [
              {
                cookies: {},
                params: { slug: 'other' },
                authUser: { id: 'actor', platformRole: 'none' },
              },
            ],
            ctor,
            handler,
          );
          const pub = reflector.getAllAndOverride<boolean>('isPublic', [
            handler,
            ctor,
          ]);
          if (pub) {
            expect(await session.canActivate(ctx)).toBe(true);
            continue;
          }
          await expect(session.canActivate(ctx), op).rejects.toMatchObject({
            status: 401,
          });
          const guards = reflector.getAllAndMerge<unknown[]>(GUARDS_METADATA, [
            handler,
            ctor,
          ]);
          if (guards.includes(OrganizationAccessGuard)) {
            await expect(org.canActivate(ctx), op).rejects.toMatchObject({
              status: 404,
            });
            expect(membership).toHaveBeenLastCalledWith({
              where: { userId: 'actor', organizationId: 'target' },
            });
          }
          if (guards.includes(PlatformAdminGuard))
            expect(() => admin.canActivate(ctx), op).toThrow();
        }
      }
    }
    expect(checked.size).toBe(342);
  });

  it('authenticates Twilio and Resend receipts and preserves delivery on late and duplicate events', async () => {
    const url = 'https://example.test/communication/twilio',
      key = randomBytes(32).toString('hex'),
      sid = 'SM' + '1'.repeat(32),
      account = 'AC' + '2'.repeat(32);
    vi.stubEnv('TWILIO_STATUS_CALLBACK_URL', url);
    vi.stubEnv('TWILIO_ACCOUNT_SID', account);
    vi.stubEnv('TWILIO_AUTH_TOKEN', key);
    vi.stubEnv(
      'COMMUNICATION_RESEND_WEBHOOK_SECRET',
      'whsec_' + webhookSigningKey.toString('base64'),
    );
    const server = request(app.getHttpServer());
    const send = (state: string) =>
      server
        .post('/communication/twilio')
        .type('form')
        .set(
          'x-twilio-signature',
          createHmac('sha1', key)
            .update(
              url +
                'AccountSid' +
                account +
                'MessageSid' +
                sid +
                'MessageStatus' +
                state,
            )
            .digest('base64'),
        )
        .send({ AccountSid: account, MessageSid: sid, MessageStatus: state });
    await server
      .post('/communication/twilio')
      .type('form')
      .send({ AccountSid: account })
      .expect(401);
    for (const state of ['delivered', 'delivered', 'sent'])
      await send(state).expect(204);
    const now = String(Math.floor(Date.now() / 1000));
    const json = JSON.stringify({
      type: 'email.bounced',
      data: { email_id: sid },
    });
    const sig = createHmac('sha256', webhookSigningKey)
      .update('mail.' + now + '.' + json)
      .digest('base64');
    await server
      .post('/communication/resend')
      .type('json')
      .send(json)
      .expect(401);
    await server
      .post('/communication/resend')
      .type('json')
      .set('svix-id', 'mail')
      .set('svix-timestamp', now)
      .set('svix-signature', 'v1,' + sig)
      .send(json)
      .expect(204);
    expect(
      await dataSource.query(
        'SELECT provider,state FROM provider_latest WHERE reference=$1 ORDER BY provider',
        [sid],
      ),
    ).toEqual([
      { provider: 'resend', state: 'bounced' },
      { provider: 'twilio', state: 'delivered' },
    ]);
  });

  it('recovers persisted verification across competing workers without replay', async () => {
    const owner = await createVerifiedUser('retry-owner@example.test');
    const profile = await owner.get('/auth/me').expect(200);
    const membership = profile.body.memberships[0];
    const org = String(membership.organizationId);
    await withCsrf(
      owner.patch('/organizations/' + membership.organizationSlug + '/modules'),
    )
      .send({ key: 'barber', enabled: true })
      .expect(200);
    await dataSource.query(
      `INSERT INTO public_booking_pages(organization_id,module_key,enabled,min_lead_minutes,max_lead_days,service_ids,professional_ids,display_name,description,contact,logo_url,accent_color,confirmation_message)
      VALUES($1,'barber',true,1,7,'{}','{}','Test','','','','#123456','') ON CONFLICT(organization_id,module_key) DO UPDATE SET enabled=true`,
      [org],
    );
    await dataSource.query(
      "INSERT INTO channel_preferences VALUES($1,'sms','platform',true) ON CONFLICT(organization_id,channel) DO UPDATE SET enabled=true,sender='platform'",
      [org],
    );
    vi.stubEnv(
      'PUBLIC_BOOKING_VERIFICATION_KEY',
      randomBytes(32).toString('hex'),
    );
    const seed = async () => {
      const id = randomUUID(),
        flow = randomBytes(32).toString('hex');
      await dataSource.query(
        "INSERT INTO public_booking_verifications(organization_id,module_key,flow_hash,phone_digest,email_digest,phone_code_hash,email_code_hash,expires_at) VALUES($1,'barber',$2,$2,$2,$2,$2,now()+interval '5 minutes')",
        [org, flow],
      );
      await dataSource.query(
        "INSERT INTO provider_receipt(provider,reference,state,rank) VALUES('twilio',$1,'failed',6),('twilio',$1,'retry_temporary',0)",
        [id],
      );
      await dataSource.query(
        "INSERT INTO provider_dispatch(provider,reference,organization_id,channel) VALUES('twilio',$1,$2,'sms')",
        [id, org],
      );
      const job = {
        reference: id,
        organization_id: org,
        flow_hash: flow,
        channel: 'sms' as const,
        sender: 'platform',
      };
      const content = {
        destination: '+351910000001',
        code: '123456',
        from: '+351910000002',
      };
      await enqueue(dataSource.manager, job, content);
      await enqueue(dataSource.manager, job, content);
      return id;
    };
    const send = vi.fn().mockResolvedValue(undefined);
    const first = await seed();
    await Promise.all([drain(dataSource, send), drain(dataSource, send)]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      await dataSource.query(
        'SELECT state,payload FROM verification_retry WHERE reference=$1',
        [first],
      ),
    ).toEqual([{ state: 'accepted', payload: null }]);
    const interrupted = await seed();
    await dataSource.query(
      "UPDATE verification_retry SET state='claimed',payload=NULL,updated_at=now()-interval '2 minutes' WHERE reference=$1",
      [interrupted],
    );
    const expired = await seed();
    await dataSource.query(
      'UPDATE verification_retry SET expires_at=now() WHERE reference=$1',
      [expired],
    );
    await seed();
    await dataSource.query(
      'UPDATE channel_preferences SET enabled=false WHERE organization_id=$1',
      [org],
    );
    await drain(dataSource, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      await dataSource.query(
        'SELECT state FROM verification_retry WHERE organization_id=$1 AND payload IS NULL ORDER BY state',
        [org],
      ),
    ).toEqual(
      ['accepted', 'suppressed', 'suppressed', 'unconfirmed'].map((state) => ({
        state,
      })),
    );
  });

  it('restricts financial, integration, privacy and administration operations to their principals', async () => {
    const owner = await createVerifiedUser('scope-a@example.test');
    const outsider = await createVerifiedUser('scope-b@example.test');
    const profile = await owner.get('/auth/me').expect(200);
    const membership = profile.body.memberships[0];
    const prefix = '/organizations/' + membership.organizationSlug;
    const otherProfile = await outsider.get('/auth/me').expect(200);
    const otherPrefix =
      '/organizations/' + otherProfile.body.memberships[0].organizationSlug;
    const orderId = randomUUID();
    await dataSource.query(
      "INSERT INTO connect_orders(id,organization_id,appointment_id,account_id,gross,commission) VALUES($1,$2,$3,'fixture',500,10)",
      [orderId, membership.organizationId, randomUUID()],
    );
    await dataSource.query(
      "INSERT INTO connect_movements(order_id,kind,ref,amount) VALUES($1,'charge','fixture',500)",
      [orderId],
    );
    const movements = '/connect/orders/' + orderId + '/movements';
    await outsider.get(otherPrefix + movements).expect(200, []);
    await outsider.get(otherPrefix + '/connect/orders').expect(200, []);
    const ledger = await owner.get(prefix + movements).expect(200);
    expect(ledger.body).toEqual([
      expect.objectContaining({ kind: 'charge', amount: 500 }),
    ]);
    expect(
      (await owner.get(prefix + '/connect/orders').expect(200)).body,
    ).toContainEqual(expect.objectContaining({ id: orderId }));
    await outsider
      .get('/commerce/support/contexts')
      .expect(200, { sources: [], history: [] });
    await withCsrf(outsider.post('/commerce/support/context-guide'))
      .send({
        organization: membership.organizationId,
        source: membership.organizationId,
        purpose: 'recruitment',
        skill: 'git',
        level: 'beginner',
        save: false,
      })
      .expect(404);
    for (const suffix of [
      '/channels',
      '/connect',
      '/connect/orders',
      '/connect/simulator',
      '/developer/integrations',
      '/contacts/barber/history',
      '/contacts/barber/export',
    ]) {
      await outsider.get(prefix + suffix).expect(404);
    }
    await withCsrf(outsider.post('/commerce/privacy/requests'))
      .send({
        kind: 'close_organization',
        organizationId: membership.organizationId,
      })
      .expect(403);
    await withCsrf(owner.post('/commerce/privacy/consent'))
      .send({ purpose: 'sms', accepted: true })
      .expect(201);
    await withCsrf(owner.post('/commerce/privacy/requests'))
      .send({ kind: 'access' })
      .expect(201);
    const mine = await owner.get('/commerce/privacy/export').expect(200);
    const other = await outsider.get('/commerce/privacy/export').expect(200);
    expect(mine.body.consents).toHaveLength(1);
    expect(other.body.consents).toEqual([]);
    expect(other.body.requests).toEqual([]);
    expect(JSON.stringify(other.body)).not.toContain('scope-a@example.test');
    for (const url of [
      '/super-admin/payment-methods',
      '/commerce/support/metrics',
      '/commerce/support/incidents',
      '/maintenance/overview',
      '/commerce/support/queue',
    ]) {
      await owner.get(url).expect(403);
    }
    await dataSource.query(
      "UPDATE organization_memberships SET role='member',permissions='[]' WHERE organization_id=$1",
      [membership.organizationId],
    );
    for (const suffix of ['/channels', '/connect', '/connect/simulator']) {
      await owner.get(prefix + suffix).expect(403);
    }
  });

  it('checks scanner, duplicates, workspace isolation, replay and atomic undo of CSV clients', async () => {
    const owner = await createVerifiedUser('import-owner@example.test');
    const other = await createVerifiedUser('import-other@example.test');
    const org = async (agent: typeof owner) => {
      const { body } = await agent.get('/auth/me').expect(200);
      const path = '/organizations/' + body.memberships[0].organizationSlug;
      await withCsrf(agent.patch(path + '/modules'))
        .send({ key: 'barber', enabled: true })
        .expect(200);
      return path + '/contacts/barber';
    };
    const base = await org(owner),
      foreign = await org(other);
    const csv = Buffer.from(
      'name,email,phone\nAlice,alice@example.test,351123456789\nBob,bob@example.test,351999999999',
    );
    const upload = (agent: typeof owner, path: string) =>
      withCsrf(agent.post(path)).attach('file', csv, 'clients.csv');
    const scan = vi
      .spyOn(localScanner, 'scan')
      .mockResolvedValue('clean')
      .mockResolvedValueOnce('unknown');
    try {
      await upload(owner, base + '/preview').expect(503);
      const { body } = await upload(owner, base + '/preview').expect(201);
      expect(body.quantity).toBe(2);
      const suffix = '/' + body.id + '/confirm';
      await upload(other, foreign + suffix).expect(404);
      await upload(owner, base + suffix).expect(201);
      await upload(owner, base + suffix).expect(404);
      expect((await upload(owner, base + '/preview')).body.errors).toHaveLength(
        2,
      );
      expect((await owner.get(base + '/export').expect(200)).text).toContain(
        'Alice',
      );
      expect(
        (await other.get(foreign + '/export').expect(200)).text,
      ).not.toContain('Alice');
      await withCsrf(other.post(foreign + '/' + body.id + '/undo')).expect(404);
      await withCsrf(owner.post(base + '/' + body.id + '/undo')).expect(201);
      expect((await owner.get(base + '/export')).text).not.toContain('Alice');
    } finally {
      scan.mockRestore();
    }
  });

  it('serializes competing Free barber professional creations', async () => {
    const owner = await createVerifiedUser('commercial-barber@example.test');
    const { body: account } = await owner.get('/auth/me').expect(200);
    const slug = account.memberships[0].organizationSlug as string;
    const base = `/organizations/${slug}`;
    await withCsrf(owner.patch(base + '/modules'))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const attempts = await Promise.all(
      ['One', 'Two'].map((displayName) =>
        withCsrf(owner.post(base + '/barber/professionals')).send({
          displayName,
        }),
      ),
    );
    const blocked = attempts.find(({ status }) => status === 409);
    expect(attempts.map(({ status }) => status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    expect(blocked?.body).toMatchObject({
      code: 'PLAN_LIMIT_REACHED',
      resource: 'professionals',
      usage: 1,
      limit: 1,
    });
  });

  it('applies administrative quota changes to new operations and retains existing data', async () => {
    const owner = await createVerifiedUser('quota-change-owner@example.test');
    const otherOwner = await createVerifiedUser(
      'quota-change-other@example.test',
    );
    const admin = await createVerifiedUser('quota-change-admin@example.test');
    const adminId = String((await admin.get('/auth/me').expect(200)).body.id);
    await dataSource.query(
      "UPDATE users SET platform_role='platform_admin' WHERE id=$1",
      [adminId],
    );
    await dataSource.query(
      'INSERT INTO platform_administrators(user_id) VALUES($1)',
      [adminId],
    );
    const setup = async (agent: typeof owner) => {
      const me = await agent.get('/auth/me').expect(200);
      const root =
        '/organizations/' + String(me.body.memberships[0].organizationSlug);
      await withCsrf(agent.patch(root + '/modules'))
        .send({ key: 'barber', enabled: true })
        .expect(200);
      return root + '/barber/professionals';
    };
    const first = await setup(owner);
    const second = await setup(otherOwner);
    const create = (agent: typeof owner, path: string, displayName: string) =>
      withCsrf(agent.post(path)).send({ displayName });
    const quota = '/super-admin/plans/free/limits/';
    const approval = {
      password: validPassword,
      reason: 'E2E administrative quota',
    };
    const change = (value: number) =>
      withCsrf(admin.patch(quota + 'professionals')).send({
        ...approval,
        value,
      });
    try {
      await withCsrf(owner.patch(quota + 'professionals'))
        .send({ ...approval, value: 3 })
        .expect(403);
      await create(owner, first, 'Original').expect(201);
      await create(owner, first, 'Blocked').expect(409);
      await change(2).expect(200);
      await create(owner, first, 'Second').expect(201);
      await change(1).expect(200);
      const blocked = await create(
        owner,
        first,
        'Blocked after downgrade',
      ).expect(409);
      expect(blocked.body).toMatchObject({
        code: 'PLAN_LIMIT_REACHED',
        usage: 2,
        limit: 1,
      });
      expect((await owner.get(first).expect(200)).body).toHaveLength(2);
      expect((await otherOwner.get(second).expect(200)).body).toHaveLength(0);
      await create(otherOwner, second, 'Independent quota').expect(201);
      await otherOwner.get(first).expect(404);
      await withCsrf(admin.patch(quota + 'resumes'))
        .send({ ...approval, value: 4 })
        .expect(403);
      await withCsrf(admin.patch(quota + 'projectCredentials'))
        .send({ ...approval, value: 21 })
        .expect(400);
    } finally {
      await change(1).expect(200);
    }
  });

  it('enforces commercial workspace limits and requires global administration for grants', async () => {
    const owner = await createVerifiedUser('commercial-owner@example.test');
    const administrator = await createVerifiedUser(
      'commercial-admin@example.test',
    );
    const ownerProfile = (await owner.get('/auth/me').expect(200)).body;
    const adminProfile = (await administrator.get('/auth/me').expect(200)).body;
    await owner.get('/super-admin').expect(403);
    await owner.get('/super-admin/audit').expect(403);
    await owner.get('/super-admin/companies').expect(403);
    const catalog = await request(app.getHttpServer())
      .get('/commerce/plans')
      .expect(200);
    expect(catalog.body).toContainEqual(
      expect.objectContaining({
        code: 'premium',
        monthlyCents: 599,
        annualCents: 5990,
      }),
    );
    expect((await owner.get('/commerce/me').expect(200)).body.code).toBe(
      'free',
    );
    await withCsrf(owner.post('/organizations'))
      .send({ name: 'Blocked Free Workspace' })
      .expect(409);

    await dataSource.query(
      "UPDATE users SET platform_role='platform_admin' WHERE id=$1",
      [adminProfile.id],
    );
    await dataSource.query(
      'INSERT INTO platform_administrators(user_id) VALUES ($1)',
      [adminProfile.id],
    );
    await administrator.get('/super-admin').expect(200);
    const grant =
      '/super-admin/accounts/' + String(ownerProfile.id) + '/grants';
    await withCsrf(administrator.post(grant))
      .send({
        plan: 'premium',
        days: 7,
        reason: 'E2E commercial grant',
        password: 'wrong-password',
      })
      .expect(403);
    const grantResponse = await withCsrf(administrator.post(grant))
      .send({
        plan: 'premium',
        days: 7,
        reason: 'E2E commercial grant',
        password: validPassword,
      })
      .expect(201);
    expect((await owner.get('/commerce/me').expect(200)).body.code).toBe(
      'premium',
    );
    const audit = await administrator.get('/super-admin/audit').expect(200);
    expect(audit.body).toContainEqual(
      expect.objectContaining({
        operation: 'plan.grant',
        subject: ownerProfile.id,
      }),
    );
    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        withCsrf(owner.post('/organizations')).send({
          name: 'Commercial Workspace ' + i,
        }),
      ),
    );
    expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual(
      [201, 201, 201, 201, 409],
    );
    await administrator
      .get('/super-admin/companies?search=Commercial')
      .expect(200);
    const grantId = String(grantResponse.body.id);
    await withCsrf(administrator.post(grant + '/' + grantId + '/revoke'))
      .send({ password: validPassword, reason: 'E2E grant revocation' })
      .expect(201);
    expect((await owner.get('/commerce/me').expect(200)).body.code).toBe(
      'free',
    );
    const state = '/super-admin/accounts/' + String(ownerProfile.id) + '/state';
    await withCsrf(administrator.post(state))
      .send({
        active: false,
        reason: 'E2E suspension',
        password: validPassword,
      })
      .expect(201);
    await owner.get('/auth/me').expect(401);
    await withCsrf(administrator.post(state))
      .send({
        active: true,
        reason: 'E2E reactivation',
        password: validPassword,
      })
      .expect(201);
  });

  it('versions private prices and applies restricted grants and audited receipts', async () => {
    const client = await createVerifiedUser('new-private-client@example.test');
    const outsider = await createVerifiedUser(
      'new-private-outsider@example.test',
    );
    const admin = await createVerifiedUser('new-private-admin@example.test');
    const clientId = String((await client.get('/auth/me').expect(200)).body.id);
    const outsiderId = String(
      (await outsider.get('/auth/me').expect(200)).body.id,
    );
    const adminId = String((await admin.get('/auth/me').expect(200)).body.id);
    await dataSource.query(
      "UPDATE users SET platform_role='platform_admin' WHERE id=$1",
      [adminId],
    );
    await dataSource.query(
      'INSERT INTO platform_administrators(user_id) VALUES($1)',
      [adminId],
    );
    const approval = {
      password: validPassword,
      reason: 'E2E commercial operation',
    };
    const code = 'sprint14-private-e2e';
    const privatePlan = {
      code,
      label: 'Private test plan',
      description: 'Reserved client',
      enabled: true,
      clientId,
      benefits: ['reporting'],
    };
    await withCsrf(outsider.post('/super-admin/private-plans'))
      .send({ ...privatePlan, ...approval })
      .expect(403);
    await withCsrf(admin.post('/super-admin/private-plans'))
      .send({ ...privatePlan, ...approval })
      .expect(201);
    for (const amountCents of [500, 750]) {
      await withCsrf(admin.patch('/super-admin/plans/' + code + '/prices'))
        .send({ period: 'month', amountCents, ...approval })
        .expect(200);
    }
    const prices = await admin
      .get('/super-admin/plans/' + code + '/prices')
      .expect(200);
    expect(prices.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ amountCents: 500 }),
        expect.objectContaining({ amountCents: 750 }),
      ]),
    );
    expect(
      (await client.get('/commerce/plans').expect(200)).body,
    ).not.toContainEqual(expect.objectContaining({ code }));
    await withCsrf(
      admin.post('/super-admin/accounts/' + outsiderId + '/grants'),
    )
      .send({ plan: code, ...approval })
      .expect(404);
    const grant = await withCsrf(
      admin.post('/super-admin/accounts/' + clientId + '/grants'),
    )
      .send({ plan: code, ...approval })
      .expect(201);
    const plan = await client.get('/commerce/me').expect(200);
    expect(plan.body).toMatchObject({
      code,
      capabilities: { reporting: true },
    });
    const receipt = {
      grantId: grant.body.id,
      reference: 'private-e2e-001',
      amountCents: 750,
      ...approval,
    };
    await withCsrf(admin.post('/super-admin/billing/private-receipts'))
      .send(receipt)
      .expect(201);
    await withCsrf(admin.post('/super-admin/billing/private-receipts'))
      .send(receipt)
      .expect(409);
    const billing = await admin.get('/super-admin/billing').expect(200);
    expect(billing.body).toMatchObject({
      totals: { privateCents: '750', subscriptionCents: '0' },
    });
    expect(
      (await client.get('/commerce/me/billing-history').expect(200)).body,
    ).toMatchObject([{ paidCents: 750, currency: 'EUR' }]);
    expect(
      (await outsider.get('/commerce/me/billing-history').expect(200)).body,
    ).toEqual([]);
    const subscriptions = await admin
      .get('/super-admin/subscriptions?source=private&state=active')
      .expect(200);
    expect(subscriptions.body).toMatchObject({
      page: 1,
      rows: [{ plan: code, source: 'private', status: 'active' }],
    });
    const historyPath = '/super-admin/subscriptions/' + clientId;
    await outsider.get(historyPath).expect(403);
    const history = await admin.get(historyPath).expect(200);
    expect(history.body).toMatchObject({
      account: {
        id: clientId,
        email: 'new-private-client@example.test',
        planCode: code,
        planLabel: 'Private test plan',
      },
      billing: [{ kind: 'receipt', paidCents: 750 }],
      grants: [{ plan: code }],
      audit: [{ operation: 'plan.grant' }],
    });
    const unrelated = await admin
      .get('/super-admin/subscriptions/' + outsiderId)
      .expect(200);
    expect(unrelated.body).toMatchObject({ billing: [], grants: [] });
    const accounts = await admin
      .get('/super-admin/accounts?plan=' + code + '&state=granted')
      .expect(200);
    expect(accounts.body).toMatchObject([{ id: clientId, plan: code }]);
    const detail = await admin
      .get('/super-admin/accounts/' + clientId)
      .expect(200);
    expect(detail.body).toMatchObject({
      memberships: [{ role: 'owner' }],
      grants: [{ planCode: code }],
    });

    await withCsrf(admin.post('/super-admin/private-plans'))
      .send({ ...privatePlan, enabled: false, ...approval })
      .expect(201);
    expect((await client.get('/commerce/me').expect(200)).body.code).toBe(
      'free',
    );
    await dataSource.query(
      'DELETE FROM commercial_price_versions WHERE plan_code=$1',
      [code],
    );
    await dataSource.query('DELETE FROM commercial_grants WHERE plan_code=$1', [
      code,
    ]);
    await dataSource.query('DELETE FROM commercial_plans WHERE code=$1', [
      code,
    ]);
  });

  it('administers company and integration lifecycle without granting owners global access', async () => {
    const owner = await createVerifiedUser('matrix-company@example.test');
    const admin = await createVerifiedUser('matrix-platform@example.test');
    const adminId = String((await admin.get('/auth/me').expect(200)).body.id);
    await dataSource.query(
      "UPDATE users SET platform_role='platform_admin' WHERE id=$1",
      [adminId],
    );
    await dataSource.query(
      'INSERT INTO platform_administrators(user_id) VALUES($1)',
      [adminId],
    );
    const profile = await owner.get('/auth/me').expect(200);
    const slug = String(profile.body.memberships[0].organizationSlug);
    const company = (
      await admin.get('/super-admin/companies?search=Example').expect(200)
    ).body.find((row: { slug: string }) => row.slug === slug) as { id: string };
    const root = '/organizations/' + slug;
    const projectId = String(
      (
        await withCsrf(owner.post(root + '/external-projects'))
          .send({ name: 'Matrix project', kind: 'education' })
          .expect(201)
      ).body.id,
    );
    const approval = {
      password: validPassword,
      reason: 'Matrix requirement fixture',
    };
    const credentials =
      root + '/external-projects/' + projectId + '/credentials';
    const old = (
      await withCsrf(owner.post(credentials))
        .send({ scopes: ['events:read'], days: 1 })
        .expect(201)
    ).body as { id: string; secret: string };
    const rotated = (
      await withCsrf(owner.post(credentials))
        .send({ replaces: old.id, scopes: ['events:read'], days: 1 })
        .expect(201)
    ).body as { id: string; secret: string };
    const external = request(app.getHttpServer());
    const events = '/api/v1/integrations/events';
    await external
      .get(events)
      .set('Authorization', 'Bearer ' + old.secret)
      .expect(401);
    await external
      .get(events)
      .set('Authorization', 'Bearer ' + rotated.secret)
      .expect(200);
    const expired = (
      await withCsrf(owner.post(credentials))
        .send({ scopes: ['events:read'], days: 1 })
        .expect(201)
    ).body as { id: string; secret: string };
    await dataSource.query(
      "UPDATE external_project_credentials SET expires_at=statement_timestamp()-interval '1 minute' WHERE id=$1",
      [expired.id],
    );
    await external
      .get(events)
      .set('Authorization', 'Bearer ' + expired.secret)
      .expect(401);
    const activity = await dataSource.query<{ type: string }[]>(
      "SELECT type FROM organization_activity WHERE details->>'projectId'=$1",
      [projectId],
    );
    expect(activity).toEqual(
      expect.arrayContaining([
        { type: 'integration.credential.issue' },
        { type: 'integration.credential.rotate' },
      ]),
    );
    const refusal = await external
      .post(events)
      .set('Authorization', 'Bearer ' + rotated.secret)
      .send({ externalId: 'matrix-refusal', kind: 'student.enrolled' })
      .expect(403);
    const project = '/super-admin/external-projects/' + projectId;
    await owner.get(project + '/errors').expect(403);
    const errors = await admin
      .get(project + '/errors?category=scope')
      .expect(200);
    expect(errors.body.rows).toMatchObject([
      {
        status: 403,
        category: 'scope',
        correlationId: refusal.body.correlationId,
      },
    ]);
    expect(
      JSON.stringify((await admin.get(project).expect(200)).body),
    ).not.toContain(rotated.secret);
    await withCsrf(admin.post(project + '/state'))
      .send({ ...approval, active: false })
      .expect(201);
    await external
      .get(events)
      .set('Authorization', 'Bearer ' + rotated.secret)
      .expect(401);
    await withCsrf(admin.post(project + '/state'))
      .send({ ...approval, active: true })
      .expect(201);
    await external
      .get(events)
      .set('Authorization', 'Bearer ' + rotated.secret)
      .expect(200);
    await withCsrf(
      admin.post(project + '/credentials/' + rotated.id + '/revoke'),
    )
      .send(approval)
      .expect(201);
    await external
      .get(events)
      .set('Authorization', 'Bearer ' + rotated.secret)
      .expect(401);
    const companyPath = '/super-admin/companies/' + company.id;
    await withCsrf(owner.post(companyPath + '/state'))
      .send({ ...approval, active: false })
      .expect(403);
    await withCsrf(admin.post(companyPath + '/state'))
      .send({ ...approval, active: false })
      .expect(201);
    await owner.get(root + '/external-projects').expect(404);
    await owner.get('/auth/me').expect(200);
    await withCsrf(owner.patch(root + '/reactivate')).expect(403);
    const suspended = await admin.get(companyPath).expect(200);
    expect(suspended.body).toMatchObject({
      company: { active: false },
      usage: { members: 1 },
      history: [{ operation: 'company.state' }],
    });
    await withCsrf(admin.post(companyPath + '/state'))
      .send({ ...approval, active: true })
      .expect(201);
    await owner.get(root + '/external-projects').expect(200);
    const benefit = '/super-admin/plans/free/benefits/reporting';
    await withCsrf(owner.patch(benefit))
      .send({ ...approval, enabled: true })
      .expect(403);
    try {
      await withCsrf(admin.patch(benefit))
        .send({ ...approval, enabled: true })
        .expect(200);
      expect(
        (await owner.get('/commerce/me').expect(200)).body.capabilities
          .reporting,
      ).toBe(true);
      const catalog = await owner.get('/commerce/plans').expect(200);
      expect(catalog.body).toContainEqual(
        expect.objectContaining({
          code: 'free',
          capabilities: expect.objectContaining({ reporting: true }),
        }),
      );
    } finally {
      await withCsrf(admin.patch(benefit))
        .send({ ...approval, enabled: false })
        .expect(200);
    }
    const dashboard = await admin.get('/super-admin?weeks=4').expect(200);
    expect(dashboard.body.growth).toHaveLength(4);
    expect(dashboard.body.distribution).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ dimension: 'plan', label: 'free' }),
      ]),
    );
  });

  it('requires administrative MFA on new sessions and consumes recovery codes once', async () => {
    const email = 'mfa-admin@example.test';
    const admin = await createVerifiedUser(email);
    const userId = String((await admin.get('/auth/me').expect(200)).body.id);
    await dataSource.query(
      "UPDATE users SET platform_role='platform_admin' WHERE id=$1",
      [userId],
    );
    await dataSource.query(
      'INSERT INTO platform_administrators(user_id) VALUES($1)',
      [userId],
    );
    const oldKey = process.env.PLATFORM_MFA_KEY;
    vi.stubEnv('PLATFORM_MFA_KEY', randomBytes(32).toString('hex'));
    const signIn = async () => {
      const session = request.agent(app.getHttpServer());
      await withCsrf(session.post('/auth/login'))
        .send({ email, password: validPassword })
        .expect(200);
      return session;
    };
    try {
      const setup = await withCsrf(admin.post('/super-admin/mfa/begin'))
        .send({ password: validPassword })
        .expect(201);
      const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
      const bits = [...String(setup.body.setup)]
        .map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0'))
        .join('');
      const secret = Buffer.from(
        bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)),
      );
      const code = totpCode(secret, Math.floor(Date.now() / 30_000));
      const activation = await withCsrf(admin.post('/super-admin/mfa/activate'))
        .send({ code })
        .expect(201);
      const [recovery] = (activation.body as { recoveryCodes: string[] })
        .recoveryCodes;
      await admin.get('/super-admin').expect(200);
      const second = await signIn();
      await second.get('/super-admin').expect(403);
      await withCsrf(second.post('/super-admin/mfa/verify'))
        .send({ code })
        .expect(403);
      await withCsrf(second.post('/super-admin/mfa/recover'))
        .send({ password: validPassword, code: recovery })
        .expect(201);
      await second.get('/super-admin').expect(200);
      await admin.get('/super-admin').expect(401);
      const third = await signIn();
      await withCsrf(third.post('/super-admin/mfa/recover'))
        .send({ password: validPassword, code: recovery })
        .expect(403);
    } finally {
      vi.stubEnv('PLATFORM_MFA_KEY', oldKey);
    }
  });

  it('isolates external project events, deduplicates writes and revokes credentials', async () => {
    const owner = await createVerifiedUser('external-owner@example.test');
    const outsider = await createVerifiedUser('external-outsider@example.test');
    const profile = await owner.get('/auth/me').expect(200);
    const root =
      '/organizations/' +
      String(profile.body.memberships[0].organizationSlug) +
      '/external-projects';
    const first = await withCsrf(owner.post(root))
      .send({ name: 'English studio', kind: 'education' })
      .expect(201);
    const second = await withCsrf(owner.post(root))
      .send({ name: 'Another studio', kind: 'education' })
      .expect(201);
    await outsider.get(root).expect(404);
    const firstPath = root + '/' + String(first.body.id) + '/credentials';
    const firstKey = await withCsrf(owner.post(firstPath))
      .send({ scopes: ['events:read', 'events:write'], days: 7 })
      .expect(201);
    const secondKey = await withCsrf(
      owner.post(root + '/' + String(second.body.id) + '/credentials'),
    )
      .send({ scopes: ['events:read'], days: 7 })
      .expect(201);
    const events = '/api/v1/integrations/events';
    const external = request(app.getHttpServer());
    const event = {
      externalId: 'payment-1',
      kind: 'student.payment-recorded',
      amountCents: 1500,
    };
    const firstToken = 'Bearer ' + String(firstKey.body.secret);
    const secondToken = 'Bearer ' + String(secondKey.body.secret);
    expect(
      (
        await external
          .post(events)
          .set('Authorization', firstToken)
          .send(event)
          .expect(201)
      ).body.duplicate,
    ).toBe(false);
    expect(
      (
        await external
          .post(events)
          .set('Authorization', firstToken)
          .send(event)
          .expect(201)
      ).body.duplicate,
    ).toBe(true);
    await external
      .post(events)
      .set('Authorization', firstToken)
      .send({ ...event, amountCents: 1700 })
      .expect(409);
    expect(
      (await external.get(events).set('Authorization', secondToken).expect(200))
        .body,
    ).toEqual([]);
    await external
      .post(events)
      .set('Authorization', secondToken)
      .send(event)
      .expect(403);
    await withCsrf(
      owner.post(firstPath + '/' + String(firstKey.body.id) + '/revoke'),
    ).expect(201);
    await external.get(events).set('Authorization', firstToken).expect(401);
  });

  it('paginates integration events in descending order without omissions across projects', async () => {
    const owner = await createVerifiedUser('external-pagination@example.test');
    const profile = await owner.get('/auth/me').expect(200);
    const root =
      '/organizations/' +
      String(profile.body.memberships[0].organizationSlug) +
      '/external-projects';
    const projectIds = [];
    const tokens = [];
    for (const name of ['Pagination source', 'Isolated source']) {
      const project = await withCsrf(owner.post(root))
        .send({ name, kind: 'education' })
        .expect(201);
      const id = String(project.body.id);
      projectIds.push(id);
      const key = await withCsrf(owner.post(root + '/' + id + '/credentials'))
        .send({ scopes: ['events:read'], days: 7 })
        .expect(201);
      tokens.push('Bearer ' + String(key.body.secret));
    }
    const expected = await dataSource.query<
      { id: string; externalId: string }[]
    >(
      // Cross a decimal boundary regardless of the database identity sequence.
      `INSERT INTO external_project_events(id,project_id,external_id,kind,payload) OVERRIDING SYSTEM VALUE
        SELECT 999999999999999940::bigint+n,$1,'page-fixture-'||n,'student.enrolled','{}'::jsonb FROM generate_series(1,117) n
        RETURNING id::text,external_id AS "externalId"`,
      [projectIds[0]],
    );
    await dataSource.query(
      `UPDATE external_project_events
       SET created_at=TIMESTAMPTZ '2026-01-01 00:00:00.123000+00'
         + (substring(external_id from '[0-9]+$')::int % 2) * interval '1 microsecond'
       WHERE project_id=$1 AND external_id LIKE 'page-fixture-%'`,
      [projectIds[0]],
    );
    expect(
      await dataSource.query(
        `SELECT count(DISTINCT created_at)::int AS count
         FROM external_project_events WHERE project_id=$1`,
        [projectIds[0]],
      ),
    ).toEqual([{ count: 2 }]);
    await dataSource.query(
      "INSERT INTO external_project_events(project_id,external_id,kind,payload) VALUES ($1,'other-project','student.enrolled','{}')",
      [projectIds[1]],
    );
    const external = request(app.getHttpServer());
    const endpoint = '/api/v1/integrations/events';
    const page = async (token: string, before?: string) =>
      (
        await external
          .get(endpoint)
          .query(before ? { before } : {})
          .set('Authorization', token)
          .expect(200)
      ).body as { id: string; externalId: string; createdAt: string }[];
    const first = await page(tokens[0]);
    await external
      .get(endpoint)
      .query({ before: '9223372036854775808' })
      .set('Authorization', tokens[0])
      .expect(400);
    const second = await page(tokens[0], first.at(-1)?.id);
    const last = await page(tokens[0], second.at(-1)?.id);
    expect([first.length, second.length, last.length]).toEqual([50, 50, 17]);
    expect(
      new Set([...first, ...second, ...last].map(({ createdAt }) => createdAt))
        .size,
    ).toBe(1);
    expect(await page(tokens[0], last.at(-1)?.id)).toEqual([]);
    const collected = [...first, ...second, ...last].map(
      ({ id, externalId }) => ({ id, externalId }),
    );
    expect(new Set(collected.map(({ id }) => id)).size).toBe(117);
    expect(collected).toEqual(
      [...expected].sort((a, b) => (BigInt(a.id) > BigInt(b.id) ? -1 : 1)),
    );
    expect(await page(tokens[1])).toMatchObject([
      { externalId: 'other-project' },
    ]);
    await external
      .get(endpoint)
      .query({ before: 'invalid' })
      .set('Authorization', tokens[0])
      .expect(400);
  });

  it('isolates support tickets and rejects mass assignment', async () => {
    const first = await createVerifiedUser('first-support@example.test');
    const second = await createVerifiedUser('second-support@example.test');
    const input = {
      subject: 'Payment portal',
      description: 'Where can I find invoices?',
      category: 'billing',
    };
    await withCsrf(first.post('/commerce/support'))
      .send({ ...input, status: 'resolved' })
      .expect(400);
    const created = await withCsrf(first.post('/commerce/support'))
      .send(input)
      .expect(201);
    expect(
      (await first.get('/commerce/support').expect(200)).body,
    ).toContainEqual(expect.objectContaining({ id: created.body.id }));
    expect((await second.get('/commerce/support').expect(200)).body).toEqual(
      [],
    );
    await second.get('/commerce/support/queue').expect(403);
    await withCsrf(
      second.post('/commerce/support/' + created.body.id + '/replies'),
    )
      .send({ message: 'fake', status: 'resolved' })
      .expect(403);
  });

  it('resolves subscription grace without deleting account data and rejects forged Stripe events', async () => {
    const owner = await createVerifiedUser('billing-grace@example.test');
    const profile = await owner.get('/auth/me').expect(200);
    await dataSource.query(
      `INSERT INTO commercial_stripe_accounts(user_id,customer_id,status,grace_since)
       VALUES($1,'cus_fixture','past_due',statement_timestamp()-interval '71 hours')`,
      [profile.body.id],
    );
    expect((await owner.get('/commerce/me').expect(200)).body.code).toBe(
      'premium',
    );
    await dataSource.query(
      "UPDATE commercial_stripe_accounts SET grace_since=statement_timestamp()-interval '72 hours 1 second' WHERE user_id=$1",
      [profile.body.id],
    );
    expect((await owner.get('/commerce/me').expect(200)).body.code).toBe(
      'free',
    );
    expect(
      (await owner.get('/auth/me').expect(200)).body.memberships,
    ).toHaveLength(1);
    vi.stubEnv('STRIPE_TEST_SECRET_KEY', 'sk_test_fixture');
    vi.stubEnv('STRIPE_TEST_WEBHOOK_SECRET', 'whsec_fixture');
    vi.stubEnv('STRIPE_PREMIUM_MONTH_PRICE', 'price_month_fixture');
    vi.stubEnv('STRIPE_PREMIUM_YEAR_PRICE', 'price_year_fixture');
    try {
      const { default: Stripe } = await import('stripe');
      const stripe = new Stripe('sk_test_fixture');
      const external = request(app.getHttpServer());
      const body = JSON.stringify({
        id: 'evt_fixture',
        type: 'payment_method.attached',
        livemode: false,
      });
      const signature = stripe.webhooks.generateTestHeaderString({
        payload: body,
        secret: 'whsec_fixture',
      });
      const path = '/commerce/billing/stripe-webhook';
      await external
        .post(path)
        .set('Content-Type', 'application/json')
        .set('stripe-signature', signature)
        .send(body)
        .expect(200);
      await external
        .post(path)
        .set('Content-Type', 'application/json')
        .set('stripe-signature', signature)
        .send(body.replace('evt_fixture', 'evt_forged'))
        .expect(400);
    } finally {
      for (const key of [
        'STRIPE_TEST_SECRET_KEY',
        'STRIPE_TEST_WEBHOOK_SECRET',
        'STRIPE_PREMIUM_MONTH_PRICE',
        'STRIPE_PREMIUM_YEAR_PRICE',
      ])
        vi.stubEnv(key, undefined);
    }
  });

  it('changes an authenticated password and revokes the old session', async () => {
    const email = 'launch-password@example.test';
    const owner = await createVerifiedUser(email);
    const password = 'updated password for launch test';
    await withCsrf(owner.post('/auth/change-password'))
      .send({ currentPassword: 'incorrect password', password })
      .expect(401);
    await withCsrf(owner.post('/auth/change-password'))
      .send({ currentPassword: validPassword, password })
      .expect(200);
    await owner.get('/auth/me').expect(401);
    const next = request.agent(app.getHttpServer());
    await withCsrf(next.post('/auth/login'))
      .send({ email, password: validPassword })
      .expect(401);
    await withCsrf(next.post('/auth/login'))
      .send({ email, password })
      .expect(200);
    await next.get('/auth/me').expect(200);
  });

  it('rolls back and reapplies the empty Developer operations and application progress migrations', async () => {
    const runner = dataSource.createQueryRunner();
    const operations = new CreateDeveloperOperations1765550000000();
    const contacts = new ShareWorkspaceContacts1765700000000();
    const progress = new TrackDeveloperApplicationProgress1765560000000();
    const portal = new ExtendDeveloperClientPortal1765580000000();
    const settlements = new CreateFinanceSettlements1765570000000();
    const commercial = new CreateDeveloperCommercialDocuments1765630000000();
    const collaboration = new ExtendDeveloperTaskCollaboration1765640000000();
    await runner.startTransaction();
    try {
      await contacts.down(runner);
      await collaboration.down(runner);
      await commercial.down(runner);
      await portal.down(runner);
      await settlements.down(runner);
      await progress.down(runner);
      await operations.down(runner);
      expect(await runner.hasTable('developer_work_projects')).toBe(false);
      expect(
        await runner.hasColumn('developer_applications', 'interview_on'),
      ).toBe(false);
      await operations.up(runner);
      await progress.up(runner);
      await settlements.up(runner);
      await portal.up(runner);
      await commercial.up(runner);
      await collaboration.up(runner);
      await contacts.up(runner);
      expect(await runner.hasTable('developer_work_portals')).toBe(true);
      expect(
        await runner.hasColumn('developer_applications', 'interview_on'),
      ).toBe(true);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  async function freelanceClients() {
    const owner = await createVerifiedUser(
      'freelance-owner@example.test',
      'premium',
    );
    const outsider = await createVerifiedUser('freelance-other@example.test');
    const ownerData = await owner.get('/auth/me').expect(200);
    const otherData = await outsider.get('/auth/me').expect(200);
    const root = `/organizations/${String(ownerData.body.memberships[0].organizationSlug)}`;
    const otherRoot = `/organizations/${String(otherData.body.memberships[0].organizationSlug)}`;
    const base = root + '/developer/work';
    const other = otherRoot + '/developer/work';
    const client = await withCsrf(owner.post(base + '/clients'))
      .send({ name: 'Customer', notes: 'Internal only', archived: false })
      .expect(201);
    return { owner, outsider, ownerData, otherData, root, base, other, client };
  }
  it('isolates freelance projects contact identities across modules', async () => {
    const { owner, outsider, root, client } = await freelanceClients();
    await withCsrf(owner.patch(root + '/modules'))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const barberClient = await withCsrf(owner.post(root + '/barber/clients'))
      .send({ fullName: 'Customer', phone: '+351 910 000 055' })
      .expect(201);
    const contacts = root + '/contacts';
    const identity =
      contacts + '/barber/' + String(barberClient.body.id) + '/identity';
    const contactLink = { module: 'developer', id: String(client.body.id) };
    const separate = await owner.get(contacts + '?search=Customer').expect(200);
    expect(separate.body).toHaveLength(2);
    expect(separate.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ module: 'developer', identityId: null }),
        expect.objectContaining({ module: 'barber', identityId: null }),
      ]),
    );
    expect(JSON.stringify(separate.body)).not.toContain('Internal only');
    await outsider.get(contacts).expect(404);
    await withCsrf(outsider.put(identity)).send(contactLink).expect(404);
    const linked = await withCsrf(owner.put(identity))
      .send(contactLink)
      .expect(200);
    const together = await owner.get(contacts).expect(200);
    expect(together.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          module: 'developer',
          identityId: linked.body.identityId,
        }),
        expect.objectContaining({
          module: 'barber',
          identityId: linked.body.identityId,
        }),
      ]),
    );
    const config = root + '/capabilities/contacts';
    const appearance = { position: 0, hidden: false, section: 'shared' };
    await withCsrf(owner.patch(config))
      .send({ ...appearance, mode: 'read_only' })
      .expect(200);
    await owner.get(contacts).expect(200);
    await withCsrf(owner.delete(identity)).expect(403);
    await withCsrf(owner.patch(config))
      .send({ ...appearance, mode: 'delete' })
      .expect(400);
    await withCsrf(owner.patch(config))
      .send({
        ...appearance,
        mode: 'delete',
        confirmation: 'REMOVE_CONTACT_LINKS',
      })
      .expect(200);
    await owner.get(contacts).expect(403);
    await withCsrf(owner.patch(config))
      .send({ ...appearance, mode: 'active' })
      .expect(200);
    const restored = await owner.get(contacts).expect(200);
    expect(restored.body).toEqual(separate.body);
  });
  async function freelanceProject() {
    const { owner, outsider, ownerData, otherData, root, base, other, client } =
      await freelanceClients();
    const input = {
      name: 'Website',
      description: 'Private scope',
      objective: 'Internal objective',
      status: 'active',
      progress: 35,
      budgetCents: 50000,
      clientId: String(client.body.id),
    };
    await withCsrf(outsider.post(other + '/projects'))
      .send(input)
      .expect(404);
    const created = await withCsrf(owner.post(base + '/projects'))
      .send(input)
      .expect(201);
    const project = `/projects/${String(created.body.id)}`;
    await outsider.get(other + project).expect(404);
    await withCsrf(
      owner.put(base + project + '/members/' + String(otherData.body.id)),
    ).expect(404);
    await withCsrf(owner.post(root + '/members'))
      .send({ email: 'freelance-other@example.test', role: 'member' })
      .expect(201);
    const collaboratorId = String(otherData.body.id);
    await withCsrf(
      owner.patch(root + '/members/' + collaboratorId + '/permissions'),
    )
      .send({ permissions: ['developer:read'] })
      .expect(200);
    await outsider.get(base + project).expect(404);
    const hiddenSummary = await outsider.get(base + '/overview').expect(200);
    expect(hiddenSummary.body.openProjects).toBe(0);
    await withCsrf(
      owner.put(base + project + '/members/' + collaboratorId),
    ).expect(200);
    await outsider.get(base + project).expect(200);
    const scopedSummary = await outsider.get(base + '/overview').expect(200);
    expect(scopedSummary.body.openProjects).toBe(1);
    const privateList = await outsider.get(base + '/projects').expect(200);
    expect(privateList.body[0]).toMatchObject({
      budgetCents: null,
      clientId: null,
    });
    await outsider.get(base + project + '/finance').expect(403);
    await outsider.get(base + '/clients').expect(403);
    return { owner, outsider, ownerData, root, base, project, collaboratorId };
  }
  it('isolates freelance projects tasks, mentions and reports', async () => {
    const { owner, outsider, ownerData, root, base, project, collaboratorId } =
      await freelanceProject();
    const ownerId = String(ownerData.body.id);
    await withCsrf(owner.put(base + project + '/members/' + ownerId)).expect(
      200,
    );
    const task = {
      title: 'Private task',
      status: 'active',
      priority: 'high',
      position: 0,
      assigneeId: ownerId,
    };
    const taskResponse = await withCsrf(owner.post(base + project + '/tasks'))
      .send(task)
      .expect(201);
    const sprint = await withCsrf(owner.post(base + project + '/iterations'))
      .send({
        name: 'First sprint',
        startsOn: '2026-12-05',
        endsOn: '2026-12-12',
        releaseName: 'Preview',
      })
      .expect(201);
    const parentId = String(taskResponse.body.id);
    const child = {
      ...task,
      title: 'Subtask',
      parentId,
      blockedById: parentId,
      iterationId: String(sprint.body.id),
      assigneeId: collaboratorId,
    };
    await withCsrf(owner.post(base + project + '/tasks'))
      .send({ ...child, status: 'done' })
      .expect(409);
    await withCsrf(
      owner.post(base + project + '/tasks/' + parentId + '/comments'),
    )
      .send({ body: 'Review this task', mentions: [collaboratorId] })
      .expect(201);
    const inbox = root + '/notifications';
    const mention = await outsider.get(inbox).expect(200);
    expect(mention.body.items).toEqual([
      expect.objectContaining({ kind: 'task-mention', readAt: null }),
    ]);
    expect(JSON.stringify(mention.body)).not.toContain('Review this task');
    const mentionId = String(mention.body.items[0].id);
    await withCsrf(owner.put(inbox + '/' + mentionId + '/read')).expect(404);
    await withCsrf(outsider.put(inbox + '/' + mentionId + '/read')).expect(200);
    await withCsrf(outsider.put(inbox + '/preferences'))
      .send({ mentionsEnabled: false })
      .expect(200);
    await withCsrf(
      owner.post(base + project + '/tasks/' + parentId + '/comments'),
    )
      .send({ body: 'Follow up', mentions: [collaboratorId] })
      .expect(201);
    const muted = await outsider.get(inbox).expect(200);
    expect(muted.body.items).toHaveLength(1);
    expect(muted.body.items[0].readAt).toBeTruthy();
    await withCsrf(outsider.post(base + project + '/tasks'))
      .send(task)
      .expect(403);
    await withCsrf(
      owner.put(base + project + '/tasks/' + String(taskResponse.body.id)),
    )
      .send({ ...task, status: 'done' })
      .expect(200);
    await withCsrf(owner.delete(base + project + '/members/' + ownerId)).expect(
      200,
    );
    const detail = await owner.get(base + project).expect(200);
    expect(detail.body.tasks).toEqual([
      expect.objectContaining({ status: 'done', assigneeId: null }),
    ]);
    await withCsrf(owner.post(base + project + '/tasks'))
      .send({ ...child, status: 'done' })
      .expect(201);
    const projectReport = await owner
      .get(root + '/reports?period=month&module=developer')
      .expect(200);
    expect(projectReport.body.current.operations).toBeNull();
    expect(projectReport.body.current.operationalReports.developer).toEqual(
      expect.objectContaining({ projectsCreated: 1, tasksCompleted: 2 }),
    );
  });
  it('isolates freelance projects quotes and reconciles partial payments', async () => {
    const { owner, outsider, root, base, project } = await freelanceProject();
    const quote = await withCsrf(owner.post(base + project + '/commercial'))
      .send({
        kind: 'quote',
        title: 'Implementation',
        scope: 'Scope',
        terms: 'Terms',
        currency: 'EUR',
        state: 'draft',
        discountCents: 500,
        items: [{ description: 'Work', quantity: 2, unitCents: 2000 }],
      })
      .expect(201);
    const quotes = await owner.get(base + project + '/commercial').expect(200);
    expect(quotes.body).toEqual([
      expect.objectContaining({ id: quote.body.id, totalCents: 3500 }),
    ]);
    await outsider.get(base + project + '/commercial').expect(403);
    const entry = await withCsrf(owner.post(root + '/finance/entries')).send({
      kind: 'INCOME',
      amountCents: 1234,
      category: 'Serviços',
      status: 'SETTLED',
      date: '2026-12-05',
      module: 'developer',
      requestKey: randomUUID(),
    });
    expect(entry.status).toBe(201);
    const attach = base + project + '/finance/' + String(entry.body.id);
    await withCsrf(owner.put(attach)).expect(200);
    await withCsrf(owner.put(attach)).expect(200);
    const finance = await owner.get(base + project + '/finance').expect(200);
    expect(finance.body.entries).toHaveLength(1);
    expect(finance.body.totals).toEqual([
      { currency: 'EUR', received: '1234', pending: '0', expenses: '0' },
    ]);
    expect(finance.body.available).toEqual([]);
    const filteredFinance = await owner
      .get(base + project + '/finance?from=2026-12-06&status=SETTLED')
      .expect(200);
    expect(filteredFinance.body.entries).toEqual([]);
    const pending = await withCsrf(owner.post(root + '/finance/entries'))
      .send({
        kind: 'INCOME',
        amountCents: 10000,
        category: 'Serviços',
        status: 'PENDING',
        date: '2026-12-05',
        module: 'developer',
        requestKey: randomUUID(),
      })
      .expect(201);
    const pendingId = String(pending.body.id);
    await withCsrf(owner.put(base + project + '/finance/' + pendingId)).expect(
      200,
    );
    const paymentPath = base + project + '/finance/' + pendingId + '/payments';
    const payment = {
      amountCents: 4000,
      date: '2026-12-05',
      requestKey: randomUUID(),
    };
    const settled = await withCsrf(owner.post(paymentPath))
      .send(payment)
      .expect(201);
    const retried = await withCsrf(owner.post(paymentPath))
      .send(payment)
      .expect(201);
    expect(retried.body).toEqual(settled.body);
    await withCsrf(owner.post(paymentPath))
      .send({ ...payment, amountCents: 6001, requestKey: randomUUID() })
      .expect(409);
    const totals = await owner.get(base + project + '/finance').expect(200);
    expect(totals.body.totals).toEqual([
      { currency: 'EUR', received: '5234', pending: '6000', expenses: '0' },
    ]);
    const ledger = await owner
      .get(
        root +
          '/finance?period=custom&from=2026-12-05&to=2026-12-05&module=developer',
      )
      .expect(200);
    expect(ledger.body.summary).toContainEqual(
      expect.objectContaining({
        dimension: 'TOTAL',
        received: '5234',
        incoming: '6000',
      }),
    );
  });

  it('isolates freelance projects and exposes only published deliveries through a revocable portal', async () => {
    const owner = await createVerifiedUser(
      'portal-owner@example.test',
      'premium',
    );
    const profile = await owner.get('/auth/me').expect(200);
    const root =
      '/organizations/' + String(profile.body.memberships[0].organizationSlug);
    const base = root + '/developer/work';
    const client = await withCsrf(owner.post(base + '/clients'))
      .send({ name: 'Customer', notes: 'Internal only', archived: false })
      .expect(201);
    const created = await withCsrf(owner.post(base + '/projects'))
      .send({
        name: 'Website',
        description: 'Private scope',
        objective: 'Internal objective',
        status: 'active',
        progress: 35,
        budgetCents: 50000,
        clientId: String(client.body.id),
      })
      .expect(201);
    const project = '/projects/' + String(created.body.id);
    const visitor = request(app.getHttpServer());
    const appearance = { position: 0, hidden: false, section: 'shared' };
    const income = {
      kind: 'INCOME',
      category: 'Serviços',
      date: '2026-12-05',
      module: 'developer',
    };
    for (const status of ['SETTLED', 'PENDING']) {
      const entry = await withCsrf(owner.post(root + '/finance/entries'))
        .send({
          ...income,
          status,
          amountCents: status === 'SETTLED' ? 1234 : 10000,
          requestKey: randomUUID(),
        })
        .expect(201);
      const id = String(entry.body.id);
      await withCsrf(owner.put(base + project + '/finance/' + id)).expect(200);
      if (status === 'SETTLED') continue;
      await withCsrf(
        owner.post(base + project + '/finance/' + id + '/payments'),
      )
        .send({
          amountCents: 4000,
          date: income.date,
          requestKey: randomUUID(),
        })
        .expect(201);
      await withCsrf(owner.put(base + project + '/portal/finance/' + id))
        .send({ published: true })
        .expect(200);
    }
    await withCsrf(owner.post(base + project + '/deliveries'))
      .send({ title: 'Draft', published: false })
      .expect(201);
    await withCsrf(owner.post(base + project + '/deliveries'))
      .send({ title: 'Preview', published: true })
      .expect(201);
    const issued = await withCsrf(
      owner.post(base + project + '/portal'),
    ).expect(201);
    const portal = '/developer-client-portal/' + String(issued.body.token);
    const published = await visitor.get(portal).expect(200);
    expect(published.body).toEqual({
      name: 'Website',
      status: 'active',
      progress: 35,
      startsOn: null,
      dueOn: null,
      deliveries: [{ id: expect.any(String), title: 'Preview', dueOn: null }],
    });
    const activity = await visitor.get(portal + '/activity').expect(200);
    expect(activity.body.shared).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ amountCents: 4000, status: 'SETTLED' }),
        expect.objectContaining({ amountCents: 6000, status: 'PENDING' }),
      ]),
    );
    expect(activity.body.shared).toHaveLength(2);
    const financeCapability = root + '/capabilities/finance';
    await withCsrf(owner.patch(financeCapability))
      .send({ ...appearance, mode: 'blocked' })
      .expect(200);
    await owner.get(root + '/finance').expect(403);
    await owner.get(root + '/reports').expect(403);
    await owner.get(base + project + '/finance').expect(403);
    const hiddenFinance = await visitor.get(portal + '/activity').expect(200);
    expect(hiddenFinance.body.shared).toEqual([]);
    await withCsrf(owner.patch(financeCapability))
      .send({ ...appearance, mode: 'active' })
      .expect(200);
    const projectsCapability = root + '/capabilities/projects';
    await withCsrf(owner.patch(projectsCapability))
      .send({ ...appearance, mode: 'read_only' })
      .expect(200);
    await owner.get(base + project).expect(200);
    await withCsrf(owner.post(base + project + '/deliveries'))
      .send({ title: 'Blocked delivery', published: true })
      .expect(403);
    await withCsrf(visitor.post(portal + '/messages'))
      .send({ body: 'Blocked message' })
      .expect(404);
    await withCsrf(owner.patch(projectsCapability))
      .send({ ...appearance, mode: 'active' })
      .expect(200);
    await withCsrf(
      visitor.post(
        portal +
          '/deliveries/' +
          String(published.body.deliveries[0].id) +
          '/decision',
      ),
    )
      .send({ decision: 'approved' })
      .expect(201);
    await withCsrf(visitor.post(portal + '/messages'))
      .send({ body: 'Client message' })
      .expect(201);
    await withCsrf(owner.post(base + project + '/portal/documents'))
      .attach('file', Buffer.from('MZ'), 'fake.pdf')
      .expect(400);
    const scan = vi
      .spyOn(localScanner, 'scan')
      .mockResolvedValueOnce('unknown')
      .mockResolvedValueOnce('clean');
    const pdf = Buffer.from('%PDF-1.7\n%%EOF');
    await withCsrf(owner.post(base + project + '/portal/documents'))
      .attach('file', pdf, 'unverified.pdf')
      .expect(503);
    const uploaded = await withCsrf(
      owner.post(base + project + '/portal/documents'),
    )
      .attach('file', pdf, 'delivery.pdf')
      .expect(201);
    scan.mockRestore();
    const document = '/documents/' + String(uploaded.body.id);
    await visitor.get(portal + document).expect(404);
    await withCsrf(owner.put(base + project + '/portal' + document))
      .send({ published: true })
      .expect(200);
    await visitor.get(portal + document).expect(200);
    await withCsrf(owner.delete(base + project + '/portal')).expect(200);
    await visitor.get(portal).expect(404);
    await visitor.get(portal + document).expect(404);
  });

  it('keeps internal recruitment notes private and recommends only disclosed skills', async () => {
    const employer = await createVerifiedUser('s12-recruiter@example.test');
    const applicant = await createVerifiedUser('s12-applicant@example.test');
    const recruiter = (await employer.get('/auth/me').expect(200)).body
      .memberships[0].organizationSlug as string;
    const candidate = (await applicant.get('/auth/me').expect(200)).body
      .memberships[0].organizationSlug as string;
    const team = `/organizations/${recruiter}/developer/recruitment`;
    const personal = `/organizations/${candidate}/developer`;
    const profile = {
      displayName: 'Developer',
      publicFields: ['skills'],
      recruitmentContact: true,
    };
    const saved = await withCsrf(applicant.put(personal + '/profile'))
      .send(profile)
      .expect(200);
    await withCsrf(applicant.post(personal + '/skills'))
      .send({ kind: 'technical', name: 'TypeScript' })
      .expect(201);
    const vacancy = await withCsrf(employer.post(team + '/vacancies'))
      .send({
        title: 'Software engineer',
        description: 'Build web applications.',
        skills: ['TypeScript'],
        modality: 'remote',
        contractKind: 'Permanent',
        state: 'published',
        recommendations: true,
      })
      .expect(201);
    const vacancyId = String(vacancy.body.id);
    const recommendations =
      team + '/vacancies/' + vacancyId + '/recommendations';
    const hidden = await employer.get(recommendations).expect(200);
    expect(hidden.body).toEqual([]);
    await withCsrf(applicant.put(personal + '/profile'))
      .send({ ...profile, visibility: 'public' })
      .expect(200);
    const found = await employer.get(recommendations).expect(200);
    expect(found.body).toEqual([
      expect.objectContaining({
        matchedSkills: ['TypeScript'],
        contactAllowed: true,
      }),
    ]);
    const invite = await withCsrf(
      employer.post(
        team +
          '/vacancies/' +
          vacancyId +
          '/invitations/' +
          String(saved.body.publicId),
      ),
    )
      .send({ message: 'Consider applying.' })
      .expect(201);
    await withCsrf(
      applicant.put(
        personal + '/recruitment/invitations/me/' + String(invite.body.id),
      ),
    )
      .send({ state: 'accepted' })
      .expect(200);
    const cv = await withCsrf(applicant.post(personal + '/resumes'))
      .send({
        name: 'CV snapshot',
        template: 'classic',
        summary: 'About me',
        sections: ['skills'],
      })
      .expect(201);
    const submit =
      personal + '/recruitment/openings/' + vacancyId + '/applications';
    const application = await withCsrf(applicant.post(submit))
      .send({ resumeId: String(cv.body.id) })
      .expect(201);
    await withCsrf(applicant.post(submit)).send({}).expect(409);
    const id = String(application.body.id);
    await withCsrf(
      applicant.delete(personal + '/resumes/' + String(cv.body.id)),
    ).expect(200);
    await withCsrf(employer.post(team + '/candidates/' + id + '/notes'))
      .send({ note: 'Private review', score: 4 })
      .expect(201);
    await withCsrf(employer.put(team + '/candidates/' + id + '/stage'))
      .send({ stage: 'interview', interviewAt: '2026-12-10T12:00:00Z' })
      .expect(200);
    await withCsrf(employer.post(team + '/candidates/' + id + '/messages'))
      .send({ body: 'Interview details' })
      .expect(201);
    const applicantInbox = await applicant
      .get(personal + '/recruitment/applications/me')
      .expect(200);
    expect(applicantInbox.body).toEqual([
      expect.objectContaining({ stage: 'interview' }),
    ]);
    expect(JSON.stringify(applicantInbox.body)).not.toContain('Private review');
    const scoped = await employer.get(team + '/candidates/' + id).expect(200);
    expect(scoped.body.submission.cv.skills).toEqual(['TypeScript']);
    await applicant.get(personal + '/recruitment/candidates/' + id).expect(404);
    const thread = await applicant
      .get(personal + '/recruitment/applications/me/' + id + '/messages')
      .expect(200);
    expect(thread.body).toEqual([
      expect.objectContaining({ body: 'Interview details' }),
    ]);
    const secondVacancy = await withCsrf(employer.post(team + '/vacancies'))
      .send({
        title: 'Platform engineer',
        description: 'Build distributed systems.',
        skills: ['TypeScript'],
        modality: 'remote',
        contractKind: 'Permanent',
        state: 'published',
        recommendations: false,
      })
      .expect(201);
    const second = await withCsrf(
      applicant.post(
        personal +
          '/recruitment/openings/' +
          String(secondVacancy.body.id) +
          '/applications',
      ),
    )
      .send({})
      .expect(201);
    const secondStage =
      team + '/candidates/' + String(second.body.id) + '/stage';
    await withCsrf(employer.put(secondStage))
      .send({ stage: 'interview', interviewAt: '2026-12-10T12:15:00Z' })
      .expect(409);
    await withCsrf(employer.put(secondStage))
      .send({ stage: 'interview', interviewAt: '2026-12-10T12:30:00Z' })
      .expect(200);
    const agendaPath = '/organizations/' + recruiter + '/schedule';
    const calendar = agendaPath + '?from=2026-12-10&until=2026-12-11';
    const meeting = {
      date: '2026-12-10',
      title: 'Planning session',
      duration: 30,
    };
    await withCsrf(employer.post(agendaPath + '/meetings'))
      .send({ ...meeting, time: '12:15' })
      .expect(409);
    const scheduled = await withCsrf(employer.post(agendaPath + '/meetings'))
      .send({ ...meeting, time: '13:00' })
      .expect(201);
    const agenda = await employer.get(calendar).expect(200);
    expect(agenda.body.events).toEqual([
      expect.objectContaining({ source: 'developer-interview' }),
      expect.objectContaining({ source: 'developer-interview' }),
      expect.objectContaining({
        source: 'workspace-meeting',
        title: meeting.title,
      }),
    ]);
    await applicant.get(calendar).expect(404);
    await withCsrf(
      employer.delete(agendaPath + '/meetings/' + String(scheduled.body.id)),
    ).expect(200);
    const updatedAgenda = await employer.get(calendar).expect(200);
    expect(updatedAgenda.body.events).toContainEqual(
      expect.objectContaining({
        source: 'workspace-meeting',
        status: 'CANCELLED',
      }),
    );
  });

  it('records private learning progress and respects disabled recommendations', async () => {
    const user = await createVerifiedUser('s12-study@example.test');
    const other = await createVerifiedUser('s12-other-study@example.test');
    async function workspace(agent: typeof user) {
      const { organizationSlug } = (await agent.get('/auth/me').expect(200))
        .body.memberships[0] as { organizationSlug: string };
      const route = `/organizations/${organizationSlug}/developer`;
      await withCsrf(agent.put(route + '/profile'))
        .send({ displayName: 'Learner' })
        .expect(200);
      return route;
    }
    const base = await workspace(user);
    const foreign = await workspace(other);
    const plan = await withCsrf(user.post(base + '/learning/suggested-plans'))
      .send({ goal: 'Practice TypeScript' })
      .expect(201);
    const items = plan.body.items as { completed: boolean }[];
    items[0].completed = true;
    await withCsrf(user.put(base + '/roadmaps/' + String(plan.body.id)))
      .send({ goal: 'Practice TypeScript', items })
      .expect(200);
    const overview = await user.get(base + '/learning').expect(200);
    expect(overview.body.history).toEqual([
      expect.objectContaining({ completed: true }),
    ]);
    await withCsrf(user.put(base + '/learning/preferences'))
      .send({ recommendations: false })
      .expect(200);
    await withCsrf(user.post(base + '/learning/suggested-plans'))
      .send({ goal: 'Another plan' })
      .expect(400);
    const quiz = await withCsrf(user.post(base + '/learning/quizzes'))
      .send({
        title: 'Types',
        questions: [
          {
            prompt: 'Choose the language',
            options: ['TypeScript', 'HTML'],
            correctIndex: 0,
          },
        ],
      })
      .expect(201);
    const attempts = '/learning/quizzes/' + String(quiz.body.id) + '/attempts';
    await withCsrf(other.post(foreign + attempts))
      .send({ answers: [0] })
      .expect(404);
    const result = await withCsrf(user.post(base + attempts))
      .send({ answers: [0] })
      .expect(201);
    expect(result.body).toEqual({ correct: 1, total: 1 });
  });

  it('keeps link-only profiles out of discovery and revokes their link', async () => {
    const owner = await createVerifiedUser('sprint12-profile@example.test');
    const { organizationSlug: slug } = (await owner.get('/auth/me').expect(200))
      .body.memberships[0] as { organizationSlug: string };
    const base = `/organizations/${slug}/developer`;
    const visitor = request(app.getHttpServer());
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'developer', enabled: true })
      .expect(200);
    const input = {
      displayName: 'Private profile',
      biography: 'Private biography',
      careerGoal: 'Private career goal',
      portfolioContactEmail: 'contact@example.test',
      portfolioAccent: '#0A5B80',
      portfolioSections: ['projects', 'experience'],
    };
    const privateProfile = await withCsrf(owner.put(base + '/profile'))
      .send(input)
      .expect(200);
    const publicId = privateProfile.body.publicId as string;
    await visitor.get(`/developers/${publicId}`).expect(404);
    const shared = await withCsrf(owner.put(base + '/profile'))
      .send({ ...input, visibility: 'link' })
      .expect(200);
    const link = shared.body.shareId as string;
    expect(link).toBeTruthy();
    expect(link).not.toBe(publicId);
    const disclosed = await visitor.get(`/developers/${link}`).expect(200);
    expect(disclosed.body.biography).toBeNull();
    expect(disclosed.body.contactEmail).toBeNull();
    expect(disclosed.body.careerGoal).toBeUndefined();
    expect(disclosed.body.accent).toBe(input.portfolioAccent);
    expect(disclosed.body.sections).toEqual(input.portfolioSections);
    await visitor.get(`/developers/${publicId}`).expect(404);
    const search = await owner.get(base + '/search/members').expect(200);
    expect(search.body.total).toBe(0);
    await withCsrf(owner.put(base + '/profile'))
      .send({ ...input, visibility: 'public', publicFields: ['contact'] })
      .expect(200);
    await visitor.get(`/developers/${link}`).expect(404);
    const published = await visitor.get(`/developers/${publicId}`).expect(200);
    expect(published.body.contactEmail).toBe(input.portfolioContactEmail);
  });

  it('limits concurrent CV creation to three across workspaces', async () => {
    const owner = await createVerifiedUser(
      'sprint12-cv@example.test',
      'premium',
    );
    const first = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    const personalWorkspace = await withCsrf(owner.post('/organizations'))
      .send({ name: 'Second workspace', workspaceKind: 'personal' })
      .expect(201);
    expect(personalWorkspace.body.workspaceKind).toBe('personal');
    const second = personalWorkspace.body.slug as string;
    const paths = [first, second].map((slug) => `/organizations/${slug}`);
    const initialWorkspace = await owner.get(paths[0]).expect(200);
    expect(initialWorkspace.body.organization.workspaceKind).toBe('business');
    for (const root of paths) {
      await withCsrf(owner.patch(root + '/modules'))
        .send({ key: 'developer', enabled: true })
        .expect(200);
      await withCsrf(owner.put(root + '/developer/profile'))
        .send({ displayName: 'CV author' })
        .expect(200);
    }
    const payload = {
      name: 'Example CV',
      template: 'compact',
      summary: 'Example summary',
      sections: ['profile', 'projects'],
    };
    const endpoints = paths.map((root) => root + '/developer/resumes');
    const outcomes = await Promise.all(
      [...endpoints, ...endpoints].map((endpoint) =>
        withCsrf(owner.post(endpoint)).send(payload),
      ),
    );
    expect(outcomes.map((item) => item.status).sort((a, b) => a - b)).toEqual([
      201, 201, 201, 409,
    ]);
    const [left, right] = await Promise.all(
      endpoints.map((endpoint) => owner.get(endpoint).expect(200)),
    );
    const saved = left.body[0] as { id: string };
    expect(left.body.length + right.body.length).toBe(3);
    await withCsrf(owner.put(endpoints[1] + '/' + saved.id))
      .send(payload)
      .expect(404);
    const application = {
      company: 'Hiring team',
      title: 'Software engineer',
      status: 'applied',
      appliedOn: '2026-12-05',
      resumeId: saved.id,
      notes: 'Private candidate notes',
    };
    const applicationPaths = paths.map(
      (root) => root + '/developer/applications',
    );
    const created = await withCsrf(owner.post(applicationPaths[0]))
      .send(application)
      .expect(201);
    await withCsrf(owner.post(applicationPaths[1]))
      .send(application)
      .expect(404);
    await withCsrf(
      owner.put(applicationPaths[1] + '/' + String(created.body.id)),
    )
      .send({ ...application, resumeId: null, status: 'interview' })
      .expect(404);
    const listing = await owner.get(applicationPaths[0]).expect(200);
    expect(listing.body.data).toEqual([expect.objectContaining(application)]);
    const record = applicationPaths[0] + '/' + String(created.body.id);
    await withCsrf(owner.put(record))
      .send({ ...application, status: 'interview', interviewOn: '2026-12-10' })
      .expect(200);
    const filtered = await owner
      .get(applicationPaths[0] + '?search=hiring&status=interview')
      .expect(200);
    expect(filtered.body.data).toEqual([
      expect.objectContaining({ interviewOn: '2026-12-10' }),
    ]);
    const history = await owner.get(record + '/history').expect(200);
    expect(history.body).toEqual([
      expect.objectContaining({
        previousStatus: 'applied',
        status: 'interview',
      }),
      expect.objectContaining({ previousStatus: null, status: 'applied' }),
    ]);
    await owner
      .get(applicationPaths[1] + '/' + String(created.body.id) + '/history')
      .expect(404);
    await withCsrf(owner.delete(endpoints[0] + '/' + saved.id)).expect(200);
    const retained = await owner.get(applicationPaths[0]).expect(200);
    expect(retained.body.data[0].resumeId).toBeNull();
    await withCsrf(owner.post(endpoints[1])).send(payload).expect(201);
  });

  it('records tenant-scoped payments and refunds with concurrency and immutable history', async () => {
    const owner = await createVerifiedUser(
      'sprint8-owner@example.test',
      'premium',
    );
    const other = await createVerifiedUser('sprint8-member@example.test');
    const ownerProfile = (await owner.get('/auth/me').expect(200)).body;
    const user = (await other.get('/auth/me').expect(200)).body.id as string;
    const org = ownerProfile.memberships[0].organizationId as string;
    const slug = ownerProfile.memberships[0].organizationSlug as string;
    const root = `/organizations/${slug}/barber`;
    const modulePath = `/organizations/${slug}/modules`;
    await withCsrf(owner.patch(modulePath))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const professional = (
      await withCsrf(owner.post(root + '/professionals'))
        .send({ displayName: 'Profissional S8' })
        .expect(201)
    ).body.id as string;
    const service = (
      await withCsrf(owner.post(root + '/services'))
        .send({ name: 'Corte S8', priceCents: 3000, durationMinutes: 30 })
        .expect(201)
    ).body.id as string;
    const [appointment, free] = await dataSource.query<{ id: string }[]>(
      `WITH fixtures AS (
      INSERT INTO barber_appointments (organization_id,created_by_user_id,professional_id,service_id,starts_at,ends_at,service_name_snapshot,price_cents_snapshot,duration_minutes_snapshot,professional_name_snapshot,client_name_snapshot,client_phone_snapshot)
      SELECT $1,$2,$3,$4,now()+make_interval(hours=>n),now()+make_interval(hours=>n,mins=>30),'Corte S8',price,30,'Profissional S8','Cliente S8','+351910000001'
      FROM (VALUES (1,3000),(2,0)) AS seed(n,price)
      RETURNING id,price_cents_snapshot
    ) SELECT id FROM fixtures ORDER BY price_cents_snapshot DESC`,
      [org, ownerProfile.id as string, professional, service],
    );
    const path = `${root}/appointments/${appointment.id}/payments`;
    const methods = (await owner.get(root + '/payment-methods').expect(200))
      .body as { id: string; code: string }[];
    const cash = methods.find((m) => m.code === 'CASH')!.id;
    const card = methods.find((m) => m.code === 'CARD')!.id;
    const custom = (
      await withCsrf(owner.post(root + '/payment-methods'))
        .send({ name: 'Vale S8' })
        .expect(201)
    ).body.id as string;
    await withCsrf(owner.post(root + '/payment-methods'))
      .send({ name: 'vale s8' })
      .expect(409);
    const payment = (amountCents: number, methodId = cash) => ({
      amountCents,
      methodId,
      idempotencyKey: randomUUID(),
      effectiveAt: new Date().toISOString(),
    });
    const refund = (amountCents: number) => ({
      amountCents,
      reason: 'Correção administrativa',
      idempotencyKey: randomUUID(),
      effectiveAt: new Date().toISOString(),
    });

    await other.get(path).expect(404);
    await owner.post(path).send(payment(1000)).expect(403);
    await withCsrf(owner.post(path)).send(payment(0)).expect(400);
    await withCsrf(owner.post(path)).send(payment(3001)).expect(409);
    await owner
      .get(`${root}/appointments/${free.id}/payments`)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          status: 'PAID',
          dueCents: 0,
          grossCents: 0,
          rows: [],
        });
      });
    const first = payment(1000, custom);
    const created = (await withCsrf(owner.post(path)).send(first).expect(201))
      .body.id as string;
    await withCsrf(owner.post(path)).send(first).expect(201, { id: created });
    await withCsrf(owner.post(path))
      .send({ ...first, amountCents: 999 })
      .expect(409);
    await withCsrf(owner.patch(root + '/payment-methods/' + custom))
      .send({ name: 'Vale novo S8', active: false })
      .expect(200);
    await withCsrf(owner.post(path)).send(payment(100, custom)).expect(400);
    const split = await Promise.all(
      [card, cash].map((methodId) =>
        withCsrf(owner.post(path)).send(payment(1500, methodId)),
      ),
    );
    expect(split.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);

    const repository = dataSource.getRepository(OrganizationMembership);
    const membership = await repository.save(
      repository.create({
        userId: user,
        organizationId: org,
        role: 'member',
        permissions: ['barber:read'],
      }),
    );
    await other.get(path).expect(404);
    await withCsrf(other.post(path)).send(payment(500, card)).expect(403);
    await dataSource.query(
      'UPDATE barber_professionals SET user_id=$1 WHERE organization_id=$2 AND id=$3',
      [user, org, professional],
    );
    await other.get(path).expect(200);
    await withCsrf(other.post(path)).send(payment(500, card)).expect(403);
    await repository.update(membership.id, {
      permissions: ['barber:read', 'barber:write'],
    });
    await withCsrf(other.post(path)).send(payment(250, card)).expect(201);
    await withCsrf(other.post(root + '/payment-methods'))
      .send({ name: 'Member' })
      .expect(403);
    const refundPath = path + '/' + created + '/refunds';
    await withCsrf(other.post(refundPath)).send(refund(50)).expect(403);
    expect(
      (await other.get(root + '/payment-methods').expect(200)).body,
    ).not.toContainEqual(expect.objectContaining({ id: custom }));

    await repository.update(membership.id, { role: 'admin' });
    await withCsrf(other.post(path)).send(payment(250, card)).expect(201);
    await withCsrf(other.post(refundPath)).send(refund(1001)).expect(409);
    const refunds = await Promise.all(
      [600, 600].map((amount) =>
        withCsrf(other.post(refundPath)).send(refund(amount)),
      ),
    );
    expect(refunds.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    await dataSource.query(
      'UPDATE barber_services SET price_cents=9000 WHERE organization_id=$1 AND id=$2',
      [org, service],
    );
    const history = (await owner.get(path).expect(200)).body;
    expect(history).toMatchObject({
      dueCents: 3000,
      grossCents: 3000,
      refundedCents: 600,
      netCents: 2400,
      balanceCents: 600,
      status: 'PARTIALLY_PAID',
    });
    expect(history.rows).toContainEqual(
      expect.objectContaining({
        id: created,
        methodName: 'Vale S8',
        refundableCents: 400,
      }),
    );
    expect(history.rows).toContainEqual(
      expect.objectContaining({
        originalId: created,
        methodName: 'Vale S8',
        kind: 'REFUND',
      }),
    );
    expect(
      (
        await owner
          .get(root + '/appointments?financialStatus=PARTIALLY_PAID')
          .expect(200)
      ).body,
    ).toHaveLength(1);
    await withCsrf(owner.patch(`${root}/appointments/${appointment.id}/status`))
      .send({ status: 'CANCELLED' })
      .expect(200);
    await withCsrf(other.post(path)).send(payment(10)).expect(409);
    await withCsrf(other.post(refundPath)).send(refund(400)).expect(201);
    const remaining = (await owner.get(path).expect(200)).body.rows as {
      id: string;
      refundableCents: number;
    }[];
    for (const row of remaining.filter((row) => row.refundableCents))
      await withCsrf(other.post(path + '/' + row.id + '/refunds'))
        .send(refund(row.refundableCents))
        .expect(201);
    await owner
      .get(path)
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({
          status: 'REFUNDED',
          netCents: 0,
          balanceCents: 3000,
        }),
      );
    const finance = `/organizations/${slug}/finance`;
    const period = '?period=custom&from=2000-01-01&to=2099-12-31';
    const reconciled = await owner.get(finance + period).expect(200);
    expect(reconciled.body.summary).toContainEqual(
      expect.objectContaining({
        dimension: 'TOTAL',
        received: '3000',
        refunded: '3000',
        spent: '0',
      }),
    );
    await repository.update(membership.id, { role: 'member' });
    const analytics = await owner
      .get(`/organizations/${slug}/reports?period=year`)
      .expect(200);
    expect(analytics.body.current.operations).toEqual(
      expect.objectContaining({
        counts: expect.objectContaining({
          created: 2,
          cancelled: 1,
          pending: 1,
        }),
        services: expect.any(Array),
      }),
    );
    await other.get(`/organizations/${slug}/reports?period=year`).expect(403);
    await other.get(finance + period).expect(403);
    await other.get(finance + '/export' + period).expect(403);
    await withCsrf(owner.delete(`/organizations/${slug}`))
      .send({ confirmName: 'Example Workspace' })
      .expect(409);
    await owner.get(path).expect(200);
    await withCsrf(owner.patch(modulePath))
      .send({ key: 'barber', enabled: false })
      .expect(200);
    await owner.get(path).expect(403);
  });

  it('consolidates general and synthetic vertical finance without expanding tenant access', async () => {
    const owner = await createVerifiedUser(
      'sprint9-owner@example.test',
      'premium',
    );
    const outsider = await createVerifiedUser('sprint9-outsider@example.test');
    const ownerSlug = (await owner.get('/auth/me').expect(200)).body
      .memberships[0].organizationSlug as string;
    const outsiderSlug = (await outsider.get('/auth/me').expect(200)).body
      .memberships[0].organizationSlug as string;
    const root = `/organizations/${ownerSlug}/finance`;
    const period = '?period=custom&from=2026-03-29&to=2026-03-29';
    await withCsrf(owner.patch(`/organizations/${ownerSlug}/modules`))
      .send({ key: 'developer', enabled: true })
      .expect(200);
    await withCsrf(owner.post(root + '/categories'))
      .send({ name: 'Categoria sintética' })
      .expect(201);

    const revenue = {
      kind: 'INCOME',
      amountCents: 15000,
      date: '2026-03-29',
      category: 'Categoria sintética',
    };
    await withCsrf(owner.post(root + '/entries'))
      .send({
        ...revenue,
        status: 'SETTLED',
        module: 'developer',
        requestKey: randomUUID(),
      })
      .expect(201);
    await withCsrf(owner.post(root + '/entries'))
      .send({ ...revenue, status: 'PENDING', requestKey: randomUUID() })
      .expect(201);

    const report = await owner.get(root + period).expect(200);
    expect(report.body.summary).toContainEqual(
      expect.objectContaining({
        dimension: 'TOTAL',
        received: '15000',
        incoming: '15000',
      }),
    );
    expect(report.body.rows).toHaveLength(2);
    const segment = await owner
      .get(root + period + '&module=developer')
      .expect(200);
    expect(segment.body.summary).toContainEqual(
      expect.objectContaining({
        dimension: 'TOTAL',
        received: '15000',
        incoming: '0',
      }),
    );
    expect(segment.body.rows).toHaveLength(1);
    const reports = `/organizations/${ownerSlug}/reports`;
    const reportSummary = await owner
      .get(reports + period + '&module=developer')
      .expect(200);
    expect(reportSummary.body.current).toMatchObject({
      window: { start: '2026-03-29', end: '2026-03-29' },
      operations: null,
    });
    expect(reportSummary.body.current.financial).toContainEqual(
      expect.objectContaining({
        dimension: 'TOTAL',
        received: '15000',
        incoming: '0',
      }),
    );
    expect(reportSummary.body.previous.window).toEqual({
      start: '2026-03-28',
      end: '2026-03-28',
    });
    await outsider.get(reports + period).expect(404);
    await outsider.get(root + period).expect(404);
    await outsider.get(root + '/export' + period).expect(404);
    const entry = {
      requestKey: randomUUID(),
      kind: 'EXPENSE',
      status: 'SETTLED',
      amountCents: 500,
      date: '2026-03-29',
      category: 'Renda',
      notes: '=example',
    };
    const [expenseResponse, retry] = await Promise.all(
      [entry, entry].map((body) =>
        withCsrf(owner.post(root + '/entries'))
          .send(body)
          .expect(201),
      ),
    );
    expect(expenseResponse.body.id).toBe(retry.body.id);
    await withCsrf(owner.post(root + '/entries'))
      .send({ ...entry, amountCents: 501 })
      .expect(409);
    expect(
      (await owner.get(root + '/export' + period).expect(200)).text,
    ).toContain("'=example");
    const included = await owner.get(root + period).expect(200);
    expect(included.body.summary).toContainEqual(
      expect.objectContaining({
        dimension: 'TOTAL',
        received: '15000',
        refunded: '0',
        spent: '500',
      }),
    );
    await withCsrf(
      owner.post(root + '/entries/' + expenseResponse.body.id + '/void'),
    )
      .send({ requestKey: randomUUID(), reason: 'Correção sintética' })
      .expect(201);
    const corrected = await owner.get(root + period).expect(200);
    expect(corrected.body.summary).toContainEqual(
      expect.objectContaining({
        dimension: 'TOTAL',
        received: '15000',
        refunded: '0',
        spent: '0',
      }),
    );
    const external = await outsider
      .get(`/organizations/${outsiderSlug}/finance` + period)
      .expect(200);
    expect(external.body.rows).toEqual([]);
    const configPath =
      '/organizations/' + ownerSlug + '/capabilities/reporting';
    const preferences = { hidden: true, position: 9, section: 'shared' };
    await withCsrf(outsider.patch(configPath))
      .send({ ...preferences, mode: 'blocked' })
      .expect(404);
    await withCsrf(owner.patch(configPath))
      .send({ ...preferences, mode: 'read_only' })
      .expect(200);
    await owner.get(reports + period).expect(200);
    const workspace = await owner
      .get('/organizations/' + ownerSlug)
      .expect(200);
    expect(workspace.body.capabilities).toContainEqual(
      expect.objectContaining({
        key: 'reporting',
        mode: 'read_only',
        hidden: true,
        position: 9,
      }),
    );
    await withCsrf(owner.patch(configPath))
      .send({ ...preferences, mode: 'blocked' })
      .expect(200);
    await owner.get(reports + period).expect(403);
    await owner.get(root + period).expect(200);
    await withCsrf(owner.patch(configPath))
      .send({ ...preferences, mode: 'active' })
      .expect(200);
    await owner.get(reports + period).expect(200);
  });

  it('publishes an isolated public booking flow with normalized quotas and token management', async () => {
    const owner = await createVerifiedUser(
      'public-booking-owner@example.test',
      'premium',
    );
    const profile = (await owner.get('/auth/me').expect(200)).body;
    const org = profile.memberships[0].organizationId as string;
    const slug = profile.memberships[0].organizationSlug as string;
    const settings = `/organizations/${slug}/public-booking/barber`;
    const base = `/public-booking/${slug}/barber`;
    const visitor = request(app.getHttpServer());
    await visitor.get(base).expect(404);
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    expect((await owner.get(settings).expect(200)).body.page.enabled).toBe(
      false,
    );
    const [resources] = await dataSource.query<
      { professionalId: string; serviceId: string }[]
    >(
      `WITH professional AS (
        INSERT INTO barber_professionals(organization_id,display_name) VALUES($1,'Profissional público') RETURNING id
      ), service AS (
        INSERT INTO barber_services(organization_id,name,price_cents,duration_minutes)
          VALUES($1,'Serviço público',1500,30) RETURNING id
      ), association AS (
        INSERT INTO barber_professional_services(organization_id,professional_id,service_id)
          SELECT $1,professional.id,service.id FROM professional CROSS JOIN service RETURNING 1
      )
      SELECT professional.id AS "professionalId",service.id AS "serviceId" FROM professional CROSS JOIN service`,
      [org],
    );
    const [secondary] = await dataSource.query<
      { professionalId: string; serviceId: string }[]
    >(
      `
      WITH professional AS (
        INSERT INTO barber_professionals(organization_id,display_name) VALUES($1,'Segundo profissional') RETURNING id
      ), service AS (
        INSERT INTO barber_services(organization_id,name,price_cents,duration_minutes)
          VALUES($1,'Tratamento adicional',2000,60) RETURNING id
      ), association AS (
        INSERT INTO barber_professional_services(organization_id,professional_id,service_id)
          SELECT $1,professional.id,service.id FROM professional CROSS JOIN service RETURNING 1
      )
      SELECT professional.id AS "professionalId",service.id AS "serviceId" FROM professional CROSS JOIN service
    `,
      [org],
    );
    await dataSource.query(
      `INSERT INTO barber_working_hours(organization_id,professional_id,weekday,start_time,end_time)
       SELECT $1,resource,weekday,'09:00','18:00' FROM generate_series(0,6) weekday
       CROSS JOIN (VALUES (NULL::uuid),($2::uuid),($3::uuid)) AS resources(resource)`,
      [org, resources.professionalId, secondary.professionalId],
    );
    await dataSource.query(
      'INSERT INTO barber_notification_settings(organization_id,enabled,require_client_email,event_types) VALUES($1,true,true,$2)',
      [
        org,
        [
          'CUSTOMER_CREATED',
          'CUSTOMER_CONFIRMED',
          'CUSTOMER_CANCELLED',
          'CUSTOMER_RESCHEDULED',
          'CUSTOMER_EXPIRED',
        ],
      ],
    );
    await visitor.get(base).expect(404);
    await visitor.get(settings).expect(401);
    const policy = {
      enabled: true,
      confirmation: 'AUTO',
      minLeadMinutes: 0,
      maxLeadDays: 30,
      serviceIds: [resources.serviceId, secondary.serviceId],
      professionalIds: [resources.professionalId, secondary.professionalId],
      showEmail: false,
      allowCancel: true,
      allowReschedule: true,
      displayName: 'Agenda pública',
      description: '',
      contact: '',
      logoUrl: '',
      accentColor: '#1D4ED8',
      confirmationMessage: '',
      socialLinks: [
        { label: 'Rede da empresa', url: 'https://social.example.test/barber' },
      ],
    };
    await withCsrf(owner.put(settings)).send(policy).expect(200);
    const catalog = await visitor.get(base).expect(200);
    expect(catalog.body.socialLinks).toEqual(policy.socialLinks);
    expect(catalog.body.services).toEqual([
      expect.objectContaining({
        id: resources.serviceId,
        priceCents: 1500,
        durationMinutes: 30,
      }),
      expect.objectContaining({
        id: secondary.serviceId,
        priceCents: 2000,
        durationMinutes: 60,
      }),
    ]);
    const date = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const otherDate = new Date(Date.now() + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const availability = await visitor
      .get(base + '/availability')
      .query({ ...resources, date })
      .expect(200);
    expect(availability.body).toContainEqual(
      expect.objectContaining({ startTime: '10:00' }),
    );
    const emailFor = (phone: string) =>
      `public-booking+${normalizeBookingPhone(phone).slice(1)}@example.test`;
    const flows = new Map<string, string>();
    const simulator = app.get(SimulatedPublicBookingVerificationProvider);
    for (const phone of ['+351910000002', '+351910000003', '+351910000010']) {
      const email = emailFor(phone);
      const issued = await withCsrf(visitor.post(base + '/verification/start'))
        .send({ phone, email })
        .expect(201);
      const flow = issued.body.flow as string;
      expect(issued.body).toEqual({ flow, expiresInSeconds: 300 });
      for (const [channel, recipient] of [
        ['phone', phone],
        ['email', email],
      ] as const) {
        const code = simulator.takeDelivery(channel, recipient);
        expect(code).toMatch(/^\d{6}$/);
        await withCsrf(visitor.post(base + '/verification/verify'))
          .send({ flow, channel, code })
          .expect(201);
        if (phone === '+351910000002')
          await withCsrf(visitor.post(base + '/verification/verify'))
            .send({ flow, channel, code })
            .expect(400);
      }
      flows.set(phone, flow);
    }
    const book = (phone: string, startTime: string, day = date) => ({
      ...resources,
      date: day,
      startTime,
      name: 'Cliente sintético',
      phone,
      email: `  ${emailFor(phone).toUpperCase()}  `,
      verificationFlow: flows.get(normalizeBookingPhone(phone)),
      requestKey: randomUUID(),
    });
    const first = book('910 000 002', '10:00');
    await visitor
      .post(base + '/appointments')
      .send(first)
      .expect(403);
    await withCsrf(visitor.post(base + '/appointments'))
      .send({ ...first, priceCents: 1 })
      .expect(400);
    await withCsrf(visitor.post(base + '/appointments'))
      .send({ ...first, email: undefined })
      .expect(400);
    const second = book('+351 910 000 002', '11:00');
    const third = book('00351-910-000-002', '12:00');
    const responses = await Promise.all(
      [first, second, third].map((body) =>
        withCsrf(visitor.post(base + '/appointments')).send(body),
      ),
    );
    expect(responses.map((item) => item.status).sort((a, b) => a - b)).toEqual([
      201, 201, 409,
    ]);
    const acceptedIndex = responses.findIndex((item) => item.status === 201);
    const accepted = responses[acceptedIndex].body as {
      token: string;
      status: string;
    };
    expect(accepted.status).toBe('CONFIRMED');
    expect(
      typeof accepted.token === 'string' && accepted.token.length === 43,
    ).toBe(true);
    const replay = await withCsrf(visitor.post(base + '/appointments'))
      .send([first, second, third][acceptedIndex])
      .expect(201);
    expect('token' in replay.body).toBe(false);
    const rows = await dataSource.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM barber_appointments WHERE organization_id=$1
        AND created_by_user_id IS NULL AND client_email_snapshot='public-booking+351910000002@example.test' AND price_cents_snapshot=1500`,
      [org],
    );
    expect(rows[0].count).toBe(2);
    const [payments] = await dataSource.query<{ count: number }[]>(
      'SELECT count(*)::int AS count FROM barber_payment_movements WHERE organization_id=$1',
      [org],
    );
    expect(payments.count).toBe(0);
    const reservedSlot = [first, second, third][acceptedIndex].startTime;
    await withCsrf(visitor.post(base + '/appointments'))
      .send(book('+351910000010', reservedSlot))
      .expect(409);
    await withCsrf(visitor.post(base + '/manage'))
      .send({ token: accepted.token, appointmentId: randomUUID() })
      .expect(400);
    await withCsrf(visitor.post(base + '/manage'))
      .send({ token: 'A'.repeat(43) })
      .expect(404);
    await withCsrf(visitor.post('/public-booking/missing-tenant/barber/manage'))
      .send({ token: accepted.token })
      .expect(404);
    await withCsrf(visitor.post(base + '/cancel'))
      .send({ token: accepted.token })
      .expect(201);
    await withCsrf(visitor.post(base + '/manage'))
      .send({ token: accepted.token })
      .expect(404);
    const replacement = await withCsrf(visitor.post(base + '/appointments'))
      .send(book('+351910000002', '13:00'))
      .expect(201);
    let replacementToken = replacement.body.token as string;
    const moved = await withCsrf(visitor.post(base + '/reschedule'))
      .send({
        token: replacementToken,
        ...resources,
        date: otherDate,
        startTime: '11:00',
      })
      .expect(201);
    expect(moved.body.date).toBe(otherDate);
    const reference = replacement.body.reference as string;
    const email = emailFor('910000002');
    const missing = await withCsrf(visitor.post(base + '/recover'))
      .send({ reference: randomUUID(), email })
      .expect(201);
    const recovered = await withCsrf(visitor.post(base + '/recover'))
      .send({ reference, email })
      .expect(201);
    expect(recovered.body).toEqual(missing.body);
    const newLink = simulator.takeDelivery('recovery', email);
    expect(newLink).toBeTruthy();
    await withCsrf(visitor.post(base + '/manage'))
      .send({ token: replacementToken })
      .expect(404);
    replacementToken = new URL(newLink!).hash.slice('#gerir='.length);
    await withCsrf(visitor.post(base + '/manage'))
      .send({ token: replacementToken })
      .expect(201);
    await withCsrf(owner.put(settings))
      .send({ ...policy, confirmation: 'MANUAL' })
      .expect(200);
    const pending = await withCsrf(visitor.post(base + '/appointments'))
      .send(book('910000002', '14:00', otherDate))
      .expect(201);
    expect(pending.body.status).toBe('PENDING');
    const pendingToken = pending.body.token as string;
    await dataSource.query(
      "UPDATE public_booking_records SET expires_at=now()-interval '1 minute' WHERE organization_id=$1 AND token_hash=$2",
      [org, createHash('sha256').update(pendingToken).digest('hex')],
    );
    await withCsrf(visitor.post(base + '/manage'))
      .send({ token: pendingToken })
      .expect(404);
    const [{ id: pendingId, holdMinutes }] = await dataSource.query<
      { id: string; holdMinutes: number }[]
    >(
      `SELECT a.id, extract(epoch FROM (a.booking_pending_until - a.created_at))::float8 / 60 AS "holdMinutes"
       FROM barber_appointments a JOIN public_booking_records b
         ON b.organization_id = a.organization_id AND b.appointment_id = a.id
       WHERE a.organization_id = $1 AND b.token_hash = $2`,
      [org, createHash('sha256').update(pendingToken).digest('hex')],
    );
    expect(holdMinutes).toBeGreaterThan(29);
    expect(holdMinutes).toBeLessThan(31);
    await dataSource.query(
      "UPDATE barber_appointments SET booking_pending_until=now()-interval '1 second' WHERE organization_id=$1 AND id=$2",
      [org, pendingId],
    );
    const freed = await visitor
      .get(base + '/availability')
      .query({ ...resources, date: otherDate })
      .expect(200);
    expect(freed.body).toContainEqual(
      expect.objectContaining({ startTime: '14:00' }),
    );
    await Promise.all([
      app.get(BarberBookingExpiryService).sweep(),
      app.get(BarberBookingExpiryService).sweep(),
    ]);
    const [expired] = await dataSource.query<
      { status: string; notices: number }[]
    >(
      `SELECT a.status, (SELECT count(*)::int FROM barber_notifications
        WHERE organization_id=a.organization_id AND appointment_id=a.id AND event_type='CUSTOMER_EXPIRED') AS notices
       FROM barber_appointments a WHERE organization_id=$1 AND id=$2`,
      [org, pendingId],
    );
    expect(expired).toEqual({ status: 'EXPIRED', notices: 1 });
    await withCsrf(
      owner.patch(
        `/organizations/${slug}/barber/appointments/${pendingId}/status`,
      ),
    )
      .send({ status: 'CONFIRMED' })
      .expect(409);
    const suggestions = await withCsrf(visitor.post(base + '/combinations'))
      .send({ date: otherDate, items: [resources, secondary] })
      .expect(201);
    expect(suggestions.body[0]).toMatchObject({
      elapsedMinutes: 90,
      waitMinutes: 0,
      priceCents: 3500,
      items: [
        expect.objectContaining(resources),
        expect.objectContaining(secondary),
      ],
    });
    const combined = await withCsrf(visitor.post(base + '/appointments'))
      .send({
        ...book('910000002', '14:00', otherDate),
        additionalItems: [
          { ...secondary, date: otherDate, startTime: '14:30' },
        ],
      })
      .expect(201);
    expect(combined.body.items).toHaveLength(2);
    expect(combined.body.priceCents).toBe(3500);
    const groupToken = combined.body.token as string;
    const partial = await withCsrf(visitor.post(base + '/cancel'))
      .send({ token: groupToken, itemId: combined.body.items[0].id })
      .expect(201);
    expect(
      partial.body.items.map((item: { status: string }) => item.status),
    ).toEqual(['CANCELLED', 'PENDING']);
    await withCsrf(visitor.post(base + '/manage'))
      .send({ token: groupToken })
      .expect(201);
    const crossDate = new Date(Date.now() + 3 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const crossHash = createHash('sha256')
      .update(org + ':+351910000003')
      .digest('hex');
    await dataSource.query(
      `INSERT INTO public_booking_pages
       (organization_id,module_key,min_lead_minutes,max_lead_days,service_ids,professional_ids,
        display_name,description,contact,logo_url,accent_color,confirmation_message)
       VALUES($1,'developer',0,30,'{}','{}','','','','','#1D4ED8','')`,
      [org],
    );
    await dataSource.query(
      `INSERT INTO public_booking_records (organization_id,module_key,appointment_id,phone_hash,local_day,
        status,token_hash,request_key,request_hash,expires_at)
       SELECT $1,'developer',gen_random_uuid(),$2,$3,'PENDING',token,gen_random_uuid(),token,now()+interval '3 days'
       FROM unnest($4::text[]) token`,
      [
        org,
        crossHash,
        crossDate,
        [randomBytes(32).toString('hex'), randomBytes(32).toString('hex')],
      ],
    );
    await withCsrf(visitor.post(base + '/appointments'))
      .send(book('910000003', '16:00', crossDate))
      .expect(409);
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 13; attempt++) {
      const rejected = await withCsrf(
        visitor.post(base + '/appointments'),
      ).send({});
      statuses.push(rejected.status);
      if (rejected.status === 429) break;
    }
    expect(statuses.at(-1)).toBe(429);
    expect(barberProvider.send).not.toHaveBeenCalled();
    const [confirmed] = await dataSource.query<
      { id: string; clientId: string }[]
    >(
      `SELECT a.id, a.client_id AS "clientId" FROM barber_appointments a
       JOIN public_booking_records b ON b.organization_id = a.organization_id AND b.appointment_id = a.id
       WHERE a.organization_id = $1 AND b.token_hash = $2`,
      [org, createHash('sha256').update(replacementToken).digest('hex')],
    );
    const orgAgenda = `/organizations/${slug}/barber/appointments`;
    await withCsrf(owner.patch(`${orgAgenda}/${confirmed.id}/status`))
      .send({ status: 'NO_SHOW' })
      .expect(409);
    await dataSource.query(
      `UPDATE barber_appointments SET starts_at=now()-interval '2 hours', ends_at=now()-interval '1 hour'
       WHERE organization_id=$1 AND id=$2`,
      [org, confirmed.id],
    );
    const absence = await withCsrf(
      owner.patch(`${orgAgenda}/${confirmed.id}/status`),
    )
      .send({ status: 'NO_SHOW' })
      .expect(200);
    expect(absence.body).toMatchObject({
      status: 'NO_SHOW',
      noShowByUserId: profile.id,
    });
    expect(absence.body.noShowAt).toBeTruthy();
    const history = await owner
      .get(orgAgenda)
      .query({ status: 'NO_SHOW', clientId: confirmed.clientId })
      .expect(200);
    expect(history.body).toEqual([
      expect.objectContaining({ id: confirmed.id, status: 'NO_SHOW' }),
    ]);
    const [postLifecyclePayments] = await dataSource.query<{ count: number }[]>(
      'SELECT count(*)::int AS count FROM barber_payment_movements WHERE organization_id=$1',
      [org],
    );
    expect(postLifecyclePayments.count).toBe(0);
    const publicCapability =
      '/organizations/' + slug + '/capabilities/public-booking';
    const appearance = { hidden: false, position: 2, section: 'shared' };
    await withCsrf(owner.patch(publicCapability))
      .send({ ...appearance, mode: 'blocked' })
      .expect(200);
    await visitor.get(base).expect(404);
    await withCsrf(owner.patch(publicCapability))
      .send({ ...appearance, mode: 'read_only' })
      .expect(200);
    await visitor.get(base).expect(200);
    await withCsrf(owner.put(settings)).send(policy).expect(404);
    await withCsrf(owner.patch(publicCapability))
      .send({ ...appearance, mode: 'active' })
      .expect(200);
    await withCsrf(owner.put(settings))
      .send({ ...policy, enabled: false })
      .expect(200);
    await visitor.get(base).expect(404);
  });

  it('rolls back and reapplies the empty Barber payments migration transactionally', async () => {
    const migration = new CreateBarberPayments1764500000000();
    const runner = dataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      const bookingMigration = new CreatePublicBooking1764800000000();
      const policiesMigration =
        new AddPublicBookingActionLeadTimes1764900000000();
      const lifecycleMigration = new AddBarberBookingLifecycle1765000000000();
      const groupMigration = new GroupPublicBookingRecords1765100000000();
      const identityMigration =
        new CreatePublicBookingVerification1765200000000();
      const socialMigration = new AddPublicBookingSocialLinks1765300000000();
      const professionalMigration =
        new AddPublicBookingProfessionalChoice1765400000000();
      const stateProjection =
        new ExposePublicBookingAppointmentStates1765680000000();
      await stateProjection.down(runner);
      await professionalMigration.down(runner);
      await socialMigration.down(runner);
      await identityMigration.down(runner);
      await groupMigration.down(runner);
      await lifecycleMigration.down(runner);
      await policiesMigration.down(runner);
      await bookingMigration.down(runner);
      const financeMigration = new CreateEnterpriseFinance1764700000000();
      const portalMigration = new ExtendDeveloperClientPortal1765580000000();
      const settlementsMigration = new CreateFinanceSettlements1765570000000();
      const operationsMigration = new CreateDeveloperOperations1765550000000();
      const commercialMigration =
        new CreateDeveloperCommercialDocuments1765630000000();
      const collaborationMigration =
        new ExtendDeveloperTaskCollaboration1765640000000();
      const contactsMigration = new ShareWorkspaceContacts1765700000000();
      await contactsMigration.down(runner);
      await collaborationMigration.down(runner);
      await commercialMigration.down(runner);
      await portalMigration.down(runner);
      await settlementsMigration.down(runner);
      await operationsMigration.down(runner);
      await financeMigration.down(runner);
      await migration.down(runner);
      expect(await runner.hasTable('barber_payment_movements')).toBe(false);
      await migration.up(runner);
      expect(await runner.hasTable('barber_payment_movements')).toBe(true);
      expect(await runner.hasTable('barber_payment_methods')).toBe(true);
      await financeMigration.up(runner);
      await operationsMigration.up(runner);
      await settlementsMigration.up(runner);
      await portalMigration.up(runner);
      await commercialMigration.up(runner);
      await collaborationMigration.up(runner);
      await contactsMigration.up(runner);
      expect(await runner.hasTable('finance_entries')).toBe(true);
      await bookingMigration.up(runner);
      await policiesMigration.up(runner);
      await lifecycleMigration.up(runner);
      await groupMigration.up(runner);
      await identityMigration.up(runner);
      await socialMigration.up(runner);
      await professionalMigration.up(runner);
      await stateProjection.up(runner);
      expect(
        await runner.hasColumn('barber_appointments', 'booking_pending_until'),
      ).toBe(true);
      expect(await runner.hasTable('public_booking_records')).toBe(true);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('isolates Barber notification settings and renders editable templates safely', async () => {
    const owner = await createVerifiedUser(
      'sprint7-owner@example.test',
      'premium',
    );
    const outsider = await createVerifiedUser('sprint7-outsider@example.test');
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    const barber = `/organizations/${slug}/barber`;
    const notifications = `${barber}/notifications`;
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const defaults = (await owner.get(`${notifications}/settings`).expect(200))
      .body;
    expect(defaults).toEqual({
      enabled: false,
      requireClientEmail: false,
      retentionDays: 90,
      eventTypes: [],
      reminderMinutes: [1440, 60],
      dailySummaryTime: null,
    });
    await outsider.get(`${notifications}/settings`).expect(404);
    const [organization] = await dataSource.query<{ id: string }[]>(
      'SELECT id FROM organizations WHERE slug=$1',
      [slug],
    );
    const profile = await outsider.get('/auth/me').expect(200);
    const repository = dataSource.getRepository(OrganizationMembership);
    const membership = await repository.save(
      repository.create({
        userId: profile.body.id as string,
        organizationId: organization.id,
        role: 'member',
        permissions: ['barber:read'],
      }),
    );
    await outsider.get(`${notifications}/settings`).expect(403);
    await outsider.get(`${notifications}/history`).expect(200);
    const withoutAccount = await withCsrf(owner.post(`${barber}/professionals`))
      .send({ displayName: 'Profissional sem conta' })
      .expect(201);
    const preference = `${notifications}/preferences/${withoutAccount.body.id as string}`;
    await withCsrf(outsider.put(preference))
      .send({ eventTypes: [] })
      .expect(404);
    await withCsrf(owner.put(preference))
      .send({ eventTypes: ['CREATED'] })
      .expect(200);
    await repository.update(membership.id, { role: 'admin' });
    await outsider.get(`${notifications}/settings`).expect(200);
    await withCsrf(outsider.put(preference))
      .send({ eventTypes: [] })
      .expect(200);
    await withCsrf(owner.put(`${notifications}/settings`))
      .send({ ...defaults, reminderMinutes: [60, 60] })
      .expect(400);
    await withCsrf(owner.put(`${notifications}/settings`))
      .send({
        ...defaults,
        enabled: true,
        requireClientEmail: true,
        eventTypes: ['CUSTOMER_CREATED'],
      })
      .expect(200);
    await withCsrf(owner.post(`${barber}/clients`))
      .send({ fullName: 'Cliente de teste', phone: '+351 910 000 007' })
      .expect(400);
    const template = `${notifications}/templates/customer-created`;
    await withCsrf(owner.put(template))
      .send({ subject: ' {{unknown}} ', body: 'x' })
      .expect(400);
    await withCsrf(owner.put(template))
      .send({ subject: 'Olá {{customer}}', body: 'Marcação: {{appointment}}' })
      .expect(200);
    const preview = await withCsrf(owner.post(`${template}/preview`))
      .send({ subject: 'Olá {{customer}}', body: 'Marcação: {{appointment}}' })
      .expect(201);
    expect(preview.body.subject).toBe('Olá Cliente Exemplo');
    await withCsrf(owner.delete(template)).expect(200);
    await owner
      .get(`${notifications}/history`)
      .expect(200, { rows: [], page: 1, hasMore: false });
    await owner
      .get(`${notifications}/history-csv`)
      .expect(200)
      .expect('Content-Type', /text\/csv/);
    await request(app.getHttpServer())
      .post('/barber/webhooks/resend')
      .send({})
      .expect(401);
  });
  it('queues appointment notices with the booking and safely claims them once', async () => {
    barberProvider.send.mockClear();
    const owner = await createVerifiedUser(
      'sprint7-worker@example.test',
      'premium',
    );
    const account = (await owner.get('/auth/me').expect(200)).body;
    const slug = account.memberships[0].organizationSlug as string;
    const barber = `/organizations/${slug}/barber`;
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    await withCsrf(owner.put(`${barber}/notifications/settings`))
      .send({
        enabled: true,
        requireClientEmail: false,
        retentionDays: 90,
        eventTypes: ['CUSTOMER_CREATED', 'CUSTOMER_PENDING_REMINDER'],
        reminderMinutes: [60, 1440],
        dailySummaryTime: null,
      })
      .expect(200);
    const professionalId = (
      await withCsrf(owner.post(`${barber}/professionals`))
        .send({
          displayName: 'Profissional de teste',
          email: 'sprint7-professional@example.test',
        })
        .expect(201)
    ).body.id as string;
    const serviceId = (
      await withCsrf(owner.post(`${barber}/services`))
        .send({ name: 'Corte teste', priceCents: 1500, durationMinutes: 30 })
        .expect(201)
    ).body.id as string;
    const clientId = (
      await withCsrf(owner.post(`${barber}/clients`))
        .send({
          fullName: 'Cliente de teste',
          phone: '+351 910 000 005',
          email: 'sprint7-client@example.test',
        })
        .expect(201)
    ).body.id as string;
    await withCsrf(owner.put(`${barber}/professional-services`))
      .send({ professionalId, serviceId, enabled: true })
      .expect(200);
    const date = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Lisbon',
    }).format(Date.now() + 4 * 86400000);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const periods = [{ weekday, startTime: '09:00', endTime: '17:00' }];
    await withCsrf(owner.put(`${barber}/working-hours`))
      .send({ periods })
      .expect(200);
    await withCsrf(owner.put(`${barber}/working-hours`))
      .send({ periods, professionalId })
      .expect(200);
    const appointmentId = (
      await withCsrf(owner.post(`${barber}/appointments`))
        .send({ professionalId, serviceId, clientId, date, startTime: '10:00' })
        .expect(201)
    ).body.id as string;
    const jobs = await dataSource.query<
      { event_type: string; status: string }[]
    >(
      'SELECT event_type,status FROM barber_notifications WHERE appointment_id=$1',
      [appointmentId],
    );
    expect(
      jobs.filter((job) => job.event_type.endsWith('REMINDER')),
    ).toHaveLength(2);
    expect(jobs.filter((job) => job.status === 'QUEUED')).toHaveLength(3);
    const sendWebhook = async (type: 'email.delivered' | 'email.failed') => {
      const webhookId = `msg_barber_test_${type}`;
      const timestamp = String(Math.floor(Date.now() / 1000));
      const payload = JSON.stringify({
        type,
        data: { email_id: 'barber-fake-id' },
      });
      const signature = createHmac('sha256', webhookSigningKey)
        .update(`${webhookId}.${timestamp}.${payload}`)
        .digest('base64');
      await request(app.getHttpServer())
        .post('/barber/webhooks/resend')
        .set('Content-Type', 'application/json')
        .set('svix-id', webhookId)
        .set('svix-timestamp', timestamp)
        .set('svix-signature', `v1,${signature}`)
        .send(payload)
        .expect(204);
    };
    barberProvider.send.mockImplementationOnce(async () => {
      await sendWebhook('email.failed');
      return { providerId: 'barber-fake-id' };
    });
    const worker = app.get(BarberNotificationWorker);
    await Promise.all([worker.processBatch(), worker.processBatch()]);
    expect(barberProvider.send).toHaveBeenCalledTimes(1);
    const failed = await owner
      .get(`${barber}/notifications/history?status=FAILED`)
      .expect(200);
    expect(failed.body.rows).toHaveLength(1);
    await sendWebhook('email.delivered');
    await sendWebhook('email.delivered');
    await sendWebhook('email.failed');
    const delivered = await owner
      .get(`${barber}/notifications/history?status=DELIVERED`)
      .expect(200);
    expect(delivered.body.rows).toHaveLength(1);
    await withCsrf(
      owner.patch(`${barber}/appointments/${appointmentId}/status`),
    )
      .send({ status: 'CANCELLED' })
      .expect(200);
    const cancelled = await owner
      .get(`${barber}/notifications/history?status=CANCELLED`)
      .expect(200);
    expect(cancelled.body.rows).toHaveLength(2);
    const second = await withCsrf(owner.post(`${barber}/appointments`))
      .send({ professionalId, serviceId, clientId, date, startTime: '11:00' })
      .expect(201);
    const [retryJob] = await dataSource.query<{ id: string }[]>(
      "SELECT id FROM barber_notifications WHERE appointment_id=$1 AND event_type='CUSTOMER_CREATED'",
      [second.body.id as string],
    );
    for (let attempt = 1; attempt <= 4; attempt++) {
      barberProvider.send.mockResolvedValueOnce({
        reason: 'PROVIDER_UNAVAILABLE',
        retryable: true,
      });
      await worker.processBatch();
      const [result] = await dataSource.query<
        { status: string; attempts: number; scheduled: boolean }[]
      >(
        'SELECT status,attempts,due_at > now() AS scheduled FROM barber_notifications WHERE id=$1',
        [retryJob.id],
      );
      expect(result.attempts).toBe(attempt);
      expect(result.status).toBe(attempt === 4 ? 'FAILED' : 'QUEUED');
      if (attempt < 4) {
        expect(result.scheduled).toBe(true);
        await dataSource.query(
          'UPDATE barber_notifications SET due_at=now() WHERE id=$1',
          [retryJob.id],
        );
      }
    }
    const resend = `${barber}/notifications/history/${retryJob.id}/resend`;
    await withCsrf(owner.post(resend)).expect(201);
    await withCsrf(owner.post(resend)).expect(409);
    barberProvider.send.mockResolvedValueOnce({
      providerId: 'barber-retry-fake-id',
    });
    await worker.processBatch();
    const [resubmitted] = await dataSource.query<{ status: string }[]>(
      'SELECT status FROM barber_notifications WHERE parent_id=$1',
      [retryJob.id],
    );
    expect(resubmitted.status).toBe('SENT');
    await dataSource.query(
      "UPDATE barber_appointments SET starts_at=now(),ends_at=now()+interval '30 minutes' WHERE id=$1",
      [second.body.id as string],
    );
    await dataSource.query(
      "UPDATE barber_notifications SET updated_at=now()-interval '100 days' WHERE appointment_id=$1 AND status='CANCELLED'",
      [appointmentId],
    );
    await withCsrf(owner.put(`${barber}/notifications/settings`))
      .send({
        enabled: true,
        requireClientEmail: false,
        retentionDays: 90,
        eventTypes: ['PROFESSIONAL_DAILY_SUMMARY'],
        reminderMinutes: [60],
        dailySummaryTime: '00:00',
      })
      .expect(200);
    barberProvider.send.mockClear();
    barberProvider.send.mockResolvedValueOnce({
      providerId: 'barber-daily-fake-id',
    });
    await worker.processBatch();
    await worker.processBatch();
    expect(barberProvider.send).toHaveBeenCalledTimes(1);
    expect(barberProvider.send.mock.calls[0][0]).toMatchObject({
      to: 'sprint7-professional@example.test',
      text: expect.stringContaining('Corte teste') as unknown,
    });
    const retained = await dataSource.query<unknown[]>(
      "SELECT id FROM barber_notifications WHERE appointment_id=$1 AND status='CANCELLED'",
      [appointmentId],
    );
    expect(retained).toHaveLength(0);
  });
  it('rolls back and reapplies notification migrations in the isolated database', async () => {
    const migrations = [
      new CreateBarberNotificationSettings1764000000000(),
      new CreateBarberNotificationQueue1764100000000(),
      new CreateBarberNotificationTemplates1764200000000(),
      new AddBarberPreviousAppointmentTime1764300000000(),
      new CreateBarberWebhookInbox1764400000000(),
    ];
    const runner = dataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      for (const migration of [...migrations].reverse())
        await migration.down(runner);
      expect(await runner.hasTable('barber_notifications')).toBe(false);
      expect(await runner.hasTable('barber_webhook_inbox')).toBe(false);
      for (const migration of migrations) await migration.up(runner);
      expect(await runner.hasTable('barber_notifications')).toBe(true);
      expect(await runner.hasTable('barber_webhook_inbox')).toBe(true);
      expect(
        await runner.hasColumn('barber_notifications', 'previous_start'),
      ).toBe(true);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
  it('keeps the existing root endpoint public', async () => {
    await request(app.getHttpServer()).get('/').expect(200, 'Hello World!');
  });

  it('registers users with a hashed password and neutral duplicate responses', async () => {
    const response = await register('NEW.User@example.test');
    expect(response.status).toBe(202);
    expect(response.body).toEqual({
      message:
        'If the address is eligible, instructions will be sent by email.',
    });
    expect(JSON.stringify(response.body)).not.toContain('password');
    expect(emailProvider.sendVerificationEmail).toHaveBeenCalledOnce();

    const users = await dataSource.query(
      'SELECT email, password_hash, platform_role FROM users WHERE email = $1',
      ['new.user@example.test'],
    );
    expect(users[0].email).toBe('new.user@example.test');
    expect(users[0].password_hash).not.toBe(validPassword);
    expect(users[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(users[0].password_hash).not.toBe(deliveredTokens.verification[0]);
    expect(users[0].platform_role).toBe('none');

    const duplicate = await register('new.user@example.test');
    expect(duplicate.status).toBe(202);
    expect(duplicate.body).toEqual(response.body);
    expect(emailProvider.sendVerificationEmail).toHaveBeenCalledOnce();
  });

  it('rejects invalid registration data and untrusted browser origins', async () => {
    const invalid = await withCsrf(
      request(app.getHttpServer()).post('/auth/register'),
    ).send({
      email: 'not-an-email',
      password: 'short',
      platformRole: 'platform_admin',
    });
    expect(invalid.status).toBe(400);

    const untrusted = await request(app.getHttpServer())
      .post('/auth/register')
      .set('Origin', 'https://attacker.example')
      .set('X-CSRF-Protection', '1')
      .send({
        email: 'user@example.test',
        password: validPassword,
      });
    expect(untrusted.status).toBe(403);
  });

  it('requires valid, unexpired, single-use verification tokens', async () => {
    const registration = await register('verify@example.test');
    expect(registration.status).toBe(202);
    const token = deliveredTokens.verification[0]!;
    const stored = await dataSource.query(
      'SELECT token_hash FROM auth_action_tokens WHERE purpose = $1',
      ['email_verification'],
    );
    expect(stored[0].token_hash.trim()).toBe(hashOpaqueToken(token));
    expect(stored[0].token_hash.trim()).not.toBe(token);

    expect(
      (await verify('invalid-token-value-that-is-long-enough-123')).status,
    ).toBe(400);
    expect((await verify(token)).status).toBe(200);
    expect((await verify(token)).status).toBe(400);

    await register('expired-verification@example.test');
    const expiredToken = deliveredTokens.verification.at(-1)!;
    await dataSource.query(
      "UPDATE auth_action_tokens SET expires_at = NOW() - INTERVAL '1 second' WHERE token_hash = $1",
      [hashOpaqueToken(expiredToken)],
    );
    expect((await verify(expiredToken)).status).toBe(400);
  });

  it('sets an HttpOnly cookie on login and protects profile access', async () => {
    await register('login@example.test');
    const unauthenticated = await withCsrf(
      request(app.getHttpServer()).post('/auth/login'),
    ).send({ email: 'login@example.test', password: validPassword });
    expect(unauthenticated.status).toBe(401);

    await verify(deliveredTokens.verification[0]!);
    const agent = request.agent(app.getHttpServer());
    const login = await withCsrf(agent.post('/auth/login')).send({
      email: 'LOGIN@example.test',
      password: validPassword,
    });
    expect(login.status).toBe(200);
    expect(login.headers['set-cookie'][0]).toMatch(/HttpOnly/i);
    expect(login.headers['set-cookie'][0]).toMatch(/SameSite=Lax/i);
    expect(JSON.stringify(login.body)).not.toContain('token');
    const rawSessionToken =
      login.headers['set-cookie'][0].match(/saas_session=([^;]+)/)?.[1];
    expect(rawSessionToken).toBeDefined();
    const storedSession = await dataSource.query(
      'SELECT token_hash FROM auth_sessions ORDER BY created_at DESC LIMIT 1',
    );
    expect(storedSession[0].token_hash.trim()).toBe(
      hashOpaqueToken(rawSessionToken!),
    );
    expect(storedSession[0].token_hash.trim()).not.toBe(rawSessionToken);

    const profile = await agent.get('/auth/me').expect(200);
    expect(profile.body.email).toBe('login@example.test');
    expect(profile.body.memberships).toHaveLength(0);
    expect(profile.body).not.toHaveProperty('passwordHash');
  });

  it('rejects incorrect credentials without issuing a session', async () => {
    await createVerifiedUser('credentials@example.test');
    const invalid = await withCsrf(
      request(app.getHttpServer()).post('/auth/login'),
    ).send({
      email: 'credentials@example.test',
      password: 'incorrect password',
    });
    expect(invalid.status).toBe(401);
    expect(invalid.headers['set-cookie']).toBeUndefined();

    const unknown = await withCsrf(
      request(app.getHttpServer()).post('/auth/login'),
    ).send({ email: 'missing@example.test', password: validPassword });
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(invalid.body);
  });

  it('rejects expired and revoked sessions and supports logout', async () => {
    const agent = request.agent(app.getHttpServer());
    await createVerifiedUser('session@example.test');
    const login = await withCsrf(agent.post('/auth/login')).send({
      email: 'session@example.test',
      password: validPassword,
    });
    expect(login.status).toBe(200);
    await agent.get('/auth/me').expect(200);

    const currentSession = await dataSource.query(
      'SELECT id FROM auth_sessions ORDER BY created_at DESC LIMIT 1',
    );
    await dataSource.query(
      "UPDATE auth_sessions SET expires_at = NOW() - INTERVAL '1 second' WHERE id = $1",
      [currentSession[0].id],
    );
    await agent.get('/auth/me').expect(401);

    const secondAgent = request.agent(app.getHttpServer());
    await withCsrf(secondAgent.post('/auth/login'))
      .send({ email: 'session@example.test', password: validPassword })
      .expect(200);
    const secondSession = await dataSource.query(
      'SELECT id FROM auth_sessions WHERE revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
    );
    await dataSource.query(
      'UPDATE auth_sessions SET revoked_at = NOW() WHERE id = $1',
      [secondSession[0].id],
    );
    await secondAgent.get('/auth/me').expect(401);

    const logout = await withCsrf(agent.post('/auth/logout')).expect(204);
    expect(logout.headers['set-cookie'][0]).toMatch(/saas_session=;/);
  });

  it('refreshes session activity and rejects sessions inactive for eight hours', async () => {
    const agent = await createVerifiedUser('idle-session@example.test');
    await agent.get('/auth/me').expect(200);
    const session = (
      await dataSource.query(
        'SELECT id FROM auth_sessions WHERE revoked_at IS NULL',
      )
    )[0];
    await dataSource.query(
      "UPDATE auth_sessions SET last_seen_at = NOW() - INTERVAL '7 hours 59 minutes' WHERE id = $1",
      [session.id],
    );

    await agent.get('/auth/me').expect(200);
    const refreshed = (
      await dataSource.query(
        'SELECT last_seen_at FROM auth_sessions WHERE id = $1',
        [session.id],
      )
    )[0];
    expect(new Date(refreshed.last_seen_at).getTime()).toBeGreaterThan(
      Date.now() - 60_000,
    );

    await dataSource.query(
      "UPDATE auth_sessions SET last_seen_at = NOW() - INTERVAL '8 hours 1 minute' WHERE id = $1",
      [session.id],
    );
    await agent.get('/auth/me').expect(401);
  });

  it('does not enumerate recovery requests and resets the password while revoking sessions', async () => {
    const existing = await createVerifiedUser('recovery@example.test');
    const secondAgent = request.agent(app.getHttpServer());
    await withCsrf(secondAgent.post('/auth/login'))
      .send({ email: 'recovery@example.test', password: validPassword })
      .expect(200);

    const knownAccount = await withCsrf(
      request(app.getHttpServer()).post('/auth/forgot-password'),
    ).send({ email: 'recovery@example.test' });
    const unknownAccount = await withCsrf(
      request(app.getHttpServer()).post('/auth/forgot-password'),
    ).send({ email: 'missing@example.test' });
    expect(knownAccount.status).toBe(202);
    expect(unknownAccount.status).toBe(202);
    expect(knownAccount.body).toEqual(unknownAccount.body);
    const resetEndpoint = () =>
      withCsrf(request(app.getHttpServer()).post('/auth/reset-password'));
    expect(
      (
        await resetEndpoint().send({
          token: 'invalid-reset-token-that-is-long-enough-123',
          password: 'new secure password',
        })
      ).status,
    ).toBe(400);

    await withCsrf(request(app.getHttpServer()).post('/auth/forgot-password'))
      .send({ email: 'recovery@example.test' })
      .expect(202);
    const expiredToken = deliveredTokens.reset.at(-1)!;
    await dataSource.query(
      "UPDATE auth_action_tokens SET expires_at = NOW() - INTERVAL '1 second' WHERE token_hash = $1",
      [hashOpaqueToken(expiredToken)],
    );
    expect(
      (
        await resetEndpoint().send({
          token: expiredToken,
          password: 'new secure password',
        })
      ).status,
    ).toBe(400);

    await withCsrf(request(app.getHttpServer()).post('/auth/forgot-password'))
      .send({ email: 'recovery@example.test' })
      .expect(202);
    const validResetToken = deliveredTokens.reset.at(-1)!;

    const oldSessions = await dataSource.query(
      'SELECT id FROM auth_sessions WHERE revoked_at IS NULL',
    );
    expect(oldSessions.length).toBeGreaterThanOrEqual(2);
    await withCsrf(request(app.getHttpServer()).post('/auth/reset-password'))
      .send({ token: validResetToken, password: 'another safe password' })
      .expect(200);
    expect(
      (
        await resetEndpoint().send({
          token: validResetToken,
          password: 'different secure password',
        })
      ).status,
    ).toBe(400);
    await existing.get('/auth/me').expect(401);
    await secondAgent.get('/auth/me').expect(401);
    await withCsrf(request(app.getHttpServer()).post('/auth/login'))
      .send({
        email: 'recovery@example.test',
        password: 'another safe password',
      })
      .expect(200);
  });

  it('lists and revokes only the authenticated user sessions', async () => {
    const first = request.agent(app.getHttpServer());
    await createVerifiedUser('session-list@example.test');
    await withCsrf(first.post('/auth/login'))
      .send({ email: 'session-list@example.test', password: validPassword })
      .expect(200);
    const current = await first.get('/auth/sessions').expect(200);
    expect(current.body).toHaveLength(2);
    expect(
      current.body.filter(
        (session: { isCurrent: boolean }) => session.isCurrent,
      ),
    ).toHaveLength(1);

    const other = await createVerifiedUser('other-session@example.test');
    const otherSessionId = (
      await dataSource.query(
        'SELECT id FROM auth_sessions WHERE user_id = (SELECT id FROM users WHERE email = $1)',
        ['other-session@example.test'],
      )
    )[0].id as string;
    await withCsrf(first.delete(`/auth/sessions/${otherSessionId}`)).expect(
      404,
    );

    const beforeLogoutAll = await first.get('/auth/sessions').expect(200);
    expect(beforeLogoutAll.body.length).toBeGreaterThan(0);
    const otherSession = current.body.find(
      (session: { isCurrent: boolean }) => !session.isCurrent,
    );
    expect(otherSession).toBeDefined();
    await withCsrf(first.delete(`/auth/sessions/${otherSession.id}`)).expect(
      204,
    );
    await first
      .get('/auth/sessions')
      .expect(200)
      .expect((response) => expect(response.body).toHaveLength(1));
    await withCsrf(first.post('/auth/logout-all')).expect(204);
    await first.get('/auth/me').expect(401);
    await other.get('/auth/me').expect(200);
  });

  it('isolates organization access by membership and role', async () => {
    const owner = await createVerifiedUser('owner@example.test');
    const ownerProfile = await owner.get('/auth/me').expect(200);
    const organizationSlug = ownerProfile.body.memberships[0]
      .organizationSlug as string;
    await owner.get(`/organizations/${organizationSlug}`).expect(200);

    const otherUser = await createVerifiedUser('outsider@example.test');
    await otherUser.get(`/organizations/${organizationSlug}`).expect(404);

    const membership = await dataSource
      .getRepository(OrganizationMembership)
      .findOne({
        where: {
          userId: ownerProfile.body.id,
          organizationId: ownerProfile.body.memberships[0].organizationId,
        },
      });
    expect(membership?.role).toBe('owner');
  });

  it('handles email delivery outages without exposing recovery account existence', async () => {
    shouldFailEmailDelivery = true;
    const registration = await register('delivery-failure@example.test');
    expect(registration.status).toBe(202);
    expect(registration.body.message).toBe(
      'If the address is eligible, instructions will be sent by email.',
    );

    shouldFailEmailDelivery = false;
    await withCsrf(
      request(app.getHttpServer()).post('/auth/resend-verification'),
    )
      .send({ email: 'delivery-failure@example.test' })
      .expect(202);
    expect(deliveredTokens.verification).toHaveLength(1);

    await register('recovery-failure@example.test');
    await verify(deliveredTokens.verification[1]!);
    await register('resend-failure@example.test');
    shouldFailEmailDelivery = true;
    const resetRequest = await withCsrf(
      request(app.getHttpServer()).post('/auth/forgot-password'),
    ).send({ email: 'recovery-failure@example.test' });
    expect(resetRequest.status).toBe(202);
    expect(resetRequest.body.message).toBe(
      'If the address is eligible, instructions will be sent by email.',
    );
    const failedResend = await withCsrf(
      request(app.getHttpServer()).post('/auth/resend-verification'),
    ).send({ email: 'resend-failure@example.test' });
    const unknownResend = await withCsrf(
      request(app.getHttpServer()).post('/auth/resend-verification'),
    ).send({ email: 'missing@example.test' });
    expect(failedResend.status).toBe(202);
    expect(failedResend.body).toEqual(unknownResend.body);
    shouldFailEmailDelivery = false;
    await verify(deliveredTokens.verification[2]!).then((response) =>
      expect(response.status).toBe(200),
    );
  });

  it('creates organizations during onboarding with unique normalized slugs', async () => {
    const owner = await createVerifiedUser(
      'workspace-owner@example.test',
      'premium',
    );
    const first = await withCsrf(owner.post('/organizations'))
      .send({
        name: 'Ação Café',
        country: 'PT',
        contactEmail: 'office@example.test',
      })
      .expect(201);
    expect(first.body.slug).toBe('acao-cafe');
    expect(first.body.contactEmail).toBe('office@example.test');

    const second = await withCsrf(owner.post('/organizations'))
      .send({ name: 'Ação Café' })
      .expect(201);
    expect(second.body.slug).toBe('acao-cafe-2');
    const profile = await owner.get('/auth/me').expect(200);
    expect(profile.body.memberships).toHaveLength(3);
    expect(
      profile.body.memberships.every(
        (item: { role: string }) => item.role === 'owner',
      ),
    ).toBe(true);
    const workspace = await owner
      .get(`/organizations/${first.body.slug}`)
      .expect(200);
    expect(workspace.body.membersCount).toBe(1);
    expect(
      workspace.body.activity.map((item: { type: string }) => item.type),
    ).toContain('organization.created');
  });

  it('requires explicit slug confirmation and prevents slug collisions', async () => {
    const owner = await createVerifiedUser(
      'slug-owner@example.test',
      'premium',
    );
    const created = await withCsrf(owner.post('/organizations'))
      .send({ name: 'Original Team' })
      .expect(201);
    await withCsrf(owner.patch(`/organizations/${created.body.slug}`))
      .send({ slug: 'next-team' })
      .expect(400);

    await withCsrf(owner.post('/organizations'))
      .send({ name: 'Next Team' })
      .expect(201);
    const collision = await withCsrf(
      owner.patch(`/organizations/${created.body.slug}`),
    )
      .send({ slug: 'next-team', confirmSlugChange: true })
      .expect(409);
    expect(collision.body.suggestions).toContain('next-team-2');

    const renamed = await withCsrf(
      owner.patch(`/organizations/${created.body.slug}`),
    )
      .send({
        name: 'Renamed Team',
        slug: 'renamed-team',
        confirmSlugChange: true,
      })
      .expect(200);
    expect(renamed.body.slug).toBe('renamed-team');
    await owner.get(`/organizations/${created.body.slug}`).expect(404);
    await owner.get('/organizations/renamed-team').expect(200);
  });

  it('enforces distinct Owner, Admin, and Member organization permissions', async () => {
    const owner = await createVerifiedUser(
      'roles-owner@example.test',
      'premium',
    );
    const admin = await createVerifiedUser('roles-admin@example.test');
    const member = await createVerifiedUser('roles-member@example.test');
    const ownerProfile = await owner.get('/auth/me').expect(200);
    const slug = ownerProfile.body.memberships[0].organizationSlug as string;
    const adminId = (await admin.get('/auth/me').expect(200)).body.id as string;
    const memberId = (await member.get('/auth/me').expect(200)).body
      .id as string;

    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'roles-admin@example.test', role: 'admin' })
      .expect(201);
    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'roles-member@example.test', role: 'member' })
      .expect(201);

    await withCsrf(admin.patch(`/organizations/${slug}`))
      .send({ description: 'Managed by an admin.' })
      .expect(200);
    await withCsrf(admin.patch(`/organizations/${slug}`))
      .send({ name: 'Unauthorized rename' })
      .expect(403);
    await withCsrf(admin.post(`/organizations/${slug}/invitations`))
      .send({ email: 'owner-role@example.test', role: 'owner' })
      .expect(403);
    await withCsrf(admin.post(`/organizations/${slug}/invitations`))
      .send({ email: 'admin-role@example.test', role: 'admin' })
      .expect(403);
    await withCsrf(
      admin.delete(`/organizations/${slug}/members/${adminId}`),
    ).expect(403);
    await withCsrf(
      admin.delete(`/organizations/${slug}/members/${memberId}`),
    ).expect(200);
    await withCsrf(
      owner.patch(`/organizations/${slug}/members/${adminId}/role`),
    )
      .send({ role: 'member' })
      .expect(200);
    await withCsrf(
      owner.patch(`/organizations/${slug}/members/${adminId}/permissions`),
    )
      .send({ permissions: ['developer:read'] })
      .expect(200);
  });

  it('stores invitations as hashes, binds acceptance to a verified email, and allows one use', async () => {
    const owner = await createVerifiedUser('invite-owner@example.test');
    const invitee = await createVerifiedUser('invitee@example.test');
    const unrelated = await createVerifiedUser('unrelated@example.test');
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    const invitation = await withCsrf(
      owner.post(`/organizations/${slug}/invitations`),
    )
      .send({ email: 'invitee@example.test', role: 'member' })
      .expect(201);
    const token = deliveredTokens.invitations.at(-1)!.token;
    expect(deliveredTokens.invitations.at(-1)!.email).toBe(
      'invitee@example.test',
    );
    const rows = await dataSource.query(
      'SELECT token_hash, expires_at, created_at FROM organization_invitations WHERE id = $1',
      [invitation.body.id],
    );
    expect(rows[0].token_hash.trim()).toBe(hashOpaqueToken(token));
    expect(rows[0].token_hash.trim()).not.toBe(token);
    expect(
      new Date(rows[0].expires_at).getTime() -
        new Date(rows[0].created_at).getTime(),
    ).toBeGreaterThan(71 * 60 * 60 * 1000);

    await withCsrf(unrelated.post('/organizations/invitations/accept'))
      .send({ token })
      .expect(403);
    const accepted = await withCsrf(
      invitee.post('/organizations/invitations/accept'),
    )
      .send({ token })
      .expect(201);
    expect(accepted.body.organization.slug).toBe(slug);
    await withCsrf(invitee.post('/organizations/invitations/accept'))
      .send({ token })
      .expect(400);
    const acceptedMember = await invitee
      .get(`/organizations/${slug}`)
      .expect(200);
    expect(acceptedMember.body.role).toBe('member');
  });

  it('expires and revokes invitations and rejects acceptance without verified email', async () => {
    const owner = await createVerifiedUser(
      'invite-lifecycle-owner@example.test',
    );
    const invitee = await createVerifiedUser(
      'invite-lifecycle-user@example.test',
    );
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    const expired = await withCsrf(
      owner.post(`/organizations/${slug}/invitations`),
    )
      .send({ email: 'invite-lifecycle-user@example.test', role: 'member' })
      .expect(201);
    const expiredToken = deliveredTokens.invitations.at(-1)!.token;
    await dataSource.query(
      "UPDATE organization_invitations SET expires_at = NOW() - INTERVAL '1 second' WHERE id = $1",
      [expired.body.id],
    );
    await withCsrf(invitee.post('/organizations/invitations/accept'))
      .send({ token: expiredToken })
      .expect(400);

    const revoked = await withCsrf(
      owner.post(`/organizations/${slug}/invitations`),
    )
      .send({ email: 'invite-lifecycle-user@example.test', role: 'member' })
      .expect(201);
    const revokedToken = deliveredTokens.invitations.at(-1)!.token;
    await withCsrf(
      owner.delete(`/organizations/${slug}/invitations/${revoked.body.id}`),
    ).expect(200);
    await withCsrf(invitee.post('/organizations/invitations/accept'))
      .send({ token: revokedToken })
      .expect(400);
  });

  it('transfers ownership transactionally and protects the last Owner', async () => {
    const owner = await createVerifiedUser('transfer-owner@example.test');
    const nextOwner = await createVerifiedUser('transfer-next@example.test');
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    const nextOwnerId = (await nextOwner.get('/auth/me').expect(200)).body
      .id as string;
    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'transfer-next@example.test', role: 'member' })
      .expect(201);
    await withCsrf(owner.post(`/organizations/${slug}/ownership/transfer`))
      .send({ userId: nextOwnerId })
      .expect(201);
    expect(
      (await owner.get(`/organizations/${slug}`).expect(200)).body.role,
    ).toBe('admin');
    expect(
      (await nextOwner.get(`/organizations/${slug}`).expect(200)).body.role,
    ).toBe('owner');
    await withCsrf(
      nextOwner.patch(`/organizations/${slug}/members/${nextOwnerId}/role`),
    )
      .send({ role: 'member' })
      .expect(409);
    await withCsrf(
      owner.post(`/organizations/${slug}/members/me/leave`),
    ).expect(200);

    const soleOwner = await createVerifiedUser('sole-owner@example.test');
    const soleSlug = (await soleOwner.get('/auth/me').expect(200)).body
      .memberships[0].organizationSlug as string;
    const soleId = (await soleOwner.get('/auth/me').expect(200)).body
      .id as string;
    await withCsrf(
      soleOwner.post(`/organizations/${soleSlug}/members/me/leave`),
    ).expect(409);
    await withCsrf(
      soleOwner.patch(`/organizations/${soleSlug}/members/${soleId}/role`),
    )
      .send({ role: 'member' })
      .expect(409);
  });

  it('switches the workspace sponsor without upgrading an employee account', async () => {
    const owner = await createVerifiedUser(
      'sponsor-original@example.test',
      'premium',
    );
    const successor = await createVerifiedUser(
      'sponsor-successor@example.test',
    );
    const employee = await createVerifiedUser('sponsor-employee@example.test');
    const profile = await owner.get('/auth/me').expect(200);
    const slug = String(profile.body.memberships[0].organizationSlug);
    const root = '/organizations/' + slug;
    const nextId = String(
      (await successor.get('/auth/me').expect(200)).body.id,
    );
    for (const email of [
      'sponsor-successor@example.test',
      'sponsor-employee@example.test',
    ]) {
      await withCsrf(owner.post(root + '/members'))
        .send({ email, role: 'member' })
        .expect(201);
    }
    const planCode = async () =>
      String((await employee.get(root).expect(200)).body.commercialPlan.code);
    expect(await planCode()).toBe('premium');
    expect((await employee.get('/commerce/me').expect(200)).body.code).toBe(
      'free',
    );
    await dataSource.query(
      `UPDATE organization_memberships m SET role='owner',created_at=statement_timestamp()+interval '1 second'
       FROM organizations o WHERE m.organization_id=o.id AND m.user_id=$1 AND o.slug=$2`,
      [nextId, slug],
    );
    expect(await planCode()).toBe('premium');
    await withCsrf(owner.post(root + '/members/me/leave')).expect(200);
    expect(await planCode()).toBe('free');
    await dataSource.query(
      "INSERT INTO commercial_grants(user_id,plan_code,reason) VALUES($1,'premium','Successor test grant')",
      [nextId],
    );
    expect(await planCode()).toBe('premium');
    expect((await employee.get('/commerce/me').expect(200)).body.code).toBe(
      'free',
    );
  });

  it('checks module activation and per-member read permissions on the API', async () => {
    const owner = await createVerifiedUser('modules-owner@example.test');
    const member = await createVerifiedUser('modules-member@example.test');
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    const memberId = (await member.get('/auth/me').expect(200)).body
      .id as string;
    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'modules-member@example.test', role: 'member' })
      .expect(201);
    await member.get(`/organizations/${slug}/modules/dentist`).expect(404);
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'dentist', enabled: true })
      .expect(200);
    await member.get(`/organizations/${slug}/modules/dentist`).expect(403);
    await withCsrf(
      owner.patch(`/organizations/${slug}/members/${memberId}/permissions`),
    )
      .send({ permissions: ['dentist:read'] })
      .expect(200);
    await member.get(`/organizations/${slug}/modules/dentist`).expect(200);
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'dentist', enabled: false })
      .expect(200);
    await member.get(`/organizations/${slug}/modules/dentist`).expect(404);
  });

  it('enforces Barber activation, membership permissions, tenant isolation, and Owner-only professional deletion', async () => {
    const owner = await createVerifiedUser(
      'barber-owner@example.test',
      'premium',
    );
    const admin = await createVerifiedUser('barber-admin@example.test');
    const member = await createVerifiedUser('barber-member@example.test');
    const otherOwner = await createVerifiedUser(
      'barber-other-owner@example.test',
    );
    const ownerProfile = (await owner.get('/auth/me').expect(200)).body;
    const slug = ownerProfile.memberships[0].organizationSlug as string;
    const memberId = (await member.get('/auth/me').expect(200)).body
      .id as string;

    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'barber-admin@example.test', role: 'admin' })
      .expect(201);
    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'barber-member@example.test', role: 'member' })
      .expect(201);
    await withCsrf(
      owner.patch(`/organizations/${slug}/members/${memberId}/permissions`),
    )
      .send({ permissions: ['barber:read', 'barber:write'] })
      .expect(200);

    await owner.get(`/organizations/${slug}/barber/professionals`).expect(403);
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    await member.get(`/organizations/${slug}/barber/professionals`).expect(200);
    await otherOwner
      .get(`/organizations/${slug}/barber/professionals`)
      .expect(404);

    const professional = await withCsrf(
      owner.post(`/organizations/${slug}/barber/professionals`),
    )
      .send({ displayName: 'Alex Silva', userId: memberId })
      .expect(201);
    const editable = await member
      .get(`/organizations/${slug}/barber/professional-access`)
      .expect(200);
    expect(editable.body).toContain(professional.body.id);
    await member.get(`/organizations/${slug}/barber/professionals`).expect(200);
    await withCsrf(member.post(`/organizations/${slug}/barber/services`))
      .send({ name: 'Corte', priceCents: 1800, durationMinutes: 30 })
      .expect(403);

    await withCsrf(
      admin.delete(
        `/organizations/${slug}/barber/professionals/${professional.body.id}`,
      ),
    ).expect(403);
    await withCsrf(
      owner.delete(`/organizations/${slug}/members/${memberId}`),
    ).expect(200);
    const unlinked = await owner
      .get(`/organizations/${slug}/barber/professionals`)
      .expect(200);
    expect(
      unlinked.body.find(
        (item: { id: string }) => item.id === professional.body.id,
      ).userId,
    ).toBeNull();
    await withCsrf(
      owner.delete(
        `/organizations/${slug}/barber/professionals/${professional.body.id}`,
      ),
    ).expect(200);
  });

  it('calculates availability, rejects concurrent bookings, preserves snapshots and respects exception lifecycle', async () => {
    const owner = await createVerifiedUser(
      'barber-scheduling-owner@example.test',
      'premium',
    );
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const professional = await withCsrf(
      owner.post(`/organizations/${slug}/barber/professionals`),
    )
      .send({ displayName: 'Scheduling Professional' })
      .expect(201);
    const service = await withCsrf(
      owner.post(`/organizations/${slug}/barber/services`),
    )
      .send({ name: 'Test Service', priceCents: 2700, durationMinutes: 30 })
      .expect(201);
    await withCsrf(
      owner.put(`/organizations/${slug}/barber/professional-services`),
    )
      .send({
        professionalId: professional.body.id,
        serviceId: service.body.id,
        enabled: true,
      })
      .expect(200);
    const client = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({ fullName: 'Scheduling Client', phone: '+351 910 000 099' })
      .expect(201);

    const target = new Date(Date.now() + 4 * 86_400_000);
    const dateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Lisbon',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(target);
    const dateValues = Object.fromEntries(
      dateParts.map((part) => [part.type, part.value]),
    );
    const localDate = `${dateValues.year}-${dateValues.month}-${dateValues.day}`;
    const weekday = new Date(`${localDate}T00:00:00Z`).getUTCDay();
    const periods = [
      { weekday, startTime: '09:00', endTime: '12:00' },
      { weekday, startTime: '14:00', endTime: '17:00' },
    ];
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ periods })
      .expect(200);
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ professionalId: professional.body.id, periods })
      .expect(200);
    const query = new URLSearchParams({
      serviceId: service.body.id,
      professionalId: professional.body.id,
      date: localDate,
    });
    const available = await owner
      .get(`/organizations/${slug}/barber/availability?${query}`)
      .expect(200);
    expect(
      available.body.some(
        (slot: { startTime: string }) => slot.startTime === '10:00',
      ),
    ).toBe(true);
    for (const startTime of ['09:00', '09:15', '09:30']) {
      expect(
        available.body.some(
          (slot: { startTime: string }) => slot.startTime === startTime,
        ),
      ).toBe(true);
    }
    expect(
      available.body.some(
        (slot: { startTime: string }) => slot.startTime === '12:00',
      ),
    ).toBe(false);

    const payload = {
      clientId: client.body.id,
      professionalId: professional.body.id,
      serviceId: service.body.id,
      date: localDate,
      startTime: '10:00',
    };
    await withCsrf(owner.post(`/organizations/${slug}/barber/appointments`))
      .send({ ...payload, startTime: '09:07' })
      .expect(400);
    await withCsrf(owner.post(`/organizations/${slug}/barber/appointments`))
      .send({ ...payload, startTime: '08:45' })
      .expect(409);
    const gridAppointment = await withCsrf(
      owner.post(`/organizations/${slug}/barber/appointments`),
    )
      .send({ ...payload, startTime: '09:00' })
      .expect(201);
    for (const invalidTime of ['09:07', '09:22']) {
      await withCsrf(
        owner.put(
          `/organizations/${slug}/barber/appointments/${gridAppointment.body.id}`,
        ),
      )
        .send({ ...payload, startTime: invalidTime })
        .expect(400);
    }
    expect(
      (
        await owner
          .get(
            `/organizations/${slug}/barber/appointments/${gridAppointment.body.id}`,
          )
          .expect(200)
      ).body.startsAt,
    ).toBe(gridAppointment.body.startsAt);
    await withCsrf(
      owner.patch(
        `/organizations/${slug}/barber/appointments/${gridAppointment.body.id}/status`,
      ),
    )
      .send({ status: 'CANCELLED' })
      .expect(200);
    const [first, second] = await Promise.all([
      withCsrf(owner.post(`/organizations/${slug}/barber/appointments`)).send(
        payload,
      ),
      withCsrf(owner.post(`/organizations/${slug}/barber/appointments`)).send(
        payload,
      ),
    ]);
    expect([first.status, second.status].sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    const created = first.status === 201 ? first.body : second.body;
    const overlap = first.status === 409 ? first : second;
    expect(overlap.body.message).toMatch(/already has an appointment/);
    const rescheduleAvailability = new URLSearchParams(query);
    rescheduleAvailability.set('excludingAppointmentId', created.id);
    const slotsForRebooking = await owner
      .get(
        `/organizations/${slug}/barber/availability?${rescheduleAvailability}`,
      )
      .expect(200);
    expect(
      slotsForRebooking.body.some(
        (slot: { startTime: string }) => slot.startTime === '10:00',
      ),
    ).toBe(true);
    await withCsrf(
      owner.put(`/organizations/${slug}/barber/appointments/${created.id}`),
    )
      .send({ ...payload, startTime: '10:30' })
      .expect(200);
    const afterRebooking = await owner
      .get(`/organizations/${slug}/barber/availability?${query}`)
      .expect(200);
    expect(
      afterRebooking.body.some(
        (slot: { startTime: string }) => slot.startTime === '10:00',
      ),
    ).toBe(true);
    expect(
      afterRebooking.body.some(
        (slot: { startTime: string }) => slot.startTime === '10:30',
      ),
    ).toBe(false);

    const exceptionPayload = {
      professionalId: professional.body.id,
      type: 'ABSENCE',
      date: localDate,
      startTime: '10:30',
      endDate: localDate,
      endTime: '11:00',
      reason: 'Conflict review',
    };
    const blockedException = await withCsrf(
      owner.post(`/organizations/${slug}/barber/availability-exceptions`),
    )
      .send(exceptionPayload)
      .expect(409);
    expect(blockedException.body.conflicts).toHaveLength(1);

    await withCsrf(
      owner.put(`/organizations/${slug}/barber/services/${service.body.id}`),
    )
      .send({ name: 'Renamed Service', priceCents: 9000, durationMinutes: 45 })
      .expect(200);
    const historical = await owner
      .get(`/organizations/${slug}/barber/appointments/${created.id}`)
      .expect(200);
    expect(historical.body.serviceNameSnapshot).toBe('Test Service');
    expect(historical.body.priceCentsSnapshot).toBe(2700);
    expect(historical.body.durationMinutesSnapshot).toBe(30);

    await withCsrf(
      owner.patch(
        `/organizations/${slug}/barber/appointments/${created.id}/status`,
      ),
    )
      .send({ status: 'CANCELLED' })
      .expect(200);
    const afterCancel = await owner
      .get(`/organizations/${slug}/barber/availability?${query}`)
      .expect(200);
    expect(
      afterCancel.body.some(
        (slot: { startTime: string }) => slot.startTime === '10:30',
      ),
    ).toBe(true);
    const exception = await withCsrf(
      owner.post(`/organizations/${slug}/barber/availability-exceptions`),
    )
      .send(exceptionPayload)
      .expect(201);
    const whileBlocked = await owner
      .get(`/organizations/${slug}/barber/availability?${query}`)
      .expect(200);
    expect(
      whileBlocked.body.some(
        (slot: { startTime: string }) => slot.startTime === '10:30',
      ),
    ).toBe(false);
    await withCsrf(
      owner.delete(
        `/organizations/${slug}/barber/availability-exceptions/${exception.body.id}`,
      ),
    ).expect(200);
    const restored = await owner
      .get(`/organizations/${slug}/barber/availability?${query}`)
      .expect(200);
    expect(
      restored.body.some(
        (slot: { startTime: string }) => slot.startTime === '10:30',
      ),
    ).toBe(true);
  });

  it('scopes appointment reads and dashboard to authorized professionals for Members', async () => {
    const owner = await createVerifiedUser(
      'barber-read-scope-owner@example.test',
      'premium',
    );
    const admin = await createVerifiedUser(
      'barber-read-scope-admin@example.test',
    );
    const member = await createVerifiedUser(
      'barber-read-scope-member@example.test',
    );
    const unassignedMember = await createVerifiedUser(
      'barber-read-scope-unassigned@example.test',
    );
    const otherOwner = await createVerifiedUser(
      'barber-read-scope-outsider@example.test',
    );
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    const memberId = (await member.get('/auth/me').expect(200)).body
      .id as string;
    const unassignedMemberId = (
      await unassignedMember.get('/auth/me').expect(200)
    ).body.id as string;

    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'barber-read-scope-admin@example.test', role: 'admin' })
      .expect(201);
    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'barber-read-scope-member@example.test', role: 'member' })
      .expect(201);
    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({
        email: 'barber-read-scope-unassigned@example.test',
        role: 'member',
      })
      .expect(201);
    await withCsrf(
      owner.patch(`/organizations/${slug}/members/${memberId}/permissions`),
    )
      .send({ permissions: ['barber:read', 'barber:write'] })
      .expect(200);
    await withCsrf(
      owner.patch(
        `/organizations/${slug}/members/${unassignedMemberId}/permissions`,
      ),
    )
      .send({ permissions: ['barber:read'] })
      .expect(200);
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);

    const memberProfessional = await withCsrf(
      owner.post(`/organizations/${slug}/barber/professionals`),
    )
      .send({ displayName: 'Authorized Professional', userId: memberId })
      .expect(201);
    const managedProfessional = await withCsrf(
      owner.post(`/organizations/${slug}/barber/professionals`),
    )
      .send({ displayName: 'Managed Professional' })
      .expect(201);
    const otherProfessional = await withCsrf(
      owner.post(`/organizations/${slug}/barber/professionals`),
    )
      .send({ displayName: 'Private Professional' })
      .expect(201);
    await withCsrf(
      owner.put(`/organizations/${slug}/barber/professional-managers`),
    )
      .send({
        professionalId: managedProfessional.body.id,
        userId: memberId,
        enabled: true,
      })
      .expect(200);
    const service = await withCsrf(
      owner.post(`/organizations/${slug}/barber/services`),
    )
      .send({
        name: 'Read Scope Service',
        priceCents: 2500,
        durationMinutes: 30,
      })
      .expect(201);
    for (const professionalId of [
      memberProfessional.body.id as string,
      managedProfessional.body.id as string,
      otherProfessional.body.id as string,
    ]) {
      await withCsrf(
        owner.put(`/organizations/${slug}/barber/professional-services`),
      )
        .send({ professionalId, serviceId: service.body.id, enabled: true })
        .expect(200);
    }
    const memberClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({
        fullName: 'Member Portfolio Client',
        phone: '+351 910 000 101',
        responsibleProfessionalId: memberProfessional.body.id,
      })
      .expect(201);
    const privateClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({
        fullName: 'Private Portfolio Client',
        phone: '+351 910 000 102',
        responsibleProfessionalId: otherProfessional.body.id,
      })
      .expect(201);
    const privateException = await withCsrf(
      owner.post(`/organizations/${slug}/barber/availability-exceptions`),
    )
      .send({
        professionalId: otherProfessional.body.id,
        type: 'ABSENCE',
        date: '2026-12-01',
        startTime: '14:00',
        endDate: '2026-12-01',
        endTime: '15:00',
        reason: 'Private professional absence',
      })
      .expect(201);
    const managedClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({
        fullName: 'Managed Portfolio Client',
        phone: '+351 910 000 103',
        responsibleProfessionalId: managedProfessional.body.id,
      })
      .expect(201);

    const target = new Date(Date.now() + 4 * 86_400_000);
    const dateParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Lisbon',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(target);
    const dateValues = Object.fromEntries(
      dateParts.map((part) => [part.type, part.value]),
    );
    const localDate = `${dateValues.year}-${dateValues.month}-${dateValues.day}`;
    const weekday = new Date(`${localDate}T00:00:00Z`).getUTCDay();
    const periods = [{ weekday, startTime: '09:00', endTime: '17:00' }];
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ periods })
      .expect(200);
    for (const professionalId of [
      memberProfessional.body.id as string,
      managedProfessional.body.id as string,
      otherProfessional.body.id as string,
    ]) {
      await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
        .send({ professionalId, periods })
        .expect(200);
    }
    expect(
      (await member.get(`/organizations/${slug}/barber/clients`).expect(200))
        .body,
    ).toHaveLength(2);
    await member
      .get(
        `/organizations/${slug}/barber/working-hours?professionalId=${otherProfessional.body.id}`,
      )
      .expect(404);
    const forbiddenAvailability = new URLSearchParams({
      serviceId: service.body.id,
      professionalId: otherProfessional.body.id,
      date: localDate,
    });
    expect(
      (
        await member
          .get(
            `/organizations/${slug}/barber/availability?${forbiddenAvailability}`,
          )
          .expect(200)
      ).body,
    ).toHaveLength(0);
    const memberExceptions = await member
      .get(`/organizations/${slug}/barber/availability-exceptions`)
      .expect(200);
    expect(memberExceptions.body).not.toContainEqual(
      expect.objectContaining({ id: privateException.body.id }),
    );
    await member
      .get(
        `/organizations/${slug}/barber/availability-exceptions/${privateException.body.id}`,
      )
      .expect(404);

    const appointment = async (
      clientId: string,
      professionalId: string,
      startTime: string,
    ) =>
      withCsrf(owner.post(`/organizations/${slug}/barber/appointments`))
        .send({
          clientId,
          professionalId,
          serviceId: service.body.id,
          date: localDate,
          startTime,
        })
        .expect(201);
    const authorizedAppointment = await appointment(
      memberClient.body.id as string,
      memberProfessional.body.id as string,
      '10:00',
    );
    const managedAppointment = await appointment(
      managedClient.body.id as string,
      managedProfessional.body.id as string,
      '11:00',
    );
    const privateAppointment = await appointment(
      privateClient.body.id as string,
      otherProfessional.body.id as string,
      '12:00',
    );

    const appointmentsPath = `/organizations/${slug}/barber/appointments`;
    expect((await owner.get(appointmentsPath).expect(200)).body).toHaveLength(
      3,
    );
    expect((await admin.get(appointmentsPath).expect(200)).body).toHaveLength(
      3,
    );
    const memberAppointments = await member.get(appointmentsPath).expect(200);
    expect(memberAppointments.body).toHaveLength(2);
    expect(
      memberAppointments.body.map((item: { id: string }) => item.id),
    ).toEqual(
      expect.arrayContaining([
        authorizedAppointment.body.id,
        managedAppointment.body.id,
      ]),
    );
    expect(JSON.stringify(memberAppointments.body)).not.toContain(
      'Private Portfolio Client',
    );
    expect(
      (
        await member
          .get(
            `${appointmentsPath}?professionalId=${otherProfessional.body.id}`,
          )
          .expect(200)
      ).body,
    ).toHaveLength(0);
    expect(
      (
        await member
          .get(`${appointmentsPath}?clientId=${privateClient.body.id}`)
          .expect(200)
      ).body,
    ).toHaveLength(0);

    await member
      .get(`${appointmentsPath}/${authorizedAppointment.body.id}`)
      .expect(200);
    await member
      .get(`${appointmentsPath}/${privateAppointment.body.id}`)
      .expect(404);
    await withCsrf(
      member.patch(
        `${appointmentsPath}/${authorizedAppointment.body.id}/status`,
      ),
    )
      .send({ status: 'CONFIRMED' })
      .expect(200);
    await withCsrf(
      member.patch(`${appointmentsPath}/${privateAppointment.body.id}/status`),
    )
      .send({ status: 'CANCELLED' })
      .expect(404);

    const ownerDashboard = await owner
      .get(`/organizations/${slug}/barber/dashboard`)
      .expect(200);
    const adminDashboard = await admin
      .get(`/organizations/${slug}/barber/dashboard`)
      .expect(200);
    const memberDashboard = await member
      .get(`/organizations/${slug}/barber/dashboard`)
      .expect(200);
    expect(ownerDashboard.body.upcoming).toHaveLength(3);
    expect(adminDashboard.body.upcoming).toHaveLength(3);
    expect(memberDashboard.body.upcoming).toHaveLength(2);
    expect(
      memberDashboard.body.upcoming.map((item: { id: string }) => item.id),
    ).toEqual(
      expect.arrayContaining([
        authorizedAppointment.body.id,
        managedAppointment.body.id,
      ]),
    );
    expect(JSON.stringify(memberDashboard.body)).not.toContain(
      'Private Portfolio Client',
    );

    const unassignedAppointments = await unassignedMember
      .get(appointmentsPath)
      .expect(200);
    expect(unassignedAppointments.body).toEqual([]);
    await unassignedMember
      .get(`/organizations/${slug}/barber/dashboard`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.upcoming).toEqual([]);
        expect(body.today).toBe(0);
      });
    await unassignedMember
      .get(`${appointmentsPath}/${authorizedAppointment.body.id}`)
      .expect(404);
    await withCsrf(
      unassignedMember.patch(
        `${appointmentsPath}/${authorizedAppointment.body.id}/status`,
      ),
    )
      .send({ status: 'CANCELLED' })
      .expect(403);

    await otherOwner
      .get(`${appointmentsPath}/${authorizedAppointment.body.id}`)
      .expect(404);
    await otherOwner.get(appointmentsPath).expect(404);
    await otherOwner.get(`/organizations/${slug}/barber/dashboard`).expect(404);
  });

  it('validates appointment, exception and working-hours query filters', async () => {
    const owner = await createVerifiedUser('barber-filters-owner@example.test');
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const appointments = `/organizations/${slug}/barber/appointments`;
    for (const query of [
      'date=not-a-date',
      'date=2026-02-30',
      'from=not-a-date',
      'to=not-a-date',
      'from=2026-04-02T10%3A00%3A00.000Z&to=2026-04-02T09%3A00%3A00.000Z',
      'professionalId=invalid',
      'clientId=invalid',
      'status=UNKNOWN',
      'status=',
    ]) {
      await owner.get(`${appointments}?${query}`).expect(400);
    }
    await owner.get(appointments).expect(200, []);
    await owner
      .get(
        `${appointments}?from=2026-04-02T09%3A00%3A00.000Z&to=2026-04-02T10%3A00%3A00.000Z&status=PENDING`,
      )
      .expect(200, []);
    await owner
      .get(
        `/organizations/${slug}/barber/availability-exceptions?from=not-a-date`,
      )
      .expect(400);
    await owner
      .get(
        `/organizations/${slug}/barber/availability-exceptions?professionalId=invalid`,
      )
      .expect(400);
    await owner
      .get(`/organizations/${slug}/barber/working-hours?professionalId=invalid`)
      .expect(400);
  });

  it('rejects working-hour changes that invalidate active future appointments', async () => {
    const owner = await createVerifiedUser('barber-hours-owner@example.test');
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const professional = await withCsrf(
      owner.post(`/organizations/${slug}/barber/professionals`),
    )
      .send({ displayName: 'Hours Validation Professional' })
      .expect(201);
    const service = await withCsrf(
      owner.post(`/organizations/${slug}/barber/services`),
    )
      .send({
        name: 'Hours Validation Service',
        priceCents: 2000,
        durationMinutes: 30,
      })
      .expect(201);
    await withCsrf(
      owner.put(`/organizations/${slug}/barber/professional-services`),
    )
      .send({
        professionalId: professional.body.id,
        serviceId: service.body.id,
        enabled: true,
      })
      .expect(200);
    const client = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({ fullName: 'Hours Client', phone: '+351 910 000 401' })
      .expect(201);
    const completedClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({ fullName: 'Completed Hours Client', phone: '+351 910 000 402' })
      .expect(201);
    const target = new Date(Date.now() + 4 * 86_400_000);
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Lisbon',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
        .formatToParts(target)
        .map((part) => [part.type, part.value]),
    );
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const periods = [{ weekday, startTime: '09:00', endTime: '12:00' }];
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ periods })
      .expect(200);
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ professionalId: professional.body.id, periods })
      .expect(200);
    const appointment = await withCsrf(
      owner.post(`/organizations/${slug}/barber/appointments`),
    )
      .send({
        clientId: client.body.id,
        professionalId: professional.body.id,
        serviceId: service.body.id,
        date,
        startTime: '10:00',
      })
      .expect(201);
    const narrowedBusiness = [
      { weekday, startTime: '09:00', endTime: '10:00' },
    ];
    const narrowedProfessional = [
      { weekday, startTime: '10:30', endTime: '12:00' },
    ];
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ periods: narrowedBusiness })
      .expect(409);
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({
        professionalId: professional.body.id,
        periods: narrowedProfessional,
      })
      .expect(409);
    expect(
      (
        await owner
          .get(`/organizations/${slug}/barber/working-hours`)
          .expect(200)
      ).body,
    ).toHaveLength(1);
    expect(
      (
        await owner
          .get(
            `/organizations/${slug}/barber/working-hours?professionalId=${professional.body.id}`,
          )
          .expect(200)
      ).body,
    ).toHaveLength(2);
    await withCsrf(
      owner.patch(
        `/organizations/${slug}/barber/appointments/${appointment.body.id}/status`,
      ),
    )
      .send({ status: 'CANCELLED' })
      .expect(200);
    const completed = await withCsrf(
      owner.post(`/organizations/${slug}/barber/appointments`),
    )
      .send({
        clientId: completedClient.body.id,
        professionalId: professional.body.id,
        serviceId: service.body.id,
        date,
        startTime: '09:00',
      })
      .expect(201);
    await withCsrf(
      owner.patch(
        `/organizations/${slug}/barber/appointments/${completed.body.id}/status`,
      ),
    )
      .send({ status: 'CONFIRMED' })
      .expect(200);
    await withCsrf(
      owner.patch(
        `/organizations/${slug}/barber/appointments/${completed.body.id}/status`,
      ),
    )
      .send({ status: 'COMPLETED' })
      .expect(200);
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ periods: [] })
      .expect(200);
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ professionalId: professional.body.id, periods: [] })
      .expect(200);
  });

  it('prevents same-client overlaps while allowing adjacent and cross-organization bookings', async () => {
    const owner = await createVerifiedUser(
      'barber-client-conflict-owner@example.test',
      'premium',
    );
    const otherOwner = await createVerifiedUser(
      'barber-client-conflict-other@example.test',
    );
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const professional = async (displayName: string) =>
      withCsrf(owner.post(`/organizations/${slug}/barber/professionals`))
        .send({ displayName })
        .expect(201);
    const firstProfessional = await professional('Conflict Professional One');
    const secondProfessional = await professional('Conflict Professional Two');
    const thirdProfessional = await professional('Conflict Professional Three');
    const service = await withCsrf(
      owner.post(`/organizations/${slug}/barber/services`),
    )
      .send({
        name: 'Client Conflict Service',
        priceCents: 2200,
        durationMinutes: 30,
      })
      .expect(201);
    for (const professionalId of [
      firstProfessional.body.id as string,
      secondProfessional.body.id as string,
      thirdProfessional.body.id as string,
    ]) {
      await withCsrf(
        owner.put(`/organizations/${slug}/barber/professional-services`),
      )
        .send({ professionalId, serviceId: service.body.id, enabled: true })
        .expect(200);
    }
    const firstClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({ fullName: 'Shared Client', phone: '+351 910 000 301' })
      .expect(201);
    const secondClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({ fullName: 'Other Client', phone: '+351 910 000 302' })
      .expect(201);
    const thirdClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({ fullName: 'Rebooking Client', phone: '+351 910 000 303' })
      .expect(201);
    const target = new Date(Date.now() + 4 * 86_400_000);
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Lisbon',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
        .formatToParts(target)
        .map((part) => [part.type, part.value]),
    );
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const periods = [{ weekday, startTime: '09:00', endTime: '13:00' }];
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ periods })
      .expect(200);
    for (const professionalId of [
      firstProfessional.body.id as string,
      secondProfessional.body.id as string,
      thirdProfessional.body.id as string,
    ]) {
      await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
        .send({ professionalId, periods })
        .expect(200);
    }
    const create = (
      clientId: string,
      professionalId: string,
      startTime: string,
    ) =>
      withCsrf(owner.post(`/organizations/${slug}/barber/appointments`)).send({
        clientId,
        professionalId,
        serviceId: service.body.id,
        date,
        startTime,
      });
    const mainAppointment = await create(
      firstClient.body.id,
      firstProfessional.body.id,
      '10:00',
    ).expect(201);
    await create(
      firstClient.body.id,
      firstProfessional.body.id,
      '10:00',
    ).expect(409);
    await create(
      firstClient.body.id,
      secondProfessional.body.id,
      '10:00',
    ).expect(409);
    await create(
      firstClient.body.id,
      secondProfessional.body.id,
      '10:15',
    ).expect(409);
    const adjacent = await create(
      firstClient.body.id,
      secondProfessional.body.id,
      '10:30',
    ).expect(201);
    const otherAtSameTime = await create(
      secondClient.body.id,
      secondProfessional.body.id,
      '11:00',
    ).expect(201);
    const rebooking = await create(
      thirdClient.body.id,
      thirdProfessional.body.id,
      '12:00',
    ).expect(201);
    await withCsrf(
      owner.put(
        `/organizations/${slug}/barber/appointments/${rebooking.body.id}`,
      ),
    )
      .send({
        clientId: firstClient.body.id,
        professionalId: thirdProfessional.body.id,
        serviceId: service.body.id,
        date,
        startTime: '10:15',
      })
      .expect(409);

    const availabilityQuery = new URLSearchParams({
      serviceId: service.body.id,
      professionalId: thirdProfessional.body.id,
      clientId: firstClient.body.id,
      date,
    });
    const filteredSlots = await owner
      .get(`/organizations/${slug}/barber/availability?${availabilityQuery}`)
      .expect(200);
    expect(
      filteredSlots.body.some(
        (slot: { startTime: string }) => slot.startTime === '10:15',
      ),
    ).toBe(false);

    const concurrent = await Promise.all([
      create(firstClient.body.id, secondProfessional.body.id, '12:30'),
      create(firstClient.body.id, thirdProfessional.body.id, '12:30'),
    ]);
    expect(
      concurrent.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([201, 409]);
    await withCsrf(
      owner.patch(
        `/organizations/${slug}/barber/appointments/${adjacent.body.id}/status`,
      ),
    )
      .send({ status: 'CANCELLED' })
      .expect(200);
    await create(
      firstClient.body.id,
      secondProfessional.body.id,
      '10:30',
    ).expect(201);
    expect(mainAppointment.body.clientId).toBe(firstClient.body.id);
    expect(otherAtSameTime.body.clientId).toBe(secondClient.body.id);

    const otherSlug = (await otherOwner.get('/auth/me').expect(200)).body
      .memberships[0].organizationSlug as string;
    await withCsrf(otherOwner.patch(`/organizations/${otherSlug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const foreignProfessional = await withCsrf(
      otherOwner.post(`/organizations/${otherSlug}/barber/professionals`),
    )
      .send({ displayName: 'Other Tenant Professional' })
      .expect(201);
    const foreignService = await withCsrf(
      otherOwner.post(`/organizations/${otherSlug}/barber/services`),
    )
      .send({
        name: 'Other Tenant Service',
        priceCents: 2200,
        durationMinutes: 30,
      })
      .expect(201);
    await withCsrf(
      otherOwner.put(
        `/organizations/${otherSlug}/barber/professional-services`,
      ),
    )
      .send({
        professionalId: foreignProfessional.body.id,
        serviceId: foreignService.body.id,
        enabled: true,
      })
      .expect(200);
    const foreignClient = await withCsrf(
      otherOwner.post(`/organizations/${otherSlug}/barber/clients`),
    )
      .send({ fullName: 'Other Tenant Client', phone: '+351 910 000 304' })
      .expect(201);
    const foreignDate = date;
    const foreignWeekday = new Date(`${foreignDate}T00:00:00Z`).getUTCDay();
    const foreignPeriods = [
      { weekday: foreignWeekday, startTime: '09:00', endTime: '13:00' },
    ];
    await withCsrf(
      otherOwner.put(`/organizations/${otherSlug}/barber/working-hours`),
    )
      .send({ periods: foreignPeriods })
      .expect(200);
    await withCsrf(
      otherOwner.put(`/organizations/${otherSlug}/barber/working-hours`),
    )
      .send({
        professionalId: foreignProfessional.body.id,
        periods: foreignPeriods,
      })
      .expect(200);
    await withCsrf(
      otherOwner.post(`/organizations/${otherSlug}/barber/appointments`),
    )
      .send({
        clientId: foreignClient.body.id,
        professionalId: foreignProfessional.body.id,
        serviceId: foreignService.body.id,
        date: foreignDate,
        startTime: '10:00',
      })
      .expect(201);
  });

  it('preserves appointment snapshots when professional, client and service records are deleted', async () => {
    const owner = await createVerifiedUser('barber-history-owner@example.test');
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const professional = await withCsrf(
      owner.post(`/organizations/${slug}/barber/professionals`),
    )
      .send({ displayName: 'Historical Professional' })
      .expect(201);
    const service = await withCsrf(
      owner.post(`/organizations/${slug}/barber/services`),
    )
      .send({
        name: 'Historical Service',
        priceCents: 3200,
        durationMinutes: 30,
      })
      .expect(201);
    await withCsrf(
      owner.put(`/organizations/${slug}/barber/professional-services`),
    )
      .send({
        professionalId: professional.body.id,
        serviceId: service.body.id,
        enabled: true,
      })
      .expect(200);
    const firstClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({
        fullName: 'Historical Client One',
        phone: '+351 910 000 201',
        email: 'history-one@example.test',
        responsibleProfessionalId: professional.body.id,
      })
      .expect(201);
    const secondClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({
        fullName: 'Historical Client Two',
        phone: '+351 910 000 202',
        email: 'history-two@example.test',
        responsibleProfessionalId: professional.body.id,
      })
      .expect(201);
    const target = new Date(Date.now() + 4 * 86_400_000);
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Lisbon',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
        .formatToParts(target)
        .map((part) => [part.type, part.value]),
    );
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const periods = [{ weekday, startTime: '09:00', endTime: '12:00' }];
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ periods })
      .expect(200);
    await withCsrf(owner.put(`/organizations/${slug}/barber/working-hours`))
      .send({ professionalId: professional.body.id, periods })
      .expect(200);
    const createAppointment = async (clientId: string, startTime: string) =>
      withCsrf(owner.post(`/organizations/${slug}/barber/appointments`))
        .send({
          clientId,
          professionalId: professional.body.id,
          serviceId: service.body.id,
          date,
          startTime,
        })
        .expect(201);
    const pending = await createAppointment(firstClient.body.id, '09:00');
    const completed = await createAppointment(secondClient.body.id, '10:00');
    await withCsrf(
      owner.patch(
        `/organizations/${slug}/barber/appointments/${completed.body.id}/status`,
      ),
    )
      .send({ status: 'CONFIRMED' })
      .expect(200);
    await withCsrf(
      owner.patch(
        `/organizations/${slug}/barber/appointments/${completed.body.id}/status`,
      ),
    )
      .send({ status: 'COMPLETED' })
      .expect(200);

    await withCsrf(
      owner.delete(
        `/organizations/${slug}/barber/professionals/${professional.body.id}`,
      ),
    ).expect(200);
    await dataSource.query(
      'DELETE FROM barber_clients WHERE id = ANY($1::uuid[])',
      [[firstClient.body.id, secondClient.body.id]],
    );
    await dataSource.query('DELETE FROM barber_services WHERE id = $1', [
      service.body.id,
    ]);

    for (const [id, clientName, phone, email, status] of [
      [
        pending.body.id,
        'Historical Client One',
        '+351 910 000 201',
        'history-one@example.test',
        'PENDING',
      ],
      [
        completed.body.id,
        'Historical Client Two',
        '+351 910 000 202',
        'history-two@example.test',
        'COMPLETED',
      ],
    ]) {
      const history = await owner
        .get(`/organizations/${slug}/barber/appointments/${id}`)
        .expect(200);
      expect(history.body).toMatchObject({
        professionalId: null,
        clientId: null,
        serviceId: null,
        serviceNameSnapshot: 'Historical Service',
        priceCentsSnapshot: 3200,
        durationMinutesSnapshot: 30,
        professionalNameSnapshot: 'Historical Professional',
        clientNameSnapshot: clientName,
        clientPhoneSnapshot: phone,
        clientEmailSnapshot: email,
        status,
      });
    }
  });

  it('can roll the history migration back and forward transactionally on the isolated test schema', async () => {
    const queryRunner = dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const migration = new PreserveBarberAppointmentHistory1763900000000();
      await migration.down(queryRunner);
      await migration.up(queryRunner);
      await queryRunner.rollbackTransaction();
    } catch (error) {
      if (queryRunner.isTransactionActive)
        await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  });

  it('scopes client operations to the responsible professional and preserves clients when the professional is deleted', async () => {
    const owner = await createVerifiedUser(
      'barber-data-owner@example.test',
      'premium',
    );
    const admin = await createVerifiedUser('barber-data-admin@example.test');
    const member = await createVerifiedUser('barber-data-member@example.test');
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    const memberId = (await member.get('/auth/me').expect(200)).body
      .id as string;
    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'barber-data-admin@example.test', role: 'admin' })
      .expect(201);
    await withCsrf(owner.post(`/organizations/${slug}/members`))
      .send({ email: 'barber-data-member@example.test', role: 'member' })
      .expect(201);
    await withCsrf(
      owner.patch(`/organizations/${slug}/members/${memberId}/permissions`),
    )
      .send({ permissions: ['barber:read', 'barber:write'] })
      .expect(200);
    await withCsrf(owner.patch(`/organizations/${slug}/modules`))
      .send({ key: 'barber', enabled: true })
      .expect(200);
    const professional = await withCsrf(
      owner.post(`/organizations/${slug}/barber/professionals`),
    )
      .send({ displayName: 'Alex Silva', userId: memberId })
      .expect(201);
    const service = await withCsrf(
      owner.post(`/organizations/${slug}/barber/services`),
    )
      .send({ name: 'Corte clássico', priceCents: 1800, durationMinutes: 30 })
      .expect(201);
    await withCsrf(
      owner.put(`/organizations/${slug}/barber/professional-services`),
    )
      .send({
        professionalId: professional.body.id,
        serviceId: service.body.id,
        enabled: true,
      })
      .expect(200);
    expect(
      (
        await admin
          .get(`/organizations/${slug}/barber/professional-services`)
          .expect(200)
      ).body,
    ).toHaveLength(1);

    const privateClient = await withCsrf(
      owner.post(`/organizations/${slug}/barber/clients`),
    )
      .send({ fullName: 'Joana Sousa', phone: '+351 910 000 010' })
      .expect(201);
    await withCsrf(member.post(`/organizations/${slug}/barber/clients`))
      .send({ fullName: 'Joana Sousa', phone: '+351 910 000 010' })
      .expect(201);
    const ownClients = await member
      .get(`/organizations/${slug}/barber/clients`)
      .expect(200);
    expect(ownClients.body).toHaveLength(1);
    await withCsrf(
      member.put(
        `/organizations/${slug}/barber/clients/${privateClient.body.id}`,
      ),
    )
      .send({ fullName: 'Acesso indevido', phone: '+351 910 000 011' })
      .expect(404);
    await withCsrf(
      admin.delete(
        `/organizations/${slug}/barber/professionals/${professional.body.id}`,
      ),
    ).expect(403);
    await withCsrf(
      owner.delete(
        `/organizations/${slug}/barber/professionals/${professional.body.id}`,
      ),
    ).expect(200);
    const preserved = await owner
      .get(`/organizations/${slug}/barber/clients`)
      .expect(200);
    expect(preserved.body).toHaveLength(2);
    expect(
      preserved.body.every(
        (item: { responsibleProfessionalId: string | null }) =>
          item.responsibleProfessionalId === null,
      ),
    ).toBe(true);
    expect(
      await dataSource.query(
        'SELECT id FROM barber_professional_services WHERE organization_id = (SELECT id FROM organizations WHERE slug = $1)',
        [slug],
      ),
    ).toHaveLength(0);
  });

  it('authenticates a customer without internal membership and exposes only that customer record', async () => {
    const owner = await createVerifiedUser(
      'barber-customer-owner@example.test',
    );
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    await register('barber-customer@example.test');
    await verify(deliveredTokens.verification.at(-1)!);
    const customer = request.agent(app.getHttpServer());
    await withCsrf(customer.post('/auth/login'))
      .send({ email: 'barber-customer@example.test', password: validPassword })
      .expect(200);
    expect(
      (await customer.get('/auth/me').expect(200)).body.memberships,
    ).toEqual([]);
    const customerId = (
      await dataSource.query('SELECT id FROM users WHERE email = $1', [
        'barber-customer@example.test',
      ])
    )[0].id as string;
    const organizationId = (
      await dataSource.query('SELECT id FROM organizations WHERE slug = $1', [
        slug,
      ])
    )[0].id as string;
    await dataSource.query(
      'INSERT INTO barber_clients (organization_id, user_id, full_name, phone) VALUES ($1, $2, $3, $4)',
      [organizationId, customerId, 'Cliente Teste', '+351 910 000 001'],
    );
    const customerData = await customer.get('/barber-customer/me').expect(200);
    expect(customerData.body).toEqual(
      expect.objectContaining({
        fullName: 'Cliente Teste',
        phone: '+351 910 000 001',
      }),
    );
    await customer.get(`/organizations/${slug}/barber/clients`).expect(404);
    const anotherCustomer = request.agent(app.getHttpServer());
    await register('barber-customer-other@example.test');
    await verify(deliveredTokens.verification.at(-1)!);
    await withCsrf(anotherCustomer.post('/auth/login'))
      .send({
        email: 'barber-customer-other@example.test',
        password: validPassword,
      })
      .expect(200);
    await anotherCustomer.get('/barber-customer/me').expect(404);
  });

  it('deactivates and reactivates organizations and requires explicit deletion confirmation', async () => {
    const owner = await createVerifiedUser('lifecycle-owner@example.test');
    const slug = (await owner.get('/auth/me').expect(200)).body.memberships[0]
      .organizationSlug as string;
    await withCsrf(owner.patch(`/organizations/${slug}/deactivate`)).expect(
      200,
    );
    await owner.get(`/organizations/${slug}`).expect(404);
    await withCsrf(owner.patch(`/organizations/${slug}/reactivate`)).expect(
      200,
    );
    await owner.get(`/organizations/${slug}`).expect(200);
    await withCsrf(owner.delete(`/organizations/${slug}`))
      .send({ confirmName: 'wrong name' })
      .expect(400);
    await withCsrf(owner.delete(`/organizations/${slug}`))
      .send({ confirmName: 'Example Workspace' })
      .expect(200);
    await owner.get(`/organizations/${slug}`).expect(404);
    const remaining = await dataSource.query(
      'SELECT id FROM organizations WHERE slug = $1',
      [slug],
    );
    expect(remaining).toHaveLength(0);
  });
});
