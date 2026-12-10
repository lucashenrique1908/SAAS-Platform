import type { EntityManager } from 'typeorm';
import { accountPlan, workspacePlan } from '../../commerce/entitlements.js';

export async function seedDeveloperDemo(
  manager: EntityManager,
  organizationId: string,
  userId: string,
) {
  const account = await accountPlan(manager, userId);
  const workspace = await workspacePlan(manager, organizationId);
  await manager.query(
    `INSERT INTO developer_profiles(organization_id,user_id,display_name,title,biography,is_public)
      VALUES($1,$2,'Developer Demo','Full-stack developer','Synthetic portfolio for launch validation.',false)
      ON CONFLICT(organization_id,user_id) DO NOTHING`,
    [organizationId, userId],
  );
  const [profile] = await manager.query<{ id: string }[]>(
    'SELECT id FROM developer_profiles WHERE organization_id=$1 AND user_id=$2',
    [organizationId, userId],
  );
  await manager.query(
    `INSERT INTO developer_skills(profile_id,kind,name,proficiency) VALUES($1,'technical','TypeScript','intermediate')
      ON CONFLICT(profile_id,kind,name) DO NOTHING`,
    [profile.id],
  );
  await manager.query(
    `INSERT INTO developer_experiences(id,profile_id,job_title,company,start_date,is_current)
      VALUES(md5(($1::uuid)::text||':demo-experience')::uuid,$1,'Full-stack developer','Studio Demo','2024-01-01',true)
      ON CONFLICT(id) DO NOTHING`,
    [profile.id],
  );
  await manager.query(
    `INSERT INTO developer_education(id,profile_id,institution,course)
      VALUES(md5(($1::uuid)::text||':demo-education')::uuid,$1,'Academy Demo','Software Engineering')
      ON CONFLICT(id) DO NOTHING`,
    [profile.id],
  );
  await manager.query(
    `INSERT INTO developer_projects(id,profile_id,name,description,technologies,is_featured)
      SELECT md5(($1::uuid)::text||':demo-portfolio')::uuid,$1,'Demo portfolio','Synthetic project for the Developer portfolio.','["TypeScript","PostgreSQL"]',true
      WHERE (SELECT count(*) FROM developer_projects WHERE profile_id=$1)<$2
      ON CONFLICT(id) DO NOTHING`,
    [profile.id, account.limits.personalProjects],
  );
  await manager.query(
    `INSERT INTO developer_applications(id,profile_id,company,title,status,modality)
      SELECT md5(($1::uuid)::text||':demo-application')::uuid,$1,'Studio Demo','Backend developer','interview','remote'
      WHERE(SELECT count(*) FROM developer_applications WHERE profile_id=$1)<$2
      ON CONFLICT(id) DO NOTHING`,
    [profile.id, account.limits.applications],
  );
  await manager.query(
    `INSERT INTO developer_roadmaps(id,profile_id,goal)
      SELECT md5(($1::uuid)::text||':demo-roadmap')::uuid,$1,'Build a PostgreSQL-backed product'
      WHERE (SELECT count(*) FROM developer_roadmaps WHERE profile_id=$1)<$2
      ON CONFLICT(id) DO NOTHING`,
    [profile.id, account.limits.roadmaps],
  );
  await manager.query(
    `INSERT INTO developer_resumes(profile_id,user_id,slot,configuration)
      SELECT $1,$2,1,'{"name":"Demo CV","template":"classic","summary":"Synthetic launch profile.","sections":["profile","skills","experience","education","projects"]}'::jsonb
      WHERE (SELECT count(*) FROM developer_resumes WHERE user_id=$2)<$3
      ON CONFLICT(user_id,slot) DO NOTHING`,
    [profile.id, userId, Math.min(3, account.limits.resumes)],
  );
  await manager.query(
    `INSERT INTO developer_clients(organization_id,id,name,company)
      SELECT $1,md5(($1::uuid)::text||':demo-client')::uuid,'Studio Demo','Studio Demo'
      WHERE (SELECT count(*) FROM developer_clients WHERE organization_id=$1)<$2
      ON CONFLICT(organization_id,id) DO NOTHING`,
    [organizationId, workspace.limits.freelanceClients],
  );
  await manager.query(
    `INSERT INTO developer_work_projects(organization_id,id,client_id,name,status,progress,budget_cents)
      SELECT $1,md5(($1::uuid)::text||':demo-work')::uuid,c.id,'Launch demo project','active',25,24000
      FROM developer_clients c WHERE c.organization_id=$1 AND c.id=md5(($1::uuid)::text||':demo-client')::uuid
        AND (SELECT count(*) FROM developer_work_projects p WHERE p.organization_id=$1 AND p.status IN ('planned','active','review','suspended'))<$2
      ON CONFLICT(organization_id,id) DO NOTHING`,
    [organizationId, workspace.limits.freelanceProjects],
  );
  await manager.query(
    `INSERT INTO developer_work_tasks(organization_id,project_id,id,title,status,priority,position)
      SELECT $1,p.id,md5(($1::uuid)::text||':demo-task')::uuid,'Review pricing page','active','normal',0
      FROM developer_work_projects p WHERE p.organization_id=$1 AND p.id=md5(($1::uuid)::text||':demo-work')::uuid
      ON CONFLICT(organization_id,project_id,id) DO NOTHING`,
    [organizationId],
  );
  await seedDemoFinance(manager, organizationId, userId, 'developer', 24000);
  await manager.query(
    `INSERT INTO developer_work_finance(organization_id,project_id,entry_id,linked_by)
      SELECT p.organization_id,p.id,f.id,$2
      FROM developer_work_projects p JOIN finance_entries f ON f.organization_id=p.organization_id
      WHERE p.organization_id=$1 AND p.id=md5(($1::uuid)::text||':demo-work')::uuid
        AND f.request_key=md5(($1::uuid)::text||':demo-finance')::uuid
      ON CONFLICT(organization_id,entry_id) DO NOTHING`,
    [organizationId, userId],
  );
}

