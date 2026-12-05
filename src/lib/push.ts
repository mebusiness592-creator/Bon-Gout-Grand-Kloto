/** Envoi des notifications push via l'API REST OneSignal. La clé REST reste exclusivement côté serveur. */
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

export async function sendPush(o: PushOptions): Promise<boolean> {
  const key = process.env.ONESIGNAL_REST_API_KEY;
  const publicId = process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID;
  const serverId = process.env.ONESIGNAL_APP_ID;
  const appId = publicId || serverId;
  if (publicId && serverId && publicId !== serverId) {
    console.error("[OneSignal] NEXT_PUBLIC_ONESIGNAL_APP_ID et ONESIGNAL_APP_ID ne correspondent pas.");
    return false;
  }
  if (!key || !appId || (!o.segments?.length && !o.externalIds?.length)) return false;

  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const payload: Record<string, unknown> = {
    app_id: appId,
    target_channel: "push",
    ...(o.segments?.length
      ? { included_segments: o.segments }
      : { include_aliases: { external_id: o.externalIds }, target_channel: "push" }),
    headings: { en: o.title, fr: o.title },
    contents: { en: o.message, fr: o.message },
    ...(site && o.path ? { url: new URL(o.path, site).toString() } : {}),
    ...(o.image ? {
      big_picture: o.image,
      chrome_web_image: o.image,
      firefox_image: o.image,
      ios_attachments: { id1: o.image },
    } : {}),
    ...(o.sendAfter ? { send_after: o.sendAfter } : {}),
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const response = await fetch("https://api.onesignal.com/notifications", {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Key ${key}` },
      body: JSON.stringify(payload),
    });
    const responseText = await response.text();
    if (!response.ok) {
      console.error("[OneSignal] Envoi refusé:", response.status, responseText.slice(0, 1200));
      return false;
    }
    let result: { id?: string; errors?: unknown; recipients?: number } = {};
    try { result = JSON.parse(responseText); } catch { /* réponse sans JSON exploitable */ }
    if (result.errors) {
      console.error("[OneSignal] Erreurs dans la réponse:", JSON.stringify(result.errors).slice(0, 1200));
      return false;
    }
    if (!result.id) {
      console.warn("[OneSignal] Aucun identifiant retourné : le message n'a probablement pas été créé (abonnés absents ou audience vide).", responseText.slice(0, 800));
      return false;
    }
    if (result.recipients === 0) console.warn("[OneSignal] Notification créée mais aucun appareil destinataire n'est annoncé.");
    console.info("[OneSignal] Notification créée:", result.id, "destinataires:", result.recipients ?? "non communiqué");
    return true;
  } catch (error) {
    console.error("[OneSignal] Erreur réseau:", error instanceof Error ? error.message : error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
