"use client";

import { useEffect, useState } from "react";
import { organizationRequest } from "@/lib/auth-api";

type Team = { id: string; name: string; archived: boolean; members: string[] };
const button = "rounded border px-3 py-2 text-sm disabled:opacity-50";

export function DeveloperTeams({
  base,
  project,
  members,
  readonly,
  onChange,
}: {
  base: string;
  project: string;
  members: { id: string; email: string }[];
  readonly: boolean;
  onChange: () => void;
}) {
  const [teams, setTeams] = useState<Team[]>();
  const [editing, setEditing] = useState<Team | "new">();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const team = editing === "new" ? undefined : editing;
  useEffect(() => {
    let active = true;
    void organizationRequest<Team[]>(`${base}/teams`)
      .then((items) => {
        if (active) setTeams(items);
      })
      .catch(() => {
        if (active) setError("Could not load teams.");
      });
    return () => {
      active = false;
    };
  }, [base, revision]);
  function perform(path: string, method: string, body?: object) {
    setBusy(true);
    setError("");
    return organizationRequest(`${base}/${path}`, {
      method,
      body: body && JSON.stringify(body),
    })
      .then(() => {
        setRevision((value) => value + 1);
        setEditing(undefined);
        onChange();
      })
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error ? reason.message : "Could not save team.",
        ),
      )
      .finally(() => setBusy(false));
  }
  return (
    <section className="space-y-3 rounded border p-4">
      <h3 className="font-semibold">Workspace teams</h3>
      {error && <p role="status">{error}</p>}
      {!teams && !error && <p role="status">Loading teams…</p>}
      {teams?.length === 0 && <p>No teams recorded.</p>}
      <ul className="space-y-1">
        {teams?.map((item) => (
          <li className="flex flex-wrap items-center gap-2" key={item.id}>
            <span>
              {item.name} · {item.members.length} members
              {item.archived ? " · archived" : ""}
            </span>
            <button className={button} onClick={() => setEditing(item)}>
              Edit team
            </button>
            {project && !readonly && !item.archived && (
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  void perform(`projects/${project}/teams/${item.id}`, "PUT")
                }
              >
                Add team members to project
              </button>
            )}
          </li>
        ))}
      </ul>
      <button className={button} onClick={() => setEditing("new")}>
        New team
      </button>
      {editing && (
        <form
          key={team?.id ?? "new"}
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void perform(
              team ? `teams/${team.id}` : "teams",
              team ? "PUT" : "POST",
              {
                name: form.get("name"),
                archived: form.has("archived"),
                members: form.getAll("member"),
              },
            );
          }}
        >
          <label className="grid gap-1 text-sm">
            Team name
            <input
              name="name"
              className="rounded border bg-background p-2"
              defaultValue={team?.name}
              required
              maxLength={120}
            />
          </label>
          <label className="flex gap-2">
            <input
              name="archived"
              type="checkbox"
              defaultChecked={team?.archived}
            />
            Archived
          </label>
          <fieldset className="flex flex-wrap gap-2">
            <legend>Members</legend>
            {members.map((member) => (
              <label className="flex gap-1 text-sm" key={member.id}>
                <input
                  type="checkbox"
                  name="member"
                  value={member.id}
                  defaultChecked={team?.members.includes(member.id)}
                />
                {member.email}
              </label>
            ))}
          </fieldset>
          <div className="flex gap-2">
            <button className={button} disabled={busy}>
              Save team
            </button>
            <button
              type="button"
              className={button}
              onClick={() => setEditing(undefined)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
