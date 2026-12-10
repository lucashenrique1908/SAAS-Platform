"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authRequest } from "@/lib/auth-api";

export function ChangePasswordForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const password = values.get("password");
    if (password !== values.get("confirmation")) {
      setError("As novas senhas precisam coincidir.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await authRequest("change-password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: values.get("currentPassword"),
          password,
        }),
      });
      router.replace("/login");
      router.refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Não foi possível alterar a senha.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mx-auto mb-8 w-full max-w-3xl space-y-3 rounded-xl border p-5"
    >
      <h2 className="text-xl font-semibold">Alterar senha</h2>
      <p>Depois da alteração, volte a entrar em todos os dispositivos.</p>
      <fieldset disabled={pending} className="space-y-3">
        <label className="grid gap-1">
          Senha atual
          <input
            required
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            className="rounded border p-2"
          />
        </label>
        <label className="grid gap-1">
          Nova senha
          <input
            required
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            className="rounded border p-2"
          />
        </label>
        <label className="grid gap-1">
          Confirmar nova senha
          <input
            required
            name="confirmation"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            className="rounded border p-2"
          />
        </label>
        <button
          type="submit"
          className="rounded bg-primary px-4 py-2 text-primary-foreground"
        >
          Alterar senha
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
