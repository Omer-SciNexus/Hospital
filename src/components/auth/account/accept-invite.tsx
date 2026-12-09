"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CircleCheck, LoaderCircle, LogIn, UserPlus } from "lucide-react";
import { acceptInvite } from "@/server/staff/actions";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/form-controls";
import { PasswordInput } from "../password-input";
import { PasswordStrength } from "../password-strength";
import { FormError, newPasswordField, PASSWORD_HINT } from "./shared";

const schema = z
  .object({
    name: z.string().trim().min(2, "Please enter your full name").max(120, "Please use a shorter name"),
    password: newPasswordField,
    confirm: z.string().min(1, "Please type your password again"),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

type FormValues = z.infer<typeof schema>;

const messages: Record<string, string> = {
  INVALID_INVITE: "This invite no longer works. Please ask an admin for a new one.",
  SIGN_IN_FIRST: "This email already has an account. Please sign in first.",
  WRONG_ACCOUNT: "You are signed in with a different account. Sign out, then open the link again.",
  PASSWORD_COMPROMISED: "This password has appeared in a data leak. Please choose a different one.",
  PASSWORD_CHECK_UNAVAILABLE: "We could not check your password just now. Please try again in a minute.",
  PASSWORD_INVALID: "Please check your name and password.",
  FAILED: "Something went wrong on our side. Please try again in a moment.",
};

/** Accepts a staff invite: a new account with a password, or staff roles added to the signed-in account. */
export function AcceptInvite({ token, existingAccount }: { token: string; existingAccount: boolean }) {
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);
  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { name: "", password: "", confirm: "" } });

  async function run(values?: FormValues) {
    setFormError("");
    const result = await acceptInvite({ token, name: values?.name, password: values?.password });
    if (result.ok) return setDone(true);
    if (result.error === "PASSWORD_COMPROMISED") setError("password", { message: messages.PASSWORD_COMPROMISED });
    else setFormError(messages[result.error] ?? messages.FAILED);
  }

  if (done) {
    return (
      <div className="mt-8 rounded-3xl border border-border bg-surface p-6 text-center shadow-soft sm:p-8" role="status">
        <CircleCheck className="mx-auto size-12 text-green-600" aria-hidden />
        <h2 className="mt-4 text-2xl font-extrabold">{existingAccount ? "Staff roles added" : "Account created"}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Sign in now. You will then set up two-step login with an authenticator app on your phone.
        </p>
        <Button asChild size="lg" className="mt-6 w-full">
          <Link href="/sign-in">
            <LogIn aria-hidden /> Sign in
          </Link>
        </Button>
      </div>
    );
  }

  if (existingAccount) {
    return (
      <div className="mt-8 space-y-4">
        <p className="text-sm text-muted-foreground">The staff roles will be added to the account you are signed in with. You will be signed out, then sign in again.</p>
        <FormError message={formError} />
        <Button
          size="lg"
          className="w-full"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            await run();
            setPending(false);
          }}
        >
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
          Add staff roles to my account
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(run)} noValidate className="mt-8 space-y-5">
      <div className="space-y-2">
        <Label htmlFor="inv-name">Full name</Label>
        <Input id="inv-name" autoComplete="name" aria-invalid={!!errors.name} aria-describedby={errors.name ? "inv-name-error" : undefined} {...register("name")} />
        <FieldError id="inv-name-error" message={errors.name?.message} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="inv-password">Password</Label>
        <PasswordInput id="inv-password" autoComplete="new-password" aria-invalid={!!errors.password} aria-describedby={errors.password ? "inv-password-error" : undefined} {...register("password")} />
        <PasswordStrength value={watch("password") ?? ""} hint={PASSWORD_HINT} />
        <FieldError id="inv-password-error" message={errors.password?.message} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="inv-confirm">Confirm password</Label>
        <PasswordInput id="inv-confirm" autoComplete="new-password" aria-invalid={!!errors.confirm} aria-describedby={errors.confirm ? "inv-confirm-error" : undefined} {...register("confirm")} />
        <FieldError id="inv-confirm-error" message={errors.confirm?.message} />
      </div>
      <FormError message={formError} />
      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? <LoaderCircle className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
        Create my staff account
      </Button>
    </form>
  );
}
