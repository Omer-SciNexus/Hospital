"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Siren } from "lucide-react";
import { accountNavFor } from "@/config/account";
import { isStaff, roleLabels, type AccountRole } from "@/config/roles";
import { site } from "@/config/site";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Icon } from "@/components/ui/icon";
import { IdleSignOut } from "./idle-sign-out";
import { SignOutButton } from "./sign-out-button";

/** Frame for the real-mode dashboard. Gets the person from the server; never from browser storage. */
export function AccountShell({ name, roles, children }: { name: string; roles: string[]; children: React.ReactNode }) {
  const pathname = usePathname();
  const roleText = roles.map((r) => roleLabels[r as AccountRole] ?? r).join(" · ");
  const nav = accountNavFor(roles);

  return (
    <div className="min-h-dvh bg-background lg:grid lg:grid-cols-[272px_1fr]">
      <aside className="border-b border-border bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex h-16 items-center border-b border-border px-5">
          <Logo />
        </div>
        <nav aria-label="Dashboard" className="overflow-x-auto p-3 lg:flex-1 lg:overflow-y-auto">
          <ul className="flex gap-1 lg:block lg:space-y-0.5">
            {nav.map((item) => {
              const active = item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                      active ? "bg-brand-50 text-brand-800 dark:bg-brand-950 dark:text-brand-200" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon name={item.icon} className="size-[18px]" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="m-3 hidden rounded-2xl bg-red-50 p-4 text-sm lg:block dark:bg-red-950/50">
          <p className="flex items-center gap-2 font-bold text-red-700 dark:text-red-200">
            <Siren className="size-4" aria-hidden /> Emergency
          </p>
          <p className="mt-1 text-red-700/80 dark:text-red-200/80">Call {site.emergencyPhone}. This portal is not watched for emergencies.</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="flex h-16 items-center gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur-xl sm:px-6">
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{roleText}</p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <SignOutButton />
          </div>
        </header>
        <main id="main" className="flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
        {isStaff(roles) && <IdleSignOut />}
      </div>
    </div>
  );
}
