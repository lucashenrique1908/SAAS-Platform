"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { organizationRequest } from "@/lib/auth-api";

type Profile = {
  displayName: string;
  title: string | null;
  biography: string | null;
  location: string | null;
  githubUrl: string | null;
  linkedinUrl: string | null;
  websiteUrl: string | null;
  photoFileId: string | null;
  skills: Array<{ id: string }>;
};
type Overview = {
  openProjects: number;
  openTasks: number;
  upcomingProjects: number;
  savedResumes: number;
  openApplications: number;
  internalApplications: number;
  learningPlans: number;
  finance: { currency: string; received: string; pending: string }[] | null;
  recruitment: { openVacancies: number; activeCandidates: number } | null;
};

export function DeveloperWorkOverview({ slug }: { slug: string }) {
  const [data, setData] = useState<Overview>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    organizationRequest<Overview>(
      `${encodeURIComponent(slug)}/developer/work/overview`,
    )
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [slug]);
  if (!data)
    return (
      <p role="status">
        {error
          ? "Workspace indicators are unavailable."
          : "Loading workspace indicators…"}
      </p>
    );
  const base = `/workspace/${encodeURIComponent(slug)}/developer`;
  const indicators = [
    { label: "Open projects", value: data.openProjects, path: "freelance" },
    { label: "Pending tasks", value: data.openTasks, path: "freelance" },
    {
      label: "Deadlines in 14 days",
      value: data.upcomingProjects,
      path: "freelance",
    },
    { label: "Saved CVs", value: data.savedResumes, path: "cv" },
    {
      label: "Active applications",
      value: data.openApplications,
      path: "applications",
    },
    {
      label: "Active internal applications",
      value: data.internalApplications,
      path: "recruitment",
    },
    { label: "Study plans", value: data.learningPlans, path: "roadmap" },
    ...(data.recruitment
      ? [
          {
            label: "Published vacancies",
            value: data.recruitment.openVacancies,
            path: "recruitment",
          },
          {
            label: "Candidates in progress",
            value: data.recruitment.activeCandidates,
            path: "recruitment",
          },
        ]
      : []),
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {indicators.map(({ label, value, path }) => (
        <div className="rounded-lg border p-4" key={label}>
          <dt>
            <Link href={`${base}/${path}`} className="underline">
              {label}
            </Link>
          </dt>
          <dd className="mt-1 text-2xl font-semibold">{value}</dd>
        </div>
      ))}
      {data.finance?.map((row) => (
        <div className="rounded-lg border p-4" key={row.currency}>
          <dt>
            <Link href={`${base}/freelance`} className="underline">
              Project income · {row.currency}
            </Link>
          </dt>
          <dd>
            Received{" "}
            {new Intl.NumberFormat(undefined, {
              style: "currency",
              currency: row.currency,
            }).format(Number(row.received) / 100)}
          </dd>
          <dd>
            Outstanding{" "}
            {new Intl.NumberFormat(undefined, {
              style: "currency",
              currency: row.currency,
            }).format(Number(row.pending) / 100)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function DeveloperDashboardSummary({ slug }: { slug: string }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [message, setMessage] = useState("Loading your profile…");
  const load = useCallback(async () => {
    try {
      setProfile(
        await organizationRequest<Profile>(
          `${encodeURIComponent(slug)}/developer/profile`,
        ),
      );
      setMessage("");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Profile summary is unavailable.",
      );
    }
  }, [slug]);
  useEffect(() => {
    const handle = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(handle);
  }, [load]);
  if (!profile)
    return (
      <p
        role="status"
        className="rounded-xl border p-5 text-sm text-muted-foreground"
      >
        {message}.{" "}
        <Link
          className="underline"
          href={`/workspace/${encodeURIComponent(slug)}/developer/profile`}
        >
          Open your profile
        </Link>
      </p>
    );
  const checks = [
    Boolean(profile.displayName),
    Boolean(profile.title),
    Boolean(profile.biography),
    Boolean(profile.location),
    Boolean(profile.photoFileId),
    Boolean(profile.githubUrl || profile.linkedinUrl || profile.websiteUrl),
    profile.skills.length > 0,
  ];
  const complete = Math.round(
    (checks.filter(Boolean).length / checks.length) * 100,
  );
  return (
    <section className="rounded-xl border p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{profile.displayName}</h2>
          <p className="text-sm text-muted-foreground">
            {profile.title ?? "Add a professional title"}
            {profile.location ? ` · ${profile.location}` : ""}
          </p>
        </div>
        <span className="text-sm">
          {profile.skills.length} skills ·{" "}
          {profile.biography ? "Introduction added" : "Introduction missing"}
        </span>
      </div>
      <div className="mt-4">
        <div className="flex justify-between text-sm">
          <span>Profile completion</span>
          <span>{complete}%</span>
        </div>
        <progress className="mt-2 w-full" max={100} value={complete}>
          {complete}%
        </progress>
      </div>
      <Link
        className="mt-3 inline-block text-sm underline"
        href={`/workspace/${encodeURIComponent(slug)}/developer/profile`}
      >
        Update profile
      </Link>
    </section>
  );
}
