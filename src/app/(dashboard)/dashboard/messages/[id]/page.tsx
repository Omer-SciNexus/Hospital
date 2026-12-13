import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/dashboard/page-header";
import { ConversationThread } from "@/components/messages/conversation-thread";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/config/demo";
import { REPLY_PROMISE } from "@/config/messages";
import { actorForConversation, openConversation } from "@/server/messages/messages";
import { requireSession } from "@/server/session";

// The title never shows the subject or a patient's name (it lands in browser history).
export const metadata: Metadata = { title: "Conversation" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (DEMO_MODE) notFound();
  const { id } = await params;
  const { user } = await requireSession(`/dashboard/messages/${id}`);
  const conversationId = z.uuid().safeParse(id);
  if (!conversationId.success) notFound();
  const actor = await actorForConversation(user, conversationId.data);
  if (!actor) notFound();
  const conversation = await openConversation(actor, conversationId.data);
  if (!conversation) notFound();

  const staff = actor.kind === "staff";
  return (
    <div className="max-w-3xl">
      <Button asChild variant="link" size="sm" className="mb-4">
        <Link href={actor.kind === "family" ? `/dashboard/family/${actor.accessId}` : "/dashboard/messages"}>
          <ArrowLeft aria-hidden /> {actor.kind === "family" ? "Back to family member" : "All messages"}
        </Link>
      </Button>
      <PageHeader
        eyebrow={conversation.department}
        title={conversation.subject}
        description={conversation.patient ? `${conversation.patient.name} · Hospital number ${conversation.patient.mrn}` : "The doctors and nurses of this department read and answer."}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {conversation.closed && <Badge variant="muted">Done</Badge>}
            {conversation.patient && (
              <Button asChild size="sm" variant="outline">
                <Link href={`/dashboard/patients/${conversation.patient.id}`}>Patient record</Link>
              </Button>
            )}
          </div>
        }
      />
      {actor.kind === "family" && !actor.canAct ? (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">You can read this conversation. To write, you need &ldquo;see and act&rdquo; access.</p>
      ) : null}
      <ConversationThread
        conversation={conversation}
        staff={staff}
        canWrite={actor.kind !== "family" || actor.canAct}
        notice={staff ? "The patient (and their family members with access) get an email that a message is waiting, never the text." : REPLY_PROMISE}
      />
    </div>
  );
}
