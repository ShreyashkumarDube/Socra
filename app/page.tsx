"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { maxTopicLength, topicError } from "@/lib/topic";

export default function Home() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [starting, startTransition] = useTransition();

  function startLearning(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (starting) return;
    const problem = topicError(topic);
    setError(problem);
    if (problem) return;

    const params = new URLSearchParams({ topic: topic.trim(), session: crypto.randomUUID() });
    startTransition(() => router.push(`/tutor?${params}`));
  }

  return (
    <main className="mx-auto max-w-5xl px-5 sm:px-8">
      <header className="border-b border-stone-200 py-6 text-xl font-bold tracking-tight text-emerald-950">Socra</header>
      <section className="mx-auto max-w-xl pt-[13vh] pb-16">
        <h1 className="max-w-lg font-serif text-5xl leading-[1.06] tracking-tight text-emerald-950 sm:text-6xl">
          What do you want to learn?
        </h1>
        <p className="mt-5 max-w-md text-base leading-relaxed text-stone-700 sm:text-lg">
          Pick a topic. Socra will ask what you already know, then help you work through it one step at a time.
        </p>

        <form onSubmit={startLearning} noValidate className="mt-9 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6">
          <label htmlFor="topic" className="block text-sm font-semibold">Topic</label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input
              id="topic"
              name="topic"
              required
              value={topic}
              onChange={(event) => {
                setTopic(event.target.value);
                if (error) setError(topicError(event.target.value));
              }}
              placeholder="e.g. Binary search"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "topic-hint topic-error" : "topic-hint"}
              className="min-h-12 min-w-0 flex-1 rounded-lg border border-stone-400 px-3 text-base outline-offset-2 focus-visible:outline-2 focus-visible:outline-emerald-700"
            />
            <button type="submit" disabled={starting} className="min-h-12 shrink-0 rounded-lg bg-emerald-900 px-5 font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:bg-stone-200 disabled:text-stone-600">
              {starting ? "Starting…" : "Start learning"}
            </button>
          </div>
          <p id="topic-hint" className="mt-2 text-sm text-stone-600">Up to {maxTopicLength} characters.</p>
          {error && <p id="topic-error" role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
        </form>
      </section>
    </main>
  );
}
