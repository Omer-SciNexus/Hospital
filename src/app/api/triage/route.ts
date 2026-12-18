import { NextResponse } from "next/server";
import { TRIAGE_MAX_PATIENT_TURNS } from "@/config/triage";
import { decide } from "@/lib/triage/decide";
import { askGemini, TriageAiError } from "@/lib/triage/gemini";
import { mockReply } from "@/lib/triage/mock";
import { takeLiveSlot, takeVisitorSlot } from "@/lib/triage/rate-limit";
import { findRedFlag } from "@/lib/triage/red-flags";
import { triageRequestSchema, type ChatMessage, type TriageMode, type TriageResponse } from "@/lib/triage/types";
import { clientIp } from "@/server/client-ip";

export const runtime = "nodejs";

type Provider = "claude" | "gemini";

/** The AI to use: Claude when its key is set, else Gemini. None means test mode. */
function provider(): Provider | null {
  if (process.env.TRIAGE_MODE === "test") return null;
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return null;
}

function send(body: TriageResponse, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function askAi(messages: ChatMessage[], ai: Provider | null) {
  if (!ai) return mockReply(messages);
  if (ai === "gemini") return askGemini(messages);
  // The Claude SDK is loaded only when used.
  const { askClaude } = await import("@/lib/triage/claude");
  return askClaude(messages);
}

export async function POST(request: Request) {
  const ai = provider();
  const mode: TriageMode = ai ? "live" : "test";

  const parsed = triageRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { messages } = parsed.data;

  // The safety check comes before every limit: an emergency is never told "busy".
  for (const message of messages) {
    if (message.role !== "user") continue;
    const flag = findRedFlag(message.content);
    if (flag) return send({ kind: "emergency", type: flag, mode });
  }

  const visitor = clientIp(request.headers) ?? "unknown";
  if (!takeVisitorSlot(visitor)) return send({ kind: "unavailable", reason: "busy", mode }, 429);

  const patientTurns = messages.filter((m) => m.role === "user").length;
  if (patientTurns > TRIAGE_MAX_PATIENT_TURNS) return send({ kind: "unavailable", reason: "limit", mode });

  if (mode === "live" && !takeLiveSlot()) return send({ kind: "unavailable", reason: "busy", mode }, 429);

  try {
    return send(decide(await askAi(messages, ai), mode));
  } catch (error) {
    // Patient words must never reach the logs: only the error type, or our own cause text.
    console.error("Triage AI failed:", error instanceof TriageAiError ? error.message : error instanceof Error ? error.name : "unknown");
    return send({ kind: "unavailable", reason: "error", mode }, 503);
  }
}
