"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CircleCheck, KeyRound, LoaderCircle, LogIn } from "lucide-react";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { FieldError, Label } from "@/components/ui/form-controls";
import { PasswordInput } from "../password-input";
import { PasswordStrength } from "../password-strength";
import { FormError, newPasswordField, PASSWORD_HINT } from "./shared";

const schema = z
  .object({ password: newPasswordField, confirm: z.string().min(1, "Please type your password again") })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

type FormValues = z.infer<typeof schema>;

/**
 * Sets a new password from the emailed link. The link lands here as
 * /reset-password?token=… or, when it is no good, /reset-password?error=INVALID_TOKEN.
 */
export function ResetPasswordForm() {
  const params = useSearchParams();
  const token = params.get("token");
  const linkBroken = !token || params.has("error");
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState("");
  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { password: "", confirm: "" } });

  async function onSubmit(values: FormValues) {
    if (!token) return;
    setFormError("");
    const { error } = await authClient.resetPassword({ newPassword: values.password, token });
    if (error) {
      if (error.code === "PASSWORD_COMPROMISED" || error.code === "PASSWORD_TOO_SHORT") setError("password", { message: authErrorMessage(error) });
      else setFormError(authErrorMessage(error));
      return;
    }
    setDone(true);
  }

  if (linkBroken) {
    return (
      <div className="mt-8 space-y-5">
        <FormError message="This link has expired or was already used. Please ask for a new one." />
        <Button asChild size="lg" className="w-full">
          <Link href="/forgot-password">
            <KeyRound aria-hidden /> Get a new link
          </Link>
        </Button>
      </div>
    );
  }

  if (done) {
    return (
      <div className="mt-8 rounded-3xl border border-border bg-surface p-6 text-center shadow-soft sm:p-8" role="status">
        <CircleCheck className="mx-auto size-12 text-green-600" aria-hidden />
        <h2 className="mt-4 text-2xl font-extrabold">Password changed</h2>
        <p className="mt-2 text-sm text-muted-foreground">For your safety we signed you out on all devices. Sign in with your new password.</p>
        <Button asChild size="lg" className="mt-6 w-full">
          <Link href="/sign-in">
            <LogIn aria-hidden /> Sign in
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-5">
      <div className="space-y-2">
        <Label htmlFor="rp-password">New password</Label>
        <PasswordInput id="rp-password" autoComplete="new-password" aria-invalid={!!errors.password} aria-describedby={errors.password ? "rp-password-error" : undefined} {...register("password")} />
        <PasswordStrength value={watch("password") ?? ""} hint={PASSWORD_HINT} />
        <FieldError id="rp-password-error" message={errors.password?.message} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="rp-confirm">Confirm new password</Label>
        <PasswordInput id="rp-confirm" autoComplete="new-password" aria-invalid={!!errors.confirm} aria-describedby={errors.confirm ? "rp-confirm-error" : undefined} {...register("confirm")} />
        <FieldError id="rp-confirm-error" message={errors.confirm?.message} />
      </div>
      <FormError message={formError} />
      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? <LoaderCircle className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
        {isSubmitting ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
