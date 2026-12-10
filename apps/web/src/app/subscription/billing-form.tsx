"use client";

import { useActionState } from "react";
import { goToBilling } from "./actions";

export function BillingForm({ account }: { account: boolean }) {
  const [message, action, pending] = useActionState(goToBilling, "");
  return (
    <form action={action} className="space-y-3 rounded border p-4">
      <p>As operações de cobrança utilizam o ambiente de testes Stripe.</p>
      <fieldset disabled={pending} className="flex flex-wrap gap-3">
        <button
          className="rounded border px-3 py-2"
          name="operation"
          value="month"
        >
          Escolher Premium mensal
        </button>
        <button
          className="rounded border px-3 py-2"
          name="operation"
          value="year"
        >
          Escolher Premium anual
        </button>
        {account && (
          <button
            className="rounded border px-3 py-2"
            name="operation"
            value="portal"
          >
            Abrir portal de cobrança
          </button>
        )}
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
