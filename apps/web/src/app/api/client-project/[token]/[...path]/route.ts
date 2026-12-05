type Context = { params: Promise<{ token: string; path: string[] }> };

async function forward(request: Request, context: Context) {
  const { token, path } = await context.params;
  const action = path.join("/");
  const uuid = "[a-fA-F0-9-]{36}";
  const reading = request.method === "GET";
  const valid = reading
    ? action === "activity" || new RegExp(`^documents/${uuid}$`).test(action)
    : action === "messages" ||
      new RegExp(`^deliveries/${uuid}/decision$`).test(action);
  if (!valid || !/^[\w-]{43}$/.test(token))
    return new Response(null, { status: 404 });
  const headers = new Headers();
  let body: string | undefined;
  if (!reading) {
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin)
      return new Response(null, { status: 403 });
    const stream = request.body?.getReader();
    if (!stream) return new Response(null, { status: 400 });
    const decoder = new TextDecoder();
    let bytes = 0;
    body = "";
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 16_384) {
        await stream.cancel();
        return new Response(null, { status: 413 });
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    headers.set("origin", origin);
    headers.set("x-csrf-protection", "1");
    headers.set("content-type", "application/json");
  }
  const api = process.env.API_BASE_URL ?? "http://localhost:3001";
  const upstream = await fetch(
    new URL(`/developer-client-portal/${token}/${action}`, api),
    {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    },
  ).catch(() => null);
  if (!upstream) return new Response(null, { status: 502 });
  const responseHeaders = new Headers({
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  for (const header of ["content-type", "content-disposition"]) {
    const value = upstream.headers.get(header);
    if (value) responseHeaders.set(header, value);
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export const GET = forward;
export const POST = forward;
