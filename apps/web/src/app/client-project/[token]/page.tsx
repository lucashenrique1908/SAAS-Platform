import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeveloperPortalActivity } from "@/components/developer/developer-portal-activity";

export const metadata = {
  title: "Client project",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type ClientProject = {
  name: string;
  status: string;
  progress: number;
  startsOn: string | null;
  dueOn: string | null;
  deliveries: { id: string; title: string; dueOn: string | null }[];
};

export default function ClientProjectPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-3xl p-6">
          <p role="status">Loading project…</p>
        </main>
      }
    >
      <ClientProjectContent params={params} />
    </Suspense>
  );
}

async function ClientProjectContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  if (!/^[\w-]{43}$/.test(token)) notFound();
  const api = process.env.API_BASE_URL ?? "http://localhost:3001";
  const response = await fetch(
    new URL(`/developer-client-portal/${encodeURIComponent(token)}`, api),
    {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    },
  ).catch(() => null);
  if (response?.status === 404) notFound();
  if (!response?.ok)
    return (
      <main className="mx-auto max-w-3xl p-6">
        <p role="status">Project temporarily unavailable. Try again shortly.</p>
      </main>
    );
  const project = (await response.json()) as ClientProject;
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold break-words">{project.name}</h1>
        <p className="capitalize">{project.status}</p>
        <label className="flex flex-col gap-1">
          Progress · {project.progress}%
          <progress className="w-full" value={project.progress} max={100} />
        </label>
        {project.startsOn && <p>Start: {project.startsOn}</p>}
        {project.dueOn && <p>Deadline: {project.dueOn}</p>}
      </header>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">Deliveries</h2>
        {project.deliveries.length === 0 && (
          <p>No deliveries have been published.</p>
        )}
        <ul className="space-y-2">
          {project.deliveries.map((item) => (
            <li className="rounded border p-3 break-words" key={item.id}>
              {item.title}
              {item.dueOn ? ` · ${item.dueOn}` : ""}
            </li>
          ))}
        </ul>
      </section>
      <DeveloperPortalActivity
        key={token}
        audience={{ token, deliveries: project.deliveries }}
      />
    </main>
  );
}
