import type { Metadata } from "next";
import { AccountSettings } from "@/components/account/account-settings";
import { SettingsScreen } from "@/components/dashboard/settings/settings-screen";
import { DEMO_MODE } from "@/config/demo";
import { isStaff } from "@/config/roles";
import { listActiveSessions, listSignInHistory } from "@/server/security/overview";
import { requireSession } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function Page() {
  if (DEMO_MODE) return <SettingsScreen />;
  const { user, session } = await requireSession("/dashboard/settings");
  const [sessions, signIns] = await Promise.all([listActiveSessions(user.id, session.id), listSignInHistory(user.id)]);
  return (
    <AccountSettings
      name={user.name}
      email={user.email}
      twoFactorEnabled={!!user.twoFactorEnabled}
      staff={isStaff(user.roles)}
      sessions={sessions}
      signIns={signIns}
    />
  );
}
