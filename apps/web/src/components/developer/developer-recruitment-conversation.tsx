"use client";

import { useEffect, useState } from "react";
import { organizationRequest } from "@/lib/auth-api";

type Message = {
  id: string;
  audience: string;
  body: string;
  createdAt: string;
};

export function DeveloperRecruitmentConversation({
  path,
  readonly,
}: {
  path: string;
  readonly: boolean;
}) {
  const [messages, setMessages] = useState<Message[]>();
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void organizationRequest<Message[]>(path)
      .then((result) => {
        if (active) setMessages(result);
      })
      .catch(() => {
        if (active) setStatus("Could not load messages.");
      });
    return () => {
      active = false;
    };
  }, [path, revision]);
  return (
    <section className="space-y-2 rounded border p-3">
      <h4 className="font-semibold">Application messages</h4>
      {status && <p role="status">{status}</p>}
      {messages?.length === 0 && <p>No messages.</p>}
      <ul className="space-y-2">
        {messages?.map((message) => (
          <li className="whitespace-pre-wrap break-words" key={message.id}>
            <p className="text-sm capitalize">
              {message.audience} ·{" "}
              {new Date(message.createdAt).toLocaleString()}
            </p>
            <p>{message.body}</p>
          </li>
        ))}
      </ul>
      {!readonly && (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setBusy(true);
            setStatus("");
            void organizationRequest(path, {
              method: "POST",
              body: JSON.stringify({ body: text }),
            })
              .then(() => {
                setText("");
                setRevision((value) => value + 1);
              })
              .catch((error: unknown) =>
                setStatus(
                  error instanceof Error
                    ? error.message
                    : "Could not send message.",
                ),
              )
              .finally(() => setBusy(false));
          }}
        >
          <label className="grid gap-1 text-sm">
            Message
            <textarea
              className="rounded border bg-background p-2"
              value={text}
              onChange={(event) => setText(event.target.value)}
              required
              maxLength={2000}
            />
          </label>
          <button
            className="rounded border px-3 py-2 text-sm disabled:opacity-50"
            disabled={busy || !text.trim()}
          >
            Send message
          </button>
        </form>
      )}
    </section>
  );
}
