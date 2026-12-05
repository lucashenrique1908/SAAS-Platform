"use client";

import { useEffect, useState, type FormEvent } from "react";
import { organizationRequest } from "@/lib/auth-api";

const stages = [
  ["saved", "Saved"],
  ["applied", "Applied"],
  ["under_review", "Under review"],
  ["interview", "Interview"],
  ["offer", "Offer"],
  ["rejected", "Rejected"],
  ["withdrawn", "Withdrawn"],
] as const;
type Stage = (typeof stages)[number][0];
type Application = {
  id: string;
  company: string;
  title: string;
  opportunityUrl: string | null;
  location: string | null;
  modality: string | null;
  appliedOn: string | null;
  interviewOn: string | null;
  notes: string | null;
  nextSteps: string | null;
  resumeId: string | null;
  status: Stage;
};
type Page = { data: Application[]; hasMore: boolean };
type ResumeOption = { id: string; configuration: { name: string } };
type History = { sequence: number; status: Stage; changedAt: string };
const inputClass = "w-full rounded-md border bg-background px-3 py-2";
const fields = [
  ["company", "Company", "text", 120],
  ["title", "Job title", "text", 160],
  ["opportunityUrl", "Opportunity link", "url", 2048],
  ["location", "Location", "text", 160],
  ["appliedOn", "Application date", "date", undefined],
  ["interviewOn", "Interview date", "date", undefined],
] as const;

