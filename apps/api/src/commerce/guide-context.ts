export const contextSql = `WITH allowed AS (
 SELECT m.organization_id AS org,o.name AS workspace,m.role FROM organization_memberships m
 JOIN organizations o ON o.id=m.organization_id AND o.is_active
 JOIN organization_modules a ON a.organization_id=o.id AND a.key='developer' AND a.enabled
 WHERE m.user_id=$1 AND (m.role IN ('owner','admin') OR m.permissions ?| ARRAY['developer:read','developer:write'])
), contexts AS (
 SELECT a.org,a.workspace,p.id,'developer' AS purpose,p.name AS title,p.technologies::text AS tags
 FROM allowed a JOIN developer_profiles d ON d.organization_id=a.org AND d.user_id=$1 JOIN developer_projects p ON p.profile_id=d.id
 UNION ALL SELECT a.org,a.workspace,r.id,'learning',r.goal,r.goal FROM allowed a JOIN developer_profiles d ON d.organization_id=a.org AND d.user_id=$1 JOIN developer_roadmaps r ON r.profile_id=d.id
 UNION ALL SELECT a.org,a.workspace,v.id,'interview',v.title,v.skills::text FROM allowed a JOIN developer_vacancies v ON v.organization_id=a.org AND v.state='published' AND (v.closes_on IS NULL OR v.closes_on>=current_date)
 UNION ALL SELECT a.org,a.workspace,v.id,'recruitment',v.title,v.skills::text FROM allowed a JOIN developer_vacancies v ON v.organization_id=a.org AND a.role IN ('owner','admin') AND v.state<>'archived'
)`;
export function contextSkills(tags: string) {
  const tokens = new Set(tags.toLowerCase().match(/[a-z]+/g));
  return [
    'typescript',
    'javascript',
    'sql',
    'python',
    'git',
    'react',
    'testing',
    'java',
    'css',
    'html',
    'docker',
    'postgresql',
  ]
    .filter((s) => tokens.has(s))
    .join(' ');
}
