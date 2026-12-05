"use client";

import { useCallback, useEffect, useState } from "react";
import { organizationRequest } from "@/lib/auth-api";

const sectionNames = [
  "profile",
  "skills",
  "experience",
  "education",
  "certifications",
  "projects",
] as const;
type Section = (typeof sectionNames)[number];
const orderedSections = ["skills", "experience", "projects"] as const;
type OrderedSection = (typeof orderedSections)[number];
type ItemSelection = Partial<Record<OrderedSection, string[]>>;

function orderedItems<T extends { id: string }>(
  items: T[],
  selection?: string[],
) {
  if (!selection) return items;
  const byId = new Map(items.map((item) => [item.id, item]));
  return selection.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
}

type Resume = {
  id: string;
  configuration: {
    name: string;
    template: "classic" | "compact";
    summary: string;
    sections: Section[];
    items?: ItemSelection;
  };
};

export function DeveloperCv({ slug }: { slug: string }) {
  const [summary, setSummary] = useState("");
  const [name, setName] = useState("");
  const [template, setTemplate] =
    useState<Resume["configuration"]["template"]>("classic");
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [items, setItems] = useState<ItemSelection>({});
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<{
    profile: {
      displayName: string;
      title: string | null;
      biography: string | null;
      skills: Array<{ id: string; kind: string; name: string }>;
    };
    experience: Array<{
      id: string;
      jobTitle: string;
      company: string;
      description: string | null;
      startDate: string;
      endDate: string | null;
    }>;
    education: Array<{
      id: string;
      course: string;
      institution: string;
      degree: string | null;
    }>;
    certifications: Array<{
      id: string;
      name: string;
      issuingInstitution: string;
    }>;
    projects: Array<{
      id: string;
      name: string;
      description: string;
      technologies: string[];
    }>;
  } | null>(null);
  const [sections, setSections] = useState<Section[]>([...sectionNames]);
  const included = Object.fromEntries(
    sectionNames.map((section) => [section, sections.includes(section)]),
  );
  const base = `${encodeURIComponent(slug)}/developer`;
  const load = useCallback(async () => {
    try {
      setData(await organizationRequest(`${base}/cv`));
      setResumes(await organizationRequest<Resume[]>(`${base}/resumes`));
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Create your profile before building a CV.",
      );
    }
  }, [base]);
  useEffect(() => {
    const handle = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(handle);
  }, [load]);
  function openResume(resume: Resume | undefined) {
    setSelectedId(resume?.id ?? "");
    setName(resume?.configuration.name ?? "");
    setTemplate(resume?.configuration.template ?? "classic");
    setSummary(resume?.configuration.summary ?? "");
    setSections(resume?.configuration.sections ?? [...sectionNames]);
    setItems(resume?.configuration.items ?? {});
  }
  async function saveResume(duplicate = false) {
    setBusy(true);
    setStatus("");
    try {
      const updating = selectedId && !duplicate;
      const saved = await organizationRequest<Resume>(
        `${base}/resumes${updating ? `/${selectedId}` : ""}`,
        {
          method: updating ? "PUT" : "POST",
          body: JSON.stringify({
            name: duplicate ? `Copy of ${name}`.slice(0, 120) : name,
            template,
            summary,
            sections,
            items,
          }),
        },
      );
      setResumes((current) =>
        updating
          ? current.map((resume) => (resume.id === saved.id ? saved : resume))
          : [...current, saved],
      );
      openResume(saved);
      setStatus("CV saved.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not save CV.");
    } finally {
      setBusy(false);
    }
  }
  async function removeResume() {
    setBusy(true);
    setStatus("");
    try {
      await organizationRequest(`${base}/resumes/${selectedId}`, {
        method: "DELETE",
      });
      setResumes((current) =>
        current.filter((resume) => resume.id !== selectedId),
      );
      openResume(undefined);
      setStatus("CV deleted.");
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Could not delete CV.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function generate() {
    setBusy(true);
    setStatus("");
    try {
      const result = await organizationRequest<{ summary: string }>(
        `${base}/cv/summary`,
        { method: "POST", body: JSON.stringify(included) },
      );
      setSummary(result.summary);
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Could not generate CV summary.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <header className="no-print">
        <p className="text-sm text-muted-foreground">Developer module</p>
        <h1 className="text-3xl font-semibold">CV builder</h1>
        <p className="mt-2 text-muted-foreground">
          Choose sections, edit the generated summary and use Print / Save as
          PDF. When configured, profile facts are sent to the server-side AI
          provider to draft the summary.
        </p>
      </header>
      {data && (
        <fieldset
          className="no-print grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
          disabled={busy}
        >
          <legend className="px-1 text-sm font-medium">Saved CVs</legend>
          <label className="grid gap-1 text-sm">
            Open CV
            <select
              className="rounded border bg-background p-2"
              value={selectedId}
              onChange={(event) =>
                openResume(
                  resumes.find((item) => item.id === event.target.value),
                )
              }
            >
              <option value="">New CV</option>
              {resumes.map((resume) => (
                <option key={resume.id} value={resume.id}>
                  {resume.configuration.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            CV name
            <input
              className="rounded border bg-background p-2"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Template
            <select
              className="rounded border bg-background p-2"
              value={template}
              onChange={(event) =>
                setTemplate(
                  event.target.value === "compact" ? "compact" : "classic",
                )
              }
            >
              <option value="classic">Classic</option>
              <option value="compact">Compact</option>
            </select>
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <button
              type="button"
              className="rounded border px-3 py-2"
              disabled={!name.trim()}
              onClick={() => void saveResume()}
            >
              Save CV
            </button>
            {selectedId && (
              <>
                <button
                  type="button"
                  className="rounded border px-3 py-2"
                  disabled={!name.trim()}
                  onClick={() => void saveResume(true)}
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  className="rounded border px-3 py-2"
                  onClick={() => {
                    if (window.confirm("Delete this saved CV?"))
                      void removeResume();
                  }}
                >
                  Delete
                </button>
              </>
            )}
          </div>
        </fieldset>
      )}
      {data && (
        <div className="no-print flex flex-wrap gap-3 text-sm">
          {sectionNames.map((key) => (
            <label className="flex items-center gap-1" key={key}>
              <input
                type="checkbox"
                checked={included[key]}
                onChange={(e) =>
                  setSections((current) =>
                    e.target.checked
                      ? [...current, key]
                      : current.filter((section) => section !== key),
                  )
                }
              />
              Include {key}
            </label>
          ))}
        </div>
      )}
      {data && sections.length > 1 && (
        <ol
          className="no-print grid gap-2 text-sm"
          aria-label="CV section order"
        >
          {sections.map((section, index) => (
            <li className="flex items-center gap-2" key={section}>
              <button
                type="button"
                className="rounded border px-2 py-1"
                disabled={index === 0}
                onClick={() =>
                  setSections((current) => {
                    const next = [...current];
                    [next[index - 1], next[index]] = [
                      next[index],
                      next[index - 1],
                    ];
                    return next;
                  })
                }
              >
                Move {section} up
              </button>
            </li>
          ))}
        </ol>
      )}
      {data &&
        orderedSections
          .filter((section) => included[section])
          .map((section) => {
            const records =
              section === "skills" ? data.profile.skills : data[section];
            const selection =
              items[section] ?? records.map((record) => record.id);
            const applied = new Set(selection);
            const rows = [
              ...selection,
              ...records
                .map((record) => record.id)
                .filter((id) => !applied.has(id)),
            ];
            const byId = new Map(records.map((record) => [record.id, record]));
            return (
              <fieldset
                className="no-print space-y-2 rounded-lg border p-4 text-sm"
                key={section}
              >
                <legend className="px-1 font-medium">{section}</legend>
                {rows.map((id) => {
                  const record = byId.get(id);
                  if (!record) return null;
                  const label =
                    "name" in record ? record.name : record.jobTitle;
                  const index = selection.indexOf(id);
                  return (
                    <div className="flex flex-wrap items-center gap-2" key={id}>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={applied.has(id)}
                          onChange={(event) => {
                            const next = event.target.checked
                              ? [...selection, id]
                              : selection.filter((item) => item !== id);
                            setItems((current) => ({
                              ...current,
                              [section]: next,
                            }));
                          }}
                        />
                        {label}
                      </label>
                      {index > 0 && (
                        <button
                          type="button"
                          className="rounded border px-2 py-1"
                          aria-label={`Move ${label} up`}
                          onClick={() => {
                            const next = [...selection];
                            [next[index - 1], next[index]] = [
                              next[index],
                              next[index - 1],
                            ];
                            setItems((current) => ({
                              ...current,
                              [section]: next,
                            }));
                          }}
                        >
                          Move up
                        </button>
                      )}
                    </div>
                  );
                })}
              </fieldset>
            );
          })}
      <button
        type="button"
        disabled={busy || !data}
        onClick={() => void generate()}
        className="no-print rounded-md bg-primary px-4 py-2 text-primary-foreground"
      >
        {busy ? "Generating…" : "Generate summary"}
      </button>
      {status && (
        <p role="status" className="rounded-lg border p-3 text-sm">
          {status}
        </p>
      )}
      {data && (
        <div className="no-print space-y-3">
          <label className="block space-y-2 text-sm font-medium">
            Professional summary
            <textarea
              aria-label="Editable CV summary"
              className="min-h-32 w-full rounded-md border bg-background p-3 font-normal"
              maxLength={2500}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="Generate a draft or write your own summary."
            />
          </label>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-md border px-4 py-2"
          >
            Print / Save as PDF
          </button>
        </div>
      )}
      {data && (
        <article
          className={`cv-print flex flex-col rounded-xl border p-6 ${template === "compact" ? "gap-2 text-sm" : "gap-5"}`}
        >
          <header style={{ order: -2 }}>
            <h1 className="text-3xl font-bold">{data.profile.displayName}</h1>
          </header>
          {included.profile && (
            <section style={{ order: sections.indexOf("profile") }}>
              {data.profile.title && (
                <p className="text-lg">{data.profile.title}</p>
              )}
              {data.profile.biography && (
                <p className="mt-2 text-sm">{data.profile.biography}</p>
              )}
            </section>
          )}
          {summary && (
            <section style={{ order: -1 }}>
              <h2 className="font-semibold">Professional summary</h2>
              <p className="whitespace-pre-wrap">{summary}</p>
            </section>
          )}
          {included.skills && (
            <section style={{ order: sections.indexOf("skills") }}>
              <h2 className="font-semibold">Skills</h2>
              <p>
                {orderedItems(data.profile.skills, items.skills)
                  .map((skill) => skill.name)
                  .join(" · ")}
              </p>
            </section>
          )}
          {included.experience && (
            <section style={{ order: sections.indexOf("experience") }}>
              <h2 className="font-semibold">Experience</h2>
              {orderedItems(data.experience, items.experience).map((item) => (
                <div key={item.id} className="mt-2">
                  <p className="font-medium">
                    {item.jobTitle} · {item.company}
                  </p>
                  <p className="text-sm">
                    {item.startDate} – {item.endDate ?? "Present"}
                  </p>
                  {item.description && (
                    <p className="text-sm">{item.description}</p>
                  )}
                </div>
              ))}
            </section>
          )}
          {included.education && data.education.length > 0 && (
            <section style={{ order: sections.indexOf("education") }}>
              <h2 className="font-semibold">Education</h2>
              {data.education.map((item) => (
                <p key={item.id}>
                  {item.course}, {item.institution}
                  {item.degree ? ` · ${item.degree}` : ""}
                </p>
              ))}
            </section>
          )}
          {included.certifications && data.certifications.length > 0 && (
            <section style={{ order: sections.indexOf("certifications") }}>
              <h2 className="font-semibold">Certifications</h2>
              {data.certifications.map((item) => (
                <p key={item.id}>
                  {item.name} · {item.issuingInstitution}
                </p>
              ))}
            </section>
          )}
          {included.projects && data.projects.length > 0 && (
            <section style={{ order: sections.indexOf("projects") }}>
              <h2 className="font-semibold">Projects</h2>
              {orderedItems(data.projects, items.projects).map((item) => (
                <div key={item.id}>
                  <p className="font-medium">{item.name}</p>
                  <p>{item.description}</p>
                  <p className="text-sm">{item.technologies.join(" · ")}</p>
                </div>
              ))}
            </section>
          )}
        </article>
      )}
      <style jsx global>{`
        @media print {
          .no-print {
            display: none !important;
          }
          .cv-print {
            border: 0 !important;
            padding: 0 !important;
          }
          body {
            background: white !important;
          }
        }
      `}</style>
    </section>
  );
}
