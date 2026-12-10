"use client";

import { useEffect, useState } from "react";
import { organizationRequest } from "@/lib/auth-api";

export type WorkIteration = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  releaseName: string | null;
};
const field = "rounded border bg-background p-2";
const button = "rounded border p-2 text-sm disabled:opacity-50";

export function DeveloperIterations({
  path,
  iterations,
  readonly,
  onChange,
}: {
  path: string;
  iterations: WorkIteration[];
  readonly: boolean;
  onChange: () => void;
}) {
  const [selected, setSelected] = useState<WorkIteration | "new">();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const editing = selected === "new" ? undefined : selected;
  return (
    <section className="space-y-2 rounded border p-3">
      <h3 className="font-semibold">Sprints and releases</h3>
      {!iterations.length && <p>No sprints recorded.</p>}
      <ul className="space-y-1">
        {iterations.map((item) => (
          <li className="flex flex-wrap gap-2 items-center" key={item.id}>
            <span>
              {item.name} · {item.startsOn} – {item.endsOn}
              {item.releaseName ? ` · Release: ${item.releaseName}` : ""}
            </span>
            {!readonly && (
              <button className={button} onClick={() => setSelected(item)}>
                Edit
              </button>
            )}
          </li>
        ))}
      </ul>
      {message && <p role="status">{message}</p>}
      {!readonly && (
        <button className={button} onClick={() => setSelected("new")}>
          New sprint
        </button>
      )}
      {!readonly && selected && (
        <form
          key={editing?.id ?? "new"}
          className="grid gap-2 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            const body = Object.fromEntries(new FormData(event.currentTarget));
            setBusy(true);
            setMessage("");
            void organizationRequest(
              `${path}/iterations${editing ? `/${editing.id}` : ""}`,
              { method: editing ? "PUT" : "POST", body: JSON.stringify(body) },
            )
              .then(() => {
                setSelected(undefined);
                onChange();
              })
              .catch((error: unknown) =>
                setMessage(
                  error instanceof Error
                    ? error.message
                    : "Could not save sprint.",
                ),
              )
              .finally(() => setBusy(false));
          }}
        >
          <label className="grid gap-1 text-sm">
            Sprint name
            <input
              name="name"
              className={field}
              maxLength={120}
              required
              defaultValue={editing?.name}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Release name
            <input
              name="releaseName"
              className={field}
              maxLength={120}
              defaultValue={editing?.releaseName ?? ""}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Start
            <input
              name="startsOn"
              type="date"
              className={field}
              required
              defaultValue={editing?.startsOn}
            />
          </label>
          <label className="grid gap-1 text-sm">
            End
            <input
              name="endsOn"
              type="date"
              className={field}
              required
              defaultValue={editing?.endsOn}
            />
          </label>
          <div className="flex gap-2">
            <button className={button} disabled={busy}>
              Save sprint
            </button>
            <button
              type="button"
              className={button}
              onClick={() => setSelected(undefined)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

type Comment = {
  id: string;
  author: string | null;
  body: string;
  mentions: string[];
  createdAt: string;
};
export function DeveloperTaskComments({
  path,
  members,
  readonly,
}: {
  path: string;
  members: { id: string; email: string }[];
  readonly: boolean;
}) {
  const [comments, setComments] = useState<Comment[]>();
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void organizationRequest<Comment[]>(path)
      .then((items) => {
        if (active) setComments(items);
      })
      .catch(() => {
        if (active) setMessage("Could not load comments.");
      });
    return () => {
      active = false;
    };
  }, [path, revision]);
  return (
    <section className="space-y-2">
      <h4 className="font-semibold">Comments</h4>
      {message && <p role="status">{message}</p>}
      {comments?.length === 0 && <p>No comments.</p>}
      <ul className="space-y-1">
        {comments?.map((comment) => (
          <li key={comment.id} className="rounded border p-2 break-words">
            <p className="text-sm">
              {comment.author ?? "Former member"} ·{" "}
              {new Date(comment.createdAt).toLocaleString()}
            </p>
            <p className="whitespace-pre-wrap">{comment.body}</p>
            {comment.mentions.length > 0 && (
              <p className="text-sm">
                Mentioned{" "}
                {comment.mentions
                  .map(
                    (id) =>
                      members.find((member) => member.id === id)?.email ??
                      "former member",
                  )
                  .join(", ")}
              </p>
            )}
          </li>
        ))}
      </ul>
      {!readonly && (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            setBusy(true);
            setMessage("");
            void organizationRequest(path, {
              method: "POST",
              body: JSON.stringify({
                body: data.get("body"),
                mentions: data.getAll("mention"),
              }),
            })
              .then(() => {
                form.reset();
                setRevision((value) => value + 1);
              })
              .catch((error: unknown) =>
                setMessage(
                  error instanceof Error
                    ? error.message
                    : "Could not add comment.",
                ),
              )
              .finally(() => setBusy(false));
          }}
        >
          <label className="grid gap-1 text-sm">
            Comment
            <textarea name="body" className={field} maxLength={2000} required />
          </label>
          {!!members.length && (
            <fieldset className="flex flex-wrap gap-2">
              <legend>Mention project members</legend>
              {members.map((member) => (
                <label className="flex gap-1 text-sm" key={member.id}>
                  <input type="checkbox" name="mention" value={member.id} />
                  {member.email}
                </label>
              ))}
            </fieldset>
          )}
          <button className={button} disabled={busy}>
            Post comment
          </button>
        </form>
      )}
    </section>
  );
}
