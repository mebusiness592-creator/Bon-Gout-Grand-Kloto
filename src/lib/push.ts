/** Envoi fiable des notifications push via l'API REST OneSignal. La clé REST reste exclusivement côté serveur. */
export function pushConfigured(): boolean {
  const publicId = process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID;
  const serverId = process.env.ONESIGNAL_APP_ID;
  return Boolean(process.env.ONESIGNAL_REST_API_KEY && (publicId || serverId) && (!publicId || !serverId || publicId === serverId));
}

type PushOptions = {
  externalIds?: string[];
  segments?: string[];
  title: string;
  message: string;
  path?: string;
  image?: string | null;
  sendAfter?: string;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Retente uniquement les erreurs temporaires (réseau, limitation de débit et erreurs serveur). */
export async function sendPush(o: PushOptions): Promise<boolean> {
  const key = process.env.ONESIGNAL_REST_API_KEY;
  const publicId = process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID;
  const serverId = process.env.ONESIGNAL_APP_ID;
  const appId = publicId || serverId;
  if (publicId && serverId && publicId !== serverId) {
    console.error("[OneSignal] NEXT_PUBLIC_ONESIGNAL_APP_ID et ONESIGNAL_APP_ID ne correspondent pas.");
    return false;
  }
  const externalIds = [...new Set((o.externalIds || []).filter(Boolean))];
  if (!key || !appId || (!o.segments?.length && !externalIds.length)) {
    console.warn("[OneSignal] Envoi ignoré : configuration ou destinataires manquants.");
    return false;
  }

  const site = (process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "")).replace(/\/$/, "");
  let url: string | undefined;
  if (site && o.path) {
    try { url = new URL(o.path, site).toString(); } catch { console.warn("[OneSignal] URL de destination invalide."); }
  }
  const payload: Record<string, unknown> = {
    app_id: appId,
    target_channel: "push",
    ...(o.segments?.length
      ? { included_segments: o.segments }
      : { include_aliases: { external_id: externalIds } }),
    headings: { en: o.title, fr: o.title },
    contents: { en: o.message, fr: o.message },
    ...(url ? { url } : {}),
    ...(o.image ? {
      big_picture: o.image,
      chrome_web_image: o.image,
      firefox_image: o.image,
      ios_attachments: { id1: o.image },
    } : {}),
    ...(o.sendAfter ? { send_after: o.sendAfter } : {}),
  };

  for (let attempt = 1; attempt <= 3; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2000);
    try {
      const response = await fetch("https://api.onesignal.com/notifications", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", Authorization: `Key ${key}` },
        body: JSON.stringify(payload),
        cache: "no-store",
      });
      const responseText = await response.text();
      if (!response.ok) {
        const temporary = response.status === 429 || response.status >= 500;
        console.error(`[OneSignal] Échec HTTP ${response.status} (tentative ${attempt}/3):`, responseText.slice(0, 1000));
        if (temporary && attempt < 3) { await wait(250 * 2 ** (attempt - 1)); continue; }
        return false;
      }
      let result: { id?: string; errors?: unknown; recipients?: number } = {};
      try { result = JSON.parse(responseText); } catch { /* réponse non JSON */ }
      if (result.errors || !result.id) {
        console.error("[OneSignal] Notification non confirmée:", JSON.stringify(result.errors || responseText).slice(0, 1000));
        return false;
      }
      if (result.recipients === 0) console.warn("[OneSignal] Notification créée, mais aucun appareil destinataire.", result.id);
      else console.info("[OneSignal] Notification créée:", result.id, "destinataires:", result.recipients ?? "non communiqué");
      return true;
    } catch (error) {
      console.error(`[OneSignal] Erreur réseau (tentative ${attempt}/3):`, error instanceof Error ? error.message : error);
      if (attempt < 3) { await wait(250 * 2 ** (attempt - 1)); continue; }
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
  return false;
}
