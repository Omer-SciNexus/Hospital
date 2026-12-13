import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileHeart, ShieldAlert } from "lucide-react";
import { CareChat } from "@/components/chat/care-chat";
import { RoleGate } from "@/components/dashboard/role-gate";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { ConversationList } from "@/components/messages/conversation-list";
import { NewConversationForm } from "@/components/messages/new-conversation-form";
import { Button } from "@/components/ui/button";
import { departmentsBySlug } from "@/config/departments";
import { DEMO_MODE } from "@/config/demo";
import { REPLY_PROMISE } from "@/config/messages";
import { site } from "@/config/site";
import { departmentsForPatient, listConversations, messageActor, type StaffFilter } from "@/server/messages/messages";
import { requireSession } from "@/server/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: DEMO_MODE ? "Care chat" : "Messages" };

const FILTERS: { key: StaffFilter; label: string; empty: string }[] = [
  { key: "waiting", label: "Waiting for answer", empty: "Nothing is waiting for an answer." },
  { key: "open", label: "All open", empty: "No open conversations." },
  { key: "closed", label: "Done", empty: "No conversations marked as done." },
];

type Props = { searchParams: Promise<{ show?: string }> };

export default async function MessagesPage({ searchParams }: Props) {
  if (DEMO_MODE) {
    return (
      <RoleGate allow={["patient", "doctor", "nurse", "pharmacist", "billing"]}>
        <Suspense>
          <CareChat />
        </Suspense>
      </RoleGate>
    );
  }

  const { user } = await requireSession("/dashboard/messages");
  const actor = await messageActor(user);
  const roles = user.roles ?? [];

  if (!actor) {
    // A patient without a linked record. Everyone else has no messages screen.
    if (!roles.includes("patient")) notFound();
    return (
      <div>
        <PageHeader eyebrow="My health" title="Messages" description="Write to the departments that care for you." />
        <Panel title="Link your hospital record first" className="max-w-2xl">
          <FileHeart className="size-8 text-primary" aria-hidden />
          <p className="mt-3 text-sm text-muted-foreground">
            So that we know we are writing to the right person, messages need your online account linked to your hospital record. Ask our reception for a code
            at your next visit.
          </p>
          <Button asChild variant="soft" size="sm" className="mt-4">
            <Link href="/dashboard/link-record">Link my hospital record</Link>
          </Button>
        </Panel>
      </div>
    );
  }

  if (actor.kind === "patient") {
    const [rows, departments] = await Promise.all([listConversations(actor), departmentsForPatient(actor.patientId)]);
    return (
      <div>
        <PageHeader eyebrow="My health" title="Messages" description="Write to the departments that care for you. The doctors and nurses of the department read and answer." />
        <p role="note" className="mb-6 flex max-w-4xl items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {REPLY_PROMISE} In an emergency, call {site.emergencyPhone}.
        </p>
        <div className="grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Panel title="My conversations">
            <ConversationList rows={rows} empty="No messages yet." />
          </Panel>
          <Panel title="New message">
            {departments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                You can write to a department after a visit, or while it is caring for you. For other questions, call us on {site.phone}.
              </p>
            ) : (
              <NewConversationForm departments={departments.map((slug) => ({ slug, name: departmentsBySlug[slug]?.name ?? slug }))} note="Please don't send photos or documents here; bring them to your visit." />
            )}
          </Panel>
        </div>
      </div>
    );
  }

  if (actor.kind !== "staff") notFound();
  const asked = (await searchParams).show;
  const show = FILTERS.find((f) => f.key === asked) ?? FILTERS[0];
  const rows = await listConversations(actor, show.key);
  const mine = actor.viewer.departments.map((slug) => departmentsBySlug[slug]?.name ?? slug);
  return (
    <div>
      <PageHeader
        eyebrow="Messages"
        title="Department inbox"
        description={mine.length ? `Conversations with patients of ${mine.join(", ")}. Every doctor and nurse of the department can answer.` : "You are not in a department yet, so no conversations reach you. An admin can add you to one."}
      />
      <nav aria-label="Show" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button key={f.key} asChild size="sm" variant={f.key === show.key ? "soft" : "ghost"}>
            <Link href={`/dashboard/messages?show=${f.key}`} aria-current={f.key === show.key ? "page" : undefined} className={cn(f.key === show.key && "font-bold")}>
              {f.label}
            </Link>
          </Button>
        ))}
      </nav>
      <div className="max-w-4xl">
        <ConversationList rows={rows} empty={show.empty} />
      </div>
    </div>
  );
}
