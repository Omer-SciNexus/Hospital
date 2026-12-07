"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { KeyRound, LoaderCircle, Mail, Save, ShieldCheck } from "lucide-react";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { emailField, FormError, newPasswordField, PASSWORD_HINT } from "@/components/auth/account/shared";
import { PasswordInput } from "@/components/auth/password-input";
import { PasswordStrength } from "@/components/auth/password-strength";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/form-controls";
import type { ActiveSession, SignInEvent } from "@/server/security/overview";
import { SessionsPanel, SignInHistoryPanel } from "./security-panels";

export function AccountSettings({
  name,
  email,
  twoFactorEnabled,
  staff,
  sessions,
  signIns,
}: {
  name: string;
  email: string;
  twoFactorEnabled: boolean;
  staff: boolean;
  sessions: ActiveSession[];
  signIns: SignInEvent[];
}) {
  return (
    <div>
      <PageHeader eyebrow="Account" title="Account & security" description="Your name, password, two-step login and where you are signed in." />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <ProfilePanel name={name} email={email} staff={staff} />
        {!staff && <ChangeEmailPanel email={email} />}
        <PasswordPanel />
        <TwoFactorPanel enabled={twoFactorEnabled} staff={staff} />
        <SessionsPanel sessions={sessions} />
        <SignInHistoryPanel events={signIns} />
      </div>
    </div>
  );
}

function TwoFactorPanel({ enabled, staff }: { enabled: boolean; staff: boolean }) {
  return (
    <Panel title="Two-step login" description="A code from an app on your phone, after your password.">
      {enabled ? (
        <p className="flex items-start gap-2 text-sm">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-green-600" aria-hidden />
          <span>
            <strong>On.</strong> {staff ? "Required for staff accounts." : "Your account is well protected."} Lost your phone? Use a backup code, or{" "}
            {staff ? "ask an admin to reset it." : "call us to reset it."}
          </span>
        </p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Off. Turn it on so nobody can sign in with your password alone.</p>
          <Button asChild variant="soft">
            <Link href="/two-factor/setup?next=/dashboard/settings">
              <ShieldCheck aria-hidden /> Turn on two-step login
            </Link>
          </Button>
        </div>
      )}
    </Panel>
  );
}

const profileSchema = z.object({ name: z.string().trim().min(2, "Please enter your full name").max(120, "Please use a shorter name") });

function ProfilePanel({ name, email, staff }: { name: string; email: string; staff: boolean }) {
  const router = useRouter();
  const [formError, setFormError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
    reset,
  } = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema), defaultValues: { name } });

  async function onSubmit(values: z.infer<typeof profileSchema>) {
    setFormError("");
    const { error } = await authClient.updateUser({ name: values.name });
    if (error) {
      setFormError(authErrorMessage(error));
      return;
    }
    reset(values);
    toast.success("Name saved");
    router.refresh();
  }

  return (
    <Panel title="Profile">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="acc-name">Full name</Label>
          <Input id="acc-name" autoComplete="name" aria-invalid={!!errors.name} aria-describedby={errors.name ? "acc-name-error" : undefined} {...register("name")} />
          <FieldError id="acc-name-error" message={errors.name?.message} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="acc-email">Email</Label>
          <Input id="acc-email" value={email} readOnly aria-describedby="acc-email-note" className="bg-muted" />
          <p id="acc-email-note" className="text-xs text-muted-foreground">
            {staff ? "Staff emails are changed by an admin." : "To change it, use “Change email” on this page."}
          </p>
        </div>
        <FormError message={formError} />
        <Button type="submit" disabled={isSubmitting || !isDirty}>
          {isSubmitting ? <LoaderCircle className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          Save
        </Button>
      </form>
    </Panel>
  );
}

const changeEmailSchema = z.object({ newEmail: emailField });

