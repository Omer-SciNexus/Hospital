import type { Metadata } from "next";
import { SignUpForm as AccountSignUpForm } from "@/components/auth/account/sign-up-form";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { DEMO_MODE } from "@/config/demo";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">Create your account</h1>
      {DEMO_MODE ? (
        <>
          <p className="mt-2 text-muted-foreground">Three short steps. Book visits, see results and order medicines in one place.</p>
          <SignUpForm />
        </>
      ) : (
        <>
          <p className="mt-2 text-muted-foreground">Your own secure space to book visits and follow your care.</p>
          <AccountSignUpForm />
        </>
      )}
    </div>
  );
}
