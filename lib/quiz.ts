import { z } from "zod";
import { maxTopicLength } from "./topic";
import { maxQuizReplies, type Quiz } from "./types";

export const quizRequestSchema = z.strictObject({
  kind: z.literal("quiz"),
  topic: z.string().max(maxTopicLength).trim().min(1),
  teachingReplies: z.array(z.string().trim().min(1).max(10_000)).min(1).max(maxQuizReplies),
});

const option = z.string().trim().min(1);
const question = z.strictObject({
  prompt: z.string().trim().min(1),
  options: z.tuple([option, option, option, option]),
  correctIndex: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  concept: z.string().trim().min(1),
}).refine(({ options }) => new Set(options.map((value) => value.replace(/\s+/g, " ").toLowerCase())).size === 4);

const quiz = z.strictObject({ questions: z.tuple([question, question, question, question]) });

export const quizJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["questions"],
  properties: {
    questions: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["prompt", "options", "correctIndex", "concept"],
        properties: {
          prompt: { type: "string" },
          options: { type: "array", minItems: 4, maxItems: 4, items: { type: "string" } },
          correctIndex: { type: "integer", minimum: 0, maximum: 3 },
          concept: { type: "string" },
        },
      },
    },
  },
};

export function parseQuiz(text: string): Quiz | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  const result = quiz.safeParse(value);
  return result.success ? result.data : undefined;
}
