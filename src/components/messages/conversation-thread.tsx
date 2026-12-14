"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, LoaderCircle, Send } from "lucide-react";
import { MESSAGE_MAX } from "@/config/messages";
import type { ConversationView } from "@/lib/messages/types";
import { markDone, sendReply } from "@/server/messages/actions";
import { FormError } from "@/components/auth/account/shared";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";

/** Looks for new messages every 30 seconds while the page is visible. */
function useAutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, [router]);
}

/** The messages of one conversation, oldest first, with the answer box below. */
export function ConversationThread({
  conversation,
  staff,
  notice,
  canWrite = true,
}: {
  conversation: ConversationView;
  staff: boolean;
  notice?: string;
  canWrite?: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const send = useAction();
  const done = useAction();
  useAutoRefresh();

  return (
    <div className="space-y-6">
      <ol className="space-y-4" aria-label="Messages">
        {conversation.messages.map((m) => (
          <li
            key={m.id}
            className={cn("flex", m.mine ? "justify-end" : "justify-start")}
          >
            <div
              className={cn(
                "max-w-[85%] rounded-2xl px-4 py-3 text-sm",
                m.mine
                  ? "bg-primary/10"
                  : m.fromPatient
                    ? "bg-blue-50 dark:bg-blue-950"
                    : "bg-muted",
              )}
            >
              <p className="text-xs font-semibold text-muted-foreground">
                {m.author} · {m.when}
              </p>
              <p className="mt-1 whitespace-pre-line">{m.body}</p>
            </div>
          </li>
        ))}
      </ol>

      {conversation.closed && (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
          {staff
            ? "This conversation is marked as done."
            : "The care team marked this conversation as done."}{" "}
          Writing again opens it.
        </p>
      )}

      {canWrite && (
        <form
          noValidate
          aria-label="Answer"
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            send.run(
              () => sendReply({ conversationId: conversation.id, body }),
              "Message sent",
              () => {
                setBody("");
                router.refresh();
              },
            );
          }}
        >
          <Label htmlFor="reply-body">Your message</Label>
          <Textarea
            id="reply-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={MESSAGE_MAX}
            className="min-h-28"
          />
          {notice && <p className="text-xs text-muted-foreground">{notice}</p>}
          <FormError message={send.error || done.error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={send.pending}>
              {send.pending ? (
                <LoaderCircle className="animate-spin" aria-hidden />
              ) : (
                <Send aria-hidden />
              )}
              Send
            </Button>
            {staff && !conversation.closed && (
              <Button
                type="button"
                variant="outline"
                disabled={done.pending}
                onClick={() =>
                  done.run(
                    () => markDone(conversation.id),
                    "Marked as done",
                    () => router.refresh(),
                  )
                }
              >
                {done.pending ? (
                  <LoaderCircle className="animate-spin" aria-hidden />
                ) : (
                  <CircleCheck aria-hidden />
                )}
                Mark as done
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
