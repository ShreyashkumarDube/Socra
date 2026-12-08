export type TutorStep = "diagnostic-1" | "diagnostic-2" | "teach";
export type Diagnostic = { question: string; answer: string };
export type TeachingTurn = { learner: string | null; tutor: string };

type TutorContext = { topic: string; reviewConcepts?: string[] };
export const maxReviewConcepts = 4;
export const maxReviewConceptLength = 100;
export const maxLearnerAnswerLength = 1200;
export const maxDiagnosticQuestionLength = 500;
export const maxTeachingReplyLength = 2400;

export type TutorRequest =
  | (TutorContext & { kind: "turn"; step: "diagnostic-1" })
  | (TutorContext & { kind: "turn"; step: "diagnostic-2"; first: Diagnostic })
  | (TutorContext & {
      kind: "turn";
      step: "teach";
      diagnostics: [Diagnostic, Diagnostic];
      history: TeachingTurn[];
      message: string | null;
    });

export type QuizRequest = { kind: "quiz"; topic: string; teachingReplies: string[] };
export const maxQuizReplies = 4;
export const maxTutorBodyBytes = 64 * 1024;

export type QuizApiError = {
  code: "invalid_request" | "invalid_quiz" | "quota" | "configuration" | "provider";
  message: string;
};

export type TutorOutcome = "question" | "teaching" | "redirect";

export type TutorEvent =
  | { type: "text"; text: string }
  | { type: "done"; outcome: TutorOutcome }
  | { type: "error"; message: string };

type Four<T> = [T, T, T, T];
export type ChoiceIndex = 0 | 1 | 2 | 3;

export type Question = {
  prompt: string;
  options: Four<string>;
  correctIndex: ChoiceIndex;
  concept: string;
};

export type Quiz = { questions: Four<Question> };

export type QuizSummary = {
  correct: 0 | 1 | 2 | 3 | 4;
  missedConcepts: string[];
};

export type StoredProgress = {
  topics: Record<string, {
    topic: string;
    quizzes: QuizSummary[]; // Newest first, at most three.
  }>;
};
