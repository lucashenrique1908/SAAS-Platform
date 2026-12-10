export function isCommercialDemo() {
  return (
    process.env.NODE_ENV === 'development' &&
    process.env.SAAS_COMMERCIAL_DEMO === 'true' &&
    process.env.POSTGRES_HOST === '127.0.0.1' &&
    process.env.POSTGRES_PORT === '5434' &&
    process.env.POSTGRES_DB === 'saas_demo' &&
    process.env.POSTGRES_USER === 'saas_demo'
  );
}
