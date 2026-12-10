import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import type { OrganizationMembership } from './organization-membership.entity.js';

type Mode = 'active' | 'blocked' | 'read_only';
type Section = 'shared' | 'professional';
export const operationalModules = new Set(['barber', 'developer']);
type Definition = {
  key: string;
  label: string;
  path: string;
  section: Section;
  module?: string;
  compatibleModules?: readonly string[];
  management?: boolean;
  business?: boolean;
  configurable?: boolean;
  eligibleDeletion?: boolean;
  permission?: string;
  dependencies?: readonly string[];
};

const definitions: readonly Definition[] = [
  {
    key: 'notifications',
    label: 'Notificações',
    path: 'notifications',
    section: 'shared',
    configurable: true,
  },
  {
    key: 'schedule',
    label: 'Agenda',
    path: 'schedule',
    section: 'shared',
    management: true,
    configurable: true,
  },
  {
    key: 'contacts',
    label: 'Contactos',
    path: 'contacts',
    section: 'shared',
    permission: 'contacts:read',
    configurable: true,
    eligibleDeletion: true,
    compatibleModules: ['barber', 'developer'],
  },
  {
    key: 'finance',
    label: 'Financeiro',
    path: 'finance',
    section: 'shared',
    management: true,
    configurable: true,
  },
  {
    key: 'reporting',
    label: 'Relatórios',
    path: 'reports',
    section: 'shared',
    management: true,
    configurable: true,
    dependencies: ['finance'],
  },
  {
    key: 'public-booking',
    label: 'Reservas públicas',
    path: 'barber/public-booking',
    section: 'shared',
    module: 'barber',
    management: true,
    configurable: true,
  },
  {
    key: 'projects',
    label: 'Projetos e tarefas',
    path: 'developer/freelance',
    section: 'shared',
    module: 'developer',
    configurable: true,
  },
  {
    key: 'barber',
    label: 'Barber',
    path: 'barber',
    section: 'professional',
    module: 'barber',
  },
  {
    key: 'career',
    label: 'Carreira',
    path: 'developer',
    section: 'professional',
    module: 'developer',
  },
  {
    key: 'resumes',
    label: 'Currículos',
    path: 'developer/cv',
    section: 'professional',
    module: 'developer',
  },
  {
    key: 'applications',
    label: 'Candidaturas',
    path: 'developer/applications',
    section: 'professional',
    module: 'developer',
  },
  {
    key: 'learning',
    label: 'Estudos',
    path: 'developer/roadmap',
    section: 'professional',
    module: 'developer',
  },
  {
    key: 'recruitment',
    label: 'Recrutamento',
    path: 'developer/recruitment',
    section: 'professional',
    module: 'developer',
    management: true,
    business: true,
  },
];

export class WorkspaceCapabilityDto {
  @IsIn(['active', 'blocked', 'read_only', 'delete'])
  mode!: Mode | 'delete';

  @IsOptional()
  @IsIn(['REMOVE_CONTACT_LINKS'])
  confirmation?: 'REMOVE_CONTACT_LINKS';

  @IsBoolean()
  hidden!: boolean;

  @IsInt()
  @Min(0)
  @Max(100)
  position!: number;

  @IsIn(['shared', 'professional'])
  section!: Section;
}

type CapabilitySetting = Omit<
  WorkspaceCapabilityDto,
  'mode' | 'confirmation'
> & { key: string; mode: Mode };

@Injectable()
export class WorkspaceCapabilities {
  constructor(private readonly data: DataSource) {}

