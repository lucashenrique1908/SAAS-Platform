export function connectionOptions(environment: string | undefined) {
  const managed = ['production', 'staging'].includes(
    environment?.toLowerCase() ?? '',
  );
  return {
    ...(managed ? { ssl: { rejectUnauthorized: true } } : {}),
    poolSize: 5,
    connectTimeoutMS: environment === 'test' ? 20_000 : 10_000,
    // Keep established test connections across slow fixture setup. Nest closes
    // the pool at suite teardown. Production still releases idle connections.
    extra: { idleTimeoutMillis: environment === 'test' ? 0 : 30000 },
  };
}
