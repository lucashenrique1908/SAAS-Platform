import { PublicDeveloperProfile } from "@/components/developer/public-profile";

export const instant = false;
export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PublicDeveloperPage({
  params,
}: {
  params: Promise<{ publicId: string }>;
}) {
  const { publicId } = await params;
  return <PublicDeveloperProfile key={publicId} publicId={publicId} />;
}
