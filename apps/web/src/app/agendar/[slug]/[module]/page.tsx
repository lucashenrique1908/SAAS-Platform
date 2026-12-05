import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  type PublicBookingCatalog,
  PublicBookingForm,
} from "@/components/public-booking/public-booking-form";

export const metadata: Metadata = {
  title: "Agendamento",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

async function BookingContent({
  params,
}: {
  params: Promise<{ slug: string; module: string }>;
}) {
  await connection();
  const { slug, module } = await params;
  let catalog: PublicBookingCatalog | null | undefined;
  try {
    const target = new URL(
      `/public-booking/${encodeURIComponent(slug)}/${encodeURIComponent(module)}`,
      process.env.API_BASE_URL ?? "http://localhost:3001",
    );
    const response = await fetch(target, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      redirect: "manual",
    });
    if (response.ok) catalog = (await response.json()) as PublicBookingCatalog;
    else if (response.status === 404) catalog = null;
  } catch {
    // The client can retry temporary failures through the public proxy.
  }
  return (
    <PublicBookingForm slug={slug} module={module} initialCatalog={catalog} />
  );
}

export default function BookingPage({
  params,
}: {
  params: Promise<{ slug: string; module: string }>;
}) {
  return (
    <Suspense
      fallback={
        <p role="status" lang="pt-PT">
          A carregar o agendamento…
        </p>
      }
    >
      <BookingContent params={params} />
    </Suspense>
  );
}
