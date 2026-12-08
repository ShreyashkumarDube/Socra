"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { readReviewConcepts } from "@/lib/progress";
import { readTutorReply } from "@/lib/tutor-stream";
import { maxLearnerAnswerLength, maxQuizReplies, maxTutorBodyBytes, type Diagnostic, type Quiz, type QuizRequest, type TeachingTurn, type TutorOutcome, type TutorRequest } from "@/lib/types";
import SiteHeader from "../site-header";
import QuizPanel from "./quiz-panel";

type Phase =
  | { kind: "opening" }
  | { kind: "answer-1"; question: string }
  | { kind: "answer-2"; first: Diagnostic; question: string }
  | { kind: "teaching"; diagnostics: [Diagnostic, Diagnostic]; history: TeachingTurn[] };

type PendingTurn = {
  request: TutorRequest;
  learner: string | null;
  draft: string;
  error: string | null;
};

type DisplayTurn = TeachingTurn & { outcome: TutorOutcome };
type QuizState = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; quiz: Quiz };

function advance(phase: Phase, request: TutorRequest, reply: string): Phase {
  switch (request.step) {
    case "diagnostic-1":
      return { kind: "answer-1", question: reply };
    case "diagnostic-2":
      return { kind: "answer-2", first: request.first, question: reply };
    case "teach": {
      const history = phase.kind === "teaching" ? phase.history : [];
      return {
        kind: "teaching",
        diagnostics: request.diagnostics,
        history: [...history, { learner: request.message, tutor: reply }],
      };
    }
  }
}

function Message({ speaker, text, learner = false }: { speaker: string; text: string; learner?: boolean }) {
  return (
    <div className={learner ? "ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-emerald-100 px-4 py-3" : "mr-auto w-fit max-w-[94%] rounded-2xl rounded-bl-sm border border-stone-200 bg-white px-4 py-3"}>
      <p className="text-xs font-semibold text-emerald-900">{speaker}</p>
      <p className="mt-1 leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
    </div>
  );
}

const primaryButton = "min-h-11 rounded-lg bg-emerald-900 px-4 py-2 font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:bg-stone-200 disabled:text-stone-600";

