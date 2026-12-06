"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { LoaderCircle, UserPlus } from "lucide-react";
import { PRIVACY_NOTICE_VERSION } from "@/config/legal";
import { site } from "@/config/site";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/form-controls";
import { PasswordInput } from "../password-input";
import { PasswordStrength } from "../password-strength";
import { CheckEmail, emailField, FormError, newPasswordField, PASSWORD_HINT } from "./shared";

const schema = z
  .object({
    name: z.string().trim().min(2, "Please enter your full name").max(120, "Please use a shorter name"),
    email: emailField,
    password: newPasswordField,
    confirm: z.string().min(1, "Please type your password again"),
    privacy: z.boolean().refine((v) => v, "Please read and accept the privacy notice"),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

type FormValues = z.infer<typeof schema>;

/** Real sign-up. The account works after the person confirms their email. */
export function SignUpForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "", confirm: "", privacy: false },
  });

  async function onSubmit(values: FormValues) {
    setFormError("");
    const { error } = await authClient.signUp.email({
      name: values.name,
      email: values.email,
      password: values.password,
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      // Where the link in the email lands after it confirms the address.
      callbackURL: "/email-confirmed",
    });
    if (error) {
      if (error.code === "PASSWORD_COMPROMISED" || error.code === "PASSWORD_TOO_SHORT") {
        setError("password", { message: authErrorMessage(error) });
      } else {
        setFormError(authErrorMessage(error));
      }
      return;
    }
    // Same screen for a new and a known email, so the form does not reveal who has an account.
    setSentTo(values.email);
  }

  if (sentTo) {
    return (
      <CheckEmail email={sentTo}>Open the link in it to confirm your email and finish creating your account.</CheckEmail>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-5">
      <div className="space-y-2">
        <Label htmlFor="su-name">Full name</Label>
        <Input id="su-name" autoComplete="name" aria-invalid={!!errors.name} aria-describedby={errors.name ? "su-name-error" : undefined} {...register("name")} />
        <FieldError id="su-name-error" message={errors.name?.message} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="su-email">Email</Label>
        <Input id="su-email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={!!errors.email} aria-describedby={errors.email ? "su-email-error" : undefined} {...register("email")} />
        <FieldError id="su-email-error" message={errors.email?.message} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="su-password">Password</Label>
        <PasswordInput id="su-password" autoComplete="new-password" aria-invalid={!!errors.password} aria-describedby={errors.password ? "su-password-error" : undefined} {...register("password")} />
        <PasswordStrength value={watch("password") ?? ""} hint={PASSWORD_HINT} />
        <FieldError id="su-password-error" message={errors.password?.message} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="su-confirm">Confirm password</Label>
        <PasswordInput id="su-confirm" autoComplete="new-password" aria-invalid={!!errors.confirm} aria-describedby={errors.confirm ? "su-confirm-error" : undefined} {...register("confirm")} />
        <FieldError id="su-confirm-error" message={errors.confirm?.message} />
      </div>
      <div className="space-y-2">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" aria-invalid={!!errors.privacy} {...register("privacy")} />
          <span className="text-muted-foreground">
            I have read the{" "}
            <Link href="/privacy" target="_blank" className="font-semibold text-primary hover:underline">
              privacy notice
            </Link>{" "}
            and agree that {site.name} uses my data as it describes.
          </span>
        </label>
        <FieldError message={errors.privacy?.message} />
      </div>
      <FormError message={formError} />
      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? <LoaderCircle className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
        {isSubmitting ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
