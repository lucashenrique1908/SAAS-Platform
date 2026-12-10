"use client";

import { useActionState } from "react";
import {
  changeAccountState,
  changeGrant,
  changePlanLimit,
  changePlanPrice,
} from "./actions";

export function AccountStateForm({
  accounts,
}: {
  accounts: { id: string; email: string; active: boolean }[];
}) {
  const [message, action, pending] = useActionState(changeAccountState, "");
  return (
    <form action={action} className="space-y-3 rounded-xl border p-5">
      <h2 className="font-semibold">Estado de contas</h2>
      <fieldset
        disabled={pending}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <label className="grid gap-1">
          Conta
          <select
            name="account"
            className="rounded border bg-background p-2"
            required
          >
            <option value="">Escolher conta</option>
            {accounts.map(({ id, email, active }) => (
              <option key={id} value={id}>
                {email} · {active ? "ativa" : "suspensa"}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Novo estado
          <select name="state" className="rounded border bg-background p-2">
            <option value="suspended">Suspender e revogar sessões</option>
            <option value="active">Reativar</option>
          </select>
        </label>
        <label className="grid gap-1">
          Motivo
          <input
            name="reason"
            maxLength={250}
            required
            className="rounded border p-2"
          />
        </label>
        <label className="grid gap-1">
          Senha atual
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="rounded border p-2"
          />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" required /> Confirmo a alteração
        </label>
        <button
          type="submit"
          className="rounded bg-primary px-4 py-2 text-primary-foreground"
        >
          Guardar estado
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

export function PlanLimitForm({
  plan,
}: {
  plan: { code: string; label: string; limits: Record<string, number> };
}) {
  const [message, action, pending] = useActionState(changePlanLimit, "");
  return (
    <form action={action} className="space-y-3 rounded-xl border p-5">
      <h2 className="font-semibold">{plan.label}</h2>
      <input type="hidden" name="plan" value={plan.code} />
      <fieldset
        disabled={pending}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <label className="grid gap-1">
          Limite
          <select name="limit" className="rounded border bg-background p-2">
            {Object.entries(plan.limits).map(([key, value]) => (
              <option key={key} value={key}>
                {key} ({value})
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Novo valor
          <input
            name="value"
            type="number"
            min={0}
            required
            className="rounded border p-2"
          />
        </label>
        <label className="grid gap-1">
          Motivo
          <input
            name="reason"
            maxLength={250}
            required
            className="rounded border p-2"
          />
        </label>
        <label className="grid gap-1">
          Senha atual
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="rounded border p-2"
          />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" required /> Confirmo a alteração para os
          utilizadores deste plano
        </label>
        <button
          type="submit"
          className="rounded bg-primary px-4 py-2 text-primary-foreground"
        >
          Guardar limite
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

export type GrantAccount = {
  id: string;
  email: string;
  active: boolean;
  grants: { id: string; planCode: string; endsAt: string | null }[];
};

export function GrantForm({
  accounts,
  plans,
}: {
  accounts: GrantAccount[];
  plans: { code: string; label: string }[];
}) {
  const [message, action, pending] = useActionState(changeGrant, "");
  return (
    <form action={action} className="space-y-3 rounded-xl border p-5">
      <h2 className="font-semibold">Benefícios manuais</h2>
      <fieldset
        disabled={pending}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <label>
          Conta
          <select
            name="account"
            required
            className="block w-full rounded border p-2"
            defaultValue=""
          >
            <option value="">Escolher conta</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.email}
              </option>
            ))}
          </select>
        </label>
        <label>
          Benefício para revogar
          <select
            name="grant"
            className="block w-full rounded border p-2"
            defaultValue=""
          >
            <option value="">Conceder novo benefício</option>
            {accounts.flatMap((account) =>
              account.grants.map((grant) => (
                <option key={grant.id} value={grant.id}>
                  {account.email} · {grant.planCode} ·{" "}
                  {grant.endsAt?.slice(0, 10) ?? "permanente"}
                </option>
              )),
            )}
          </select>
        </label>
        <label>
          Plano a conceder
          <select name="plan" className="block w-full rounded border p-2">
            {plans.map((plan) => (
              <option key={plan.code} value={plan.code}>
                {plan.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input name="permanent" type="checkbox" /> Acesso permanente
        </label>
        <label>
          Duração em dias
          <input
            name="days"
            type="number"
            min={1}
            max={730}
            defaultValue={30}
            className="block w-full rounded border p-2"
          />
        </label>
        <label>
          Motivo{" "}
          <input
            name="reason"
            maxLength={250}
            required
            className="block w-full rounded border p-2"
          />
        </label>
        <label>
          Senha atual{" "}
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="block w-full rounded border p-2"
          />
        </label>
        <label>
          <input type="checkbox" required /> Confirmo a alteração
        </label>
        <button type="submit" className="rounded border px-4 py-2">
          Guardar benefício
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

export function PlanPriceForm({
  plan,
}: {
  plan: {
    code: string;
    label: string;
    monthlyCents: number | null;
    annualCents: number | null;
  };
}) {
  const [message, action, pending] = useActionState(changePlanPrice, "");
  return (
    <form action={action} className="space-y-3 rounded-xl border p-5">
      <h2 className="font-semibold">Preços de {plan.label}</h2>
      <p>
        Mensal: {plan.monthlyCents ?? "—"} · Anual: {plan.annualCents ?? "—"}{" "}
        (cêntimos EUR)
      </p>
      <a
        className="underline"
        href={"/super-admin?pricePlan=" + encodeURIComponent(plan.code)}
      >
        Consultar histórico
      </a>
      <input type="hidden" name="plan" value={plan.code} />
      <fieldset
        disabled={pending}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <label>
          Período{" "}
          <select name="period" className="block rounded border p-2">
            <option value="month">Mensal</option>
            <option value="year">Anual</option>
          </select>
        </label>
        <label>
          Preço em cêntimos EUR{" "}
          <input
            type="number"
            name="amountCents"
            min={plan.code === "premium" ? 50 : 0}
            max={99999999}
            required
            className="block rounded border p-2"
          />
        </label>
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
          <input type="checkbox" required /> Confirmo a alteração
        </label>
        <button className="rounded border px-4 py-2">Guardar preço</button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
