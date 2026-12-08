import { GeminiConfigError, streamTutor } from "@/lib/ai";
import { tutorOutcome, tutorRequestSchema } from "@/lib/tutor";
import type { TutorEvent, TutorOutcome, TutorRequest } from "@/lib/types";

export const runtime = "nodejs";

const maxBodyBytes = 64 * 1024;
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
  if (Number(request.headers.get("content-length")) > maxBodyBytes) throw new BodyTooLarge();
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
      if (bytes > maxBodyBytes) throw new BodyTooLarge();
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
  if (typeof error === "object" && error !== null && "status" in error && error.status === 429) {
    return "Gemini quota is temporarily unavailable. Check your project limits or try again later.";
  }
  return "The tutor couldn't finish this reply. Please try again.";
}

async function* tutorEvents(request: TutorRequest, signal: AbortSignal): AsyncGenerator<TutorEvent> {
  let outcome: TutorOutcome | undefined;
  let header = "";
  let hasText = false;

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
        hasText ||= chunk.trim().length > 0;
        yield { type: "text", text: chunk };
      }
    }
    if (!outcome || !hasText) throw new Error("Empty tutor reply");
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