/** Patients: two links, first to the current address, then to the new one. */
function ChangeEmailPanel({ email }: { email: string }) {
  const [sentFor, setSentFor] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof changeEmailSchema>>({ resolver: zodResolver(changeEmailSchema), defaultValues: { newEmail: "" } });

  async function onSubmit({ newEmail }: z.infer<typeof changeEmailSchema>) {
    setFormError("");
    if (newEmail === email.toLowerCase()) {
      setError("newEmail", { message: "This is already your email." });
      return;
    }
    const { error } = await authClient.changeEmail({ newEmail, callbackURL: "/email-change?step=check-new" });
    if (error) {
      setFormError(authErrorMessage(error));
      return;
    }
    reset();
    setSentFor(newEmail);
  }

  return (
    <Panel title="Change email" description="For your safety, both the current and the new address must confirm.">
      {sentFor ? (
        <div className="space-y-4" role="status">
          <p className="text-sm">
            <strong>Check your current inbox ({email}).</strong> Open the link there to confirm. Then we send a second link to {sentFor}.
          </p>
          <Button variant="outline" size="sm" onClick={() => setSentFor(null)}>
            Change to another address
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="acc-new-email">New email</Label>
            <Input
              id="acc-new-email"
              type="email"
              autoComplete="email"
              aria-invalid={!!errors.newEmail}
              aria-describedby={errors.newEmail ? "acc-new-email-error" : undefined}
              {...register("newEmail")}
            />
            <FieldError id="acc-new-email-error" message={errors.newEmail?.message} />
          </div>
          <FormError message={formError} />
          <Button type="submit" variant="soft" disabled={isSubmitting}>
            {isSubmitting ? <LoaderCircle className="animate-spin" aria-hidden /> : <Mail aria-hidden />}
            Send confirmation link
          </Button>
        </form>
      )}
    </Panel>
  );
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Please enter your current password"),
    password: newPasswordField,
    confirm: z.string().min(1, "Please type your new password again"),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" })
  .refine((v) => v.password !== v.current, { path: ["password"], message: "The new password must be different from the current one" });

type PasswordValues = z.infer<typeof passwordSchema>;

function PasswordPanel() {
  const [formError, setFormError] = useState("");
  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { current: "", password: "", confirm: "" } });

  async function onSubmit(values: PasswordValues) {
    setFormError("");
    const { error } = await authClient.changePassword({
      currentPassword: values.current,
      newPassword: values.password,
      // Anyone else signed in to this account is signed out.
      revokeOtherSessions: true,
    });
    if (error) {
      if (error.code === "INVALID_PASSWORD") setError("current", { message: authErrorMessage(error) });
      else if (error.code === "PASSWORD_COMPROMISED" || error.code === "PASSWORD_TOO_SHORT") setError("password", { message: authErrorMessage(error) });
      else setFormError(authErrorMessage(error));
      return;
    }
    reset();
    toast.success("Password changed", { description: "You were signed out on your other devices." });
  }

  return (
    <Panel title="Password" description="Changing it signs you out everywhere else.">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="acc-current">Current password</Label>
          <PasswordInput id="acc-current" autoComplete="current-password" aria-invalid={!!errors.current} aria-describedby={errors.current ? "acc-current-error" : undefined} {...register("current")} />
          <FieldError id="acc-current-error" message={errors.current?.message} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="acc-password">New password</Label>
          <PasswordInput id="acc-password" autoComplete="new-password" aria-invalid={!!errors.password} aria-describedby={errors.password ? "acc-password-error" : undefined} {...register("password")} />
          <PasswordStrength value={watch("password") ?? ""} hint={PASSWORD_HINT} />
          <FieldError id="acc-password-error" message={errors.password?.message} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="acc-confirm">Confirm new password</Label>
          <PasswordInput id="acc-confirm" autoComplete="new-password" aria-invalid={!!errors.confirm} aria-describedby={errors.confirm ? "acc-confirm-error" : undefined} {...register("confirm")} />
          <FieldError id="acc-confirm-error" message={errors.confirm?.message} />
        </div>
        <FormError message={formError} />
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <LoaderCircle className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
          Change password
        </Button>
      </form>
    </Panel>
  );
}
