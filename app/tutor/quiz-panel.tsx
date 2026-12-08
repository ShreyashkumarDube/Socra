"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { saveQuizSummary } from "@/lib/progress";
import type { ChoiceIndex, Quiz, QuizSummary } from "@/lib/types";

const choices = [0, 1, 2, 3] as const;
const scores = [0, 1, 2, 3, 4] as const;

export default function QuizPanel({ quiz, topic, buttonClass }: { quiz: Quiz; topic: string; buttonClass: string }) {
  const [answers, setAnswers] = useState<Partial<Record<number, ChoiceIndex>>>({});
  const [result, setResult] = useState<QuizSummary | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const graded = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const score = useRef<HTMLParagraphElement>(null);
  const complete = quiz.questions.every((_, index) => answers[index] !== undefined);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    if (result) score.current?.focus();
  }, [result]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!complete || graded.current) return;
    graded.current = true;

    const missed = quiz.questions.filter((question, index) => question.correctIndex !== answers[index]);
    const correct = scores[quiz.questions.length - missed.length];
    const summary = { correct, missedConcepts: [...new Set(missed.map((question) => question.concept))] };
    setResult(summary);
    setSaveFailed(!saveQuizSummary(topic, summary));
  }

  return (
    <section id="lesson-quiz" aria-labelledby="quiz-heading" className="mt-6 rounded-2xl border border-stone-200 bg-white p-4 sm:p-6">
      <h2 id="quiz-heading" ref={heading} tabIndex={-1} className="w-fit rounded-sm font-serif text-2xl text-emerald-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800">Lesson quiz</h2>

      {result && (
        <p ref={score} tabIndex={-1} className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 font-semibold text-emerald-950 focus-visible:outline-2 focus-visible:outline-emerald-800">
          {result.correct} out of 4 correct{result.correct === 4 ? " · All answers correct" : ""}
        </p>
      )}
      {saveFailed && <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">Your progress couldn’t be saved in this browser.</p>}
      <form onSubmit={submit} className="mt-4 space-y-5">
        {quiz.questions.map((question, index) => (
          <fieldset key={index} disabled={Boolean(result)} className="min-w-0 space-y-2">
            <legend className="mb-2 max-w-full break-words font-semibold">{index + 1}. {question.prompt}</legend>
            {choices.map((choice) => (
              <label key={choice} className="flex min-h-11 items-start gap-3 rounded-lg border border-stone-200 px-3 py-2.5 has-checked:border-emerald-700 has-checked:bg-emerald-50">
                <input
                  type="radio"
                  name={`quiz-question-${index}`}
                  value={choice}
                  checked={answers[index] === choice}
                  onChange={() => setAnswers((previous) => ({ ...previous, [index]: choice }))}
                  required
                  className="mt-1 size-4 shrink-0 accent-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">{question.options[choice]}</span>
              </label>
            ))}
            {result && answers[index] !== question.correctIndex && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950 [overflow-wrap:anywhere]">
                <span className="font-semibold">Missed.</span> Correct answer is {question.options[question.correctIndex]}.
              </p>
            )}
          </fieldset>
        ))}
        {!result && <button type="submit" disabled={!complete} className={buttonClass}>Submit quiz</button>}
      </form>
    </section>
  );
}
