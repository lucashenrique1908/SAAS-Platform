"use client";

import { useActionState } from "react";
import {
  reprocessBillingEvent,
  savePrivatePlan,
  savePrivateReceipt,
} from "./actions";
import type { GrantAccount } from "./plan-form";

export type CommercePlan = {
  code: string;
  label: string;
  limits: Record<string, number>;
  capabilities: Record<string, boolean>;
  isPublic: boolean;
  enabled: boolean;
  description: string;
  clientId: string | null;
  projectId: string | null;
  monthlyCents: number | null;
  annualCents: number | null;
};

const benefitLabels = {
  reporting: "Relatórios",
  "public-booking": "Reservas públicas",
  "client-portal": "Portal do cliente",
  "advanced-teams": "Equipas avançadas",
  "barber-notifications": "Notificações Barber",
  "advanced-customization": "Personalização avançada",
};

function ReauthenticationFields() {
  return (
    <>
      <label>
        Motivo{" "}
        <input
          name="reason"
          maxLength={250}
          required
          className="block rounded border p-2"
        />
      </label>
      <label>
        Senha atual{" "}
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="block rounded border p-2"
        />
      </label>
      <label>
        <input type="checkbox" required /> Confirmo a operação
      </label>
    </>
  );
}

export function PrivatePlanForm({
  plan,
  accounts,
}: {
  plan?: CommercePlan;
  accounts: GrantAccount[];
}) {
  const [message, action, pending] = useActionState(savePrivatePlan, "");
  return (
    <form action={action} className="space-y-3 rounded-xl border p-5">
      <h3 className="font-semibold">
        {plan ? "Editar " + plan.label : "Criar plano privado"}
      </h3>
      <fieldset
        disabled={pending}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <label>
          Código{" "}
          <input
            name="code"
            pattern="[a-z][a-z0-9\-]{0,39}"
            defaultValue={plan?.code}
            readOnly={Boolean(plan)}
            required
            className="block rounded border p-2"
          />
        </label>
        <label>
          Nome{" "}
          <input
            name="label"
            maxLength={100}
            defaultValue={plan?.label}
            required
            className="block rounded border p-2"
          />
        </label>
        <label>
          Descrição{" "}
          <textarea
            name="description"
            maxLength={500}
            defaultValue={plan?.description}
            className="block rounded border p-2"
          />
        </label>
        <label>
          Cliente{" "}
          <select
            name="clientId"
            defaultValue={plan?.clientId ?? ""}
            className="block max-w-full rounded border p-2"
          >
            <option value="">Qualquer conta autorizada</option>
            {plan?.clientId &&
              !accounts.some((account) => account.id === plan.clientId) && (
                <option value={plan.clientId}>Cliente atual</option>
              )}
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.email}
              </option>
            ))}
          </select>
        </label>
        <label>
          ID do projeto externo{" "}
          <input
            name="projectId"
            defaultValue={plan?.projectId ?? ""}
            className="block rounded border p-2"
          />
        </label>
        <label>
          <input
            name="enabled"
            type="checkbox"
            defaultChecked={plan?.enabled ?? true}
          />{" "}
          Plano disponível para concessão
        </label>
        <fieldset className="grid gap-1">
          <legend>Benefícios</legend>
          {Object.entries(benefitLabels).map(([key, label]) => (
            <label key={key}>
              <input
                name="benefit"
                type="checkbox"
                value={key}
                defaultChecked={plan?.capabilities[key]}
              />{" "}
              {label}
            </label>
          ))}
        </fieldset>
        <ReauthenticationFields />
        <button className="rounded border px-4 py-2">Guardar plano</button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

export function BillingOperations({
  accounts,
  plans,
}: {
  accounts: GrantAccount[];
  plans: CommercePlan[];
}) {
  const [receiptMessage, receiptAction, receiptPending] = useActionState(
    savePrivateReceipt,
    "",
  );
  const [eventMessage, eventAction, eventPending] = useActionState(
    reprocessBillingEvent,
    "",
  );
  const privateCodes = new Set(
    plans.filter((plan) => !plan.isPublic).map((plan) => plan.code),
  );
  const grants = accounts.flatMap((account) =>
    account.grants
      .filter((grant) => privateCodes.has(grant.planCode))
      .map((grant) => ({
        id: grant.id,
        label: account.email + " · " + grant.planCode,
      })),
  );
  return (
    <>
      <form action={receiptAction} className="space-y-3 rounded-xl border p-5">
        <h3 className="font-semibold">Registar recebimento de plano privado</h3>
        <fieldset
          disabled={receiptPending}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <label>
            Concessão{" "}
            <select
              name="grantId"
              required
              defaultValue=""
              className="block rounded border p-2"
            >
              <option value="">Escolher concessão</option>
              {grants.map((grant) => (
                <option key={grant.id} value={grant.id}>
                  {grant.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Referência externa{" "}
            <input
              name="reference"
              maxLength={100}
              required
              className="block rounded border p-2"
            />
          </label>
          <label>
            Valor recebido em cêntimos EUR{" "}
            <input
              name="amountCents"
              type="number"
              min={1}
              max={99999999}
              required
              className="block rounded border p-2"
            />
          </label>
          <ReauthenticationFields />
          <button className="rounded border px-4 py-2">
            Registar recebimento
          </button>
        </fieldset>
        {receiptMessage && <p role="status">{receiptMessage}</p>}
      </form>
      <form action={eventAction} className="space-y-3 rounded-xl border p-5">
        <h3 className="font-semibold">Reprocessar evento Stripe Test Mode</h3>
        <fieldset
          disabled={eventPending}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <label>
            Identificador do evento{" "}
            <input
              name="eventId"
              maxLength={94}
              required
              className="block rounded border p-2"
            />
          </label>
          <ReauthenticationFields />
          <button className="rounded border px-4 py-2">Reprocessar</button>
        </fieldset>
        {eventMessage && <p role="status">{eventMessage}</p>}
      </form>
    </>
  );
}

export type BillingRow = {
  id: string;
  origin: string;
  kind: string;
  status: string;
  billedCents: number;
  paidCents: number;
  outstandingCents: number;
  occurredAt: string;
};

export function DownloadBilling({ rows }: { rows: BillingRow[] }) {
  function download() {
    const escape = (value: string | number) => {
      const text = String(value);
      return (
        '"' +
        (/^[\s=+@-]/.test(text) ? "'" : "") +
        text.replaceAll('"', '""') +
        '"'
      );
    };
    const columns = [
      "id",
      "origin",
      "kind",
      "status",
      "billedCents",
      "paidCents",
      "outstandingCents",
      "occurredAt",
    ] as const;
    const csv = [
      columns.join(","),
      ...rows.map((row) => columns.map((key) => escape(row[key])).join(",")),
    ].join("\r\n");
    const resource = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = resource;
    link.download = "financeiro-saas.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(resource), 1000);
  }
  return (
    <button
      type="button"
      className="rounded border px-4 py-2"
      onClick={download}
      disabled={!rows.length}
    >
      Exportar linhas em CSV
    </button>
  );
}
