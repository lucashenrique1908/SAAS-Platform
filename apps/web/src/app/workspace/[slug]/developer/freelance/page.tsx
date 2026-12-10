import { DeveloperOperations } from "@/components/developer/developer-operations";

export default async function FreelancePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <DeveloperOperations key={slug} slug={slug} />;
}
