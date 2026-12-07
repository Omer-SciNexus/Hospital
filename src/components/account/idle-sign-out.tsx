"use client";

import { useEffect, useRef, useState } from "react";
import { STAFF_IDLE_MINUTES } from "@/config/roles";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

const KEY = "aurelia-last-activity";
const IDLE_MS = STAFF_IDLE_MINUTES * 60_000;
const WARN_MS = 60_000;

function readLast() {
  try {
    return Number(localStorage.getItem(KEY)) || Date.now();
  } catch {
    return Date.now();
  }
}

function writeLast(now: number) {
  try {
    localStorage.setItem(KEY, String(now));
  } catch {}
}

/**
 * Staff only: signs out after STAFF_IDLE_MINUTES without any use, in any tab.
 * Ward computers are shared, so an open session must not wait for the next person.
 */
export function IdleSignOut() {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const signingOut = useRef(false);

  useEffect(() => {
    let lastWrite = 0;
    const touch = () => {
      const now = Date.now();
      // Writing on every mouse move is wasteful; every 5 s is enough.
      if (now - lastWrite > 5_000) {
        lastWrite = now;
        writeLast(now);
      }
    };
    touch();

    const events = ["pointerdown", "keydown", "wheel", "touchstart", "pointermove"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));

    const timer = window.setInterval(async () => {
      const idle = Date.now() - readLast();
      if (idle >= IDLE_MS && !signingOut.current) {
        signingOut.current = true;
        await authClient.signOut().catch(() => {});
        window.location.replace("/sign-in?reason=idle");
        return;
      }
      setSecondsLeft(idle >= IDLE_MS - WARN_MS ? Math.max(0, Math.ceil((IDLE_MS - idle) / 1000)) : null);
    }, 1_000);

    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(timer);
    };
  }, []);

  if (secondsLeft === null) return null;
  return (
    <div role="alertdialog" aria-live="assertive" aria-label="Signing out soon" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-2xl border border-border bg-surface p-5 shadow-lift">
      <p className="font-bold">Still there?</p>
      <p className="mt-1 text-sm text-muted-foreground">
        For safety on shared computers, we sign you out in {secondsLeft} seconds.
      </p>
      <Button className="mt-4" onClick={() => writeLast(Date.now())}>
        Stay signed in
      </Button>
    </div>
  );
}
