const endpoints = {
  Stripe: ['https://api.stripe.com/v1/balance', 'STRIPE_CONNECT_TEST_KEY'],
  Twilio: [
    'https://api.twilio.com/2010-04-01/Accounts.json',
    'TWILIO_ACCOUNT_SID',
    'TWILIO_AUTH_TOKEN',
  ],
  Resend: ['https://api.resend.com/domains', 'RESEND_API_KEY'],
  OpenAI: ['https://api.openai.com/v1/models', 'OPENAI_API_KEY'],
  GitHub: [
    'https://api.github.com/zen',
    'GITHUB_CLIENT_ID',
    'GITHUB_CLIENT_SECRET',
  ],
  GitLab: [
    'https://gitlab.com/-/health',
    'GITLAB_CLIENT_ID',
    'GITLAB_CLIENT_SECRET',
  ],
} as const;
export async function checkProvider(provider: keyof typeof endpoints) {
  const [url, ...keys] = endpoints[provider];
  if (keys.some((k) => !process.env[k]?.trim()))
    return { provider, state: 'unconfigured', checked: null };
  const checked = new Date().toISOString();
  let state = 'unknown';
  try {
    if (process.env.NODE_ENV !== 'test') {
      const response = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(3500),
        cache: 'no-store',
      });
      await response.body?.cancel();
      if (response.status >= 500) state = 'unavailable';
      else if (
        provider === 'GitLab' || provider === 'GitHub'
          ? response.status === 200
          : response.status === 401
      )
        state = 'operational';
    }
  } catch {
    state = 'unknown';
  }
  return { provider, state, checked };
}
let last = 0;
let pending: Promise<Awaited<ReturnType<typeof checkProvider>>[]> | undefined;
export function availability() {
  if (!pending || Date.now() - last > 60000) {
    last = Date.now();
    pending = Promise.all(
      (Object.keys(endpoints) as (keyof typeof endpoints)[]).map(checkProvider),
    );
  }
  return pending;
}