export function DeveloperApplications({ slug }: { slug: string }) {
  const base = `${encodeURIComponent(slug)}/developer`;
  const [results, setResults] = useState<Page>();
  const [resumes, setResumes] = useState<ResumeOption[]>([]);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ search: "", status: "" });
  const [history, setHistory] = useState<{ id: string; entries: History[] }>();
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<Application>();
  const [editing, setEditing] = useState(false);
  const [grouped, setGrouped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page) });
    if (filters.search) query.set("search", filters.search);
    if (filters.status) query.set("status", filters.status);
    Promise.all([
      organizationRequest<Page>(`${base}/applications?${query}`),
      organizationRequest<ResumeOption[]>(`${base}/resumes`),
    ])
      .then(([applications, options]) => {
        if (!active) return;
        setResults(applications);
        setResumes(options);
      })
      .catch((error: unknown) => {
        if (active)
          setMessage(
            error instanceof Error
              ? error.message
              : "Could not load applications.",
          );
      });
    return () => {
      active = false;
    };
  }, [base, page, revision, filters]);

  const selectedId = editing ? selected?.id : undefined;
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    organizationRequest<History[]>(`${base}/applications/${selectedId}/history`)
      .then((entries) => {
        if (active) setHistory({ id: selectedId, entries });
      })
      .catch(() => {
        if (active) setMessage("Application history is unavailable.");
      });
    return () => {
      active = false;
    };
  }, [base, selectedId, revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const payload = Object.fromEntries(
      Object.entries(form).map(([field, value]) => [field, value || null]),
    );
    setBusy(true);
    setMessage("");
    try {
      await organizationRequest(
        `${base}/applications${selected ? `/${selected.id}` : ""}`,
        {
          method: selected ? "PUT" : "POST",
          body: JSON.stringify(payload),
        },
      );
      setEditing(false);
      setPage(1);
      setRevision((value) => value + 1);
      setMessage("Application saved.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save application.",
      );
    } finally {
      setBusy(false);
    }
  }

  function applicationList(applications: Application[]) {
    return (
      <ul className="space-y-2">
        {applications.map((application) => (
          <li
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
            key={application.id}
          >
            <div className="min-w-0 break-words">
              <p className="font-medium">{application.title}</p>
              <p className="text-sm text-muted-foreground">
                {application.company} ·{" "}
                {stages.find(([stage]) => stage === application.status)?.[1]}
              </p>
              {application.interviewOn && (
                <p className="text-sm">Interview · {application.interviewOn}</p>
              )}
            </div>
            <button
              type="button"
              className="rounded border px-3 py-1 text-sm"
              onClick={() => {
                setSelected(application);
                setEditing(true);
              }}
            >
              Edit
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">Applications</h1>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded border px-3 py-2"
            aria-pressed={grouped}
            onClick={() => setGrouped((value) => !value)}
          >
            Group by stage
          </button>
          <button
            type="button"
            className="rounded bg-primary px-3 py-2 text-primary-foreground"
            onClick={() => {
              setSelected(undefined);
              setEditing(true);
            }}
          >
            Add application
          </button>
        </div>
      </header>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          setResults(undefined);
          setMessage("");
          setPage(1);
          setFilters({
            search: String(values.get("search") ?? "").trim(),
            status: String(values.get("status") ?? ""),
          });
        }}
      >
        <label className="grid gap-1 text-sm">
          Search company or role
          <input name="search" className={inputClass} maxLength={120} />
        </label>
        <label className="grid gap-1 text-sm">
          Filter by stage
          <select name="status" className={inputClass}>
            <option value="">All stages</option>
            {stages.map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="rounded border px-3 py-2">Apply filters</button>
      </form>
      {message && <p role="status">{message}</p>}
      {selectedId && history?.id === selectedId && (
        <details className="rounded border p-3">
          <summary>Stage history</summary>
          {!history.entries.length && <p>No stage changes recorded.</p>}
          <ol className="space-y-1 text-sm">
            {history.entries.map((entry) => (
              <li key={entry.sequence}>
                {stages.find(([stage]) => stage === entry.status)?.[1]} ·{" "}
                {new Date(entry.changedAt).toLocaleString()}
              </li>
            ))}
          </ol>
        </details>
      )}
      {editing && (
        <form
          className="space-y-4 rounded-lg border p-4"
          onSubmit={(event) => void save(event)}
          key={selected?.id ?? "new"}
        >
          <h2 className="text-lg font-semibold">
            {selected ? "Edit application" : "Add application"}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map(([field, label, type, maxLength]) => (
              <label className="grid gap-1 text-sm" key={field}>
                {label}
                <input
                  className={inputClass}
                  name={field}
                  type={type}
                  maxLength={maxLength}
                  required={field === "company" || field === "title"}
                  defaultValue={selected?.[field] ?? ""}
                />
              </label>
            ))}
            <label className="grid gap-1 text-sm">
              Work arrangement
              <select
                className={inputClass}
                name="modality"
                defaultValue={selected?.modality ?? ""}
              >
                <option value="">Unspecified</option>
                <option value="onsite">On-site</option>
                <option value="hybrid">Hybrid</option>
                <option value="remote">Remote</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              CV used
              <select
                className={inputClass}
                name="resumeId"
                defaultValue={selected?.resumeId ?? ""}
              >
                <option value="">None</option>
                {resumes.map((resume) => (
                  <option key={resume.id} value={resume.id}>
                    {resume.configuration.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Stage
              <select
                className={inputClass}
                name="status"
                defaultValue={selected?.status ?? "saved"}
              >
                {stages.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Notes
              <textarea
                className={inputClass}
                name="notes"
                maxLength={3000}
                defaultValue={selected?.notes ?? ""}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Next steps
              <textarea
                className={inputClass}
                name="nextSteps"
                maxLength={1500}
                defaultValue={selected?.nextSteps ?? ""}
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              className="rounded bg-primary px-3 py-2 text-primary-foreground"
              disabled={busy}
            >
              Save application
            </button>
            <button
              className="rounded border px-3 py-2"
              type="button"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {!results && !message && <p role="status">Loading applications…</p>}
      {results?.data.length === 0 && <p>No applications recorded.</p>}
      {results &&
        (grouped
          ? stages.map(([stage, label]) => {
              const applications = results.data.filter(
                (application) => application.status === stage,
              );
              return (
                applications.length > 0 && (
                  <section className="space-y-2" key={stage}>
                    <h2 className="font-semibold">{label}</h2>
                    {applicationList(applications)}
                  </section>
                )
              );
            })
          : applicationList(results.data))}
      {results && (page > 1 || results.hasMore) && (
        <nav className="flex gap-2" aria-label="Applications pagination">
          <button
            type="button"
            className="rounded border px-3 py-1"
            disabled={page === 1}
            onClick={() => setPage((value) => value - 1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="rounded border px-3 py-1"
            disabled={!results.hasMore}
            onClick={() => setPage((value) => value + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
