import { DeveloperApplications } from "@/components/developer/developer-applications";

export default async function ApplicationsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <DeveloperApplications key={slug} slug={slug} />;
}
