import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { TwoFactorForm } from "@/components/auth/account/two-factor-form";
import { DEMO_MODE } from "@/config/demo";

export const metadata: Metadata = { title: "Two-step login" };

export default function TwoFactorPage() {
  if (DEMO_MODE) notFound();
  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">One more step</h1>
      <p className="mt-2 text-muted-foreground">Your password is right. Now type the code from your authenticator app.</p>
      <Suspense>
        <TwoFactorForm />
      </Suspense>
    </div>
  );
}
