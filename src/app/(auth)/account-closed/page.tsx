import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LogIn } from "lucide-react";
import { DEMO_MODE } from "@/config/demo";
import { ACCOUNT_DELETION_DAYS } from "@/config/profile";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Account closed" };

/** Shown after "Delete my account". The person is already signed out everywhere. */
export default function AccountClosedPage() {
  if (DEMO_MODE) notFound();
  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">Your account is closed</h1>
      <p className="mt-2 text-muted-foreground">
        We signed you out everywhere. Your account will be deleted for good in {ACCOUNT_DELETION_DAYS} days. We sent you an email with the date.
      </p>
      <p className="mt-4 text-muted-foreground">Changed your mind? Sign in before then and nothing is deleted.</p>
      <p className="mt-4 text-muted-foreground">Your hospital record stays with the hospital, because the law requires us to keep medical records.</p>
      <Button asChild size="lg" variant="outline" className="mt-8 w-full">
        <Link href="/sign-in">
          <LogIn aria-hidden /> Sign in to keep my account
        </Link>
      </Button>
    </div>
  );
}
