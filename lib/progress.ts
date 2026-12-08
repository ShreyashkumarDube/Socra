import { cleanTopicName, topicError, topicKey } from "./topic";
import { maxReviewConceptLength, maxReviewConcepts, type QuizSummary, type StoredProgress } from "./types";

const storageKey = "socra.progress.v1";
const maxQuizzes = 3;
const possibleScores = [0, 1, 2, 3, 4] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseSummary(value: unknown): QuizSummary | undefined {
  if (!isRecord(value)) return;

  const correct = possibleScores.find((score) => score === value.correct);
  const concepts = value.missedConcepts;
  if (correct === undefined || !Array.isArray(concepts) || concepts.length > 4 ||
    !concepts.every((concept): concept is string => typeof concept === "string" && concept.trim().length > 0)) return;

  return { correct, missedConcepts: concepts.map((concept) => concept.trim()) };
}

function parseProgress(raw: string | null): StoredProgress {
  const topics: StoredProgress["topics"] = Object.create(null);
  if (raw === null) return { topics };

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { topics };
  }

  if (!isRecord(data) || !isRecord(data.topics)) return { topics };

  for (const [key, entry] of Object.entries(data.topics)) {
    if (!isRecord(entry) || typeof entry.topic !== "string" || !Array.isArray(entry.quizzes)) continue;

    const topic = cleanTopicName(entry.topic);
    const normalizedKey = topicKey(topic);
    if (topicError(topic) || key !== normalizedKey) continue;

    const quizzes: QuizSummary[] = [];
    for (const value of entry.quizzes) {
      const summary = parseSummary(value);
      if (summary) quizzes.push(summary);
      if (quizzes.length === maxQuizzes) break;
    }
    topics[normalizedKey] = { topic, quizzes };
  }

  return { topics };
}

export function readProgress(): StoredProgress {
  try {
    return parseProgress(window.localStorage.getItem(storageKey));
  } catch {
    return parseProgress(null);
  }
}

export function saveQuizSummary(topicName: string, summary: QuizSummary): boolean {
  const topic = cleanTopicName(topicName);
  const key = topicKey(topic);
  const quiz = parseSummary(summary);
  if (topicError(topic) || !quiz) return false;

  try {
    const storage = window.localStorage;
    const { topics } = parseProgress(storage.getItem(storageKey));
    const previous = topics[key];
    topics[key] = {
      topic: previous?.topic ?? topic,
      quizzes: [quiz, ...(previous?.quizzes ?? [])].slice(0, maxQuizzes),
    };
    storage.setItem(storageKey, JSON.stringify({ topics } satisfies StoredProgress));
    return true;
  } catch {
    return false;
  }
}

type TopicMastery =
  | { status: "Unassessed"; mastery: null; latestScore: null }
  | { status: "Weak" | "Assessed"; mastery: number; latestScore: QuizSummary["correct"] };

export function getTopicMastery(quizzes: readonly QuizSummary[] = []): TopicMastery {
  const recent = quizzes.slice(0, maxQuizzes);
  const latest = recent[0];
  if (!latest) return { status: "Unassessed", mastery: null, latestScore: null };

  const totalCorrect = recent.reduce((total, quiz) => total + quiz.correct, 0);
  const mastery = 100 * totalCorrect / (4 * recent.length);
  return { status: mastery < 60 ? "Weak" : "Assessed", mastery, latestScore: latest.correct };
}

export function readReviewConcepts(topic: string): string[] {
  const attempts = readProgress().topics[topicKey(topic)]?.quizzes ?? [];
  const concepts = new Map<string, string>();

  for (const { missedConcepts } of attempts) {
    for (const missed of missedConcepts) {
      const concept = cleanTopicName(missed);
      const key = concept.toLowerCase();
      if (!concept || concept.length > maxReviewConceptLength || concepts.has(key)) continue;

      concepts.set(key, concept);
      if (concepts.size === maxReviewConcepts) return [...concepts.values()];
    }
  }

  return [...concepts.values()];
}
