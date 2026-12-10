"use client";
import { useActionState } from "react";
import { administerArea } from "./area-actions";

export function AreaOperation({
  operation,
  id,
  related,
  active,
}: {
  operation: "company" | "integration" | "credential" | "benefit";
  id: string;
  related?: string;
  active?: boolean;
}) {
  const [message, action, pending] = useActionState(administerArea, "");
  const label =
    operation === "credential"
      ? "Revogar credencial"
      : active
        ? "Desativar"
        : "Ativar";
  return (
    <form action={action} className="space-y-2 rounded border p-3">
      <input type="hidden" name="operation" value={operation} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="related" value={related} />
      <input
        type="hidden"
        name="state"
        value={active ? "inactive" : "active"}
      />
      <fieldset
        disabled={pending}
        className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2"
      >
        <label>
          Motivo
          <input
            name="reason"
            maxLength={250}
            required
            className="block w-full rounded border p-2"
          />
        </label>
        <label>
          Senha atual
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="block w-full rounded border p-2"
          />
        </label>
        <label>
          <input type="checkbox" required /> Confirmo a operação
        </label>
        <button className="rounded border p-2">{label}</button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
