"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useWorkspace } from "@/components/workspace/workspace-shell";
import { organizationRequest } from "@/lib/auth-api";
import { DeveloperPortalActivity } from "./developer-portal-activity";
import { DeveloperCommercialDocuments } from "./developer-commercial-documents";
import { DeveloperTeams } from "./developer-teams";
import {
  DeveloperIterations,
  DeveloperTaskComments,
  type WorkIteration,
} from "./developer-task-collaboration";

type Client = {
  id: string;
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  notes?: string;
  archived: boolean;
  projectCount: number;
};
type Project = {
  id: string;
  name: string;
  description?: string;
  objective?: string;
  clientId?: string;
  startsOn?: string;
  dueOn?: string;
  status: string;
  progress: number;
  budgetCents?: number;
};
type Task = {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority: string;
  dueOn?: string;
  assigneeId?: string;
  position: number;
  parentId?: string;
  blockedById?: string;
  iterationId?: string;
  startsOn?: string;
  completedAt?: string;
};
type Member = { id: string; email: string };
type Delivery = {
  id: string;
  title: string;
  dueOn?: string;
  published: boolean;
};
type Detail = {
  tasks: Task[];
  members: Member[];
  deliveries: Delivery[];
  iterations: WorkIteration[];
  history: { sequence: string; event: string; occurredAt: string }[];
};
type Entry = {
  id: string;
  category: string;
  status: string;
  amountCents: number;
  currency: string;
  effectiveAt: string;
  kind: string;
  rootId?: string;
  portalShared?: boolean;
};
type Finance = {
  entries: Entry[];
  available: Entry[];
  totals: {
    currency: string;
    received: string;
    pending: string;
    expenses: string;
  }[];
};
const projectStates = [
  "planned",
  "active",
  "review",
  "completed",
  "suspended",
  "cancelled",
  "archived",
];
const taskStates = ["backlog", "active", "review", "done"];
const button = "rounded-md border px-3 py-2 text-sm disabled:opacity-50";
const fieldClass = "rounded-md border bg-background p-2";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      {children}
    </label>
  );
}
function Input({
  name,
  label,
  value,
  type = "text",
  required = false,
  maxLength,
}: {
  name: string;
  label: string;
  value?: string | number;
  type?: string;
  required?: boolean;
  maxLength?: number;
}) {
  return (
    <Field label={label}>
      <input
        className={fieldClass}
        name={name}
        defaultValue={value ?? ""}
        type={type}
        required={required}
        maxLength={maxLength}
        min={type === "number" ? 0 : undefined}
      />
    </Field>
  );
}
function Select({
  name,
  label,
  value,
  children,
}: {
  name: string;
  label: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <Field label={label}>
      <select className={fieldClass} name={name} defaultValue={value ?? ""}>
        {children}
      </select>
    </Field>
  );
}
function options(values: string[]) {
  return values.map((value) => (
    <option key={value} value={value}>
      {value}
    </option>
  ));
}
function payload(event: FormEvent<HTMLFormElement>, numbers: string[] = []) {
  const fields = new FormData(event.currentTarget);
  return Object.fromEntries(
    [...fields].map(([key, value]) => [
      key,
      value === "" ? null : numbers.includes(key) ? Number(value) : value,
    ]),
  );
}
function cents(value: string | number, currency: string) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).format(Number(value) / 100);
}