export default function TutorChat({ topic, review }: { topic: string; review: boolean }) {
  const [phase, setPhase] = useState<Phase>({ kind: "opening" });
  const [turns, setTurns] = useState<DisplayTurn[]>([]);
  const [pending, setPending] = useState<PendingTurn | null>(null);
  const [answer, setAnswer] = useState("");
  const [answerError, setAnswerError] = useState("");
  const [quizState, setQuizState] = useState<QuizState>({ kind: "idle" });
  const active = useRef<AbortController | null>(null);
  const activeQuiz = useRef<AbortController | null>(null);
  const reviewConcepts = useRef<string[] | undefined>(undefined);
  const transcript = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);

  const send = useCallback(async (turn: TutorRequest, learner: string | null) => {
    if (active.current) return;
    const request = { ...turn, reviewConcepts: reviewConcepts.current };
    if (request.step === "teach") {
      // Count review context toward the same encoded POST body limit as chat history.
      while (new TextEncoder().encode(JSON.stringify(request)).byteLength > maxTutorBodyBytes && request.history.length > 1) {
        request.history = request.history.slice(1);
      }
    }
    const controller = new AbortController();
    active.current = controller;
    followLatest.current = true;
    setPending({ request, learner, draft: "", error: null });

    try {
      const reply = await readTutorReply(request, controller.signal, (draft) => {
        if (active.current !== controller) return;
        setPending((turn) => turn && { ...turn, draft });
      });
      if (active.current !== controller) return;

      if (reply.outcome !== "redirect") {
        setPhase((previous) => advance(previous, request, reply.text));
      }
      setTurns((previous) => [...previous, { learner, tutor: reply.text, outcome: reply.outcome }]);
      setPending(null);
    } catch (error) {
      if (active.current !== controller) return;
      const message = error instanceof TypeError ? "Couldn’t reach the tutor. Check your connection and retry."
        : error instanceof Error ? error.message : "The tutor couldn’t finish the reply. Please try again.";
      setPending({ request, learner, draft: "", error: message });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, []);

  useEffect(() => {
    // A development effect replay cancels the queued opener before it sends a POST.
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const concepts = review ? readReviewConcepts(topic) : [];
      reviewConcepts.current = concepts.length ? concepts : undefined;
      void send({ kind: "turn", step: "diagnostic-1", topic }, null);
    });
    return () => {
      cancelled = true;
      active.current?.abort();
      active.current = null;
      activeQuiz.current?.abort();
      activeQuiz.current = null;
    };
  }, [review, send, topic]);

  useEffect(() => {
    if (followLatest.current && transcript.current) {
      transcript.current.scrollTop = transcript.current.scrollHeight;
    }
  }, [turns, pending]);

  function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || active.current || phase.kind === "opening") return;
    const message = answer.trim();
    if (!message || message.length > maxLearnerAnswerLength) {
      setAnswerError(message ? `Keep your reply to ${maxLearnerAnswerLength} characters or fewer.` : "Enter a reply to continue.");
      return;
    }

    let request: TutorRequest;
    switch (phase.kind) {
      case "answer-1":
        request = { kind: "turn", step: "diagnostic-2", topic, first: { question: phase.question, answer: message } };
        break;
      case "answer-2":
        request = {
          kind: "turn", step: "teach", topic,
          diagnostics: [phase.first, { question: phase.question, answer: message }],
          history: [], message: null,
        };
        break;
      case "teaching":
        request = { kind: "turn", step: "teach", topic, diagnostics: phase.diagnostics, history: phase.history.slice(-8), message };
        break;
    }
    setAnswer("");
    setAnswerError("");
    void send(request, message);
  }

  async function takeQuiz() {
    if (phase.kind !== "teaching" || activeQuiz.current || quizState.kind === "ready") return;
    const controller = new AbortController();
    activeQuiz.current = controller;
    setQuizState({ kind: "loading" });

    // Teaching history only grows after a successful done event with a teaching outcome.
    const request: QuizRequest = {
      kind: "quiz",
      topic,
      teachingReplies: phase.history.slice(-maxQuizReplies).map(({ tutor }) => tutor),
    };
    while (new TextEncoder().encode(JSON.stringify(request)).byteLength > maxTutorBodyBytes && request.teachingReplies.length > 1) {
      request.teachingReplies.shift();
    }

    try {
      const response = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
      if (response.ok) {
        const { parseQuiz } = await import("@/lib/quiz");
        const quiz = parseQuiz(await response.text());
        if (activeQuiz.current !== controller) return;
        setQuizState(quiz ? { kind: "ready", quiz } : { kind: "error", message: "The quiz response was invalid. Try again." });
        return;
      }

      const data: unknown = await response.json().catch(() => null);
      if (activeQuiz.current !== controller) return;
      const message = data && typeof data === "object" && "message" in data && typeof data.message === "string"
        ? data.message : "The quiz request failed. Try again.";
      setQuizState({ kind: "error", message });
    } catch {
      if (activeQuiz.current === controller) {
        setQuizState({ kind: "error", message: "Couldn’t reach the tutor. Check your connection and retry the quiz." });
      }
    } finally {
      if (activeQuiz.current === controller) activeQuiz.current = null;
    }
  }

  const readyForQuiz = phase.kind === "teaching";
  const replying = Boolean(pending && !pending.error);
  const reopening = phase.kind === "opening" && !pending && turns.length > 0;

  return (
    <main className="mx-auto max-w-5xl px-5 pb-8 sm:px-8">
      <SiteHeader page="tutor" />

      <section aria-labelledby="session-topic" className="mx-auto max-w-2xl pt-8 sm:pt-10">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5">
          <div className="min-w-0 flex-1">
            <h1 id="session-topic" className="font-serif text-3xl leading-tight text-emerald-950 [overflow-wrap:anywhere] sm:text-4xl">{topic}</h1>
            {review && <p className="mt-1 text-sm text-stone-700">Review session</p>}
          </div>
          {quizState.kind === "ready" ? (
            <a href="#lesson-quiz" className="min-h-11 rounded-lg border border-emerald-800 px-4 py-2 font-semibold text-emerald-950 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800">Go to quiz</a>
          ) : (
            <button type="button" disabled={!readyForQuiz || quizState.kind === "loading"} onClick={() => void takeQuiz()} className={primaryButton}>
              {quizState.kind === "loading" ? "Preparing quiz…" : quizState.kind === "error" ? "Retry quiz" : "Take quiz"}
            </button>
          )}
        </div>
        {quizState.kind === "loading" && <p role="status" className="mb-4 text-sm text-stone-700">Generating four questions from this lesson.</p>}
        {quizState.kind === "error" && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-900">{quizState.message}</p>}

        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-stone-100/70">
          <div
            ref={transcript}
            onScroll={(event) => {
              const panel = event.currentTarget;
              followLatest.current = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 48;
            }}
            role="region"
            tabIndex={0}
            aria-label="Tutor conversation"
            className="max-h-[50dvh] min-h-52 overflow-y-auto p-4 outline-offset-[-3px] focus-visible:outline-2 focus-visible:outline-emerald-700 sm:p-5"
          >
            <div role="log" aria-label="Completed exchanges" className="space-y-3">
              {turns.map((turn, index) => (
                <div key={index} className="space-y-3">
                  {turn.learner && <Message learner speaker={turn.outcome === "redirect" ? "You · redirected" : "You"} text={turn.learner} />}
                  <Message speaker="Socra" text={turn.tutor} />
                </div>
              ))}
            </div>
            {pending && (
              <div className={turns.length ? "mt-3 space-y-3" : "space-y-3"}>
                {pending.learner && <Message learner speaker="You" text={pending.learner} />}
                {pending.draft && <Message speaker="Socra" text={pending.draft} />}
              </div>
            )}
            <p role="status" className={replying || (phase.kind === "opening" && !reopening && !pending) ? "mt-3 text-sm text-stone-600" : "sr-only"}>
              {replying ? "Socra is replying…" : phase.kind === "opening" && !reopening && !pending ? "Starting your lesson…" : ""}
            </p>
          </div>

          <div className="border-t border-stone-200 bg-white p-4 sm:p-5">
            {pending?.error && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 p-3">
                <p role="alert" className="text-sm text-red-900">{pending.error}</p>
                <button type="button" onClick={() => void send(pending.request, pending.learner)} className={primaryButton}>Retry</button>
              </div>
            )}
            {reopening && (
              <button type="button" onClick={() => void send({ kind: "turn", step: "diagnostic-1", topic }, null)} className={primaryButton}>Ask the first question again</button>
            )}
            {phase.kind !== "opening" && (
              <form onSubmit={submitAnswer} noValidate>
                <label htmlFor="answer" className="text-sm font-semibold">{phase.kind === "teaching" ? "Your reply" : "Your answer"}</label>
                <div className="mt-2 flex flex-col items-stretch gap-2 sm:flex-row sm:items-end">
                  <textarea
                    id="answer"
                    rows={2}
                    required
                    value={answer}
                    readOnly={Boolean(pending)}
                    aria-invalid={Boolean(answerError)}
                    aria-describedby={answerError ? "answer-error" : undefined}
                    onChange={(event) => { setAnswer(event.target.value); setAnswerError(""); }}
                    className="min-w-0 flex-1 resize-y rounded-lg border border-stone-400 px-3 py-2 text-base outline-offset-2 focus-visible:outline-2 focus-visible:outline-emerald-700 read-only:bg-stone-50"
                  />
                  <button type="submit" disabled={Boolean(pending)} className={primaryButton}>Send</button>
                </div>
                {answerError && <p id="answer-error" role="alert" className="mt-2 text-sm text-red-800">{answerError}</p>}
              </form>
            )}
          </div>
        </div>
        {quizState.kind === "ready" && <QuizPanel quiz={quizState.quiz} topic={topic} buttonClass={primaryButton} />}
      </section>
    </main>
  );
}
