import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LogIn } from "lucide-react";
import { DEMO_MODE } from "@/config/demo";
import { getSession } from "@/server/session";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Confirm your email" };

/**
 * Where the link in the confirmation email lands. A good link signs the person in
 * and goes on to the dashboard; a bad one arrives here with ?error=….
 */
export default async function EmailConfirmedPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (DEMO_MODE) notFound();
  const { error } = await searchParams;
  if (!error && (await getSession())) redirect("/dashboard?welcome=1");

  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">{error ? "This link no longer works" : "Email confirmed"}</h1>
      <p className="mt-2 text-muted-foreground">
        {error
          ? "It has expired or was already used. Sign in and we will send you a new one."
          : "Thank you. You can now sign in."}
      </p>
      <Button asChild size="lg" className="mt-8 w-full">
        <Link href="/sign-in">
          <LogIn aria-hidden /> Sign in
        </Link>
      </Button>
    </div>
  );
}
