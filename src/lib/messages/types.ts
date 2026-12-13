/** A line in an inbox. Times are ready-made text in hospital time. */
export interface ConversationRow {
  id: string;
  subject: string;
  department: string;
  /** Staff only: who the patient is. */
  patient: { name: string; mrn: string } | null;
  lastActivity: string;
  /** The patient wrote last and it is still open. */
  waiting: boolean;
  closed: boolean;
  unread: boolean;
}

export interface ShownMessage {
  id: string;
  /** "You", or the writer's name and role. */
  author: string;
  mine: boolean;
  fromPatient: boolean;
  when: string;
  body: string;
}

export interface ConversationView {
  id: string;
  subject: string;
  department: string;
  patient: { id: string; name: string; mrn: string } | null;
  closed: boolean;
  messages: ShownMessage[];
}
