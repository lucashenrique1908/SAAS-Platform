import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { privateDemoDirectory } from '../local-demo/private-directory.js';

@Injectable()
export class TransactionalEmailService {
  private readonly logger = new Logger(TransactionalEmailService.name);

  constructor(private readonly config: ConfigService) {}

  async sendVerificationEmail(email: string, token: string): Promise<void> {
    const url = new URL('/verify-email', this.frontendBaseUrl());
    url.hash = new URLSearchParams({ token }).toString();
    await this.send(
      email,
      'Verify your SaaS Platform email',
      `<p>Confirm your email address to activate your account.</p><p><a href="${url.toString()}">Verify email</a></p>`,
      `Verify your email address: ${url.toString()}`,
    );
  }

  async sendPasswordResetEmail(email: string, token: string): Promise<void> {
    const url = new URL('/reset-password', this.frontendBaseUrl());
    url.hash = new URLSearchParams({ token }).toString();
    await this.send(
      email,
      'Reset your SaaS Platform password',
      `<p>A password reset was requested for your account.</p><p><a href="${url.toString()}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
      `Reset your password: ${url.toString()}`,
    );
  }

  async sendOrganizationInvitationEmail(
    email: string,
    token: string,
    organizationName: string,
  ): Promise<void> {
    const url = new URL('/invite/accept', this.frontendBaseUrl());
    url.hash = new URLSearchParams({ token }).toString();
    const safeName = organizationName.replace(
      /[&<>"']/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[character]!,
    );
    await this.send(
      email,
      `Invitation to join ${organizationName}`,
      `<p>You have been invited to join ${safeName}.</p><p><a href="${url.toString()}">Accept invitation</a></p><p>This link expires in three days.</p>`,
      `You have been invited to join ${organizationName}. Accept your invitation: ${url.toString()}`,
    );
  }

  private frontendBaseUrl(): string {
    return this.config
      .getOrThrow<string>('FRONTEND_BASE_URL')
      .replace(/\/+$/, '');
  }

  private async send(
    to: string,
    subject: string,
    html: string,
    text: string,
  ): Promise<void> {
    if (
      process.env.NODE_ENV === 'development' &&
      this.config.get<string>('POSTGRES_HOST') === '127.0.0.1' &&
      this.config.get<number>('POSTGRES_PORT') === 5434 &&
      this.config.get<string>('POSTGRES_DB') === 'saas_demo' &&
      this.config.get<string>('POSTGRES_USER') === 'saas_demo'
    ) {
      if (!/^[\w.+-]+@(?:launch-demo\.)?example\.test$/i.test(to))
        throw new ServiceUnavailableException(
          'The local demo accepts fictitious email addresses only.',
        );
      try {
        const directory = await privateDemoDirectory();
        const key = createHash('sha256')
          .update(to + '\n' + subject)
          .digest('hex')
          .slice(0, 20);
        await writeFile(
          join(directory, 'mail-' + key + '.json'),
          JSON.stringify(
            { to, subject, text, receivedAt: new Date().toISOString() },
            null,
            2,
          ),
          { mode: 0o600 },
        );
        return;
      } catch {
        throw new ServiceUnavailableException(
          'The local demo mailbox is unavailable.',
        );
      }
    }
    const apiKey = this.config.get<string>('RESEND_API_KEY');
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Transactional email delivery is not configured.',
      );
    }

    try {
      const resend = new Resend(apiKey);
      const { error } = await resend.emails.send({
        from: this.config.getOrThrow<string>('EMAIL_FROM'),
        to,
        subject,
        html,
        text,
      });
      if (error) {
        throw new ServiceUnavailableException(
          'Transactional email delivery is temporarily unavailable.',
        );
      }
    } catch {
      this.logger.warn('Transactional email provider request failed.');
      throw new ServiceUnavailableException(
        'Transactional email delivery is temporarily unavailable.',
      );
    }
  }
}
