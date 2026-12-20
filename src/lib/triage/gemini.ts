import { TRIAGE_DEPARTMENTS } from "@/config/triage";
import { TRIAGE_SYSTEM_PROMPT } from "./prompt";
import { aiReplySchema, type AiReply, type ChatMessage } from "./types";

/** A stable model. GEMINI_MODEL can name another one (Gemini 3 or newer, for thinkingLevel). */
export const GEMINI_DEFAULT_MODEL = "gemini-3.8-flash";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const ATTEMPT_TIMEOUT_MS = 20_000;
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

/** Our own errors: their messages hold only the cause (never patient words), so they may be logged. */
export class TriageAiError extends Error {
  override name = "TriageAiError";
}

const nullable = (schema: object) => ({ anyOf: [schema, { type: "null" }] });

/** The same shape as aiReplySchema, written as plain JSON Schema for Gemini's structured output. */
export const GEMINI_REPLY_SCHEMA = {
  type: "object",
  properties: {
    status: { type: "string", enum: aiReplySchema.shape.status.options },
    urgency: { type: "string", enum: aiReplySchema.shape.urgency.options },
    message: { type: "string" },
    department: nullable({ type: "string", enum: [...TRIAGE_DEPARTMENTS] }),
    reason: nullable({ type: "string" }),
    summary: nullable({ type: "string" }),
  },
  required: ["status", "urgency", "message", "department", "reason", "summary"],
};

export function geminiRequest(messages: ChatMessage[]) {
  return {
    systemInstruction: { parts: [{ text: TRIAGE_SYSTEM_PROMPT }] },
    contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: GEMINI_REPLY_SCHEMA,
      thinkingConfig: { thinkingLevel: "MEDIUM" },
    },
  };
}

interface GeminiResponse {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}

/** Reads the reply, or throws. Error messages name only the cause, never what the patient wrote. */
export function readGeminiReply(body: GeminiResponse): AiReply {
  if (body.promptFeedback?.blockReason) throw new TriageAiError(`Gemini blocked the request (${body.promptFeedback.blockReason})`);
  const candidate = body.candidates?.[0];
  if (!candidate) throw new TriageAiError("Gemini returned no answer");
  if (candidate.finishReason && candidate.finishReason !== "STOP") throw new TriageAiError(`Gemini stopped early (${candidate.finishReason})`);
  const text = (candidate.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new TriageAiError("Gemini reply was not JSON");
  }
  const parsed = aiReplySchema.safeParse(json);
  if (!parsed.success) throw new TriageAiError("Gemini reply did not match the schema");
  return parsed.data;
}

/**
 * One turn of the intake conversation with Google Gemini. Throws on any failure, and the
 * route then shows the phone number. Nothing here logs what the patient wrote.
 */
export async function askGemini(messages: ChatMessage[]): Promise<AiReply> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new TriageAiError("GEMINI_API_KEY is not set");
  const model = process.env.GEMINI_MODEL?.trim() || GEMINI_DEFAULT_MODEL;
  const body = JSON.stringify(geminiRequest(messages));

  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        // The key goes in a header, not the address, so it never shows up in request logs.
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body,
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (error) {
      if (attempt < 2) continue;
      throw error;
    }
    if (response.ok) return readGeminiReply((await response.json()) as GeminiResponse);
    if (attempt < 2 && RETRY_STATUS.has(response.status)) continue;
    // Only Google's status word (such as PERMISSION_DENIED), never the message, which could quote the chat.
    const status = await response
      .json()
      .then((e: { error?: { status?: unknown } }) => (typeof e.error?.status === "string" ? /^[A-Z_]{1,40}$/.exec(e.error.status)?.[0] : undefined))
      .catch(() => undefined);
    throw new TriageAiError(`Gemini answered with HTTP ${response.status}${status ? ` ${status}` : ""}`);
  }
}
