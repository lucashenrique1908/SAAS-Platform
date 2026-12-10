import {
  seedBarberDemo,
  seedDeveloperDemo,
} from './launch-demo-professional.js';
import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as argon2 from 'argon2';
import { privateDemoDirectory } from '../../local-demo/private-directory.js';

const identities = [
  'super-admin',
  'developer-free',
  'developer-premium',
  'developer-team-free',
  'developer-team-premium',
  'developer-admin',
  'developer-member',
  'barber-free',
  'barber-free-member',
  'barber-premium',
  'barber-admin',
  'barber-member',
  'customer',
  'english-teacher',
  'suspended',
  'unverified',
] as const;
type Identity = (typeof identities)[number];
type Secrets = Record<Identity, string>;
const email = (identity: Identity) => identity + '@launch-demo.example.test';

async function main() {
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.POSTGRES_HOST !== '127.0.0.1' ||
    process.env.POSTGRES_PORT !== '5434' ||
    process.env.POSTGRES_DB !== 'saas_demo' ||
    process.env.POSTGRES_USER !== 'saas_demo' ||
    !process.env.POSTGRES_PASSWORD
  )
    throw new Error(
      'Demo requires development and the dedicated saas_demo database on 127.0.0.1:5434.',
    );

  const { default: source } = await import('../data-source.js');
  await source.initialize();
  try {
    const [target] = await source.query<{ db: string; user: string }[]>(
      'SELECT current_database() AS db,current_user AS "user"',
    );
    if (target.db !== 'saas_demo' || target.user !== 'saas_demo')
      throw new Error('Unexpected demo database identity.');
    const directory = await privateDemoDirectory();
    const credentialsFile = join(directory, 'sprint-14-demo-credentials.json');
    try {
      await writeFile(
        credentialsFile,
        JSON.stringify(
          Object.fromEntries(
            identities.map((identity) => [
              email(identity),
              randomBytes(24).toString('base64url'),
            ]),
          ),
          null,
          2,
        ) + '\n',
        { flag: 'wx', mode: 0o600 },
      );
    } catch (reason) {
      if ((reason as NodeJS.ErrnoException).code !== 'EEXIST') throw reason;
    }
    const credentials = JSON.parse(
      await readFile(credentialsFile, 'utf8'),
    ) as Record<string, unknown>;
    const secrets = Object.fromEntries(
      identities.map((identity) => {
        const secret = credentials[email(identity)];
        if (typeof secret !== 'string' || secret.length < 24)
          throw new Error('Missing local credential for ' + email(identity));
        return [identity, secret];
      }),
    ) as Secrets;
    await source.transaction(async (manager) => {
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('launch-demo-v1'))",
      );
      const users = new Map<Identity, string>();
      for (const identity of identities) {
        const [present] = await manager.query<{ id: string; hash: string }[]>(
          'SELECT id,password_hash AS hash FROM users WHERE email=$1',
          [email(identity)],
        );
        if (present && !(await argon2.verify(present.hash, secrets[identity])))
          throw new Error(
            'Existing demo account has a different credential: ' +
              email(identity),
          );
        if (present) {
          users.set(identity, present.id);
          continue;
        }
        const [record] = await manager.query<{ id: string }[]>(
          `
          INSERT INTO users(email,password_hash,email_verified_at,is_active,platform_role)
          VALUES($1,$2,CASE WHEN $3::boolean THEN NULL ELSE now() END,$4,$5) RETURNING id
        `,
          [
            email(identity),
            await argon2.hash(secrets[identity]),
            identity === 'unverified',
            identity !== 'suspended',
            identity === 'super-admin' ? 'platform_admin' : 'none',
          ],
        );
        users.set(identity, record.id);
      }
      await manager.query(
        'INSERT INTO platform_administrators(user_id) VALUES($1) ON CONFLICT DO NOTHING',
        [users.get('super-admin')],
      );
      const workspaces = [
        ['developer-free', 'personal', 'developer'],
        ['developer-premium', 'personal', 'developer'],
        ['developer-team-free', 'business', 'developer'],
        ['developer-team-premium', 'business', 'developer'],
        ['barber-free', 'business', 'barber'],
        ['barber-premium', 'business', 'barber'],
        ['english-teacher', 'business', 'developer'],
      ] as const;
      for (const [owner, kind, module] of workspaces) {
        const slug = 'launch-demo-' + owner;
        await manager.query(
          'INSERT INTO organizations(name,slug,workspace_kind) VALUES($1,$2,$3) ON CONFLICT(slug) DO NOTHING',
          [owner.replaceAll('-', ' '), slug, kind],
        );
        const [org] = await manager.query<{ id: string }[]>(
          'SELECT id FROM organizations WHERE slug=$1',
          [slug],
        );
        const collaborators: [Identity, string][] = [[owner, 'owner']];
        if (owner === 'developer-team-premium')
          collaborators.push(
            ['developer-admin', 'admin'],
            ['developer-member', 'member'],
          );
        if (owner === 'barber-free')
          collaborators.push(['barber-free-member', 'member']);
        if (owner === 'barber-premium')
          collaborators.push(
            ['barber-admin', 'admin'],
            ['barber-member', 'member'],
          );
        for (const [identity, role] of collaborators)
          await manager.query(
            `
            INSERT INTO organization_memberships(organization_id,user_id,role,permissions)
            VALUES($1,$2,$3,$4) ON CONFLICT(organization_id,user_id) DO NOTHING
          `,
            [
              org.id,
              users.get(identity),
              role,
              JSON.stringify([module + ':read', module + ':write']),
            ],
          );
        await manager.query(
          `
          INSERT INTO organization_modules(organization_id,key,enabled,updated_by_user_id)
          VALUES($1,$2,true,$3) ON CONFLICT(organization_id,key) DO NOTHING
        `,
          [org.id, module, users.get(owner)],
        );
        if (owner === 'barber-premium')
          await manager.query(
            `
            INSERT INTO barber_clients(organization_id,user_id,full_name,phone)
            SELECT $1,$2,'Cliente fictício','+351910000014' WHERE NOT EXISTS (
              SELECT 1 FROM barber_clients WHERE organization_id=$1 AND user_id=$2
            )
          `,
            [org.id, users.get('customer')],
          );
        if (owner === 'english-teacher') {
          await manager.query(
            `
            INSERT INTO external_projects(organization_id,name,kind) VALUES($1,'English Studio Demo','education')
            ON CONFLICT(organization_id,name) DO NOTHING
          `,
            [org.id],
          );
          await manager.query(
            `
            INSERT INTO external_project_events(project_id,external_id,kind,payload)
            SELECT id,'demo-student-payment','student.payment-recorded','{"reference":"student-demo-01","amountCents":2500}'
            FROM external_projects WHERE organization_id=$1 AND name='English Studio Demo'
            ON CONFLICT(project_id,external_id) DO NOTHING
          `,
            [org.id],
          );
        }
      }
      for (const owner of [
        'developer-premium',
        'developer-team-premium',
        'barber-premium',
      ] as const)
        await manager.query(
          `
          INSERT INTO commercial_grants(user_id,plan_code,reason)
          SELECT $1,'premium','Launch demo seed'
          WHERE NOT EXISTS (SELECT 1 FROM commercial_grants WHERE user_id=$1 AND reason='Launch demo seed')
        `,
          [users.get(owner)],
        );
      for (const identity of [
        'developer-free',
        'developer-premium',
        'barber-free',
        'barber-premium',
      ] as const) {
        const [organization] = await manager.query<{ id: string }[]>(
          'SELECT id FROM organizations WHERE slug=$1',
          ['launch-demo-' + identity],
        );
        const userId = users.get(identity);
        if (!organization || !userId)
          throw new Error('Demo workspace unavailable.');
        if (identity.startsWith('barber'))
          await seedBarberDemo(manager, organization.id, userId);
        else await seedDeveloperDemo(manager, organization.id, userId);
      }
      await manager.query(`
        INSERT INTO commercial_plans(code,label,is_public,limits,capabilities)
        SELECT 'english-demo','Ensino Demo',false,limits,capabilities
        FROM commercial_plans WHERE code='premium' ON CONFLICT(code) DO NOTHING
      `);
      await manager.query(
        `
        INSERT INTO commercial_grants(user_id,plan_code,reason)
        SELECT $1,'english-demo','Launch demo seed'
        WHERE NOT EXISTS (SELECT 1 FROM commercial_grants WHERE user_id=$1 AND reason='Launch demo seed')
      `,
        [users.get('english-teacher')],
      );
    });
    console.log('Demo credentials: ' + credentialsFile);
    console.log('Accounts configured: ' + identities.length);
  } finally {
    await source.destroy();
  }
}

await main();
