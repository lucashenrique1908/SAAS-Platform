import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { serverCommerceRequest } from "@/lib/server-commerce";
import { Projects, type Project } from "./projects";

type WorkspaceParams = Promise<{ slug: string }>;

async function ExternalProjects({ params }: { params: WorkspaceParams }) {
  const { slug } = await params;
  const response = await serverCommerceRequest(
    `/organizations/${encodeURIComponent(slug)}/external-projects`,
  );
  if (!response || response.status === 401) redirect("/login");
  if (response.status === 403 || response.status === 404) notFound();
  if (!response.ok) {
    return (
      <p role="alert">
        Falha ao consultar os projetos externos (HTTP {response.status}).
      </p>
    );
  }
  const projects = (await response.json()) as Project[];
  return <Projects key={slug} slug={slug} initialProjects={projects} />;
}

export default function ExternalProjectsPage({
  params,
}: {
  params: WorkspaceParams;
}) {
  return (
    <Suspense fallback={<p role="status">A consultar os projetos…</p>}>
      <ExternalProjects params={params} />
    </Suspense>
  );
}
