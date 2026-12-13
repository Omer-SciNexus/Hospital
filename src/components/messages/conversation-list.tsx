import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ConversationRow } from "@/lib/messages/types";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** A list of conversations, newest activity first. Each line opens the conversation. */
export function ConversationList({ rows, empty }: { rows: ConversationRow[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border" aria-label="Conversations">
      {rows.map((c) => (
        <li key={c.id}>
          <Link href={`/dashboard/messages/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
            <span className={cn("size-2.5 shrink-0 rounded-full", c.unread ? "bg-primary" : "bg-transparent")} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className={cn("block truncate", c.unread ? "font-bold" : "font-semibold")}>
                {c.subject}
                {c.unread && <span className="sr-only"> (new)</span>}
              </span>
              <span className="block truncate text-sm text-muted-foreground">
                {c.patient ? `${c.patient.name} · ${c.patient.mrn} · ` : ""}
                {c.department} · {c.lastActivity}
              </span>
            </span>
            {c.waiting && <Badge variant="coral">Waiting for answer</Badge>}
            {c.closed && <Badge variant="muted">Done</Badge>}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
