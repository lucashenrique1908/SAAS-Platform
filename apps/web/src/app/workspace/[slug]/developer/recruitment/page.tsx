import { DeveloperRecruitment } from "@/components/developer/developer-recruitment";

export default async function RecruitmentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <DeveloperRecruitment key={slug} slug={slug} />;
}
