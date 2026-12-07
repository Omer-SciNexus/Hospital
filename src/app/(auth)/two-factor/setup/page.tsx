import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TwoFactorSetup } from "@/components/auth/account/two-factor-setup";
import { DEMO_MODE } from "@/config/demo";
import { isStaff } from "@/config/roles";
import { safeNext } from "@/lib/utils";
import { requireSession } from "@/server/session";

export const metadata: Metadata = { title: "Set up two-step login" };

export default async function TwoFactorSetupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (DEMO_MODE) notFound();
  const { next } = await searchParams;
  const { user } = await requireSession("/two-factor/setup", { allowWithoutTwoFactor: true });
  if (user.twoFactorEnabled) redirect(safeNext(next));
  const required = isStaff(user.roles);

  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">Set up two-step login</h1>
      <p className="mt-2 text-muted-foreground">
        After your password, you will also type a code from an app on your phone. Even if someone learns your password,
        they cannot sign in without your phone.
      </p>
      <TwoFactorSetup next={next ?? null} required={required} />
    </div>
  );
}
