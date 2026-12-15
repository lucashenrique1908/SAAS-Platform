import { serverCommerceRequest } from "@/lib/server-commerce";
export async function GET() {
  const result = await serverCommerceRequest("/commerce/privacy/export");
  if (!result?.ok) return new Response(null, { status: result?.status ?? 401 });
  return new Response(result.body, {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": 'attachment; filename="personal-data.json"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
