"use client";

import Link from "next/link";
import type { CommercialRestriction } from "@/lib/auth-api";

const commercialLabels: Record<string, string> = {
  workspaces: "workspaces próprios",
  members: "membros",
  resumes: "currículos",
  personalProjects: "projetos pessoais",
  applications: "candidaturas",
  roadmaps: "roadmaps",
  freelanceClients: "clientes freelance",
  freelanceProjects: "projetos freelance ativos",
  professionals: "profissionais",
  services: "serviços",
  customers: "clientes Barber",
  monthlyBookings: "reservas mensais",
  projectCredentials: "credenciais por projeto",
  reporting: "relatórios",
  "public-booking": "reservas públicas",
  "barber-notifications": "notificações Barber",
  "advanced-customization": "personalização avançada",
  "advanced-teams": "equipas avançadas",
  "client-portal": "portal do cliente",
};

export function CommercialNotice({
  detail,
  dismiss,
}: {
  detail: CommercialRestriction;
  dismiss: () => void;
}) {
  const resource = detail.resource
    ? (commercialLabels[detail.resource] ?? detail.resource)
    : "recurso";
  const feature = detail.feature
    ? (commercialLabels[detail.feature] ?? detail.feature)
    : "não identificado";
  const context = new URLSearchParams();
  if (detail.resource) context.set("resource", detail.resource);
  if (detail.feature) context.set("feature", detail.feature);
  if (detail.plan) context.set("plan", detail.plan);

  return (
    <aside role="status" className="mb-4 space-y-2 rounded border p-3">
      {detail.code === "PLAN_LIMIT_REACHED" ? (
        <>
          <p>
            Limite do plano atingido para {resource}. Utilização atual:{" "}
            {detail.usage ?? "—"}; limite disponível: {detail.limit ?? "—"}.
          </p>
          <p>
            Motivo do bloqueio:{" "}
            {detail.message ?? "O plano impede novas criações neste recurso."}
          </p>
        </>
      ) : (
        <>
          <p>Benefício necessário: {feature}.</p>
          <p>
            Motivo do bloqueio:{" "}
            {detail.message ??
              "O plano atual não inclui o benefício necessário."}
          </p>
        </>
      )}
      <Link
        prefetch={false}
        href={`/subscription${context.size ? `?${context}` : ""}`}
        className="underline"
      >
        Consultar opções de upgrade para{" "}
        {detail.code === "PLAN_LIMIT_REACHED" ? resource : feature}
      </Link>
      <button type="button" className="ml-3 underline" onClick={dismiss}>
        Fechar
      </button>
    </aside>
  );
}
