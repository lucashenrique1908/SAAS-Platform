"use client";
import { useActionState } from "react";
import { reply } from "./actions";
export function ReplyForm({ id }: { id: string }) {
  const [result, action, busy] = useActionState(reply, "");
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label>
        Resposta
        <textarea
          required
          maxLength={3000}
          className="block w-full rounded border p-2"
          name="message"
        />
      </label>
      <fieldset disabled={busy} className="flex flex-wrap gap-3">
        <button className="rounded border p-2" name="status" value="pending">
          Responder
        </button>
        <button className="rounded border p-2" name="status" value="resolved">
          Responder e resolver
        </button>
      </fieldset>
      <p role="status">{result}</p>
    </form>
  );
}