  async list(
    organizationId: string,
    workspaceKind: string,
    membership: Pick<OrganizationMembership, 'role' | 'permissions'>,
    modules: readonly { key: string; enabled: boolean }[],
  ) {
    const settings = await this.data.query<CapabilitySetting[]>(
      `SELECT key,mode,hidden,position,section FROM workspace_capabilities
      WHERE organization_id=$1`,
      [organizationId],
    );
    const manager = membership.role === 'owner' || membership.role === 'admin';
    return definitions
      .map((definition, position) => {
        const {
          key,
          label,
          path,
          module,
          compatibleModules,
          management,
          business,
          configurable,
          eligibleDeletion,
          permission,
          dependencies = [],
        } = definition;
        const setting = settings.find((item) => item.key === key);
        const available =
          !dependencies.some((dependency) =>
            settings.some(
              (item) => item.key === dependency && item.mode === 'blocked',
            ),
          ) &&
          (!compatibleModules ||
            modules.some(
              ({ key, enabled }) => enabled && compatibleModules.includes(key),
            )) &&
          (!business || workspaceKind === 'business') &&
          (!module ||
            modules.some((item) => item.key === module && item.enabled));
        const allowed =
          (!management || manager) &&
          (!permission ||
            manager ||
            membership.permissions.includes(permission)) &&
          (!module ||
            manager ||
            membership.permissions.includes(module + ':read'));
        return {
          key,
          label,
          path,
          available,
          allowed,
          configurable: Boolean(configurable),
          eligibleDeletion: Boolean(eligibleDeletion),
          dependencies,
          permissions: {
            management: Boolean(management),
            read: permission ?? (module ? module + ':read' : null),
          },
          section: setting?.section ?? definition.section,
          mode: setting?.mode ?? 'active',
          hidden: setting?.hidden ?? false,
          position: setting?.position ?? position,
        };
      })
      .filter(
        (entry) =>
          entry.allowed && (entry.available || membership.role === 'owner'),
      )
      .sort((a, b) => a.position - b.position || a.key.localeCompare(b.key));
  }

  async configure(
    organizationId: string,
    actor: string,
    key: string,
    input: WorkspaceCapabilityDto,
  ) {
    const definition = definitions.find((item) => item.key === key);
    if (!definition) throw new NotFoundException('Capability not found.');
    if (input.mode !== 'active' && !definition.configurable)
      throw new BadRequestException(
        'This capability does not support operational deactivation.',
      );
    const { hidden, position, section } = input;
    const deleting = input.mode === 'delete';
    if (
      deleting &&
      (!definition.eligibleDeletion ||
        input.confirmation !== 'REMOVE_CONTACT_LINKS')
    )
      throw new BadRequestException(
        'Explicit confirmation is required to remove eligible data.',
      );
    const mode = input.mode === 'delete' ? 'blocked' : input.mode;
    await this.data.transaction(async (manager) => {
      await manager.query(
        'SELECT id FROM organizations WHERE id=$1 FOR UPDATE',
        [organizationId],
      );
      let removedLinks = 0;
      if (deleting && key === 'contacts') {
        const [result] = await manager.query<{ count: number }[]>(
          `WITH removed AS (
            DELETE FROM workspace_contact_links WHERE organization_id=$1 RETURNING identity_id
          ) SELECT count(*)::int AS count FROM removed`,
          [organizationId],
        );
        removedLinks = result.count;
      }
      await manager.query(
        `INSERT INTO workspace_capabilities (organization_id,key,mode,hidden,position,section)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (organization_id,key) DO UPDATE SET
          mode=excluded.mode,hidden=excluded.hidden,position=excluded.position,section=excluded.section`,
        [organizationId, key, mode, hidden, position, section],
      );
      await manager.query(
        `INSERT INTO organization_activity(organization_id,actor_user_id,type,details)
        VALUES ($1,$2,'capability.configured',$3)`,
        [
          organizationId,
          actor,
          { key, mode, hidden, position, section, deleting, removedLinks },
        ],
      );
    });
    return { key, mode, hidden, position, section };
  }

  assertReadable(
    organizationId: string,
    key: string,
    manager: Pick<EntityManager, 'query'> = this.data,
    write = false,
  ) {
    return assertCapabilityAccess(manager, organizationId, key, write);
  }
}

export async function capabilityMode(
  queries: Pick<EntityManager, 'query'>,
  organizationId: string,
  key: string,
): Promise<Mode> {
  const [setting] = await queries.query<{ mode: Mode }[]>(
    'SELECT mode FROM workspace_capabilities WHERE organization_id=$1 AND key=$2',
    [organizationId, key],
  );
  return setting?.mode ?? 'active';
}

export async function assertCapabilityAccess(
  queries: Pick<EntityManager, 'query'>,
  organizationId: string,
  key: string,
  write = false,
) {
  const mode = await capabilityMode(queries, organizationId, key);
  if (mode === 'blocked' || (write && mode === 'read_only'))
    throw new ForbiddenException(
      'This operation is disabled for this workspace.',
    );
}
