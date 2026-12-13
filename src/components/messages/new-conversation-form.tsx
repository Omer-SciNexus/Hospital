"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Send } from "lucide-react";
import { MESSAGE_MAX, SUBJECT_MAX } from "@/config/messages";
import { startMessage } from "@/server/messages/actions";
import { FormError } from "@/components/auth/account/shared";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/form-controls";

/**
 * Starts a conversation with a department. Patients choose from the departments that care for
 * them or saw them; staff (with `patientId`) choose from their own departments.
 */
export function NewConversationForm({
  departments,
  patientId,
  forAccess,
  note,
}: {
  departments: { slug: string; name: string }[];
  patientId?: string;
  /** A family member writing for someone: their family access id. */
  forAccess?: string;
  note?: string;
}) {
  const [department, setDepartment] = useState(departments.length === 1 ? departments[0].slug : "");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  return (
    <form
      noValidate
      aria-label="New message"
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        start(async () => {
          // On success the server opens the new conversation; only a refusal comes back.
          const result = await startMessage({ patientId, forAccess, department, subject, body });
          if (!result) return;
          setError(result.error);
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="nm-department">To</Label>
        <NativeSelect id="nm-department" value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="">Choose a department…</option>
          {departments.map((d) => (
            <option key={d.slug} value={d.slug}>
              {d.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-2">
        <Label htmlFor="nm-subject">Subject</Label>
        <Input id="nm-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={SUBJECT_MAX} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="nm-body">Message</Label>
        <Textarea id="nm-body" value={body} onChange={(e) => setBody(e.target.value)} maxLength={MESSAGE_MAX} className="min-h-32" />
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      <FormError message={error} />
      <Button type="submit" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Send aria-hidden />}
        Send message
      </Button>
    </form>
  );
}
