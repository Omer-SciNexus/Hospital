"use client";

import { useEffect, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { ArrowLeft, CircleCheck, IdCard, KeyRound, Link2, LoaderCircle, Printer, Unlink, X } from "lucide-react";
import { ID_DOCUMENTS, LINK_CODE_HOURS, type IdDocument } from "@/config/patients";
import { site } from "@/config/site";
import { formatDateTime, formatDay } from "@/lib/utils";
import { cancelLinkCodes, makeLinkCode, removeAccountLink } from "@/server/patients/actions";
import { FormError } from "@/components/auth/account/shared";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Label, NativeSelect, Textarea } from "@/components/ui/form-controls";
import type { ContactDetailsValues } from "@/lib/contact-details";
import { ContactPanel } from "./contact-panel";
import { DepartmentCarePanel, type CareRow } from "./department-care-panel";

export interface ReceptionRecordProps {
  /** From the patient's "My profile"; null when there is none. */
  contact: ContactDetailsValues | null;
  record: { id: string; mrn: string; name: string; birthDate: string };
  cares: CareRow[];
  linkedAt: string | null;
  openCode: { createdAt: string; expiresAt: string; idDocument: string; failedAttempts: number } | null;
}

interface Slip {
  code: string;
  expiresAt: string;
  url: string;
  qr: string;
}

/** One patient record at reception: online account status and the one-time code. */
export function ReceptionRecord({ record, cares, linkedAt, openCode, contact, family }: ReceptionRecordProps & { family: React.ReactNode }) {
  const [slip, setSlip] = useState<Slip | null>(null);
  return (
    <div>
      <Button asChild variant="link" size="sm" className="mb-4">
        <Link href="/dashboard/reception">
          <ArrowLeft aria-hidden /> Back to search
        </Link>
      </Button>
      <PageHeader eyebrow="Reception" title={record.name} description={`Born ${formatDay(record.birthDate)} · Hospital number ${record.mrn}`} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-6">
          {slip ? (
            <CodeSlip slip={slip} onDone={() => setSlip(null)} />
          ) : linkedAt ? (
            <LinkedPanel recordId={record.id} linkedAt={linkedAt} />
          ) : (
            <>
              {openCode && <OpenCodePanel recordId={record.id} openCode={openCode} />}
              <MakeCodeForm recordId={record.id} replacing={!!openCode} onMade={setSlip} />
            </>
          )}
          <DepartmentCarePanel patientId={record.id} cares={cares} />
          {family}
          <ContactPanel contact={contact} linked={!!linkedAt} />
        </div>
        <Panel title="How linking works" className="h-fit">
          <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Check the patient&apos;s photo ID. The name and birth date must match this record.</li>
            <li>Make a code and give the printed slip to the patient. Do not send it by email or phone.</li>
            <li>
              The patient signs in to the portal, opens <em>My hospital record</em> and types the code and their birth date. The code works once, for{" "}
              {LINK_CODE_HOURS} hours.
            </li>
          </ol>
        </Panel>
      </div>
    </div>
  );
}

function LinkedPanel({ recordId, linkedAt }: { recordId: string; linkedAt: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Panel title="Online account">
      <p className="flex items-center gap-2 text-sm">
        <Badge variant="green">
          <Link2 aria-hidden /> Linked
        </Badge>
        since {formatDateTime(linkedAt)}
      </p>
      <p className="mt-3 text-sm text-muted-foreground">If the wrong account was linked, or the patient asks for it, you can remove the link. The account owner gets an email.</p>
      <Button variant="outline" size="sm" className="mt-4" onClick={() => setOpen(true)}>
        <Unlink aria-hidden /> Remove link
      </Button>
      {open && <UnlinkDialog recordId={recordId} onClose={() => setOpen(false)} />}
    </Panel>
  );
}

function UnlinkDialog({ recordId, onClose }: { recordId: string; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogTitle>Remove the link?</DialogTitle>
        <DialogDescription>The online account will no longer see this record. The reason is kept in the audit log.</DialogDescription>
        <div className="mt-4 space-y-2">
          <Label htmlFor="unlink-reason">Reason</Label>
          <Textarea id="unlink-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-24" maxLength={300} />
          <p className="text-xs text-muted-foreground">No medical details, please.</p>
        </div>
        <FormError message={error} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError("");
                const result = await removeAccountLink({ patientId: recordId, reason });
                if (result.ok) onClose();
                else setError(result.error);
              })
            }
          >
            {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Unlink aria-hidden />}
            Remove link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OpenCodePanel({ recordId, openCode }: { recordId: string; openCode: NonNullable<ReceptionRecordProps["openCode"]> }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <Panel title="A code was already given">
      <p className="text-sm text-muted-foreground">
        Made {formatDateTime(openCode.createdAt)} after checking a {ID_DOCUMENTS[openCode.idDocument as IdDocument]?.toLowerCase() ?? "document"}. It works until{" "}
        {formatDateTime(openCode.expiresAt)}.
        {openCode.failedAttempts > 0 && ` Wrong birth dates typed with it: ${openCode.failedAttempts}.`}
      </p>
      <FormError message={error} />
      <Button
        variant="outline"
        size="sm"
        className="mt-4"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError("");
            const result = await cancelLinkCodes(recordId);
            if (!result.ok) setError(result.error);
          })
        }
      >
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <X aria-hidden />}
        Cancel this code
      </Button>
    </Panel>
  );
}

