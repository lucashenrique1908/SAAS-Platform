"use client";

import { useWorkspace } from "@/components/workspace/workspace-shell";
import { FinanceDashboard } from "@/components/finance/finance-dashboard";

export default function FinancePage() {
  const workspace = useWorkspace();
  if (workspace.role === "member") {
    return (
      <section lang="pt-PT" className="space-y-2 p-4 sm:p-6">
        <h1 className="text-2xl font-semibold">Financeiro</h1>
        <p>O financeiro da organização está disponível a gestores.</p>
      </section>
    );
  }
  return (
    <FinanceDashboard
      slug={workspace.organization.slug}
      modules={workspace.modules}
    />
  );
}
