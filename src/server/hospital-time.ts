import "server-only";
import { HOSPITAL_TIME_ZONE } from "@/config/booking";
import { formatDay, formatTime } from "@/lib/booking/time";

/** "Wednesday 9 December 2026 at 09:30", in hospital time. Made on the server, so every reader sees the same. */
export function hospitalTime(date: Date) {
  return `${formatDay(date, HOSPITAL_TIME_ZONE)} at ${formatTime(date, HOSPITAL_TIME_ZONE)}`;
}