export function DeveloperOperations({ slug }: { slug: string }) {
  const { role, permissions } = useWorkspace();
  const manager = role !== "member";
  const base = `${encodeURIComponent(slug)}/developer/work`;
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>();
  const [candidates, setCandidates] = useState<Member[]>([]);
  const [selected, setSelected] = useState("");
  const [view, setView] = useState<{
    id: string;
    detail: Detail;
    finance?: Finance;
  }>();
  const [editor, setEditor] = useState<"client" | "project" | "task">();
  const [client, setClient] = useState<Client>();
  const [task, setTask] = useState<Task>();
  const [editProject, setEditProject] = useState<Project>();
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [iterationFilter, setIterationFilter] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [taskComments, setTaskComments] = useState("");
  const [clientHistory, setClientHistory] = useState<{
    id: string;
    projects: Project[];
  }>();
  const [board, setBoard] = useState(false);
  const [paying, setPaying] = useState("");
  const [portfolioDraft, setPortfolioDraft] = useState(false);
  const paymentRequest = useRef<{ signature: string; key: string }>(null);
  const [financeQuery, setFinanceQuery] = useState("");
  const [delivery, setDelivery] = useState<Delivery>();
  const [portalLink, setPortalLink] = useState<{
    projectId: string;
    url: string;
  }>();

  useEffect(() => {
    let active = true;
    Promise.all([
      organizationRequest<Project[]>(`${base}/projects`),
      manager
        ? organizationRequest<Client[]>(`${base}/clients`)
        : Promise.resolve([]),
      manager
        ? organizationRequest<Member[]>(`${base}/candidates`)
        : Promise.resolve([]),
    ])
      .then(([nextProjects, nextClients, nextMembers]) => {
        if (!active) return;
        setProjects(nextProjects);
        setClients(nextClients);
        setCandidates(nextMembers);
      })
      .catch((error: unknown) => {
        if (active)
          setMessage(
            error instanceof Error ? error.message : "Could not load projects.",
          );
      });
    return () => {
      active = false;
    };
  }, [base, manager, version]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    Promise.all([
      organizationRequest<Detail>(`${base}/projects/${selected}`),
      manager
        ? organizationRequest<Finance>(
            `${base}/projects/${selected}/finance?${financeQuery}`,
          )
        : Promise.resolve(undefined),
    ])
      .then(([detail, finance]) => {
        if (active) setView({ id: selected, detail, finance });
      })
      .catch((error: unknown) => {
        if (active)
          setMessage(
            error instanceof Error ? error.message : "Could not load project.",
          );
      });
    return () => {
      active = false;
    };
  }, [base, manager, selected, version, financeQuery]);

  async function mutate(
    path: string,
    method: string,
    body?: object,
    close = false,
  ) {
    setBusy(true);
    setMessage("");
    try {
      await organizationRequest(`${base}/${path}`, {
        method,
        body: body && JSON.stringify(body),
      });
      if (close) setEditor(undefined);
      setVersion((previous) => previous + 1);
      setMessage("Changes saved.");
      return true;
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not save changes.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function changePortal(issue: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const { token } = await organizationRequest<{ token: string | null }>(
        `${base}/projects/${selected}/portal`,
        { method: issue ? "POST" : "DELETE" },
      );
      setPortalLink(
        token
          ? {
              projectId: selected,
              url: new URL(`/client-project/${token}`, window.location.origin)
                .href,
            }
          : undefined,
      );
      setVersion((previous) => previous + 1);
      setMessage(issue ? "Client link created." : "Client link revoked.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not change portal access.",
      );
    } finally {
      setBusy(false);
    }
  }

  const project = projects?.find((item) => item.id === selected);
  const projectPath = `projects/${selected}`;
  const detail = view?.id === selected ? view.detail : undefined;
  const finance = view?.id === selected ? view.finance : undefined;
  const canEditTasks =
    (manager || permissions.includes("developer:write")) &&
    project?.status !== "archived";
  const tasks = (detail?.tasks ?? []).filter(
    (item) =>
      (!priority || item.priority === priority) &&
      (!iterationFilter || item.iterationId === iterationFilter) &&
      (!assigneeFilter || item.assigneeId === assigneeFilter) &&
      (!stateFilter || item.status === stateFilter) &&
      `${item.title} ${item.description ?? ""}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  function taskList(items: Task[]) {
    return (
      <ul className="space-y-2">
        {items.map((item) => (
          <li className="rounded border p-3" key={item.id}>
            <p className="font-medium break-words">{item.title}</p>
            <p className="text-sm text-muted-foreground">
              {item.status} · {item.priority}
              {item.dueOn ? ` · ${item.dueOn}` : ""}
            </p>
            {item.parentId && (
              <p className="text-sm">
                Subtask of{" "}
                {detail?.tasks.find((task) => task.id === item.parentId)
                  ?.title ?? "another task"}
              </p>
            )}
            {item.blockedById && (
              <p className="text-sm">
                Depends on{" "}
                {detail?.tasks.find((task) => task.id === item.blockedById)
                  ?.title ?? "another task"}
              </p>
            )}
            <button
              type="button"
              className={button}
              onClick={() =>
                setTaskComments((value) => (value === item.id ? "" : item.id))
              }
            >
              Comments
            </button>
            {taskComments === item.id && (
              <DeveloperTaskComments
                key={item.id}
                path={`${base}/${projectPath}/tasks/${item.id}/comments`}
                members={detail?.members ?? []}
                readonly={!canEditTasks}
              />
            )}
            {canEditTasks && (
              <button
                className={button}
                disabled={busy}
                onClick={() => {
                  setTask(item);
                  setEditor("task");
                }}
              >
                Edit task
              </button>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <h1 className="text-3xl font-semibold">Freelance projects</h1>
      {message && <p role="status">{message}</p>}
      {!projects && !message && <p role="status">Loading projects…</p>}
      {manager && (
        <div className="flex flex-wrap gap-2">
          <button
            className={button}
            disabled={busy}
            onClick={() => {
              setEditProject(undefined);
              setEditor("project");
            }}
          >
            New project
          </button>
          <button
            className={button}
            disabled={busy}
            onClick={() => {
              setClient(undefined);
              setEditor("client");
            }}
          >
            New client
          </button>
        </div>
      )}
      {editor === "client" && (
        <form
          className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
          key={client?.id ?? "new-client"}
          onSubmit={(event) => {
            event.preventDefault();
            const body = payload(event);
            void mutate(
              client ? `clients/${client.id}` : "clients",
              client ? "PUT" : "POST",
              { ...body, archived: body.archived === "true" },
              true,
            );
          }}
        >
          <Input
            name="name"
            label="Client name"
            value={client?.name}
            required
            maxLength={120}
          />
          <Input
            name="company"
            label="Company"
            value={client?.company}
            maxLength={120}
          />
          <Input
            name="email"
            label="Email"
            value={client?.email}
            type="email"
            maxLength={320}
          />
          <Input
            name="phone"
            label="Phone"
            value={client?.phone}
            type="tel"
            maxLength={40}
          />
          <Field label="Private notes">
            <textarea
              className={fieldClass}
              name="notes"
              defaultValue={client?.notes ?? ""}
              maxLength={4000}
            />
          </Field>
          <Select
            name="archived"
            label="Client status"
            value={String(client?.archived ?? false)}
          >
            <option value="false">Active</option>
            <option value="true">Archived</option>
          </Select>
          <button className={button} disabled={busy}>
            Save client
          </button>
          <button
            className={button}
            type="button"
            onClick={() => setEditor(undefined)}
          >
            Cancel
          </button>
        </form>
      )}
      {editor === "project" && (
        <form
          className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
          key={editProject?.id ?? "new-project"}
          onSubmit={(event) => {
            event.preventDefault();
            void mutate(
              editProject ? `projects/${editProject.id}` : "projects",
              editProject ? "PUT" : "POST",
              payload(event, ["progress", "budgetCents"]),
              true,
            );
          }}
        >
          <Input
            name="name"
            label="Project name"
            value={editProject?.name}
            required
            maxLength={160}
          />
          <Select name="clientId" label="Client" value={editProject?.clientId}>
            <option value="">None</option>
            {clients
              .filter(
                (item) => !item.archived || item.id === editProject?.clientId,
              )
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </Select>
          <Field label="Description">
            <textarea
              className={fieldClass}
              name="description"
              defaultValue={editProject?.description ?? ""}
              maxLength={4000}
            />
          </Field>
          <Field label="Objective">
            <textarea
              className={fieldClass}
              name="objective"
              defaultValue={editProject?.objective ?? ""}
              maxLength={1500}
            />
          </Field>
          <Input
            name="startsOn"
            label="Start date"
            type="date"
            value={editProject?.startsOn}
          />
          <Input
            name="dueOn"
            label="Deadline"
            type="date"
            value={editProject?.dueOn}
          />
          <Select
            name="status"
            label="Status"
            value={editProject?.status ?? "planned"}
          >
            {options(projectStates)}
          </Select>
          <Input
            name="progress"
            label="Progress (%)"
            type="number"
            value={editProject?.progress ?? 0}
            required
          />
          <Input
            name="budgetCents"
            label="Budget (EUR cents)"
            type="number"
            value={editProject?.budgetCents}
          />
          <div className="flex gap-2">
            <button className={button} disabled={busy}>
              Save project
            </button>
            <button
              className={button}
              type="button"
              onClick={() => setEditor(undefined)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {manager && (
        <details className="rounded-lg border p-4">
          <summary>Clients ({clients.length})</summary>
          {clients.length === 0 && (
            <p className="mt-2 text-sm">No clients recorded.</p>
          )}
          <ul className="mt-2 space-y-2">
            {clients.map((item) => (
              <li className="flex flex-wrap items-center gap-2" key={item.id}>
                <button
                  className={button}
                  onClick={() => {
                    setClient(item);
                    setEditor("client");
                  }}
                >
                  Edit {item.name}
                </button>
                <button
                  className={button}
                  onClick={() => {
                    void organizationRequest<Project[]>(
                      `${base}/clients/${item.id}/projects`,
                    )
                      .then((projects) =>
                        setClientHistory({ id: item.id, projects }),
                      )
                      .catch(() =>
                        setMessage("Could not load client project history."),
                      );
                  }}
                >
                  Project history
                </button>
                {clientHistory?.id === item.id && (
                  <ul className="w-full">
                    {clientHistory.projects.map((project) => (
                      <li key={project.id}>
                        {project.name} · {project.status}
                        {project.dueOn ? ` · ${project.dueOn}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
                <span className="text-sm text-muted-foreground">
                  {item.projectCount} projects
                  {item.archived ? " · archived" : ""}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {manager && (
        <DeveloperTeams
          base={base}
          project={selected}
          members={candidates}
          readonly={project?.status === "archived"}
          onChange={() => setVersion((previous) => previous + 1)}
        />
      )}
      {projects?.length === 0 && <p>No projects available.</p>}
      {!!projects?.length && (
        <label className="grid gap-1 text-sm">
          Project
          <select
            className={fieldClass}
            value={selected}
            onChange={(event) => {
              setSelected(event.target.value);
              setEditor(undefined);
              setDelivery(undefined);
              setPortalLink(undefined);
              setPaying("");
              setPortfolioDraft(false);
              setTaskComments("");
              setIterationFilter("");
              setAssigneeFilter("");
              setStateFilter("");
              setFinanceQuery("");
              setMessage("");
            }}
          >
            <option value="">Select a project</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.status}
              </option>
            ))}
          </select>
        </label>
      )}
      {project && (
        <article className="space-y-4 rounded-lg border p-4">
          <header className="space-y-2">
            <h2 className="text-xl font-semibold">{project.name}</h2>
            <p>{project.description}</p>
            <p>{project.objective}</p>
            <p className="text-sm">
              {project.status} · {project.progress}% complete
              {project.dueOn ? ` · Due ${project.dueOn}` : ""}
            </p>
            {manager && (
              <button
                className={button}
                onClick={() => {
                  setEditProject(project);
                  setEditor("project");
                }}
              >
                Edit project
              </button>
            )}
            {(manager || permissions.includes("developer:write")) && (
              <button
                type="button"
                className={button}
                onClick={() => setPortfolioDraft((value) => !value)}
              >
                Create private portfolio draft
              </button>
            )}
            {portfolioDraft && (
              <form
                key={project.id}
                className="grid gap-2 rounded border p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const values = new FormData(event.currentTarget);
                  setBusy(true);
                  setMessage("");
                  void organizationRequest(
                    `${encodeURIComponent(slug)}/developer/projects`,
                    {
                      method: "POST",
                      body: JSON.stringify({
                        name: values.get("name"),
                        description: values.get("description"),
                        isPublic: false,
                      }),
                    },
                  )
                    .then(() => {
                      setPortfolioDraft(false);
                      setMessage("Private portfolio draft created.");
                    })
                    .catch((error: unknown) =>
                      setMessage(
                        error instanceof Error
                          ? error.message
                          : "Could not create portfolio draft.",
                      ),
                    )
                    .finally(() => setBusy(false));
                }}
              >
                <Input
                  name="name"
                  label="Portfolio title"
                  value={project.name}
                  required
                  maxLength={180}
                />
                <Field label="Summary for your portfolio">
                  <textarea
                    name="description"
                    className={fieldClass}
                    required
                    maxLength={10000}
                  />
                </Field>
                <button className={button} disabled={busy}>
                  Save private draft
                </button>
              </form>
            )}
          </header>
          {!detail && !message && <p role="status">Loading project…</p>}
          {detail && (
            <>
              <section className="space-y-2">
                <h3 className="font-semibold">Project team</h3>
                <ul className="space-y-1">
                  {detail.members.map((member) => (
                    <li
                      className="flex flex-wrap items-center gap-2"
                      key={member.id}
                    >
                      {member.email}
                      {manager && project.status !== "archived" && (
                        <button
                          className={button}
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                "Remove this member from the project?",
                              )
                            )
                              void mutate(
                                `${projectPath}/members/${member.id}`,
                                "DELETE",
                              );
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {!detail.members.length && (
                  <p className="text-sm">No project members assigned.</p>
                )}
                {manager && project.status !== "archived" && (
                  <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const user = new FormData(event.currentTarget).get(
                        "member",
                      );
                      if (user)
                        void mutate(
                          `${projectPath}/members/${String(user)}`,
                          "PUT",
                        );
                    }}
                  >
                    <Select name="member" label="Add member">
                      <option value="">Choose a member</option>
                      {candidates
                        .filter(
                          (candidate) =>
                            !detail.members.some(
                              (item) => item.id === candidate.id,
                            ),
                        )
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.email}
                          </option>
                        ))}
                    </Select>
                    <button className={button} disabled={busy}>
                      Add
                    </button>
                  </form>
                )}
              </section>
              <DeveloperIterations
                path={`${base}/${projectPath}`}
                iterations={detail.iterations}
                readonly={!manager || project.status === "archived"}
                onChange={() => setVersion((previous) => previous + 1)}
              />
              <section className="space-y-3">
                <h3 className="font-semibold">Tasks</h3>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="grid gap-1 text-sm">
                    Search tasks
                    <input
                      className={fieldClass}
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    Priority
                    <select
                      className={fieldClass}
                      value={priority}
                      onChange={(event) => setPriority(event.target.value)}
                    >
                      <option value="">All</option>
                      {options(["low", "normal", "high"])}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">
                    Sprint filter
                    <select
                      className={fieldClass}
                      value={iterationFilter}
                      onChange={(event) =>
                        setIterationFilter(event.target.value)
                      }
                    >
                      <option value="">All sprints</option>
                      {detail.iterations.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">
                    Assignee filter
                    <select
                      className={fieldClass}
                      value={assigneeFilter}
                      onChange={(event) =>
                        setAssigneeFilter(event.target.value)
                      }
                    >
                      <option value="">All assignees</option>
                      {detail.members.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.email}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">
                    Task status filter
                    <select
                      className={fieldClass}
                      value={stateFilter}
                      onChange={(event) => setStateFilter(event.target.value)}
                    >
                      <option value="">All statuses</option>
                      {options(taskStates)}
                    </select>
                  </label>
                  <button
                    className={button}
                    aria-pressed={board}
                    onClick={() => setBoard((value) => !value)}
                  >
                    Board view
                  </button>
                  {canEditTasks && (
                    <button
                      className={button}
                      onClick={() => {
                        setTask(undefined);
                        setEditor("task");
                      }}
                    >
                      New task
                    </button>
                  )}
                </div>
                {editor === "task" && (
                  <form
                    className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
                    key={task?.id ?? "new-task"}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void mutate(
                        task
                          ? `${projectPath}/tasks/${task.id}`
                          : `${projectPath}/tasks`,
                        task ? "PUT" : "POST",
                        payload(event, ["position"]),
                        true,
                      );
                    }}
                  >
                    <Input
                      name="title"
                      label="Title"
                      value={task?.title}
                      required
                      maxLength={160}
                    />
                    <Field label="Description">
                      <textarea
                        className={fieldClass}
                        name="description"
                        defaultValue={task?.description ?? ""}
                        maxLength={4000}
                      />
                    </Field>
                    <Select
                      name="assigneeId"
                      label="Responsible member"
                      value={task?.assigneeId}
                    >
                      <option value="">Unassigned</option>
                      {detail.members.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.email}
                        </option>
                      ))}
                    </Select>
                    <Input
                      name="dueOn"
                      label="Deadline"
                      type="date"
                      value={task?.dueOn}
                    />
                    <Select
                      name="status"
                      label="Task status"
                      value={task?.status ?? "backlog"}
                    >
                      {options(taskStates)}
                    </Select>
                    <Input
                      name="startsOn"
                      label="Task start date"
                      type="date"
                      value={task?.startsOn}
                    />
                    <Select
                      name="parentId"
                      label="Parent task"
                      value={task?.parentId}
                    >
                      <option value="">None</option>
                      {detail.tasks
                        .filter(
                          (item) => item.id !== task?.id && !item.parentId,
                        )
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.title}
                          </option>
                        ))}
                    </Select>
                    <Select
                      name="blockedById"
                      label="Blocking task"
                      value={task?.blockedById}
                    >
                      <option value="">None</option>
                      {detail.tasks
                        .filter((item) => item.id !== task?.id)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.title}
                          </option>
                        ))}
                    </Select>
                    <Select
                      name="iterationId"
                      label="Sprint"
                      value={task?.iterationId}
                    >
                      <option value="">Backlog</option>
                      {detail.iterations.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </Select>
                    <Select
                      name="priority"
                      label="Priority"
                      value={task?.priority ?? "normal"}
                    >
                      {options(["low", "normal", "high"])}
                    </Select>
                    <Input
                      name="position"
                      label="Position"
                      type="number"
                      value={task?.position ?? 0}
                      required
                    />
                    <div className="flex items-end gap-2">
                      <button className={button} disabled={busy}>
                        Save task
                      </button>
                      <button
                        className={button}
                        type="button"
                        onClick={() => setEditor(undefined)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
                {tasks.length === 0 && <p>No tasks match.</p>}
                {board ? (
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                    {taskStates.map((state) => (
                      <section key={state} className="space-y-2">
                        <h4 className="font-medium capitalize">{state}</h4>
                        {taskList(
                          tasks.filter((item) => item.status === state),
                        )}
                      </section>
                    ))}
                  </div>
                ) : (
                  taskList(tasks)
                )}
              </section>
              {finance && (
                <section className="space-y-2">
                  <h3 className="font-semibold">Project finance</h3>
                  <form
                    key={selected}
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      const from = String(form.get("from") ?? "");
                      const to = String(form.get("to") ?? "");
                      const status = String(form.get("status") ?? "");
                      if (from && to && from > to) {
                        setMessage(
                          "The end date must be on or after the start date.",
                        );
                        return;
                      }
                      const query = new URLSearchParams();
                      if (from) query.set("from", from);
                      if (to) query.set("to", to);
                      if (status) query.set("status", status);
                      setMessage("");
                      setFinanceQuery(query.toString());
                    }}
                  >
                    <Input name="from" label="From" type="date" />
                    <Input name="to" label="To" type="date" />
                    <Select name="status" label="Movement status">
                      <option value="">All statuses</option>
                      {options(["SETTLED", "PENDING", "VOIDED", "REVERSAL"])}
                    </Select>
                    <button className={button}>Apply filters</button>
                  </form>
                  {project.budgetCents != null && (
                    <p>Budget: {cents(project.budgetCents, "EUR")}</p>
                  )}
                  {finance.totals.map((total) => (
                    <p key={total.currency}>
                      Received {cents(total.received, total.currency)} · Pending{" "}
                      {cents(total.pending, total.currency)} · Expenses{" "}
                      {cents(total.expenses, total.currency)} · Net{" "}
                      {cents(
                        String(BigInt(total.received) - BigInt(total.expenses)),
                        total.currency,
                      )}
                    </p>
                  ))}
                  <Link
                    className="underline"
                    href={`/workspace/${encodeURIComponent(slug)}/finance`}
                  >
                    Open Finance
                  </Link>
                  {project.status !== "archived" && (
                    <form
                      className="flex flex-wrap items-end gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const entry = new FormData(event.currentTarget).get(
                          "entry",
                        );
                        if (entry)
                          void mutate(
                            `${projectPath}/finance/${encodeURIComponent(String(entry).trim())}`,
                            "PUT",
                          );
                      }}
                    >
                      <Select name="entry" label="Unlinked Developer entry">
                        <option value="">Select an entry</option>
                        {finance.available.map((entry) => (
                          <option key={entry.id} value={entry.id}>
                            {new Date(entry.effectiveAt).toLocaleDateString()} ·{" "}
                            {entry.category} ·{" "}
                            {cents(entry.amountCents, entry.currency)}
                          </option>
                        ))}
                      </Select>
                      <button
                        className={button}
                        disabled={busy || finance.available.length === 0}
                      >
                        Link entry
                      </button>
                    </form>
                  )}
                  <ul>
                    {finance.entries.map((entry) => (
                      <li key={entry.id} className="space-y-2 py-2">
                        {entry.category} · {entry.status} ·{" "}
                        {cents(entry.amountCents, entry.currency)}
                        {project.status !== "archived" &&
                          entry.kind === "INCOME" &&
                          entry.rootId &&
                          ["PENDING", "SETTLED"].includes(entry.status) && (
                            <button
                              type="button"
                              className={button}
                              disabled={busy}
                              onClick={() =>
                                void mutate(
                                  `${projectPath}/portal/finance/${entry.rootId}`,
                                  "PUT",
                                  { published: !entry.portalShared },
                                )
                              }
                            >
                              {entry.portalShared
                                ? "Stop sharing income"
                                : "Share income with client"}
                            </button>
                          )}
                        {project.status !== "archived" &&
                          entry.kind === "INCOME" &&
                          entry.status === "PENDING" && (
                            <button
                              type="button"
                              className={button}
                              disabled={busy}
                              onClick={() => setPaying(entry.id)}
                            >
                              Record payment
                            </button>
                          )}
                        {paying === entry.id && entry.status === "PENDING" && (
                          <form
                            className="flex flex-wrap items-end gap-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              const values = new FormData(event.currentTarget);
                              const amountCents = Number(
                                values.get("amountCents"),
                              );
                              const date = String(values.get("date"));
                              const method =
                                String(values.get("method") ?? "").trim() ||
                                undefined;
                              const signature = JSON.stringify([
                                entry.id,
                                amountCents,
                                date,
                                method,
                              ]);
                              if (
                                paymentRequest.current?.signature !== signature
                              ) {
                                paymentRequest.current = {
                                  signature,
                                  key: crypto.randomUUID(),
                                };
                              }
                              void mutate(
                                `${projectPath}/finance/${entry.id}/payments`,
                                "POST",
                                {
                                  amountCents,
                                  date,
                                  method,
                                  requestKey: paymentRequest.current.key,
                                },
                              ).then((saved) => {
                                if (saved) {
                                  paymentRequest.current = null;
                                  setPaying("");
                                }
                              });
                            }}
                          >
                            <Field label="Payment in cents">
                              <input
                                className={fieldClass}
                                type="number"
                                name="amountCents"
                                min={1}
                                max={entry.amountCents}
                                required
                              />
                            </Field>
                            <Input
                              name="date"
                              label="Payment date"
                              type="date"
                              required
                            />
                            <Input
                              name="method"
                              label="Payment method"
                              maxLength={80}
                            />
                            <button className={button} disabled={busy}>
                              Save payment
                            </button>
                            <button
                              className={button}
                              type="button"
                              onClick={() => setPaying("")}
                            >
                              Cancel
                            </button>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section className="space-y-2">
                <h3 className="font-semibold">Deliveries</h3>
                <ul className="space-y-2">
                  {detail.deliveries.map((item) => (
                    <li
                      className="flex flex-wrap items-center gap-2"
                      key={item.id}
                    >
                      {item.title} · {item.published ? "Shared" : "Private"}
                      {item.dueOn ? ` · ${item.dueOn}` : ""}
                      {manager && project.status !== "archived" && (
                        <button
                          className={button}
                          onClick={() => setDelivery(item)}
                        >
                          Edit
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {detail.deliveries.length === 0 && (
                  <p>No deliveries recorded.</p>
                )}
                {manager && project.status !== "archived" && (
                  <>
                    <form
                      key={delivery?.id ?? "new-delivery"}
                      className="flex flex-wrap items-end gap-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const body = payload(event);
                        void mutate(
                          delivery
                            ? `${projectPath}/deliveries/${delivery.id}`
                            : `${projectPath}/deliveries`,
                          delivery ? "PUT" : "POST",
                          { ...body, published: body.published === "on" },
                        ).then(() => setDelivery(undefined));
                      }}
                    >
                      <Input
                        name="title"
                        label="Delivery title"
                        value={delivery?.title}
                        required
                        maxLength={160}
                      />
                      <Input
                        name="dueOn"
                        label="Delivery deadline"
                        value={delivery?.dueOn}
                        type="date"
                      />
                      <label className="flex gap-2 text-sm">
                        <input
                          name="published"
                          type="checkbox"
                          defaultChecked={delivery?.published}
                        />
                        Share in portal
                      </label>
                      <button className={button} disabled={busy}>
                        {delivery ? "Update delivery" : "Add delivery"}
                      </button>
                      {delivery && (
                        <button
                          type="button"
                          className={button}
                          onClick={() => setDelivery(undefined)}
                        >
                          Cancel
                        </button>
                      )}
                    </form>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => void changePortal(true)}
                      >
                        Create or rotate client link
                      </button>
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm("Revoke the current client link?"))
                            void changePortal(false);
                        }}
                      >
                        Revoke client link
                      </button>
                    </div>
                    {portalLink?.projectId === selected && (
                      <label className="grid gap-1 text-sm">
                        Client link · expires in 30 days
                        <input
                          className={fieldClass}
                          readOnly
                          value={portalLink.url}
                          onFocus={(event) => event.target.select()}
                        />
                      </label>
                    )}
                  </>
                )}
              </section>
              {manager && (
                <DeveloperCommercialDocuments
                  key={`commercial:${selected}:${version}`}
                  path={`${base}/${projectPath}`}
                  readonly={project.status === "archived"}
                />
              )}
              {manager && (
                <DeveloperPortalActivity
                  key={`${selected}:${version}`}
                  audience={{ teamPath: `${base}/${projectPath}/portal` }}
                  readonly={project.status === "archived"}
                />
              )}
              <details>
                <summary>Recent project history</summary>
                <ul className="space-y-1">
                  {detail.history.map((item) => (
                    <li key={item.sequence}>
                      {item.event} ·{" "}
                      {new Date(item.occurredAt).toLocaleString()}
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </article>
      )}
    </section>
  );
}
