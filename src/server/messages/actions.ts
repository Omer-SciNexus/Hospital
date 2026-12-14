"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { OpenPage } from "@/lib/open-page";
import { newConversationSchema, replySchema, type NewConversationInput, type ReplyInput } from "@/lib/messages/rules";
import { messageReceived } from "../emails";
import { serverEnv } from "../env";
import { sendEmail } from "../mail";
import { requireSession } from "../session";
import { actorForConversation, closeConversation, familyActor, messageActor, reply, startConversation, type MessageError } from "./messages";

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Please check the form";

const INBOX = "/dashboard/messages";

const MESSAGES: Record<MessageError, string> = {
  NOT_ALLOWED: "You can read this conversation, but not write in it.",
  NO_RECORD: "Link your hospital record first to send messages.",
  DEPARTMENT: "Choose one of the departments in the list.",
  NO_ACCESS: "You can message patients of your care team or your department only.",
  NOT_LINKED: "This patient has no linked online account, so they could not read a message. Please call them.",
  TOO_MANY: "You have sent many messages in a short time. Please wait a while, or call us.",
  NOT_FOUND: "Conversation not found.",
};

async function actor(forAccess?: string) {
  const { user } = await requireSession(INBOX);
  return forAccess ? familyActor(user.id, forAccess) : messageActor(user);
}

async function actorFor(conversationId: string) {
  const { user } = await requireSession(INBOX);
  return actorForConversation(user, conversationId);
}

/** Emails after the response, so a slow mail server never keeps anyone waiting. Never the text itself. */
function tellLater(people: { name: string; email: string }[]) {
  for (const to of people) {
    const email = messageReceived(to.name, `${serverEnv.NEXT_PUBLIC_SITE_URL}${INBOX}`);
    after(() => sendEmail(to.email, email).catch(() => {}));
  }
}

/** Starts a conversation. On success the browser opens it (openPage). */
export async function startMessage(input: NewConversationInput): Promise<OpenPage | Fail> {
  const parsed = newConversationSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const a = await actor(parsed.data.forAccess);
  if (!a) return fail(parsed.data.forAccess ? MESSAGES.NOT_FOUND : MESSAGES.NO_RECORD);
  const result = await startConversation(a, parsed.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  tellLater(result.tell);
  revalidatePath(INBOX);
  if (parsed.data.patientId) revalidatePath(`/dashboard/patients/${parsed.data.patientId}`);
  if (parsed.data.forAccess) revalidatePath(`/dashboard/family/${parsed.data.forAccess}`);
  return { ok: true, url: `${INBOX}/${result.id}` };
}

export async function sendReply(input: ReplyInput): Promise<{ ok: true } | Fail> {
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const a = await actorFor(parsed.data.conversationId);
  if (!a) return fail(MESSAGES.NOT_FOUND);
  const result = await reply(a, parsed.data.conversationId, parsed.data.body);
  if (!result.ok) return fail(MESSAGES[result.error]);
  tellLater(result.tell);
  revalidatePath(`${INBOX}/${parsed.data.conversationId}`);
  return { ok: true };
}

export async function markDone(conversationId: string): Promise<{ ok: true } | Fail> {
  const id = z.uuid().safeParse(conversationId);
  if (!id.success) return fail(MESSAGES.NOT_FOUND);
  const a = await actorFor(id.data);
  if (!a) return fail(MESSAGES.NOT_FOUND);
  const result = await closeConversation(a, id.data);
  if (!result.ok) return fail(MESSAGES[result.error]);
  revalidatePath(`${INBOX}/${id.data}`);
  return { ok: true };
}
