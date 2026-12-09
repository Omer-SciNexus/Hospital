import { FlaskConical } from "lucide-react";
import { TEST_VERSION } from "@/config/demo";

/** A thin bar at the top of every page while the app runs as a test version. */
export function TestVersionBanner() {
  if (!TEST_VERSION) return null;
  return (
    <div role="note" className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-center text-xs font-semibold text-amber-950 dark:bg-amber-900 dark:text-amber-50">
      <FlaskConical className="size-3.5 shrink-0" aria-hidden />
      Test version: please don&apos;t enter real health information.
    </div>
  );
}
