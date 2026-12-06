import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { DEMO_MODE } from "@/config/demo";
import { site } from "@/config/site";
import { AuthAside } from "./auth-aside";

/**
 * Real mode, before real accounts exist: the demo sign-in would let anyone in,
 * so these pages show this note instead.
 */
function SignInClosed() {
  return (
    <div>
      <h1 className="text-3xl font-extrabold sm:text-4xl">Online accounts open soon</h1>
      <p className="mt-3 text-muted-foreground">
        We are getting the patient portal ready. Until then, please call us to book a visit or ask about your results.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild>
          <a href={`tel:${site.phone.replace(/[^+\d]/g, "")}`}>Call {site.phone}</a>
        </Button>
        <Button asChild variant="soft">
          <Link href="/doctors">Find a doctor</Link>
        </Button>
      </div>
    </div>
  );
}

/** Demo sign-in pages have nothing worth indexing. */
export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,46%)]">
      <div className="flex flex-col px-4 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Logo />
          <Link href="/" className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden /> Back to site
          </Link>
        </div>
        <main id="main" className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center py-10">
          {DEMO_MODE ? children : <SignInClosed />}
        </main>
      </div>
      <AuthAside />
    </div>
  );
}
