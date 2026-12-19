import { AdminNav } from "@/components/AdminNav";
import { requireStaff } from "@/lib/adminPage";
import { getDb } from "@/lib/db";
import { purgeOldNotifications } from "@/lib/purge";
import { OneSignalInit } from "@/components/OneSignalInit";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Administration", template: "%s | Administration" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  // Le nettoyage se fait en arrière-plan pour ne pas retarder chaque navigation.
  void purgeOldNotifications();
  const settings = await getSettings();
  let unread = 0;
  try { unread = await (await getDb()).collection("notifications").countDocuments({ audience: { $ne: "user" }, read: false }); } catch { /* ignoré */ }
  return <div className="adm"><OneSignalInit userId={user.id} /><AdminNav role={user.role} unread={unread} aiEnabled={settings.ai.enabled && settings.ai.adminEnabled} /><main>{children}</main></div>;
}
