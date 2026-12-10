import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

export async function serverCommerceRequest(
  path: string,
  method = "GET",
  data?: object,
) {
  await connection();
  const session = (await cookies()).get("saas_session");
  if (!session) return null;
  const headers = new Headers({ cookie: "saas_session=" + session.value });
  if (method !== "GET") {
    headers.set(
      "origin",
      process.env.FRONTEND_BASE_URL ?? "http://localhost:3000",
    );
    headers.set("x-csrf-protection", "1");
    headers.set("content-type", "application/json");
  }
  const target = new URL(
    path,
    process.env.API_BASE_URL ?? "http://localhost:3001",
  );
  const attempts = method === "GET" ? 2 : 1;
  const startedAt = Date.now();
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fetch(target, {
        method,
        headers,
        body: data ? JSON.stringify(data) : undefined,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      });
    } catch (error: unknown) {
      unstable_rethrow(error);
      const kind = error instanceof Error ? error.name : "UnknownError";
      if (kind === "TimeoutError" && attempt < attempts) continue;
      console.error("Commerce API request failed", {
        path: target.pathname,
        origin: target.origin,
        error: kind,
        elapsedMs: Date.now() - startedAt,
      });
      return new Response(null, {
        status: kind === "TimeoutError" ? 504 : 503,
      });
    }
  }
  return new Response(null, { status: 504 });
}