function MakeCodeForm({ recordId, replacing, onMade }: { recordId: string; replacing: boolean; onMade: (slip: Slip) => void }) {
  const [idDocument, setIdDocument] = useState("");
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      setError("");
      const result = await makeLinkCode({ patientId: recordId, idDocument: idDocument as IdDocument, idChecked: checked as true });
      if (!result.ok) return setError(result.error);
      const qr = await QRCode.toDataURL(result.url, { margin: 1, width: 200 });
      setIdDocument("");
      setChecked(false);
      onMade({ code: result.code, expiresAt: result.expiresAt, url: result.url, qr });
    });
  }

  return (
    <Panel title="Check ID and make a code" description={replacing ? "A new code replaces the old one." : "The patient has no online account linked yet."}>
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="mc-doc">ID document you checked</Label>
          <NativeSelect id="mc-doc" value={idDocument} onChange={(e) => setIdDocument(e.target.value)}>
            <option value="">Choose…</option>
            {Object.entries(ID_DOCUMENTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
          <p className="text-xs text-muted-foreground">Only the type is saved, not the document number.</p>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          I saw the patient in person. The photo matches, and the name and birth date match this record.
        </label>
        <FormError message={error} />
        <Button type="submit" disabled={pending}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
          Make code
        </Button>
      </form>
    </Panel>
  );
}

function CodeSlip({ slip, onDone }: { slip: Slip; onDone: () => void }) {
  const router = useRouter();
  const [printed, setPrinted] = useState(false);

  // The code is shown only now. Warn before the tab closes so it is not lost by mistake.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  function print() {
    const win = window.open("", "_blank", "width=520,height=720");
    if (!win) return;
    win.document.write(slipHtml(slip));
    win.document.close();
    win.addEventListener("load", () => win.print());
    setPrinted(true);
  }

  return (
    <Panel title="Give this code to the patient">
      <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
        <div className="rounded-2xl bg-white p-3">
          <Image src={slip.qr} alt="QR code that opens the link page" width={160} height={160} unoptimized />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">One-time code</p>
          <p className="mt-1 font-mono text-3xl font-bold tracking-widest" data-testid="link-code">
            {slip.code}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">Works once, until {formatDateTime(slip.expiresAt)}.</p>
        </div>
      </div>
      <p className="mt-5 flex items-start gap-2 rounded-xl bg-muted px-4 py-3 text-sm">
        <IdCard className="mt-0.5 size-4 shrink-0" aria-hidden />
        You will not see this code again. If the patient loses it, make a new one.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="outline" onClick={print}>
          <Printer aria-hidden /> Print slip
        </Button>
        <Button
          onClick={() => {
            onDone();
            router.refresh();
          }}
        >
          <CircleCheck aria-hidden /> {printed ? "Done" : "Done, the patient has the code"}
        </Button>
      </div>
    </Panel>
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** A small printable page. No name on it: if lost, the code alone does not say whose it is. */
function slipHtml(slip: Slip) {
  const signUp = `${new URL(slip.url).origin}/sign-up`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Your code</title>
<style>body{font-family:Arial,Helvetica,sans-serif;color:#10302f;margin:32px}h1{font-size:20px;margin:0 0 4px}
.code{font-family:Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:4px;margin:16px 0}
ol{padding-left:20px;line-height:1.6}small{color:#4a6362}</style></head><body>
<h1>${escapeHtml(site.name)}</h1><p>Your code to link your online account to your hospital record</p>
<div class="code">${escapeHtml(slip.code)}</div>
<img src="${slip.qr}" width="160" height="160" alt="">
<ol><li>Sign in to the patient portal, or create an account at ${escapeHtml(signUp)}</li>
<li>Open <b>My hospital record</b>, or scan the QR code.</li>
<li>Type this code and your birth date.</li></ol>
<p>The code works once, until ${escapeHtml(formatDateTime(slip.expiresAt))}.<br>Keep it to yourself. Our staff will never ask you for it.</p>
<small>${escapeHtml(site.phone)}</small></body></html>`;
}
