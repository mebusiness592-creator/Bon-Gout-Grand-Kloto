import { getDb } from "./db";

export type AiSettings = { enabled: boolean; adminEnabled: boolean; customerEnabled: boolean; preferredModel: string; adminDailyLimit: number; customerDailyLimit: number; globalDailyLimit: number };
export type Settings = {
  ai: AiSettings;
  classicOrderEnabled: boolean;
  name: string; tagline: string; phone: string; whatsapp: string; whatsappLink: string; email: string; address: string; hours: string;
  deliveryFee: number; freeDeliveryFrom: number; deliveryNote: string;
  allowCod: boolean; allowUssd: boolean; paymentInstructions: string;
  facebook: string; instagram: string; tiktok: string; youtube: string; telegram: string; x: string; linkedin: string; notifyNewOrders: boolean;
};
export const defaultSettings: Settings = {
  ai: { enabled: false, adminEnabled: false, customerEnabled: false, preferredModel: "", adminDailyLimit: 100, customerDailyLimit: 15, globalDailyLimit: 300 },
  classicOrderEnabled: false,
  name: "BON GOÛT DU GRAND KLOTO", tagline: "Cuisine africaine & européenne, fast-food et produits locaux",
  phone: "", whatsapp: "", whatsappLink: "", email: "", address: "Grand Kloto, Togo", hours: "",
  deliveryFee: 0, freeDeliveryFrom: 0, deliveryNote: "Livraison selon les conditions disponibles dans votre zone.",
  allowCod: true, allowUssd: true,
  paymentInstructions: "Composez le code USSD, validez le paiement avec votre code secret, puis revenez confirmer. Votre commande reste « en attente de vérification » jusqu'à contrôle par notre équipe.",
  facebook: "", instagram: "", tiktok: "", youtube: "", telegram: "", x: "", linkedin: "", notifyNewOrders: true,
};
export async function getSettings(): Promise<Settings> {
  try {
    const doc = await (await getDb()).collection("settings").findOne({ _id: "main" as never });
    const { _id, ...rest } = (doc || {}) as Record<string, unknown>;
    void _id;
    const incoming = rest as Partial<Settings>;
    return { ...defaultSettings, ...incoming, ai: { ...defaultSettings.ai, ...(incoming.ai || {}) } };
  } catch {
    return defaultSettings;
  }
}

/** Guide de commande (menu « Guide » de l'administration) : vidéo + étapes affichées en fenêtre agrandie sur l'accueil. */
export type Guide = { title: string; intro: string; video: string; steps: { title: string; text: string }[] };
export const emptyGuide: Guide = { title: "Comment commander ?", intro: "", video: "", steps: [] };
export async function getGuide(): Promise<Guide> {
  try {
    const doc = await (await getDb()).collection("settings").findOne({ _id: "guide" as never });
    const { _id, ...rest } = (doc || {}) as Record<string, unknown>;
    void _id;
    return { ...emptyGuide, ...(rest as Partial<Guide>) };
  } catch { return emptyGuide; }
}
