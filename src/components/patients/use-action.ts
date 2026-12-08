"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

type Result = { ok: true; warning?: string } | { ok: false; error: string };

/** Runs a server action: shows a toast on success (plus any warning), keeps the error message otherwise. */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const run = (action: () => Promise<Result>, success: string, after?: () => void) =>
    start(async () => {
      setError("");
      const result = await action();
      if (result.ok) {
        toast.success(success);
        if (result.warning) toast.warning(result.warning, { duration: 12_000 });
        after?.();
      } else setError(result.error);
    });
  return { pending, error, setError, run };
}
