import { getDb } from "./db";
import { pushConfigured, sendPush } from "./push";

/** Horaires du Togo (UTC+0 toute l'année). */
export const DAILY_SLOTS = [
  { key: "matin" as const, hour: 7 },
  { key: "midi" as const, hour: 12 },
  { key: "soir" as const, hour: 18 },
];
type Slot = (typeof DAILY_SLOTS)[number]["key"];

const TEXTS: Record<Slot, { title: string; body: string }[]> = {
  matin: [
    { title: "Bonjour ! Votre matinée mérite Bon Goût ☀️", body: "Vous avez pensé au petit-déjeuner ? Faites-vous plaisir avec {plat}. Toute l’équipe de Bon Goût du Grand Kloto vous souhaite une belle journée !" },
    { title: "Un bon matin commence dans l’assiette ☕", body: "Et si vous commenciez la journée avec un bon repas ? {plat} vous attend chez Bon Goût du Grand Kloto. Nous serons ravis de vous servir !" },
    { title: "Votre petit-déjeuner vous attend 🌅", body: "Ne partez pas le ventre vide ! Retrouvez {plat} chez Bon Goût du Grand Kloto et démarrez la journée avec le sourire." },
  ],
  midi: [
    { title: "La pause déjeuner, c’est sacré ! 🍽️", body: "Une petite faim ? Accordez-vous une pause gourmande avec {plat}. Bon Goût du Grand Kloto vous souhaite un délicieux déjeuner !" },
    { title: "Il est temps de se régaler 😋", body: "Ne laissez pas la faim vous distraire : {plat} vous attend chez Bon Goût du Grand Kloto. Passez votre commande, nous nous occupons de vous !" },
    { title: "Un déjeuner plein de saveurs 🔥", body: "Faites une belle pause aujourd’hui avec {plat}. Toute l’équipe de Bon Goût du Grand Kloto vous souhaite bon appétit !" },
  ],
  soir: [
    { title: "Une belle soirée commence par un bon dîner 🌙", body: "Après cette journée, prenez un moment pour vous. {plat} vous attend chez Bon Goût du Grand Kloto. Bon appétit et excellente soirée !" },
    { title: "Ce soir, laissez-nous vous régaler ✨", body: "Pas envie de cuisiner ? Faites-vous plaisir avec {plat}. Bon Goût du Grand Kloto est heureux de vous accueillir !" },
    { title: "Et si on terminait la journée en beauté ? 🍛", body: "Offrez-vous un dîner savoureux avec {plat}. Merci de faire confiance à Bon Goût du Grand Kloto !" },
  ],
};

/** Programme les notifications restantes du jour chez OneSignal. Les créneaux réussis sont mémorisés séparément pour permettre une reprise en cas d'échec partiel. */
export async function scheduleDailyPushes(): Promise<{ scheduled: number; skipped: number; note?: string }> {
  if (!pushConfigured()) return { scheduled: 0, skipped: 0, note: "OneSignal non configuré : vérifiez les clés App ID et REST API." };

  const db = await getDb();
  const now = new Date();
  const today = now.toISOString().slice(0, 10); // Togo = UTC+0
  const settings = db.collection("settings");

  // Le document du jour ne marque plus toute la journée comme terminée avant les appels OneSignal.
  await settings.updateOne(
    { _id: "daily_push" as never, date: { $ne: today } } as never,
    { $set: { date: today, completedSlots: [], updatedAt: now.toISOString() } } as never,
  );
  await settings.updateOne(
    { _id: "daily_push" as never },
    { $setOnInsert: { date: today, completedSlots: [], updatedAt: now.toISOString() } } as never,
    { upsert: true },
  );
  const state = await settings.findOne({ _id: "daily_push" as never }) as { date?: string; completedSlots?: string[] } | null;
  if (!state || state.date !== today) return { scheduled: 0, skipped: 0, note: "Impossible d'initialiser le suivi des notifications." };

  const all = await db.collection("products").find({ section: "restaurant", available: true, draft: { $ne: true } }).toArray() as unknown as {
    _id: { toString(): string }; name: string; images?: string[]; imageUrl?: string;
    mealTime?: Slot | null; dailyPushReference?: boolean;
  }[];
  const withImg = all.filter((p) => Boolean(p.images?.[0] || p.imageUrl));
  const dayNum = Math.floor(now.getTime() / 86_400_000);
  const pending = DAILY_SLOTS.filter((slot) =>
    !(state.completedSlots || []).includes(slot.key) && now.getUTCHours() < slot.hour,
  );
  const results = await Promise.all(pending.map(async (slot) => {
    // Priorité aux plats explicitement cochés comme image de référence, puis compatibilité avec les anciens plats classés par moment.
    const references = withImg.filter((p) => p.dailyPushReference === true);
    const exactReference = references.filter((p) => p.mealTime === slot.key);
    const genericReference = references.filter((p) => !p.mealTime);
    const legacyExact = withImg.filter((p) => p.mealTime === slot.key);
    const legacyGeneric = withImg.filter((p) => !p.mealTime);
    const pool = exactReference.length ? exactReference : genericReference.length ? genericReference : legacyExact.length ? legacyExact : legacyGeneric;
    const dish = pool.length ? pool[dayNum % pool.length] : undefined;
    const text = TEXTS[slot.key][dayNum % TEXTS[slot.key].length];
    const sendAfter = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), slot.hour, 0, 0)).toISOString();
    const ok = await sendPush({
      segments: ["Subscribed Users"],
      title: text.title,
      message: text.body.replace("{plat}", dish?.name || "nos bons plats faits maison"),
      image: dish ? (dish.images?.[0] || dish.imageUrl || null) : null,
      path: dish ? `/menu/${dish._id.toString()}` : "/menu",
      sendAfter,
    });
    return { slot: slot.key, ok };
  }));

  let scheduled = 0;
  const errors: string[] = [];
  for (const result of results) {
    if (result.ok) {
      scheduled++;
      await settings.updateOne(
        { _id: "daily_push" as never, date: today } as never,
        { $addToSet: { completedSlots: result.slot }, $set: { updatedAt: new Date().toISOString() } } as never,
      );
    } else errors.push(result.slot);
  }
  const skipped = DAILY_SLOTS.length - pending.length;
  return {
    scheduled,
    skipped,
    ...(errors.length ? { note: `Échec OneSignal pour : ${errors.join(", ")}. Les créneaux non confirmés restent réessayables.` } : {}),
  };
}
