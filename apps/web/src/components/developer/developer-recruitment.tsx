"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useWorkspace } from "@/components/workspace/workspace-shell";
import { organizationRequest } from "@/lib/auth-api";
import { DeveloperRecruitmentConversation } from "./developer-recruitment-conversation";

type Vacancy = {
  id: string;
  title: string;
  company?: string;
  description: string;
  location: string | null;
  modality: string;
  contractKind: string;
  skills: string[];
  closesOn: string | null;
  requirements?: {
    yearsExperience?: number;
    languages?: string[];
    salaryFromCents?: number;
    salaryToCents?: number;
  };
  state?: string;
  recommendations?: boolean;
  applicantCount?: number;
};
type Applicant = {
  id: string;
  name?: string;
  title?: string;
  company?: string;
  stage: string;
  interviewAt: string | null;
};
type Candidate = {
  stage: string;
  interviewAt: string | null;
  submission: {
    name: string;
    introduction: string;
    cv?: {
      name: string;
      summary: string;
      sections: string[];
      profile?: { title: string; biography: string };
      skills: string[];
      experience: {
        jobTitle: string;
        company: string;
        startDate: string;
        endDate: string | null;
        description: string | null;
      }[];
      education: { course: string; institution: string }[];
      certifications: { name: string; issuingInstitution: string }[];
      projects: { name: string; description: string; technologies: string[] }[];
    };
  } | null;
  notes: {
    sequence: string;
    note: string;
    score: number | null;
    createdAt: string;
  }[];
  history: { sequence: string; stage: string; createdAt: string }[];
};
type Suggestion = {
  publicId: string;
  name: string;
  matchedSkills: string[];
  contactAllowed: boolean;
};
type Invitation = {
  id: string;
  title: string;
  company: string;
  message: string;
  state: string;
};
type Resume = { id: string; configuration: { name: string } };
const fieldClass = "rounded border bg-background px-3 py-2";
const button = "rounded border px-3 py-2 text-sm disabled:opacity-50";
const stages = ["received", "screening", "interview", "approved", "rejected"];
const states = ["draft", "published", "closed", "archived"];
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      {children}
    </label>
  );
}
function options(values: string[]) {
  return values.map((value) => (
    <option key={value} value={value}>
      {value}
    </option>
  ));
}
function Pager({
  page,
  count,
  setPage,
}: {
  page: number;
  count: number;
  setPage: (page: number) => void;
}) {
  return (
    <nav className="flex items-center gap-2" aria-label="Pagination">
      <button
        className={button}
        disabled={page === 1}
        onClick={() => setPage(page - 1)}
      >
        Previous
      </button>
      <span>Page {page}</span>
      <button
        className={button}
        disabled={count < 30 || page === 1000}
        onClick={() => setPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

function SubmittedCv({
  cv,
}: {
  cv: NonNullable<NonNullable<Candidate["submission"]>["cv"]>;
}) {
  const sections: Record<string, ReactNode> = {
    profile: (
      <>
        <p>{cv.profile?.title}</p>
        <p>{cv.profile?.biography}</p>
      </>
    ),
    skills: <p>{cv.skills.join(", ")}</p>,
    experience: (
      <ul>
        {cv.experience.map((entry, index) => (
          <li key={index}>
            <strong>
              {entry.jobTitle} · {entry.company}
            </strong>
            <p>
              {entry.startDate} – {entry.endDate ?? "Present"}
            </p>
            <p>{entry.description}</p>
          </li>
        ))}
      </ul>
    ),
    education: (
      <ul>
        {cv.education.map((entry, index) => (
          <li key={index}>
            {entry.course} · {entry.institution}
          </li>
        ))}
      </ul>
    ),
    certifications: (
      <ul>
        {cv.certifications.map((entry, index) => (
          <li key={index}>
            {entry.name} · {entry.issuingInstitution}
          </li>
        ))}
      </ul>
    ),
    projects: (
      <ul>
        {cv.projects.map((entry, index) => (
          <li key={index}>
            <strong>{entry.name}</strong>
            <p>{entry.description}</p>
            <p>{entry.technologies.join(", ")}</p>
          </li>
        ))}
      </ul>
    ),
  };
  return (
    <details className="rounded border p-3">
      <summary>Submitted CV · {cv.name}</summary>
      <p className="whitespace-pre-wrap">{cv.summary}</p>
      {cv.sections.map((section) => (
        <section className="space-y-1 py-2" key={section}>
          <h4 className="font-semibold capitalize">{section}</h4>
          {sections[section]}
        </section>
      ))}
    </details>
  );
}

export function DeveloperRecruitment({ slug }: { slug: string }) {
  const workspace = useWorkspace();
  const manage =
    workspace.role !== "member" &&
    workspace.organization.workspaceKind === "business";
  const write =
    workspace.role !== "member" ||
    workspace.permissions.includes("developer:write");
  const prefix = `${encodeURIComponent(slug)}/developer`;
  const base = `${prefix}/recruitment`;
  const [tab, setTab] = useState<"openings" | "applications" | "vacancies">(
    "openings",
  );
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [jobs, setJobs] = useState<Vacancy[]>([]);
  const [applications, setApplications] = useState<Applicant[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [active, setActive] = useState<Vacancy>();
  const [editor, setEditor] = useState<Vacancy | "new">();
  const [queue, setQueue] = useState<Applicant[]>([]);
  const [queuePage, setQueuePage] = useState(1);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [candidate, setCandidate] = useState<{ id: string; data: Candidate }>();
  const [candidateId, setCandidateId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [preferences, setPreferences] = useState<{
    recommendations: boolean;
  }>();

  useEffect(() => {
    let active = true;
    const request =
      tab === "applications"
        ? organizationRequest<Applicant[]>(
            `${base}/applications/me?page=${page}`,
          ).then((items) => {
            if (active) setApplications(items);
          })
        : organizationRequest<Vacancy[]>(`${base}/${tab}?page=${page}`).then(
            (items) => {
              if (active) setJobs(items);
            },
          );
    void request
      .catch(() => {
        if (active) setMessage("Could not load recruitment records.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [base, page, tab, revision]);

  useEffect(() => {
    if (tab !== "vacancies") return;
    let active = true;
    void organizationRequest<{ recommendations: boolean }>(
      `${base}/preferences`,
    )
      .then((settings) => {
        if (active) setPreferences(settings);
      })
      .catch(() => {
        if (active) setMessage("Could not load recruitment preferences.");
      });
    return () => {
      active = false;
    };
  }, [base, tab, revision]);

  useEffect(() => {
    if (tab !== "applications") return;
    let active = true;
    void organizationRequest<Invitation[]>(`${base}/invitations/me`)
      .then((items) => {
        if (active) setInvitations(items);
      })
      .catch(() => {
        if (active) setMessage("Could not load invitations.");
      });
    return () => {
      active = false;
    };
  }, [base, tab, revision]);

  useEffect(() => {
    if (!active || tab !== "vacancies") return;
    let current = true;
    void Promise.all([
      organizationRequest<Applicant[]>(
        `${base}/vacancies/${active.id}/applications?page=${queuePage}`,
      ),
      organizationRequest<Suggestion[]>(
        `${base}/vacancies/${active.id}/recommendations`,
      ),
    ])
      .then(([items, results]) => {
        if (current) {
          setQueue(items);
          setSuggestions(results);
        }
      })
      .catch(() => {
        if (current) setMessage("Could not load applicants.");
      });
    return () => {
      current = false;
    };
  }, [base, active, tab, revision, queuePage]);

  useEffect(() => {
    if (!candidateId) return;
    let current = true;
    void organizationRequest<Candidate>(`${base}/candidates/${candidateId}`)
      .then((data) => {
        if (current) setCandidate({ id: candidateId, data });
      })
      .catch(() => {
        if (current) setMessage("Could not load the application.");
      });
    return () => {
      current = false;
    };
  }, [base, candidateId, revision]);

  async function mutate(path: string, method: string, body?: object) {
    setBusy(true);
    setMessage("");
    try {
      await organizationRequest(`${base}/${path}`, {
        method,
        body: body && JSON.stringify(body),
      });
      setRevision((value) => value + 1);
      setMessage("Changes saved.");
      return true;
    } catch (reason) {
      setMessage(
        reason instanceof Error
          ? reason.message
          : "Could not save your changes.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  function navigate(next: typeof tab, nextPage = 1) {
    setTab(next);
    setPage(nextPage);
    setLoading(true);
    setActive(undefined);
    setEditor(undefined);
    setCandidateId("");
    setMessage("");
    setJobs([]);
    setApplications([]);
  }
  const current = candidate?.id === candidateId ? candidate.data : undefined;
  const editing = editor === "new" ? undefined : editor;
  return (
    <section className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-3xl font-semibold">Recruitment</h1>
      <nav className="flex flex-wrap gap-2" aria-label="Recruitment views">
        <button
          className={button}
          aria-pressed={tab === "openings"}
          onClick={() => {
            if (tab !== "openings") navigate("openings");
          }}
        >
          Open vacancies
        </button>
        <button
          className={button}
          aria-pressed={tab === "applications"}
          onClick={() => {
            if (tab !== "applications") navigate("applications");
          }}
        >
          My applications
        </button>
        {manage && (
          <button
            className={button}
            aria-pressed={tab === "vacancies"}
            onClick={() => {
              if (tab !== "vacancies") navigate("vacancies");
            }}
          >
            Manage vacancies
          </button>
        )}
      </nav>
      {message && <p role="status">{message}</p>}
      {loading && <p role="status">Loading recruitment records…</p>}
      {tab === "vacancies" && manage && (
        <button className={button} onClick={() => setEditor("new")}>
          New vacancy
        </button>
      )}
      {tab === "vacancies" && preferences && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={preferences.recommendations}
            disabled={busy || workspace.role !== "owner"}
            onChange={(event) =>
              void mutate("preferences", "PUT", {
                recommendations: event.target.checked,
              })
            }
          />
          Enable professional recommendations for this workspace
        </label>
      )}
      {editor && (
        <form
          key={editing?.id ?? "new"}
          className="grid gap-3 rounded border p-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            const text = (key: string) => String(values.get(key) ?? "").trim();
            void mutate(
              editing ? `vacancies/${editing.id}` : "vacancies",
              editing ? "PUT" : "POST",
              {
                title: text("title"),
                description: text("description"),
                location: text("location") || null,
                modality: text("modality"),
                contractKind: text("contractKind"),
                closesOn: text("closesOn") || null,
                yearsExperience: text("yearsExperience")
                  ? Number(text("yearsExperience"))
                  : null,
                languages: text("languages")
                  .split(",")
                  .map((value) => value.trim())
                  .filter(Boolean),
                salaryFromCents: text("salaryFromCents")
                  ? Number(text("salaryFromCents"))
                  : null,
                salaryToCents: text("salaryToCents")
                  ? Number(text("salaryToCents"))
                  : null,
                skills: text("skills")
                  .split(",")
                  .map((skill) => skill.trim())
                  .filter(Boolean),
                state: text("state"),
                recommendations: values.has("recommendations"),
              },
            ).then((saved) => {
              if (saved) {
                setEditor(undefined);
                setActive(undefined);
                setCandidateId("");
              }
            });
          }}
        >
          <Field label="Title">
            <input
              className={fieldClass}
              name="title"
              required
              maxLength={160}
              defaultValue={editing?.title}
            />
          </Field>
          <Field label="Location">
            <input
              className={fieldClass}
              name="location"
              maxLength={160}
              defaultValue={editing?.location ?? ""}
            />
          </Field>
          <Field label="Description">
            <textarea
              className={fieldClass}
              name="description"
              required
              maxLength={5000}
              defaultValue={editing?.description}
            />
          </Field>
          <Field label="Required technical skills (comma separated)">
            <textarea
              className={fieldClass}
              name="skills"
              defaultValue={editing?.skills.join(", ")}
            />
          </Field>
          <Field label="Expected years of experience">
            <input
              className={fieldClass}
              name="yearsExperience"
              type="number"
              min={0}
              max={80}
              defaultValue={editing?.requirements?.yearsExperience}
            />
          </Field>
          <Field label="Languages (comma separated)">
            <input
              className={fieldClass}
              name="languages"
              defaultValue={editing?.requirements?.languages?.join(", ")}
            />
          </Field>
          <Field label="Minimum salary (EUR cents)">
            <input
              className={fieldClass}
              name="salaryFromCents"
              type="number"
              min={0}
              defaultValue={editing?.requirements?.salaryFromCents}
            />
          </Field>
          <Field label="Maximum salary (EUR cents)">
            <input
              className={fieldClass}
              name="salaryToCents"
              type="number"
              min={0}
              defaultValue={editing?.requirements?.salaryToCents}
            />
          </Field>
          <Field label="Work arrangement">
            <select
              className={fieldClass}
              name="modality"
              defaultValue={editing?.modality ?? "hybrid"}
            >
              {options(["hybrid", "remote", "onsite"])}
            </select>
          </Field>
          <Field label="Contract type">
            <input
              className={fieldClass}
              name="contractKind"
              required
              maxLength={40}
              defaultValue={editing?.contractKind}
            />
          </Field>
          <Field label="Application deadline">
            <input
              className={fieldClass}
              name="closesOn"
              type="date"
              defaultValue={editing?.closesOn ?? ""}
            />
          </Field>
          <Field label="Publication state">
            <select
              className={fieldClass}
              name="state"
              defaultValue={editing?.state ?? "draft"}
            >
              {options(states)}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input
              name="recommendations"
              type="checkbox"
              defaultChecked={editing?.recommendations ?? true}
            />
            Enable recommendations
          </label>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={busy}>
              Save vacancy
            </button>
            <button
              type="button"
              className={button}
              onClick={() => setEditor(undefined)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {!loading && tab === "applications" && (
        <>
          <section className="space-y-2 rounded border p-4">
            <h2 className="font-semibold">Invitations</h2>
            {!invitations.length && <p>No recruitment invitations.</p>}
            {invitations.map((invite) => (
              <article className="space-y-2" key={invite.id}>
                <strong>
                  {invite.title} · {invite.company} · {invite.state}
                </strong>
                <p className="whitespace-pre-wrap">{invite.message}</p>
                {write && invite.state === "pending" && (
                  <div className="flex gap-2">
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() =>
                        void mutate(`invitations/me/${invite.id}`, "PUT", {
                          state: "accepted",
                        })
                      }
                    >
                      Accept invitation
                    </button>
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() =>
                        void mutate(`invitations/me/${invite.id}`, "PUT", {
                          state: "declined",
                        })
                      }
                    >
                      Decline
                    </button>
                  </div>
                )}
              </article>
            ))}
          </section>
          {!applications.length && (
            <p>No internal applications on this page.</p>
          )}
          <ul className="space-y-2">
            {applications.map((item) => (
              <li className="rounded border p-3" key={item.id}>
                <strong>
                  {item.title} · {item.company}
                </strong>
                <p>
                  {item.stage}
                  {item.interviewAt
                    ? ` · Interview ${new Date(item.interviewAt).toLocaleString()}`
                    : ""}
                </p>
                {write && item.stage !== "withdrawn" && (
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("Withdraw this application?"))
                        void mutate(
                          `applications/me/${item.id}/withdrawal`,
                          "PUT",
                        );
                    }}
                  >
                    Withdraw application
                  </button>
                )}
                <details className="mt-2">
                  <summary>Messages</summary>
                  <DeveloperRecruitmentConversation
                    path={`${base}/applications/me/${item.id}/messages`}
                    readonly={!write || item.stage === "withdrawn"}
                  />
                </details>
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            count={applications.length}
            setPage={(next) => navigate(tab, next)}
          />
        </>
      )}
      {!loading && tab !== "applications" && (
        <>
          {!jobs.length && <p>No vacancies on this page.</p>}
          <ul className="grid gap-3 md:grid-cols-2">
            {jobs.map((job) => (
              <li
                className="space-y-2 rounded border p-4 break-words"
                key={job.id}
              >
                <h2 className="font-semibold">{job.title}</h2>
                <p>
                  {[job.company, job.modality, job.contractKind, job.location]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="whitespace-pre-wrap">{job.description}</p>
                {!!job.skills.length && (
                  <p className="text-sm">{job.skills.join(", ")}</p>
                )}
                {job.requirements?.yearsExperience != null && (
                  <p className="text-sm">
                    Expected experience · {job.requirements.yearsExperience}{" "}
                    years
                  </p>
                )}
                {!!job.requirements?.languages?.length && (
                  <p className="text-sm">
                    Languages · {job.requirements.languages.join(", ")}
                  </p>
                )}
                {(job.requirements?.salaryFromCents != null ||
                  job.requirements?.salaryToCents != null) && (
                  <p className="text-sm">
                    Salary ·{" "}
                    {[
                      job.requirements?.salaryFromCents,
                      job.requirements?.salaryToCents,
                    ]
                      .filter((value) => value != null)
                      .map((value) =>
                        new Intl.NumberFormat(undefined, {
                          style: "currency",
                          currency: "EUR",
                        }).format(value / 100),
                      )
                      .join(" – ")}
                  </p>
                )}
                {job.closesOn && (
                  <p className="text-sm">Deadline · {job.closesOn}</p>
                )}
                {tab === "vacancies" ? (
                  <>
                    <p>
                      {job.state} · {job.applicantCount} applicants
                    </p>
                    <button className={button} onClick={() => setEditor(job)}>
                      Edit vacancy
                    </button>{" "}
                    <button
                      className={button}
                      onClick={() => {
                        setActive(job);
                        setQueue([]);
                        setQueuePage(1);
                        setCandidateId("");
                        setSuggestions([]);
                      }}
                    >
                      Review applicants
                    </button>
                  </>
                ) : (
                  write && (
                    <button
                      className={button}
                      onClick={() => {
                        setActive(job);
                        setResumes([]);
                        setMessage("");
                        void organizationRequest<Resume[]>(`${prefix}/resumes`)
                          .then(setResumes)
                          .catch(() =>
                            setMessage("Create a profile before applying."),
                          );
                      }}
                    >
                      Apply
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            count={jobs.length}
            setPage={(next) => navigate(tab, next)}
          />
        </>
      )}
      {active && tab === "openings" && (
        <form
          key={active.id}
          className="grid gap-3 rounded border p-4"
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            void mutate(`openings/${active.id}/applications`, "POST", {
              resumeId: String(values.get("resumeId") ?? "") || null,
              introduction: String(values.get("introduction") ?? ""),
            }).then((saved) => {
              if (saved) setActive(undefined);
            });
          }}
        >
          <h2 className="font-semibold">Apply for {active.title}</h2>
          <Field label="CV to share with this employer">
            <select name="resumeId" className={fieldClass}>
              <option value="">Share my name and introduction only</option>
              {resumes.map((resume) => (
                <option key={resume.id} value={resume.id}>
                  {resume.configuration.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Introduction to this employer">
            <textarea
              name="introduction"
              className={fieldClass}
              maxLength={2000}
            />
          </Field>
          <div className="flex gap-2">
            <button className={button} disabled={busy}>
              Submit application
            </button>
            <button
              type="button"
              className={button}
              onClick={() => setActive(undefined)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {active && tab === "vacancies" && (
        <section className="space-y-3 rounded border p-4">
          <h2 className="font-semibold">Applicants for {active.title}</h2>
          <ul className="space-y-2">
            {queue.map((item) => (
              <li key={item.id}>
                <button
                  className={button}
                  onClick={() => setCandidateId(item.id)}
                >
                  {item.name} · {item.stage}
                </button>
              </li>
            ))}
          </ul>
          {!queue.length && <p>No applications on this page.</p>}
          <Pager page={queuePage} count={queue.length} setPage={setQueuePage} />
          <details className="rounded border p-3">
            <summary>Professional recommendations</summary>
            <p className="text-sm">
              Based on exact matches between vacancy requirements and skills the
              professional has made public.
            </p>
            {!suggestions.length && <p>No recommendations available.</p>}
            <ul>
              {suggestions.map((item) => (
                <li key={item.publicId}>
                  <Link
                    className="underline"
                    href={`/developers/${item.publicId}`}
                  >
                    {item.name}
                  </Link>{" "}
                  · Matches {item.matchedSkills.join(", ")}
                  {item.contactAllowed && active.state === "published" && (
                    <form
                      className="flex flex-wrap gap-2 py-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const form = event.currentTarget;
                        const text = String(
                          new FormData(form).get("message") ?? "",
                        );
                        void mutate(
                          `vacancies/${active.id}/invitations/${item.publicId}`,
                          "POST",
                          { message: text },
                        ).then((saved) => {
                          if (saved) form.reset();
                        });
                      }}
                    >
                      <Field label="Invitation message">
                        <input
                          className={fieldClass}
                          name="message"
                          required
                          maxLength={1000}
                        />
                      </Field>
                      <button className={button} disabled={busy}>
                        Invite to apply
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </details>
          {current && (
            <section key={candidateId} className="space-y-3 border-t pt-3">
              <h3 className="font-semibold">
                {current.submission?.name ?? "Withdrawn application"}
              </h3>
              <p className="whitespace-pre-wrap">
                {current.submission?.introduction}
              </p>
              {current.submission?.cv && (
                <SubmittedCv cv={current.submission.cv} />
              )}
              {current.interviewAt && (
                <p>
                  Interview · {new Date(current.interviewAt).toLocaleString()}
                </p>
              )}
              {current.stage !== "withdrawn" && (
                <StageForm
                  currentStage={current.stage}
                  busy={busy}
                  save={(stage, interviewAt) =>
                    mutate(`candidates/${candidateId}/stage`, "PUT", {
                      stage,
                      interviewAt,
                    })
                  }
                />
              )}
              <DeveloperRecruitmentConversation
                key={candidateId}
                path={`${base}/candidates/${candidateId}/messages`}
                readonly={current.stage === "withdrawn"}
              />
              <h4 className="font-semibold">Private notes and evaluations</h4>
              <form
                className="grid gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const values = new FormData(form);
                  void mutate(`candidates/${candidateId}/notes`, "POST", {
                    note: String(values.get("note") ?? ""),
                    score: values.get("score")
                      ? Number(values.get("score"))
                      : null,
                  }).then((saved) => {
                    if (saved) form.reset();
                  });
                }}
              >
                <Field label="Private note">
                  <textarea
                    className={fieldClass}
                    name="note"
                    maxLength={3000}
                    required
                  />
                </Field>
                <Field label="Evaluation (optional)">
                  <input
                    className={fieldClass}
                    name="score"
                    type="number"
                    min={1}
                    max={5}
                  />
                </Field>
                <button className={button} disabled={busy}>
                  Add private note
                </button>
              </form>
              <ul>
                {current.notes.map((note) => (
                  <li
                    className="whitespace-pre-wrap break-words"
                    key={note.sequence}
                  >
                    {note.note}
                    {note.score ? ` · ${note.score}/5` : ""}
                  </li>
                ))}
              </ul>
              <details>
                <summary>Stage history</summary>
                <ul>
                  {current.history.map((entry) => (
                    <li key={entry.sequence}>
                      {entry.stage} ·{" "}
                      {new Date(entry.createdAt).toLocaleString()}
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}
        </section>
      )}
    </section>
  );
}

function StageForm({
  currentStage,
  busy,
  save,
}: {
  currentStage: string;
  busy: boolean;
  save: (stage: string, interviewAt: string | null) => Promise<boolean>;
}) {
  const [stage, setStage] = useState(currentStage);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const time = new FormData(event.currentTarget).get("interviewAt");
        void save(
          stage,
          typeof time === "string" && time
            ? new Date(time).toISOString()
            : null,
        );
      }}
    >
      <Field label="Stage">
        <select
          className={fieldClass}
          value={stage}
          onChange={(event) => setStage(event.target.value)}
        >
          {options(stages)}
        </select>
      </Field>
      {stage === "interview" && (
        <Field label="Interview date and time (local)">
          <input
            className={fieldClass}
            type="datetime-local"
            name="interviewAt"
            required
          />
        </Field>
      )}
      <button className={button} disabled={busy}>
        Update stage
      </button>
    </form>
  );
}
