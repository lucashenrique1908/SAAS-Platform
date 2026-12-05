import { NextResponse } from "next/server";

const operations = {
  GET: new Set(["", "availability"]),
  POST: new Set([
    "appointments",
    "combinations",
    "recover",
    "manage",
    "cancel",
    "reschedule",
    "verification/start",
    "verification/verify",
  ]),
};
type Context = {
  params: Promise<{ slug: string; module: string; action?: string[] }>;
};

async function forward(
  request: Request,
  context: Context,
  method: keyof typeof operations,
) {
  const { slug, module, action = [] } = await context.params;
  const operation = action.join("/");
  const url = new URL(request.url);
  if (
    !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug) ||
    !/^[a-z][a-z0-9-]{0,31}$/.test(module) ||
    !operations[method].has(operation)
  )
    return NextResponse.json(
      { message: "Agendamento indisponível." },
      { status: 404 },
    );
  const headers = new Headers();
  let body: string | undefined;
  if (method === "POST") {
    const origin = request.headers.get("origin");
    if (origin !== url.origin)
      return NextResponse.json(
        { message: "Origem não autorizada." },
        { status: 403 },
      );
    if (
      !/^application\/json(?:;|$)/i.test(
        request.headers.get("content-type") ?? "",
      )
    )
      return NextResponse.json(
        { message: "Formato não suportado." },
        { status: 415 },
      );
    const reader = request.body?.getReader();
    if (!reader)
      return NextResponse.json({ message: "Pedido vazio." }, { status: 400 });
    const decoder = new TextDecoder();
    let size = 0;
    body = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        return NextResponse.json(
          { message: "Pedido demasiado grande." },
          { status: 413 },
        );
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    headers.set("origin", origin);
    headers.set("x-csrf-protection", "1");
    headers.set("content-type", "application/json");
  }

  const target = new URL(
    `/public-booking/${slug}/${module}${operation ? "/" + operation : ""}`,
    process.env.API_BASE_URL ?? "http://localhost:3001",
  );
  if (method === "GET") target.search = url.search;
  try {
    const response = await fetch(target, {
      method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type":
          response.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return NextResponse.json(
      { message: "Agendamento temporariamente indisponível." },
      { status: 502 },
    );
  }
}

export function GET(request: Request, context: Context) {
  return forward(request, context, "GET");
}
export function POST(request: Request, context: Context) {
  return forward(request, context, "POST");
}
