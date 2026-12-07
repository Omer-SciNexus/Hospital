"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, type UseFormRegister } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { LoaderCircle, Save } from "lucide-react";
import { PROFILE_LANGUAGES } from "@/config/profile";
import { contactDetailsSchema, type ContactDetailsInput, type ContactDetailsValues } from "@/lib/contact-details";
import { saveContactDetails } from "@/server/privacy/actions";
import { FormError } from "@/components/auth/account/shared";
import { PageHeader, Panel } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, NativeSelect } from "@/components/ui/form-controls";

type Errors = Partial<Record<keyof ContactDetailsValues, { message?: string }>>;

function Field({
  id,
  name,
  label,
  register,
  errors,
  ...props
}: {
  id: string;
  name: keyof ContactDetailsValues;
  label: string;
  register: UseFormRegister<ContactDetailsInput>;
  errors: Errors;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const message = errors[name]?.message;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={!!message} aria-describedby={message ? `${id}-error` : undefined} {...props} {...register(name)} />
      <FieldError id={`${id}-error`} message={message} />
    </div>
  );
}

/** Patients: phone, address, language and emergency contact. */
export function ContactDetailsForm({ initial, linked }: { initial: ContactDetailsValues; linked: boolean }) {
  const router = useRouter();
  const [formError, setFormError] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ContactDetailsInput, unknown, ContactDetailsValues>({ resolver: zodResolver(contactDetailsSchema), defaultValues: initial });

  async function onSubmit(values: ContactDetailsValues) {
    setFormError("");
    const result = await saveContactDetails(values);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    reset(values);
    toast.success("Profile saved");
    router.refresh();
  }

  const f = { register, errors: errors as Errors };
  return (
    <div>
      <PageHeader
        eyebrow="Patient portal"
        title="My profile"
        description={
          linked
            ? "How we can reach you. Reception and the doctors and nurses caring for you can see these details."
            : "How we can reach you. Once your account is linked to your hospital record, reception and your care team can see these details."
        }
      />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <Panel title="Phone and language">
          <div className="space-y-5">
            <Field id="cd-phone" name="phone" label="Mobile or phone" type="tel" autoComplete="tel" placeholder="+49 30 1234567" {...f} />
            <div className="space-y-2">
              <Label htmlFor="cd-language">Preferred language</Label>
              <NativeSelect id="cd-language" {...register("language")}>
                <option value="">Not set</option>
                {Object.entries(PROFILE_LANGUAGES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </NativeSelect>
              <p className="text-xs text-muted-foreground">For letters and calls. We will arrange an interpreter if we can.</p>
              <FieldError message={errors.language?.message} />
            </div>
          </div>
        </Panel>
        <Panel title="Home address">
          <div className="space-y-5">
            <Field id="cd-address1" name="addressLine1" label="Street and number" autoComplete="address-line1" {...f} />
            <Field id="cd-address2" name="addressLine2" label="Apartment, floor (optional)" autoComplete="address-line2" {...f} />
            <div className="grid gap-5 sm:grid-cols-[140px_1fr]">
              <Field id="cd-postal" name="postalCode" label="Postal code" autoComplete="postal-code" {...f} />
              <Field id="cd-city" name="city" label="City" autoComplete="address-level2" {...f} />
            </div>
            <Field id="cd-country" name="country" label="Country" autoComplete="country-name" {...f} />
          </div>
        </Panel>
        <Panel title="Emergency contact" description="Someone we can call if you cannot speak for yourself.">
          <div className="space-y-5">
            <Field id="cd-em-name" name="emergencyName" label="Name" autoComplete="off" {...f} />
            <Field id="cd-em-relation" name="emergencyRelation" label="Relationship (optional)" placeholder="For example: sister, partner" autoComplete="off" {...f} />
            <Field id="cd-em-phone" name="emergencyPhone" label="Phone" type="tel" autoComplete="off" {...f} />
            <p className="text-xs text-muted-foreground">Please tell them that you added them here.</p>
          </div>
        </Panel>
        <div className="space-y-3 lg:col-span-2">
          <FormError message={formError} />
          <Button type="submit" disabled={isSubmitting || !isDirty}>
            {isSubmitting ? <LoaderCircle className="animate-spin" aria-hidden /> : <Save aria-hidden />}
            Save profile
          </Button>
        </div>
      </form>
    </div>
  );
}
