import type { TriageDepartment } from "@/config/triage";
import type { AiReply, ChatMessage } from "./types";

/**
 * Test mode: fixed replies, so the whole chat can be used without an AI key.
 * It is a simple script for trying the screens. It does not understand the
 * patient and must never be shown as medical guidance.
 *
 * The server keeps no state: each reply works out the step from the script's own
 * last question, and reads the patient's answers from the messages after each question.
 */

interface Area {
  words: RegExp;
  label: string;
  department: TriageDepartment;
  danger: string;
}

const AREAS: Area[] = [
  { words: /tooth|teeth|gum|molar/i, label: "teeth", department: "dentistry", danger: "Is your face swollen, and do you have a fever?" },
  { words: /\beyes?\b|vision|blurry/i, label: "eyes", department: "ophthalmology", danger: "Did you suddenly lose vision, or get a chemical in your eye?" },
  { words: /\bears?\b|\bnose\b|throat|sinus/i, label: "ear, nose or throat", department: "ent", danger: "Are you unable to swallow your own saliva?" },
  { words: /skin|rash|itch|acne|\bhair\b|\bmole\b/i, label: "skin", department: "dermatology", danger: "Are your lips or face swelling?" },
  { words: /pregnan|period|vagin|breast/i, label: "women's health", department: "obstetrics-gynecology", danger: "Do you have heavy bleeding or severe pain right now?" },
  { words: /urine|\bpee\b|bladder|prostate|kidney/i, label: "urinary system", department: "urology", danger: "Are you completely unable to pass urine?" },
  { words: /stomach|belly|abdomen|nausea|diarrh|constipat|heartburn/i, label: "stomach", department: "gastroenterology", danger: "Are you vomiting blood, or is the pain sudden and severe?" },
  { words: /heart|palpitation|blood pressure/i, label: "heart", department: "cardiology", danger: "Do you feel faint or have pain right now?" },
  { words: /cough|breath|asthma|wheez|lung/i, label: "breathing", department: "pulmonology", danger: "Are your lips turning blue, or are you coughing blood?" },
  { words: /head|migraine|dizz|numb|memory/i, label: "head or nerves", department: "neurology", danger: "Is this the worst headache of your life, or do you have new weakness?" },
  { words: /back|knee|joint|bone|shoulder|\bhip\b|ankle|neck|wrist|\bleg\b|\barm\b/i, label: "bones or joints", department: "orthopedics", danger: "Are you unable to move the limb, or have you lost bladder control?" },
  { words: /diabet|thyroid|\bweight\b/i, label: "hormones or weight", department: "endocrinology", danger: "Are you very confused or very sleepy?" },
  { words: /anxi|depress|stress|\bsad\b|sleep|insomnia/i, label: "mood or sleep", department: "psychiatry", danger: "Are you having any thoughts of harming yourself?" },
];

const GENERAL: Area = {
  words: /$^/,
  label: "general health",
  department: "internal-medicine",
  danger: "Do you have a very high fever with confusion?",
};

const CHILD_DANGER = "Is the child very sleepy, hard to wake, or breathing fast?";

