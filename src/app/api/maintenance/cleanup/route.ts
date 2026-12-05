import { NextRequest } from "next/server";
import { purgeOldRecords } from "@/lib/purge";
import { scheduleDailyPushes } from "@/lib/daily";
import { json } from "@/lib/guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Trois appels OneSignal peuvent être nécessaires ; on laisse une marge au cron Vercel.
export const maxDuration = 60;

/** Point d'entrée planifié par Vercel (chaque nuit) : nettoyage + programmation des notifications du jour. Protégé par CRON_SECRET. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = req.headers.get("authorization");
  if (!secret || authorization !== `Bearer ${secret}`) {
    return json({ error: "Accès refusé." }, 401);
  }
  try { await purgeOldRecords(true); }
  catch (error) { console.error("[Maintenance] Échec du nettoyage automatique:", error); }
  let daily: { scheduled: number; skipped?: number; note?: string } = { scheduled: 0 };
  try { daily = await scheduleDailyPushes(); }
  catch (error) {
    console.error("[DailyPush] Échec de la programmation quotidienne:", error);
    daily = { scheduled: 0, note: "Erreur serveur pendant la programmation. Consultez les journaux Vercel." };
  }
  return json({ ok: true, message: "Nettoyage effectué.", dailyNotifications: daily });
}
