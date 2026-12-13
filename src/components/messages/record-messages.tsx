"use client";

import { useState } from "react";
import { MessageSquarePlus } from "lucide-react";
import type { ConversationRow } from "@/lib/messages/types";
import { Panel } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { ConversationList } from "./conversation-list";
import { NewConversationForm } from "./new-conversation-form";

/** On a patient record: the patient's conversations with my departments, and starting a new one. */
export function RecordMessages({
  patientId,
  conversations,
  myDepartments,
  canStart,
  linked,
}: {
  patientId: string;
  conversations: ConversationRow[];
  myDepartments: { slug: string; name: string }[];
  /** Care team or department access (not emergency access), and a linked online account. */
  canStart: boolean;
  linked: boolean;
}) {
  const [writing, setWriting] = useState(false);
  return (
    <Panel title="Messages">
      <ConversationList rows={conversations} empty="No messages with your departments." />
      {!linked ? (
        <p className="mt-4 text-xs text-muted-foreground">This patient has no linked online account, so they cannot read messages.</p>
      ) : !canStart || myDepartments.length === 0 ? null : writing ? (
        <div className="mt-4 rounded-2xl border border-primary/30 p-4">
          <NewConversationForm departments={myDepartments} patientId={patientId} note="The patient gets an email that a message is waiting, never the text." />
        </div>
      ) : (
        <Button variant="soft" size="sm" className="mt-4" onClick={() => setWriting(true)}>
          <MessageSquarePlus aria-hidden /> Write to the patient
        </Button>
      )}
    </Panel>
  );
}