/** Under 16 goes to pediatrics, as in the AI's rules. */
const CHILD_WORDS = /\b(?:son|daughter|child|children|kid|kids|baby|toddler|infant|newborn)\b|\bmy (?:boy|girl)\b/i;
// "6 years old", "he is 6", "aged 6", but not "I am 5 months pregnant".
const AGE = /\b(\d{1,3})[- ]?(?:years?|yrs?|y)[- ]?old\b|\b(?:i am|i'm|he is|he's|she is|she's|aged?)\s+(\d{1,3})(?=\s*(?:$|[,.;!?]|years?\b|yrs?\b|and\b))/i;

const GREETING = /^\s*(?:hi|hello|hey|hiya|good (?:morning|afternoon|evening)|bonjour|salut|hola|help|test)\b[\s!.,?]*$/i;
const YES = /^\s*(?:yes|yeah|yep|y|correct|right)\b/i;

const ASK_PROBLEM = "Hello! Please tell me where it hurts or what is bothering you.";
const ASK_START_PREFIX = "Thank you. This sounds related to ";
const ASK_LEVEL = "From 1 to 10, how bad is it right now?";
const ASK_LEVEL_AGAIN = "Please answer with a number from 1 (very mild) to 10 (the worst you can imagine).";
const ASK_CORRECTION = "No problem. What should I change?";
export const MOCK_CONFIRM_PREFIX = "So, here is what I understood: ";
const CONFIRM_SUFFIX = " Is this correct?";

const DANGER_QUESTIONS = new Set([...AREAS.map((a) => a.danger), GENERAL.danger, CHILD_DANGER]);

function reply(status: AiReply["status"], message: string): AiReply {
  return { status, urgency: "routine", message, department: null, reason: null, summary: null };
}

/** A number from 1 to 10 in the answer, or null. */
export function painLevel(text: string) {
  const match = /\b(10|[1-9])(?:\s*(?:\/|out of|of|sur)\s*10)?\b/i.exec(text);
  return match ? Number(match[1]) : null;
}

function isChild(texts: string[]) {
  return texts.some((t) => {
    if (CHILD_WORDS.test(t)) return true;
    const age = AGE.exec(t);
    const years = age ? Number(age[1] ?? age[2]) : NaN;
    return years < 16;
  });
}

/** What the patient said so far, sorted by the question each message answered. */
function readChat(messages: ChatMessage[]) {
  const said = { complaint: "", started: "", level: "", corrections: [] as string[], all: [] as string[] };
  let question: string | null = null;
  for (const m of messages) {
    if (m.role === "assistant") {
      question = m.content;
      continue;
    }
    said.all.push(m.content);
    if (question === null || question === ASK_PROBLEM) said.complaint = m.content;
    else if (question.startsWith(ASK_START_PREFIX)) said.started = m.content;
    else if (question === ASK_LEVEL || question === ASK_LEVEL_AGAIN) said.level = m.content;
    else if (question === ASK_CORRECTION) said.corrections.push(m.content);
  }
  return said;
}

function findArea(said: ReturnType<typeof readChat>) {
  // Corrections first (newest first), then the complaint, then anything else they said.
  const texts = [...[...said.corrections].reverse(), said.complaint, ...[...said.all].reverse()];
  for (const text of texts) {
    const area = AREAS.find((a) => a.words.test(text));
    if (area) return area;
  }
  return GENERAL;
}

function summary(said: ReturnType<typeof readChat>) {
  const level = painLevel(said.level);
  const parts = [`"${said.complaint}".`, `It started: ${said.started || "not given"}.`, `Level from 1 to 10: ${level ?? (said.level || "not given")}.`];
  if (said.corrections.length) parts.push(`You also said: "${said.corrections.join(" ")}".`);
  return parts.join(" ");
}

export function mockReply(messages: ChatMessage[]): AiReply {
  const said = readChat(messages);
  const lastAsked = messages.filter((m) => m.role === "assistant").at(-1)?.content;
  const last = messages.at(-1)?.content ?? "";
  const area = findArea(said);
  // A pregnancy question mentioning "the baby" is still women's health.
  const child = isChild(said.all) && area.department !== "obstetrics-gynecology";
  const confirm = () => reply("confirming", `${MOCK_CONFIRM_PREFIX}${summary(said)}${CONFIRM_SUFFIX}`);

  // First message, or the answer to "what is bothering you".
  if (lastAsked === undefined || lastAsked === ASK_PROBLEM) {
    if (GREETING.test(last)) return reply("asking", ASK_PROBLEM);
    const about = child ? `your child's ${area.label}` : `your ${area.label}`;
    return reply("asking", `${ASK_START_PREFIX}${about}. When did it start?`);
  }

  if (lastAsked.startsWith(ASK_START_PREFIX)) return reply("asking", ASK_LEVEL);

  if (lastAsked === ASK_LEVEL || lastAsked === ASK_LEVEL_AGAIN) {
    if (painLevel(last) === null && lastAsked === ASK_LEVEL) return reply("asking", ASK_LEVEL_AGAIN);
    return reply("asking", child && area === GENERAL ? CHILD_DANGER : area.danger);
  }

  if (DANGER_QUESTIONS.has(lastAsked)) {
    if (YES.test(last)) return { ...reply("asking", ""), urgency: "emergency" };
    return confirm();
  }

  if (lastAsked.startsWith(MOCK_CONFIRM_PREFIX)) {
    if (!YES.test(last)) return reply("asking", ASK_CORRECTION);
    const level = painLevel(said.level) ?? 0;
    // Children's teeth still go to dentistry.
    const department = child && area.department !== "dentistry" ? "pediatrics" : area.department;
    return {
      status: "done",
      urgency: level >= 8 ? "urgent" : "routine",
      message: "",
      department,
      reason: `Test mode matched your words to ${child ? `a child's ${area.label}` : area.label}.`,
      summary: summary(said),
    };
  }

  // After a correction, or a question this script did not write: confirm again.
  return confirm();
}
