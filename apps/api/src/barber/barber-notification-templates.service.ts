import { assertWorkspaceBenefit } from '../commerce/entitlements.js';
import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { NOTIFICATION_TYPES } from './barber-notification-settings.dto.js';

export const TEMPLATE_VARIABLES = [
  'organization',
  'customer',
  'professional',
  'service',
  'appointment',
  'agenda',
  'previousAppointment',
  'duration',
  'price',
  'status',
  'phone',
  'contactEmail',
  'address',
  'website',
  'social',
] as const;
export type TemplateValues = Partial<
  Record<(typeof TEMPLATE_VARIABLES)[number], string>
> & { organization: string };
export interface NotificationTemplate {
  subject: string;
  body: string;
}
export interface NotificationBranding {
  name?: string;
  logo?: string;
  color?: string;
  secondaryColor?: string;
  introduction?: string;
  phone?: string;
  contactEmail?: string;
  address?: string;
  website?: string;
  social?: string;
  footer?: string;
}

const LABELS: Record<string, string> = {
  ACCOUNT_CREATED: 'Bem-vindo',
  CREATED: 'Nova marcação',
  CONFIRMED: 'Marcação confirmada',
  UPDATED: 'Marcação atualizada',
  RESCHEDULED: 'Marcação reagendada',
  CANCELLED: 'Marcação cancelada',
  EXPIRED: 'Pedido de marcação expirado',
  COMPLETED: 'Marcação concluída',
  PENDING_REMINDER: 'Lembrete de marcação pendente',
  CONFIRMED_REMINDER: 'Lembrete de marcação confirmada',
  REMINDER: 'Lembrete de marcação',
  DAILY_SUMMARY: 'Resumo diário',
};

