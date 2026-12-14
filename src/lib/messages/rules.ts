import { z } from "zod";
import { MESSAGE_MAX, PATIENT_SIDE, SUBJECT_MAX } from "@/config/messages";

const body = z
  .string()
  .trim()
  .min(1, "Please write a message")
  .max(MESSAGE_MAX, `Please keep it shorter (at most ${MESSAGE_MAX} characters)`);

/** A new conversation. `patientId` is set when staff start it from a record. */
export const newConversationSchema = z.object({
  patientId: z.uuid().optional(),
  /** A family member writing for the person they care for: their family access id. */
  forAccess: z.uuid().optional(),
  department: z.string().trim().min(1, "Choose a department").max(64),
  subject: z
    .string()
    .trim()
    .min(3, "Please give it a short subject")
    .max(SUBJECT_MAX, `Please keep the subject shorter (at most ${SUBJECT_MAX} characters)`),
  body,
});

export const replySchema = z.object({ conversationId: z.uuid(), body });

export type NewConversationInput = z.input<typeof newConversationSchema>;
export type ReplyInput = z.input<typeof replySchema>;

/** Departments a patient may write to: the ones caring for them, and the ones of their recent visits. */
export function patientDepartments(input: { care: readonly string[]; visits: readonly string[] }): string[] {
  return [...new Set([...input.care, ...input.visits])].sort();
}

/** Doctors and nurses read the conversations of their own departments only. */
export function staffCanRead(department: string, staffDepartments: readonly string[]) {
  return staffDepartments.includes(department);
}

/** An open conversation whose newest message is from the patient (or their family) waits for an answer. */
export function waitsForAnswer(c: { closedAt: Date | null; lastAuthorRole: string }) {
  return !c.closedAt && PATIENT_SIDE.includes(c.lastAuthorRole);
}

/**
 * New for this person: someone else wrote after they last opened it.
 * `lastFromMe` is true when this person wrote the newest message.
 */
export function isUnread(c: { lastMessageAt: Date; lastFromMe: boolean; readAt: Date | null }) {
  if (c.lastFromMe) return false;
  return !c.readAt || c.readAt < c.lastMessageAt;
}