export async function seedBarberDemo(
  manager: EntityManager,
  organizationId: string,
  userId: string,
) {
  const { limits } = await workspacePlan(manager, organizationId);
  await manager.query(
    `INSERT INTO barber_professionals(id,organization_id,created_by_user_id,display_name)
      SELECT md5(($1::uuid)::text||':demo-barber')::uuid,$1,$2,'Barber Demo'
      WHERE (SELECT count(*) FROM barber_professionals WHERE organization_id=$1)<$3
      ON CONFLICT(id) DO NOTHING`,
    [organizationId, userId, limits.professionals],
  );
  await manager.query(
    `INSERT INTO barber_services(id,organization_id,created_by_user_id,name,price_cents,duration_minutes)
      SELECT md5(($1::uuid)::text||':demo-service')::uuid,$1,$2,'Demo haircut',1800,30
      WHERE (SELECT count(*) FROM barber_services WHERE organization_id=$1)<$3
      ON CONFLICT(id) DO NOTHING`,
    [organizationId, userId, limits.services],
  );
  await manager.query(
    `INSERT INTO barber_professional_services(organization_id,professional_id,service_id)
      SELECT $1,p.id,s.id FROM barber_professionals p JOIN barber_services s ON s.organization_id=p.organization_id
      WHERE p.organization_id=$1 AND p.id=md5(($1::uuid)::text||':demo-barber')::uuid AND s.id=md5(($1::uuid)::text||':demo-service')::uuid
      ON CONFLICT(organization_id,professional_id,service_id) DO NOTHING`,
    [organizationId],
  );
  await manager.query(
    `INSERT INTO barber_clients(id,organization_id,created_by_user_id,full_name,phone)
      SELECT md5(($1::uuid)::text||':demo-client')::uuid,$1,$2,'Client Demo','+351910000019'
      WHERE (SELECT count(*) FROM barber_clients WHERE organization_id=$1)<$3
      ON CONFLICT(id) DO NOTHING`,
    [organizationId, userId, limits.customers],
  );
  await manager.query(
    `INSERT INTO barber_working_hours(id,organization_id,professional_id,weekday,start_time,end_time)
      SELECT md5(($1::uuid)::text||':demo-hours:'||d)::uuid,$1,p.id,d,'09:00','17:00'
      FROM barber_professionals p CROSS JOIN generate_series(1,5) d
      WHERE p.organization_id=$1 AND p.id=md5(($1::uuid)::text||':demo-barber')::uuid
        AND NOT EXISTS(SELECT 1 FROM barber_working_hours h WHERE h.organization_id=$1 AND h.professional_id=p.id AND h.weekday=d)
      ON CONFLICT(id) DO NOTHING`,
    [organizationId],
  );
  for (const [index, status, days] of [
    [0, 'COMPLETED', -3],
    [1, 'CONFIRMED', 2],
    [2, 'CANCELLED', -2],
  ] as const) {
    await manager.query(
      `INSERT INTO barber_appointments(id,organization_id,created_by_user_id,professional_id,client_id,service_id,
        starts_at,ends_at,status,notes,service_name_snapshot,price_cents_snapshot,duration_minutes_snapshot,
        professional_name_snapshot,client_name_snapshot,client_phone_snapshot,client_email_snapshot)
      SELECT md5(($1::uuid)::text||':demo-appointment:'||$4::int)::uuid,$1,$2,p.id,c.id,s.id,
        slot.starts,slot.starts+make_interval(mins=>s.duration_minutes),$5,'Synthetic demo appointment',s.name,s.price_cents,s.duration_minutes,
        p.display_name,c.full_name,c.phone,c.email
      FROM barber_professionals p JOIN barber_clients c ON c.organization_id=p.organization_id
      JOIN barber_services s ON s.organization_id=p.organization_id
      CROSS JOIN LATERAL (SELECT (current_date+($3::int)+time '11:00') AT TIME ZONE 'Europe/Lisbon' AS starts) slot
      WHERE p.organization_id=$1 AND p.id=md5(($1::uuid)::text||':demo-barber')::uuid
        AND c.id=md5(($1::uuid)::text||':demo-client')::uuid AND s.id=md5(($1::uuid)::text||':demo-service')::uuid
        AND (SELECT count(*) FROM barber_appointments a WHERE a.organization_id=$1
            AND a.created_at>=date_trunc('month',statement_timestamp(),'Europe/Lisbon'))<$6
        AND NOT EXISTS(SELECT 1 FROM barber_appointments a WHERE a.organization_id=$1 AND a.professional_id=p.id
             AND a.status IN ('PENDING','CONFIRMED','COMPLETED') AND a.starts_at<slot.starts+make_interval(mins=>s.duration_minutes)
             AND a.ends_at>slot.starts)
      ON CONFLICT(id) DO NOTHING`,
      [organizationId, userId, days, index, status, limits.monthlyBookings],
    );
  }
  await manager.query(
    `INSERT INTO barber_payment_methods(organization_id,code,name)
      VALUES($1,'sprint14-demo','Demo payment')
      ON CONFLICT DO NOTHING`,
    [organizationId],
  );
  await manager.query(
    `INSERT INTO barber_payment_movements(organization_id,appointment_id,client_id,professional_id,
        amount_cents,due_cents,currency,method_id,method_name,kind,effective_at,actor_id,idempotency_key,request_hash)
      SELECT a.organization_id,a.id,a.client_id,a.professional_id,a.price_cents_snapshot,a.price_cents_snapshot,
        'EUR',m.id,m.name,'PAYMENT',a.ends_at,$2,
        md5(($1::uuid)::text||':demo-barber-payment')::uuid,
        md5(($1::uuid)::text||':demo-barber-payment')||md5(($1::uuid)::text||':demo-barber-payment')
      FROM barber_appointments a JOIN barber_payment_methods m ON m.organization_id=a.organization_id
      WHERE a.organization_id=$1 AND a.id=md5(($1::uuid)::text||':demo-appointment:0')::uuid
        AND a.status='COMPLETED' AND a.price_cents_snapshot>0 AND m.code='sprint14-demo'
        AND NOT EXISTS (SELECT 1 FROM barber_payment_movements p WHERE p.organization_id=a.organization_id
                        AND p.appointment_id=a.id)
      ON CONFLICT(organization_id,idempotency_key) DO NOTHING`,
    [organizationId, userId],
  );
}

async function seedDemoFinance(
  manager: EntityManager,
  organizationId: string,
  userId: string,
  module: 'developer' | 'barber',
  amountCents: number,
) {
  await manager.query(
    `INSERT INTO finance_entries(organization_id,module_key,kind,status,amount_cents,currency,
        category_name,method_name,notes,effective_at,actor_id,request_key,request_hash)
      VALUES($1,$2,'INCOME','SETTLED',$3,'EUR','Demo income','Demo payment','Synthetic receipt only',
        statement_timestamp(),$4,md5(($1::uuid)::text||':demo-finance')::uuid,
        md5(($1::uuid)::text||':demo-finance')||md5(($1::uuid)::text||':demo-finance'))
      ON CONFLICT(organization_id,request_key) DO NOTHING`,
    [organizationId, module, amountCents, userId],
  );
}
