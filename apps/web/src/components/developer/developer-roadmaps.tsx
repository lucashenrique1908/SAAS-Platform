"use client";

import { useCallback, useEffect, useState } from "react";
import { organizationRequest } from "@/lib/auth-api";
import { DeveloperStudyQuizzes } from "./developer-study-quizzes";

type Item = {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  resourceUrl?: string;
  dueOn?: string;
  competency?: string;
  kind?: "study" | "exercise" | "review";
};
type Roadmap = { id: string; goal: string; items: Item[] };
type Learning = {
  recommendations: boolean;
  history: {
    sequence: string;
    goal: string;
    title: string;
    completed: boolean;
    recordedAt: string;
  }[];
  next: {
    roadmapId: string;
    goal: string;
    title: string;
    resourceUrl?: string;
    dueOn?: string;
    competency?: string;
  }[];
};
export function DeveloperRoadmaps({ slug }: { slug: string }) {
  const [rows, setRows] = useState<Roadmap[]>([]);
  const [goal, setGoal] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [learning, setLearning] = useState<Learning>();
  const [milestoneTimes, setMilestoneTimes] = useState<Record<string, string>>(
    {},
  );
  const base = `${encodeURIComponent(slug)}/developer/roadmaps`;
  const learningPath = `${encodeURIComponent(slug)}/developer/learning`;
  const load = useCallback(async () => {
    try {
      const [roadmaps, overview] = await Promise.all([
        organizationRequest<Roadmap[]>(base),
        organizationRequest<Learning>(learningPath),
      ]);
      setRows(roadmaps);
      setLearning(overview);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load roadmaps.");
    }
  }, [base, learningPath]);
  useEffect(() => {
    const handle = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(handle);
  }, [load]);
  async function create(mode: "manual" | "ai" | "suggested") {
    setBusy(true);
    setError("");
    try {
      const path =
        mode === "ai"
          ? `${base}/generate`
          : mode === "suggested"
            ? `${learningPath}/suggested-plans`
            : base;
      await organizationRequest(path, {
        method: "POST",
        body: JSON.stringify({ goal }),
      });
      setGoal("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create roadmap.");
    } finally {
      setBusy(false);
    }
  }
  function editItem(roadmapId: string, itemId: string, patch: Partial<Item>) {
    setRows((current) =>
      current.map((row) =>
        row.id === roadmapId
          ? {
              ...row,
              items: row.items.map((item) =>
                item.id === itemId ? { ...item, ...patch } : item,
              ),
            }
          : row,
      ),
    );
  }
  async function setRecommendations(recommendations: boolean) {
    setBusy(true);
    setError("");
    try {
      await organizationRequest(`${learningPath}/preferences`, {
        method: "PUT",
        body: JSON.stringify({ recommendations }),
      });
      await load();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not change recommendations.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function save(row: Roadmap) {
    setError("");
    try {
      await organizationRequest(`${base}/${row.id}`, {
        method: "PUT",
        body: JSON.stringify({ goal: row.goal, items: row.items }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save roadmap.");
    }
  }
  async function remove(id: string) {
    try {
      await organizationRequest(`${base}/${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete roadmap.");
    }
  }
  async function schedule(row: Roadmap, item: Item) {
    const value = milestoneTimes[item.id];
    if (!value) {
      setError("Choose a date and time for the milestone.");
      return;
    }
    const start = new Date(value);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    try {
      await organizationRequest(
        `${encodeURIComponent(slug)}/developer/integrations/google_calendar/events`,
        {
          method: "POST",
          body: JSON.stringify({
            summary: `${row.goal}: ${item.title}`,
            description: item.description,
            start: start.toISOString(),
            end: end.toISOString(),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            idempotencyKey: `roadmap-${row.id}-${item.id}`,
          }),
        },
      );
      setError("Milestone scheduled in Google Calendar.");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Connect Google Calendar to schedule milestones.",
      );
    }
  }
  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-sm text-muted-foreground">Developer module</p>
        <h1 className="text-3xl font-semibold">Learning roadmaps</h1>
        <p className="mt-2 text-muted-foreground">
          Set study goals, schedule milestones and track your progress.
        </p>
      </header>
      {error && (
        <p role="status" className="rounded-lg border p-3 text-sm">
          {error}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void create("manual");
        }}
        className="space-y-3 rounded-xl border p-5"
      >
        <label className="block text-sm">
          Learning or career goal
          <input
            required
            maxLength={160}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            className="mt-1 w-full rounded-md border bg-background p-2"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button disabled={busy} className="rounded-md border px-3 py-2">
            Create manual roadmap
          </button>
          <button
            type="button"
            disabled={busy || !goal.trim()}
            onClick={() => void create("ai")}
            className="rounded-md bg-primary px-3 py-2 text-primary-foreground"
          >
            Generate AI draft
          </button>
          {learning?.recommendations && (
            <button
              type="button"
              disabled={busy || !goal.trim()}
              className="rounded border px-3 py-2"
              onClick={() => void create("suggested")}
            >
              Create suggested study plan
            </button>
          )}
        </div>
      </form>
      {learning && (
        <section className="space-y-3 rounded border p-4">
          <h2 className="font-semibold">Study recommendations</h2>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={learning.recommendations}
              disabled={busy}
              onChange={(event) =>
                void setRecommendations(event.target.checked)
              }
            />
            Recommend unfinished milestones and study plans
          </label>
          {learning.recommendations && (
            <ul className="space-y-1">
              {!learning.next.length && <li>No unfinished milestones.</li>}
              {learning.next.map((item, index) => (
                <li key={`${item.roadmapId}:${index}`}>
                  {item.goal} · {item.title}
                  {item.dueOn ? ` · Due ${item.dueOn}` : ""}
                  {item.resourceUrl && (
                    <>
                      {" "}
                      ·{" "}
                      <a
                        className="underline"
                        href={item.resourceUrl}
                        rel="noreferrer"
                      >
                        Study resource
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          <details>
            <summary>Completion history</summary>
            <ul className="space-y-1">
              {!learning.history.length && <li>No completion changes yet.</li>}
              {learning.history.map((item) => (
                <li key={item.sequence}>
                  {item.goal} · {item.title} ·{" "}
                  {item.completed ? "Completed" : "Reopened"} ·{" "}
                  {new Date(item.recordedAt).toLocaleString()}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <DeveloperStudyQuizzes base={learningPath} />
      {rows.map((row) => (
        <article key={row.id} className="space-y-3 rounded-xl border p-5">
          <div className="flex items-start justify-between gap-3">
            <label className="grid gap-1 text-sm">
              Learning goal
              <input
                className="rounded border bg-background p-2"
                maxLength={160}
                value={row.goal}
                onChange={(event) =>
                  setRows((current) =>
                    current.map((item) =>
                      item.id === row.id
                        ? { ...item, goal: event.target.value }
                        : item,
                    ),
                  )
                }
              />
            </label>
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    "Delete this roadmap and its completion history?",
                  )
                )
                  void remove(row.id);
              }}
              className="text-sm underline"
            >
              Delete
            </button>
          </div>
          <label className="grid gap-1 text-sm">
            Progress · {row.items.filter((item) => item.completed).length} of{" "}
            {row.items.length}
            <progress
              className="w-full"
              max={row.items.length || 1}
              value={row.items.filter((item) => item.completed).length}
            />
          </label>
          <ul className="space-y-3">
            {row.items.map((item, index) => (
              <li key={item.id} className="rounded-lg bg-muted/30 p-3">
                <label className="flex gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={(event) => {
                      const items = [...row.items];
                      items[index] = {
                        ...item,
                        completed: event.target.checked,
                      };
                      void save({ ...row, items });
                    }}
                  />
                  <input
                    aria-label="Milestone title"
                    maxLength={160}
                    value={item.title}
                    onChange={(event) =>
                      setRows((current) =>
                        current.map((candidate) =>
                          candidate.id !== row.id
                            ? candidate
                            : {
                                ...candidate,
                                items: candidate.items.map(
                                  (entry, entryIndex) =>
                                    entryIndex === index
                                      ? { ...entry, title: event.target.value }
                                      : entry,
                                ),
                              },
                        ),
                      )
                    }
                    className="rounded border bg-background px-2 py-1"
                  />
                </label>
                <textarea
                  aria-label="Milestone description"
                  maxLength={2000}
                  value={item.description}
                  onChange={(event) =>
                    setRows((current) =>
                      current.map((candidate) =>
                        candidate.id !== row.id
                          ? candidate
                          : {
                              ...candidate,
                              items: candidate.items.map((entry, entryIndex) =>
                                entryIndex === index
                                  ? {
                                      ...entry,
                                      description: event.target.value,
                                    }
                                  : entry,
                              ),
                            },
                      ),
                    )
                  }
                  className="mt-1 min-h-16 w-full rounded border bg-background p-2 text-sm"
                />
                <div className="grid gap-2 py-2 sm:grid-cols-2">
                  <label className="grid text-sm">
                    Study type
                    <select
                      className="rounded border bg-background p-1"
                      value={item.kind ?? "study"}
                      onChange={(event) =>
                        editItem(row.id, item.id, {
                          kind: event.target.value as Item["kind"],
                        })
                      }
                    >
                      <option value="study">Study</option>
                      <option value="exercise">Exercise</option>
                      <option value="review">Review</option>
                    </select>
                  </label>
                  <label className="grid text-sm">
                    Due date
                    <input
                      className="rounded border bg-background p-1"
                      type="date"
                      value={item.dueOn ?? ""}
                      onChange={(event) =>
                        editItem(row.id, item.id, { dueOn: event.target.value })
                      }
                    />
                  </label>
                  <label className="grid text-sm">
                    Competency
                    <input
                      className="rounded border bg-background p-1"
                      maxLength={80}
                      value={item.competency ?? ""}
                      onChange={(event) =>
                        editItem(row.id, item.id, {
                          competency: event.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="grid text-sm">
                    Study resource (HTTPS)
                    <input
                      className="rounded border bg-background p-1"
                      type="url"
                      maxLength={2048}
                      value={item.resourceUrl ?? ""}
                      onChange={(event) =>
                        editItem(row.id, item.id, {
                          resourceUrl: event.target.value,
                        })
                      }
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="text-sm underline disabled:opacity-50"
                  disabled={index === 0}
                  onClick={() => {
                    const items = [...row.items];
                    [items[index - 1], items[index]] = [
                      items[index],
                      items[index - 1],
                    ];
                    void save({ ...row, items });
                  }}
                >
                  Move milestone up
                </button>
                <button
                  type="button"
                  onClick={() => void save(row)}
                  className="ml-6 text-sm underline"
                >
                  Save milestone changes
                </button>
                <div className="mt-2 flex flex-wrap items-center gap-2 pl-6">
                  <input
                    aria-label={`Schedule ${item.title}`}
                    type="datetime-local"
                    value={milestoneTimes[item.id] ?? ""}
                    onChange={(event) =>
                      setMilestoneTimes((current) => ({
                        ...current,
                        [item.id]: event.target.value,
                      }))
                    }
                    className="rounded-md border bg-background p-1 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void schedule(row, item)}
                    className="text-sm underline"
                  >
                    Schedule in Google Calendar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() =>
              void save({
                ...row,
                items: [
                  ...row.items,
                  {
                    id: crypto.randomUUID(),
                    title: "New milestone",
                    description: "",
                    completed: false,
                  },
                ],
              })
            }
            className="text-sm underline"
          >
            Add milestone
          </button>
        </article>
      ))}
      {!rows.length && (
        <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
          No roadmaps yet. Manual planning works without an AI key.
        </p>
      )}
    </section>
  );
}
