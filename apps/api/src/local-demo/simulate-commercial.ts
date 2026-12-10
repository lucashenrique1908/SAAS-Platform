import { DataSource } from 'typeorm';
import { isCommercialDemo } from '../commerce/demo-billing.js';

const scenarios = {
  free: ['free', 'month', 0, null, false],
  'premium-month': ['active', 'month', 30, null, false],
  'premium-year': ['active', 'year', 365, null, false],
  paid: ['active', 'month', 30, null, false],
  refused: ['incomplete', 'month', 0, null, false],
  renewed: ['active', 'month', 30, null, false],
  'cancel-scheduled': ['active', 'month', 20, null, true],
  canceled: ['canceled', 'month', 0, null, false],
  grace: ['past_due', 'month', 0, 1, false],
  'grace-expired': ['past_due', 'month', 0, 8, false],
  downgrade: ['free', 'month', 0, null, false],
  reactivated: ['active', 'month', 30, null, false],
} as const;

async function main() {
  const scenario = process.argv[2];
  if (
    !isCommercialDemo() ||
    (!Object.hasOwn(scenarios, scenario) && scenario !== 'special')
  )
    throw new Error(
      'Use the isolated development demo and a known billing scenario.',
    );
  const data = new DataSource({
    type: 'postgres',
    host: '127.0.0.1',
    port: 5434,
    username: 'saas_demo',
    database: 'saas_demo',
    password: process.env.POSTGRES_PASSWORD,
    connectTimeoutMS: 5000,
  });
  await data.initialize();
  try {
    await data.transaction(async (manager) => {
      const [db] = await manager.query<{ db: string; usr: string }[]>(
        'SELECT current_database() db,current_user usr',
      );
      if (db?.db !== 'saas_demo' || db.usr !== 'saas_demo')
        throw new Error('Unexpected database identity.');
      if (scenario === 'special') {
        const [grant] = await manager.query<
          unknown[]
        >(`SELECT g.id FROM commercial_grants g JOIN users u ON u.id=g.user_id
          JOIN commercial_plans p ON p.code=g.plan_code AND NOT p.is_public AND p.enabled
          WHERE u.email='english-teacher@launch-demo.example.test' AND g.revoked_at IS NULL
            AND g.starts_at<=statement_timestamp() AND (g.ends_at IS NULL OR g.ends_at>statement_timestamp())`);
        if (!grant)
          throw new Error('Run the demo seed to enable the private plan.');
        console.log(
          'Private demo plan: english-teacher@launch-demo.example.test',
        );
        return;
      }
      const [status, period, days, graceDays, canceled] =
        scenarios[scenario as keyof typeof scenarios];
      const [saved] = await manager.query<unknown[]>(
        `INSERT INTO commercial_demo_billing(user_id,scenario,status,period,renews_until,grace_since,cancel_scheduled)
        SELECT id,$1,$2,$3,statement_timestamp()+make_interval(days=>$4),
          statement_timestamp()-make_interval(days=>$5),$6 FROM users WHERE email='developer-free@launch-demo.example.test'
        ON CONFLICT(user_id) DO UPDATE SET scenario=excluded.scenario,status=excluded.status,period=excluded.period,
          renews_until=excluded.renews_until,grace_since=excluded.grace_since,cancel_scheduled=excluded.cancel_scheduled RETURNING user_id`,
        [scenario, status, period, days, graceDays, canceled],
      );
      if (!saved) throw new Error('Run the demo seed first.');
      console.log(
        'Demo billing scenario: ' +
          scenario +
          ' for developer-free@launch-demo.example.test',
      );
    });
  } finally {
    await data.destroy();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Demo billing failed.',
  );
  process.exitCode = 1;
});
