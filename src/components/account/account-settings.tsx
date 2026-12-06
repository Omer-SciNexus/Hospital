"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { KeyRound, LoaderCircle, Save } from "lucide-react";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { FormError, newPasswordField, PASSWORD_HINT } from "@/components/auth/account/shared";
import { PasswordInput } from "@/components/auth/password-input";
import { PasswordStrength } from "@/components/auth/password-strength";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/form-controls";

export function AccountSettings({ name, email }: { name: string; email: string }) {
  return (
    <div>
      <PageHeader eyebrow="Account" title="Account & security" description="Your name and password. Changes are saved to your account." />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <ProfilePanel name={name} email={email} />
        <PasswordPanel />
      </div>
    </div>
  );
}

const profileSchema = z.object({ name: z.string().trim().min(2, "Please enter your full name").max(120, "Please use a shorter name") });

function ProfilePanel({ name, email }: { name: string; email: string }) {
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
            To change your email, please contact us. Changing it online comes later.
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
