import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm as AccountSignInForm } from "@/components/auth/account/sign-in-form";
import { SignInForm } from "@/components/auth/sign-in-form";
import { Divider, SocialButtons } from "@/components/auth/social-buttons";
import { DEMO_MODE } from "@/config/demo";
import { STAFF_IDLE_MINUTES } from "@/config/roles";
import { RolePicker } from "./role-picker";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  if (DEMO_MODE) return <DemoSignIn />;
  const { reason } = await searchParams;
  return <RealSignIn idle={reason === "idle"} />;
}

function RealSignIn({ idle }: { idle: boolean }) {
  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">Welcome back</h1>
      <p className="mt-2 text-muted-foreground">Sign in to your account.</p>
      {idle && (
        <p role="status" className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          You were signed out after {STAFF_IDLE_MINUTES} minutes without activity, to keep patient data safe.
        </p>
      )}
      <div className="mt-8">
        <Suspense>
          <AccountSignInForm />
        </Suspense>
      </div>
    </div>
  );
}

function DemoSignIn() {
  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">Welcome back</h1>
      <p className="mt-2 text-muted-foreground">
        Sign in to see your visits, results, orders and insurance. This is a demo: any email and a 6+ character password work.
      </p>
      <div className="mt-8 space-y-6">
        <SocialButtons />
        <Divider>or sign in with email</Divider>
        <Suspense>
          <SignInForm />
        </Suspense>
        <Divider>Or explore a demo role</Divider>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">Pick a role to open its dashboard. No password needed.</p>
      <Suspense>
        <RolePicker />
      </Suspense>
    </div>
  );
}
