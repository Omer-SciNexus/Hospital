"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { LoaderCircle, LogIn } from "lucide-react";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { safeNext } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/form-controls";
import { PasswordInput } from "../password-input";
import { emailField, FormError } from "./shared";

const schema = z.object({
  email: emailField,
  password: z.string().min(1, "Please enter your password"),
  remember: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

/** Real sign-in with email and password. */
export function SignInForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [formError, setFormError] = useState("");
  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "", remember: false } });

  async function onSubmit(values: FormValues) {
    setFormError("");
    const { error } = await authClient.signIn.email({
      email: values.email,
      password: values.password,
      // Off: the session ends when the browser closes. Safer on shared computers.
      rememberMe: values.remember,
      callbackURL: "/email-confirmed",
    });
    if (error) {
      setFormError(authErrorMessage(error));
      resetField("password");
      return;
    }
    router.replace(safeNext(next));
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="signin-email">Email</Label>
        <Input
          id="signin-email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? "signin-email-error" : undefined}
          {...register("email")}
        />
        <FieldError id="signin-email-error" message={errors.email?.message} />
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="signin-password">Password</Label>
          <Link href="/forgot-password" className="text-sm font-semibold text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
        <PasswordInput
          id="signin-password"
          autoComplete="current-password"
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? "signin-password-error" : undefined}
          {...register("password")}
        />
        <FieldError id="signin-password-error" message={errors.password?.message} />
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" className="size-4 accent-[var(--primary)]" {...register("remember")} />
        <span>Keep me signed in on this device for 7 days</span>
      </label>
      <FormError message={formError} />
      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? <LoaderCircle className="animate-spin" aria-hidden /> : <LogIn aria-hidden />}
        {isSubmitting ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link href="/sign-up" className="font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
