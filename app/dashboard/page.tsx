"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { getTopicMastery, readProgress } from "@/lib/progress";
import { newTutorUrl } from "@/lib/topic";
import type { StoredProgress } from "@/lib/types";
import SiteHeader from "../site-header";

const percent = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const action = "inline-flex min-h-11 items-center rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:bg-stone-200 disabled:text-stone-600";

export default function Dashboard() {
  const router = useRouter();
  const [progress, setProgress] = useState<StoredProgress | null>(null);
  const [starting, startTransition] = useTransition();

  useEffect(() => {
    const timer = window.setTimeout(() => setProgress(readProgress()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const topics = progress ? Object.entries(progress.topics).sort(([, a], [, b]) => a.topic.localeCompare(b.topic)) : [];

  function startReview(topic: string) {
    if (starting) return;
    startTransition(() => router.push(newTutorUrl(topic, "review")));
  }

  return (
    <main className="mx-auto max-w-5xl px-5 pb-12 sm:px-8">
      <SiteHeader page="dashboard" />

      <section aria-labelledby="dashboard-title" className="pt-8 sm:pt-11">
        <h1 id="dashboard-title" className="font-serif text-4xl tracking-tight text-emerald-950 sm:text-5xl">Progress dashboard</h1>

        {!progress ? (
          <p role="status" className="mt-5 text-sm text-stone-600">Reading saved progress…</p>
        ) : topics.length === 0 ? (
          <div className="mt-6 max-w-lg rounded-2xl border border-stone-200 bg-white p-5 sm:p-6">
            <h2 className="font-serif text-2xl text-emerald-950">No saved progress yet</h2>
            <p className="mt-2 text-stone-700">Complete a lesson quiz to see your score and mastery here.</p>
            <Link href="/" className={`${action} mt-4`}>Start a lesson</Link>
          </div>
        ) : (
          <ul aria-label="Saved topics" className="mt-6 grid gap-4 sm:grid-cols-2">
            {topics.map(([key, { topic, quizzes }]) => {
              const { mastery, latestScore, status } = getTopicMastery(quizzes);
              return (
                <li key={key} className="min-w-0 rounded-2xl border border-stone-200 bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="min-w-0 font-serif text-2xl leading-tight text-emerald-950 [overflow-wrap:anywhere]">{topic}</h2>
                    {status === "Weak" && <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-950">Weak</span>}
                    {status === "Unassessed" && <span className="rounded-md bg-stone-100 px-2 py-1 text-xs font-semibold text-stone-700">Unassessed</span>}
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-sm text-stone-700">Mastery</dt>
                      <dd className="mt-1 text-xl font-semibold text-emerald-950 tabular-nums">{mastery === null ? "—" : `${percent.format(mastery)}%`}</dd>
                    </div>
                    <div>
                      <dt className="text-sm text-stone-700">Latest quiz</dt>
                      <dd className="mt-1 text-xl font-semibold text-emerald-950 tabular-nums">{latestScore === null ? "—" : `${latestScore}/4`}</dd>
                    </div>
                  </dl>
                  {status === "Weak" && (
                    <button type="button" onClick={() => startReview(topic)} disabled={starting} className={`${action} mt-4`}>Review weak topic</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