export function escapeEmailHtml(value: string) {
  return value.replace(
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
}

export function interpolate(template: string, values: TemplateValues) {
  return template.replace(
    /\{\{\s*(\w+)\s*\}\}/g,
    (_match, variable: string) => {
      if (!TEMPLATE_VARIABLES.some((candidate) => candidate === variable))
        throw new BadRequestException('Unknown template variable.');
      return values[variable as keyof TemplateValues] ?? '';
    },
  );
}

export function isNotificationType(type: string) {
  return NOTIFICATION_TYPES.some((candidate) => candidate === type);
}

function validateVariables(type: string, value: string) {
  if (value.includes(String.fromCharCode(0)))
    throw new BadRequestException('Invalid control character in template.');
  const remaining = value.replace(
    /\{\{\s*(\w+)\s*\}\}/g,
    (_match, variable: string) => {
      if (!TEMPLATE_VARIABLES.some((candidate) => candidate === variable))
        throw new BadRequestException('Unknown template variable.');
      if (
        (variable === 'agenda' && type !== 'PROFESSIONAL_DAILY_SUMMARY') ||
        (variable === 'previousAppointment' && !type.endsWith('_RESCHEDULED'))
      )
        throw new BadRequestException(
          'Variable unavailable for this notification.',
        );
      return '';
    },
  );
  if (/\{\{|\}\}/.test(remaining))
    throw new BadRequestException('Invalid template variable syntax.');
}

function defaultTemplate(type: string): NotificationTemplate {
  const subject =
    LABELS[type.replace(/^(CUSTOMER|PROFESSIONAL)_/, '')] ?? 'Notificação';
  const details = type.endsWith('DAILY_SUMMARY')
    ? '{{agenda}}'
    : type.endsWith('ACCOUNT_CREATED')
      ? 'Bem-vindo à {{organization}}.'
      : '{{service}} · {{appointment}}\nProfissional: {{professional}}';
  return {
    subject: `${subject} · {{organization}}`,
    body: `${subject}\n\n${details}`,
  };
}

@Injectable()
export class BarberNotificationTemplatesService {
  constructor(private readonly data: DataSource) {}

  async branding(org: string): Promise<NotificationBranding> {
    const rows = await this.data.query<{ content: NotificationBranding }[]>(
      'SELECT content FROM barber_notification_branding WHERE organization_id = $1',
      [org],
    );
    return rows[0]?.content ?? {};
  }

  async saveBranding(org: string, content: NotificationBranding) {
    await assertWorkspaceBenefit(this.data, org, 'advanced-customization');
    await this.data.query(
      `
      INSERT INTO barber_notification_branding (organization_id,content) VALUES ($1,$2)
      ON CONFLICT (organization_id) DO UPDATE SET content=EXCLUDED.content,updated_at=now()
    `,
      [org, JSON.stringify(content)],
    );
    return content;
  }

  async get(org: string, type: string) {
    this.checkType(type);
    const rows = await this.data.query<NotificationTemplate[]>(
      'SELECT subject,body FROM barber_notification_templates WHERE organization_id=$1 AND event_type=$2',
      [org, type],
    );
    return rows[0] ?? defaultTemplate(type);
  }

  async save(org: string, type: string, input: NotificationTemplate) {
    await assertWorkspaceBenefit(this.data, org, 'advanced-customization');
    this.checkType(type);
    if (
      /[\r\n]/.test(input.subject) ||
      input.subject.includes(String.fromCharCode(0))
    )
      throw new BadRequestException('Invalid subject.');
    validateVariables(type, input.subject);
    validateVariables(type, input.body);
    await this.data.query(
      `
      INSERT INTO barber_notification_templates (organization_id,event_type,subject,body) VALUES ($1,$2,$3,$4)
      ON CONFLICT (organization_id,event_type) DO UPDATE SET subject=EXCLUDED.subject,body=EXCLUDED.body,updated_at=now()
    `,
      [org, type, input.subject, input.body],
    );
    return input;
  }

  async reset(org: string, type: string) {
    this.checkType(type);
    await this.data.query(
      'DELETE FROM barber_notification_templates WHERE organization_id=$1 AND event_type=$2',
      [org, type],
    );
    return defaultTemplate(type);
  }

  async render(
    org: string,
    type: string,
    values: TemplateValues,
    draft?: NotificationTemplate,
  ) {
    this.checkType(type);
    if (draft) {
      validateVariables(type, draft.subject);
      validateVariables(type, draft.body);
    }
    const [template, branding] = await Promise.all([
      draft ?? this.get(org, type),
      this.branding(org),
    ]);
    const organization = branding.name || values.organization;
    const variables = { ...values, ...branding, organization };
    const subject = interpolate(template.subject, variables)
      .replace(/[\r\n]/g, ' ')
      .replaceAll(String.fromCharCode(0), ' ')
      .slice(0, 180);
    const text = [
      branding.introduction,
      interpolate(template.body, variables),
      branding.footer,
      branding.phone,
      branding.contactEmail,
      branding.address,
      branding.website,
      branding.social,
    ]
      .filter(Boolean)
      .join('\n\n');
    const logo = branding.logo
      ? `<img width="120" alt="" src="${escapeEmailHtml(branding.logo)}">`
      : '';
    const html = `<div>${logo}<h1 style="color:${branding.color ?? '#20304a'}">${escapeEmailHtml(organization)}</h1><p style="border-top:2px solid ${branding.secondaryColor ?? '#ccd5e2'}">${escapeEmailHtml(text).replace(/\n/g, '<br>')}</p></div>`;
    return { subject, text, html, replyTo: branding.contactEmail };
  }

  private checkType(type: string) {
    if (!isNotificationType(type))
      throw new BadRequestException('Unknown notification type.');
  }
}

export const SAMPLE_VALUES: TemplateValues = {
  organization: 'Barbearia Exemplo',
  customer: 'Cliente Exemplo',
  professional: 'Profissional Exemplo',
  service: 'Corte',
  appointment: '12/12/2026, 10:00',
  agenda: '10:00 · Corte · Cliente Exemplo',
  previousAppointment: '12/12/2026, 09:00',
  duration: '30 min',
  price: '15,00 €',
  status: 'CONFIRMED',
};
