import type { Metadata } from "next";
import { PRIVACY_NOTICE_VERSION } from "@/config/legal";
import { ACCOUNT_DELETION_DAYS } from "@/config/profile";
import { site } from "@/config/site";
import { Breadcrumbs } from "@/components/marketing/page-hero";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: `How ${site.name} uses and protects your personal and health data.`,
};

const sections: { title: string; body: string[] }[] = [
  {
    title: "Who is responsible",
    body: [
      `${site.name} is responsible for your data (the "controller"). You can reach our data protection officer at ${site.email}.`,
    ],
  },
  {
    title: "What we collect",
    body: [
      "Account details: your name, email address and password (stored only as a secure hash).",
      "Contact details you add under My profile: phone, home address, preferred language and an emergency contact.",
      "Security details: when and from which device you sign in, so we can protect your account.",
      "Cookies: only the ones we need to keep you signed in and to recognise a browser you used before, so we can warn you about sign-ins from a new device. No tracking or advertising cookies.",
      "Visits you book: the doctor, department, date and time, and the reason if you choose to give one.",
      "Health details that your care team adds, such as visit notes, lab results and prescriptions.",
    ],
  },
  {
    title: "Why we use it",
    body: [
      "To give you access to the patient portal, to book and manage your care, and to keep your account safe.",
      "Health data is special category data under the GDPR (article 9). We use it only to provide your care.",
    ],
  },
  {
    title: "Who can see it",
    body: [
      "Only the staff who care for you. Every time someone opens your record, we log who did it and when.",
      "Reception and the doctors and nurses caring for you can see your contact details.",
      "Your visits, and the reason you gave, are seen by the doctor you booked and by reception. Our emails about visits give only the date, time and reference, never the doctor or department.",
      "Messages: when your account is linked to your hospital record, you can write to the departments that care for you or saw you. Every doctor and nurse of that department can read and answer them. Messages are kept with your record and are never changed or deleted. Our email only tells you that a message is waiting, never what it says.",
      "Family access: you can let a family member or carer see your visits, visit notes, lab results, medicines and messages, and choose whether they may also book, cancel and write for you. They need their own account. You can see when they last opened your record and end their access at any time. For children under 16, our reception sets it up for a parent or guardian after checking ID and proof; it ends on the 16th birthday.",
      "Visit notes are written by the doctors and nurses caring for you. You can read each note under My visit notes as soon as it is signed. A signed note is never changed or deleted; if something was wrong, a dated correction is added below it. Our email only tells you that a note is ready, never what it says.",
      "Lab results: doctors and nurses caring for you order lab tests. Our lab staff see your name, birth date and hospital number with the order, to match the sample; opening an order shows in Who opened my record. A doctor checks each result and can add a comment before you see it under My lab results. If nobody releases it within 7 days, you see it anyway. Results are never changed after the lab finished them. Our email only tells you that a result is ready, never the values.",
      "Medicines: doctors caring for you prescribe medicines, which you collect at our hospital pharmacy. The pharmacy staff see your name, birth date, hospital number and the prescription, to hand out the right medicine; opening a hand-out shows in Who opened my record. You can see your medicines under My medicines and ask for a repeat when your doctor allowed it; a doctor approves or declines each request. What was prescribed is never changed; a doctor can only stop a medicine, with a reason you can see. Our emails never name the medicine.",
      "Allergies and alerts: the doctors and nurses caring for you record your allergies and alerts (for example pregnant or fall risk), so that nobody gives you a medicine you react to. The hospital pharmacy sees your allergies when it hands out a medicine. You can see them under My hospital record and tell us about an allergy there; a doctor or nurse checks it before it goes on the record and tells you if it was not added. Nothing is deleted: a removed allergy stays in the history with the reason.",
      "Vital signs: the doctors and nurses caring for you record measurements such as blood pressure, pulse, oxygen level, temperature and weight. From these the system works out an early warning score (NEWS2) that tells staff when a doctor should see you soon; you see the measurements under My vital signs, and family members with access see them too. A wrong entry is never deleted: it is marked as entered in error, with the reason.",
      "Hospital stays: when a doctor admits you, we record the ward, the bed and the reason, every bed or ward change, and when you went home and where to. Nurses keep short handover notes (SBAR) about you for the next shift; each handover is saved with the name of the nurse who gave it and the nurse who received it. You and family members with access see the department, the wards and the dates, and the discharge letter once a doctor signs it. Nothing is deleted: an admission made by mistake is marked as cancelled, with the reason.",
      "Find my department: what you type in this chat on our website is sent to an AI service, Google Gemini, so it can suggest a department. We use Google's paid service, under which Google does not use it to improve its products; Google keeps it for a short time only to detect misuse. We do not save the chat, and it is not added to your record. Please don't type your name or other personal details there.",
      "Under Privacy & my data you can see when your record was opened, by which role and department, and why.",
      "We do not sell your data and we do not use it for advertising.",
    ],
  },
  {
    title: "Where it is stored and for how long",
    body: [
      "Your data is stored on servers in the European Union. The Find my department chat is the exception: Google may process it outside the European Union.",
      "Medical records are kept for the period the law requires. Account and security logs are kept only as long as needed.",
      `If you delete your online account, we close it at once and delete it after ${ACCOUNT_DELETION_DAYS} days; signing in before then keeps it. Your login, contact details, devices and sign-in data are deleted, and upcoming visits are cancelled. Your hospital record, with the visits linked to it, stays, because the law requires it.`,
    ],
  },
  {
    title: "Your rights",
    body: [
      "You can ask to see, correct, download or delete your data, and you can object to some uses of it.",
      "You can download your data and delete your online account yourself, under Privacy & my data.",
      "You can also complain to your national data protection authority.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <section className="container-page max-w-3xl py-12 sm:py-16">
      <Breadcrumbs items={[{ label: "Privacy notice" }]} />
      <h1 className="mt-6 text-4xl font-extrabold sm:text-5xl">Privacy notice</h1>
      <p className="mt-4 text-lg text-muted-foreground">How {site.name} uses and protects your personal and health data.</p>
      <div className="mt-8">
        <p role="note" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          <strong>Draft.</strong> This text is a first draft. A lawyer or data protection officer must check it before
          real patients use the portal.
        </p>
        <div className="mt-10 space-y-10">
          {sections.map((s) => (
            <div key={s.title}>
              <h2 className="text-2xl font-bold">{s.title}</h2>
              <div className="mt-3 space-y-3 text-muted-foreground">
                {s.body.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-12 text-sm text-muted-foreground">Version {PRIVACY_NOTICE_VERSION}</p>
      </div>
    </section>
  );
}
