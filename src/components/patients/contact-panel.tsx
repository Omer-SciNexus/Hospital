import { Phone } from "lucide-react";
import { PROFILE_LANGUAGES, type ProfileLanguage } from "@/config/profile";
import type { ContactDetailsValues } from "@/lib/contact-details";
import { Panel } from "@/components/dashboard/page-header";

/**
 * The contact details a patient keeps in "My profile", for reception and the care team.
 * `contact` is null when the record has no online account, or the patient added nothing.
 */
export function ContactPanel({ contact, linked }: { contact: ContactDetailsValues | null; linked: boolean }) {
  const address = contact && [contact.addressLine1, contact.addressLine2, [contact.postalCode, contact.city].filter(Boolean).join(" "), contact.country].filter(Boolean);
  return (
    <Panel title="Contact details" description="Kept up to date by the patient in their online account." className="h-fit">
      {!contact ? (
        <p className="text-sm text-muted-foreground">{linked ? "The patient has not added contact details yet." : "No online account is linked, so there are no contact details here."}</p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm" aria-label="Contact details">
          <dt className="text-muted-foreground">Phone</dt>
          <dd>{contact.phone || "—"}</dd>
          <dt className="text-muted-foreground">Language</dt>
          <dd>{contact.language ? PROFILE_LANGUAGES[contact.language as ProfileLanguage] : "—"}</dd>
          <dt className="text-muted-foreground">Address</dt>
          <dd>{address && address.length ? address.map((line) => <span key={line} className="block">{line}</span>) : "—"}</dd>
          <dt className="text-muted-foreground">Emergency contact</dt>
          <dd>
            {contact.emergencyName ? (
              <>
                <span className="block font-semibold">
                  {contact.emergencyName}
                  {contact.emergencyRelation && <span className="font-normal text-muted-foreground"> ({contact.emergencyRelation})</span>}
                </span>
                <span className="flex items-center gap-1.5">
                  <Phone className="size-3.5 text-muted-foreground" aria-hidden /> {contact.emergencyPhone}
                </span>
              </>
            ) : (
              "—"
            )}
          </dd>
        </dl>
      )}
    </Panel>
  );
}
