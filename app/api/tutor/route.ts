import { GeminiConfigError, generateQuiz, InvalidQuizError, streamTutor } from "@/lib/ai";
import { quizRequestSchema } from "@/lib/quiz";
import { tutorOutcome, tutorRequestSchema } from "@/lib/tutor";
import { maxDiagnosticQuestionLength, maxTeachingReplyLength, maxTutorBodyBytes, type QuizApiError, type TutorEvent, type TutorOutcome, type TutorRequest } from "@/lib/types";

export const runtime = "nodejs";

const headers = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store, no-transform",
};

function line(event: TutorEvent) {
  return `${JSON.stringify(event)}\n`;
}

function requestError(status: number, message: string) {
  return new Response(line({ type: "error", message }), { status, headers });
}

class BodyTooLarge extends Error {}

async function readJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > maxTutorBodyBytes) throw new BodyTooLarge();
  if (!request.body) throw new Error("Missing request body");

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxTutorBodyBytes) throw new BodyTooLarge();
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function errorMessage(error: unknown) {
  if (error instanceof GeminiConfigError) return error.message;
  if (isQuotaError(error)) {
    return "Gemini quota is temporarily unavailable. Check your project limits or try again later.";
  }
  return "The tutor couldn't finish this reply. Please try again.";
}

function isQuotaError(error: unknown) {
  return typeof error === "object" && error !== null && "status" in error && error.status === 429;
}

function quizJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function quizError(status: number, code: QuizApiError["code"], message: string) {
  return quizJson({ code, message } satisfies QuizApiError, status);
}

async function handleQuiz(body: unknown, signal: AbortSignal) {
  const parsed = quizRequestSchema.safeParse(body);
  if (!parsed.success) {
    return quizError(400, "invalid_request", "A quiz needs a valid topic and recent completed teaching replies.");
  }
  try {
    return quizJson(await generateQuiz(parsed.data, signal));
  } catch (error) {
    if (error instanceof InvalidQuizError) {
      return quizError(502, "invalid_quiz", "Gemini couldn’t generate a valid four-question quiz after two attempts. You can try again.");
    }
    if (isQuotaError(error)) {
      return quizError(429, "quota", "Gemini’s quota is temporarily unavailable. Try again later.");
    }
    if (error instanceof GeminiConfigError) {
      return quizError(503, "configuration", error.message);
    }
    return quizError(502, "provider", "Gemini couldn’t complete the quiz request. You can try again.");
  }
}

async function* tutorEvents(request: TutorRequest, signal: AbortSignal): AsyncGenerator<TutorEvent> {
  let outcome: TutorOutcome | undefined;
  let header = "";
  let reply = "";
  const maxReplyLength = request.step === "teach" ? maxTeachingReplyLength : maxDiagnosticQuestionLength;

  try {
    for await (let chunk of streamTutor(request, signal)) {
      if (!outcome) {
        const newline = chunk.indexOf("\n");
        if (newline === -1) {
          header += chunk;
          if (header.length > 2) throw new Error("Missing tutor output marker");
          continue;
        }
        header += chunk.slice(0, newline);
        outcome = tutorOutcome(header.replace(/\r$/, ""), request.step);
        chunk = chunk.slice(newline + 1);
      }
      if (chunk) {
        reply += chunk;
        // Completed replies become input to the next turn and must fit its schema.
        if (outcome !== "redirect" && reply.trim().length > maxReplyLength) {
          yield { type: "error", message: "The tutor’s reply was too long to continue the lesson. Please retry." };
          return;
        }
        yield { type: "text", text: chunk };
      }
    }
    if (!outcome || !reply.trim()) throw new Error("Empty tutor reply");
    yield { type: "done", outcome };
  } catch (error) {
    yield { type: "error", message: errorMessage(error) };
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request);
  } catch (error) {
    return error instanceof BodyTooLarge
      ? requestError(413, "The request is too large.")
      : requestError(400, "Send a valid JSON tutor request.");
  }

  if (typeof body === "object" && body !== null && "kind" in body && body.kind === "quiz") {
    return handleQuiz(body, request.signal);
  }

  const parsed = tutorRequestSchema.safeParse(body);
  if (!parsed.success) {
    return requestError(400, "Check the tutor step, required fields, and input lengths.");
  }

  const abort = new AbortController();
  const events = tutorEvents(parsed.data, AbortSignal.any([request.signal, abort.signal]));
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(line(value)));
    },
    async cancel() {
      abort.abort();
      await events.return(undefined);
    },
  });
  return new Response(stream, { headers });
}
