import type { TutorEvent, TutorOutcome, TutorRequest } from "./types";

function readEvent(line: string): TutorEvent {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    throw new Error("The tutor sent an unreadable reply. Please try again.");
  }
  if (typeof value === "object" && value !== null && "type" in value) {
    if (value.type === "text" && "text" in value && typeof value.text === "string") {
      return { type: "text", text: value.text };
    }
    if (value.type === "error" && "message" in value && typeof value.message === "string") {
      return { type: "error", message: value.message };
    }
    if (value.type === "done" && "outcome" in value &&
      (value.outcome === "question" || value.outcome === "teaching" || value.outcome === "redirect")) {
      return { type: "done", outcome: value.outcome };
    }
  }
  throw new Error("The tutor sent an unexpected reply. Please try again.");
}

export async function readTutorReply(
  request: TutorRequest,
  signal: AbortSignal,
  updateDraft: (text: string) => void,
): Promise<{ outcome: TutorOutcome; text: string }> {
  const response = await fetch("/api/tutor", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.body || !response.headers.get("content-type")?.startsWith("application/x-ndjson")) {
    throw new Error("The tutor is unavailable. Please try again.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let draft = "";

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error("The reply ended early. Please try again.");

      // A network chunk may split a UTF-8 character or contain several event lines.
      const lines = (buffer + decoder.decode(value, { stream: true })).split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.trim()) continue;
        const event = readEvent(line);
        if (event.type === "error") throw new Error(event.message);
        if (event.type === "text") {
          draft += event.text;
          updateDraft(draft);
          continue;
        }

        const expected = request.step === "teach" ? "teaching" : "question";
        if (!response.ok || !draft.trim() || (event.outcome !== expected && event.outcome !== "redirect")) {
          throw new Error("The tutor couldn't finish this reply. Please try again.");
        }
        return { outcome: event.outcome, text: draft.trim() };
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
