import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { serverCommerceRequest } from "@/lib/server-commerce";
import { FactorForm } from "./factor-form";

async function Factor() {
  const response = await serverCommerceRequest("/super-admin/mfa");
  if (!response || response.status === 401) redirect("/login");
  if (response.status === 403) notFound();
  if (!response.ok)
    return <p role="alert">Falha ao consultar o segundo fator.</p>;
  const status = (await response.json()) as {
    configured: boolean;
    administrator: boolean;
    enabled: boolean;
    verified: boolean;
    needsBootstrap: boolean;
  };
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <h1 className="text-3xl font-semibold">Segundo fator da conta</h1>
      {status.configured ? (
        <FactorForm {...status} />
      ) : (
        <p>A chave de cifragem do segundo fator está por configurar na API.</p>
      )}
    </main>
  );
}

export default function PlatformMfaPage() {
  return (
    <Suspense fallback={<p role="status">A consultar o segundo fator…</p>}>
      <Factor />
    </Suspense>
  );
}
