import type { Metadata } from "next";
import { AccountSettings } from "@/components/account/account-settings";
import { SettingsScreen } from "@/components/dashboard/settings/settings-screen";
import { DEMO_MODE } from "@/config/demo";
import { isStaff } from "@/config/roles";
import { requireSession } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function Page() {
  if (DEMO_MODE) return <SettingsScreen />;
  const { user } = await requireSession("/dashboard/settings");
  return <AccountSettings name={user.name} email={user.email} twoFactorEnabled={!!user.twoFactorEnabled} staff={isStaff(user.roles)} />;
}
