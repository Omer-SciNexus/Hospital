"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { newConversationSchema, replySchema, type NewConversationInput, type ReplyInput } from "@/lib/messages/rules";
import { messageReceived } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";
import { requireSession } from "../session";
import { closeConversation, messageActor, reply, startConversation, type MessageError } from "./messages";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";

const INBOX = "/dashboard/messages";

const MESSAGES: Record<MessageError, string> = {
  NOT_ALLOWED: "You cannot do this.",
  NO_RECORD: "Link your hospital record first to send messages.",
  DEPARTMENT: "Choose one of the departments in the list.",
  NO_ACCESS: "You can message patients of your care team or your department only.",
  NOT_LINKED: "This patient has no linked online account, so they could not read a message. Please call them.",
  TOO_MANY: "You have sent many messages in a short time. Please wait a while, or call us.",
  NOT_FOUND: "Conversation not found.",
};

async function actor() {
  const { user } = await requireSession(INBOX);
  const a = await messageActor(user);
  return a;
}

/** Emails after the response, so a slow mail server never keeps anyone waiting. Never the text itself. */
function tellLater(to: { name: string; email: string } | null) {
  if (!to) return;
  const email = messageReceived(to.name, `${serverEnv.NEXT_PUBLIC_SITE_URL}${INBOX}`);
  after(() => sendEmail(to.email, email).catch(() => {}));
}

/** Starts a conversation and opens it. Returns only when it was refused. */
export async function startMessage(input: NewConversationInput): Promise<Fail> {
  const a = await actor();
  if (!a) return fail(MESSAGES.NO_RECORD);
  const parsed = newConversationSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await startConversation(a, parsed.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  tellLater(result.tell);
  revalidatePath(INBOX);
  if (parsed.data.patientId) revalidatePath(`/dashboard/patients/${parsed.data.patientId}`);
  redirect(`${INBOX}/${result.id}`);
}

export async function sendReply(input: ReplyInput): Promise<{ ok: true } | Fail> {
  const a = await actor();
  if (!a) return fail(MESSAGES.NO_RECORD);
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const result = await reply(a, parsed.data.conversationId, parsed.data.body);
  if (!result.ok) return fail(MESSAGES[result.error]);
  tellLater(result.tell);
  revalidatePath(`${INBOX}/${parsed.data.conversationId}`);
  return { ok: true };
}

export async function markDone(conversationId: string): Promise<{ ok: true } | Fail> {
  const a = await actor();
  const id = z.uuid().safeParse(conversationId);
  if (!a || !id.success) return fail(MESSAGES.NOT_FOUND);
  const result = await closeConversation(a, id.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(`${INBOX}/${id.data}`);
  return { ok: true };
}
