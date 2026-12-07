import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LayoutDashboard, LogIn } from "lucide-react";
import { DEMO_MODE } from "@/config/demo";
import { getSession } from "@/server/session";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Change your email" };

const TEXT = {
  "check-new": {
    title: "Thanks, one more step",
    body: "We sent a link to your new address. Open it to finish the change. Until then, your old address stays in use.",
  },
  done: {
    title: "Your email is changed",
    body: "From now on, sign in with your new email address. We told your old address about the change.",
  },
  error: {
    title: "This link no longer works",
    body: "It has expired or was already used. Sign in and ask for the change again under Account & security.",
  },
} as const;

/** Where the two email-change links land (see user.changeEmail in src/server/auth.ts). */
export default async function EmailChangePage({ searchParams }: { searchParams: Promise<{ step?: string; error?: string }> }) {
  if (DEMO_MODE) notFound();
  const { step, error } = await searchParams;
  const text = error ? TEXT.error : step === "done" ? TEXT.done : TEXT["check-new"];
  const signedIn = !!(await getSession());

  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">{text.title}</h1>
      <p className="mt-2 text-muted-foreground">{text.body}</p>
      <Button asChild size="lg" className="mt-8 w-full">
        {signedIn ? (
          <Link href="/dashboard/settings">
            <LayoutDashboard aria-hidden /> Back to my account
          </Link>
        ) : (
          <Link href="/sign-in">
            <LogIn aria-hidden /> Sign in
          </Link>
        )}
      </Button>
    </div>
  );
}
