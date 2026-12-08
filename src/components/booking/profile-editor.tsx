"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ExternalLink, ImageUp, LoaderCircle, Save, Trash2 } from "lucide-react";
import { DOCTOR_LANGUAGES, PHOTO_MAX_BYTES } from "@/config/booking";
import { departmentsBySlug } from "@/config/departments";
import { z } from "zod";
import { doctorProfileSchema } from "@/lib/booking/schemas";
import { removeDoctorPhoto, saveDoctorProfile, setProfilePublished, uploadDoctorPhoto } from "@/server/booking/doctor-actions";
import { FormError } from "@/components/auth/account/shared";
import { Panel } from "@/components/dashboard/page-header";
import { useAction } from "@/components/patients/use-action";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, Textarea } from "@/components/ui/form-controls";
import { Switch } from "@/components/ui/switch";
import { initials } from "@/lib/utils";

export interface ProfileData {
  displayName: string;
  title: string;
  bio: string;
  languages: string[];
  education: string[];
  slug: string;
  published: boolean;
  photo?: string;
  departments: string[];
}

/** As the server schema, with qualifications typed as lines in one box. */
const formSchema = doctorProfileSchema.omit({ education: true }).extend({ education: z.string().max(1500, "Please keep the qualifications shorter") });
type FormInput = z.input<typeof formSchema>;
type FormValues = z.output<typeof formSchema>;

/** Name, job title, about, languages and qualifications shown on the public page. */
export function ProfileForm({ doctorId, profile }: { doctorId: string; profile: ProfileData }) {
  const router = useRouter();
  const [formError, setFormError] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { displayName: profile.displayName, title: profile.title, bio: profile.bio, languages: profile.languages as FormInput["languages"], education: profile.education.join("\n") },
  });

  async function onSubmit(values: FormValues) {
    setFormError("");
    const education = values.education.split("\n").map((l) => l.trim()).filter(Boolean);
    const result = await saveDoctorProfile(doctorId, { ...values, education });
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    reset(values);
    toast.success("Profile saved");
    router.refresh();
  }

  return (
    <Panel title="Public profile" description="Patients see this on the website.">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="pr-name">Name patients see</Label>
            <Input id="pr-name" aria-invalid={!!errors.displayName} aria-describedby="pr-name-error" {...register("displayName")} />
            <FieldError id="pr-name-error" message={errors.displayName?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pr-title">Job title</Label>
            <Input id="pr-title" placeholder="Consultant cardiologist" aria-invalid={!!errors.title} aria-describedby="pr-title-error" {...register("title")} />
            <FieldError id="pr-title-error" message={errors.title?.message} />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="pr-bio">About you</Label>
          <Textarea id="pr-bio" rows={5} maxLength={1200} placeholder="What you treat, how you work with patients." aria-describedby="pr-bio-error" {...register("bio")} />
          <FieldError id="pr-bio-error" message={errors.bio?.message} />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Languages you speak with patients</legend>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 pt-1 sm:grid-cols-3 lg:grid-cols-4">
            {DOCTOR_LANGUAGES.map((lang) => (
              <label key={lang} className="flex items-center gap-2 text-sm">
                <input type="checkbox" value={lang} className="size-4 accent-[var(--color-primary)]" {...register("languages")} />
                {lang}
              </label>
            ))}
          </div>
          <FieldError message={errors.languages?.message} />
        </fieldset>
        <div className="space-y-2">
          <Label htmlFor="pr-education">Qualifications (one per line)</Label>
          <Textarea id="pr-education" rows={4} placeholder={"MD, Charité Berlin\nSpecialist in internal medicine"} {...register("education")} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Departments</p>
          <p className="text-sm text-muted-foreground">
            {profile.departments.length ? profile.departments.map((d) => departmentsBySlug[d]?.name ?? d).join(", ") : "None yet"} · set by an admin
          </p>
        </div>
        <FormError message={formError} />
        <Button type="submit" disabled={isSubmitting || !isDirty}>
          {isSubmitting ? <LoaderCircle className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          Save profile
        </Button>
      </form>
    </Panel>
  );
}

/** Makes the photo smaller in the browser, so the upload is quick and fits the server limit. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.88, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size < 850 * 1024) return blob;
  }
  throw new Error("too large");
}

export function PhotoPanel({ doctorId, profile }: { doctorId: string; profile: ProfileData }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { pending, error, setError, run } = useAction();

  async function upload(file: File) {
    setError("");
    if (file.size > PHOTO_MAX_BYTES) {
      setError("This photo is too large. Please choose one under 5 MB.");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set("photo", new File([await shrink(file)], "photo.jpg", { type: "image/jpeg" }));
      run(() => uploadDoctorPhoto(doctorId, form), "Photo saved", () => router.refresh());
    } catch {
      setError("We could not read this photo. Please use a JPEG, PNG or WebP photo.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const working = busy || pending;
  return (
    <Panel title="Photo" description="A friendly, recent photo of your face. We store it without location or camera data.">
      <div className="flex flex-wrap items-center gap-5">
        <div className="relative grid aspect-[4/5] w-32 place-items-center overflow-hidden rounded-2xl bg-muted">
          {profile.photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- private preview, served by our own API
            <img src={profile.photo} alt="Your profile photo" className="size-full object-cover" />
          ) : (
            <span className="font-display text-3xl font-extrabold text-muted-foreground">{initials(profile.displayName)}</span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input
            ref={input}
            id="pr-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
          <Button type="button" variant="soft" disabled={working} onClick={() => input.current?.click()}>
            {working ? <LoaderCircle className="animate-spin" aria-hidden /> : <ImageUp aria-hidden />}
            {profile.photo ? "Change photo" : "Upload photo"}
          </Button>
          {profile.photo && (
            <Button type="button" variant="ghost" disabled={working} onClick={() => run(() => removeDoctorPhoto(doctorId), "Photo removed", () => router.refresh())}>
              <Trash2 aria-hidden /> Remove photo
            </Button>
          )}
        </div>
      </div>
      <div className="mt-3">
        <FormError message={error} />
      </div>
    </Panel>
  );
}

export function PublishPanel({ doctorId, profile }: { doctorId: string; profile: ProfileData }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  return (
    <Panel title="On the website" description="While the profile is shown, patients can find you and book your free times.">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="pr-published" className="text-sm font-semibold">
          {profile.published ? "Shown on the website" : "Hidden from the website"}
        </label>
        <Switch
          id="pr-published"
          checked={profile.published}
          disabled={pending}
          onCheckedChange={(checked) => run(() => setProfilePublished(doctorId, checked), checked ? "Profile shown on the website" : "Profile hidden", () => router.refresh())}
        />
      </div>
      {profile.published && (
        <Link href={`/doctors/${profile.slug}`} target="_blank" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          See the public page <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      )}
      <div className="mt-3">
        <FormError message={error} />
      </div>
    </Panel>
  );
}
