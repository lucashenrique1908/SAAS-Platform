"use client";
import Link from "next/link";
import { useActionState } from "react";
import { administerMfa } from "./actions";

export function FactorForm({
  administrator,
  enabled,
  verified,
  needsBootstrap,
}: {
  enabled: boolean;
  administrator: boolean;
  verified: boolean;
  needsBootstrap: boolean;
}) {
  const [result, action, pending] = useActionState(administerMfa, {});
  const setup = !!result.setup;
  const [operation, title] = setup
    ? ["activate", "Ativar segundo fator"]
    : !enabled || verified
      ? [
          "begin",
          enabled ? "Substituir segundo fator" : "Configurar segundo fator",
        ]
      : ["verify", "Verificar segundo fator"];
  return (
    <div className="space-y-4">
      {(verified || result.verified || result.recoveryCodes) && (
        <Link
          href={administrator ? "/super-admin" : "/profile"}
          className="underline"
        >
          {administrator ? "Abrir Super Admin" : "Voltar ao perfil"}
        </Link>
      )}
      {result.recoveryCodes && (
        <section>
          <h2 className="font-semibold">Códigos de recuperação</h2>
          <p>
            Guarde estes códigos num local protegido. Cada código só pode ser
            usado uma vez.
          </p>
          <ul className="font-mono">
            {result.recoveryCodes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
        </section>
      )}
      {!result.recoveryCodes && (
        <form action={action} className="space-y-3">
          <input type="hidden" name="operation" value={operation} />
          {setup && (
            <p>
              Chave para adicionar manualmente na aplicação autenticadora:{" "}
              <code>{result.setup}</code>
            </p>
          )}
          {operation === "begin" ? (
            <>
              <label className="block">
                Senha atual{" "}
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="rounded border p-2"
                />
              </label>
              {needsBootstrap && (
                <label className="block">
                  Código de configuração inicial{" "}
                  <input
                    name="bootstrap"
                    type="password"
                    maxLength={128}
                    required
                    className="rounded border p-2"
                  />
                </label>
              )}
            </>
          ) : (
            <label className="block">
              Código da aplicação{" "}
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                required
                className="rounded border p-2"
              />
            </label>
          )}
          <button disabled={pending} className="rounded border px-4 py-2">
            {title}
          </button>
        </form>
      )}
      {enabled && !verified && !result.verified && (
        <details>
          <summary>Utilizar um código de recuperação</summary>
          <form action={action} className="space-y-3">
            <input type="hidden" name="operation" value="recover" />
            <label className="block">
              Senha atual{" "}
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                className="rounded border p-2"
              />
            </label>
            <label className="block">
              Código de recuperação{" "}
              <input
                name="code"
                autoComplete="off"
                maxLength={32}
                required
                className="rounded border p-2"
              />
            </label>
            <button disabled={pending} className="rounded border px-4 py-2">
              Recuperar acesso
            </button>
          </form>
        </details>
      )}
      {result.message && <p role="status">{result.message}</p>}
    </div>
  );
}
