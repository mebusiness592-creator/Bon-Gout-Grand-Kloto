
import { z } from "zod";
import { Db, ObjectId } from "mongodb";
import { oid } from "./db";
import { PLACEMENTS } from "./labels";

const url = z.string().url().max(600).refine((u) => u.startsWith("https://"), "URL https requise.");
const productBase = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(2000).optional(),
  priceText: z.string().trim().min(1).max(40),
  portionFormats: z.array(z.object({ id: z.string().min(1).max(40), name: z.string().trim().min(1).max(60), price: z.number().int().min(0).max(100_000_000) })).max(30).optional(),
  promoPrice: z.number().int().min(0).nullable().optional(),
  categoryId: z.string().nullable().optional(),
  categoryIds: z.array(z.string()).max(20).optional(),
  homeFeatured: z.boolean().optional(),
  images: z.array(url).max(8).optional(),
  available: z.boolean().optional(),
  draft: z.boolean().optional(),
  featured: z.boolean().optional(),
  format: z.string().trim().max(80).optional(),
  allowMultipleVariants: z.boolean().optional(),
  requireMandatoryExtra: z.boolean().optional(),
  composedDishes: z.array(z.object({ id: z.string().min(1).max(40), name: z.string().trim().min(2).max(100), description: z.string().trim().max(600).optional(), image: z.union([z.literal(""), url]).optional(), price: z.number().int().min(1).max(100_000_000), components: z.array(z.string().trim().min(1).max(100)).max(20) })).max(20).optional(),
  stock: z.number().int().min(0).nullable().optional(),
  variants: z.array(z.object({ id: z.string().min(1).max(40), label: z.string().trim().min(1).max(60), image: z.union([z.literal(""), url]).optional(), description: z.string().trim().max(600).optional() })).max(12).optional(),
  videos: z.array(url).max(4).optional(),
  optionGroups: z.array(z.object({
    id: z.string().min(1).max(40), label: z.string().trim().min(1).max(60), role: z.enum(["variant", "sauce", "extra"]).optional(), required: z.boolean().optional(), multiple: z.boolean().optional(),
    items: z.array(z.object({
      id: z.string().min(1).max(40), label: z.string().trim().min(1).max(80), image: z.union([z.literal(""), url]).optional(), description: z.string().trim().max(600).optional(),
      priceMin: z.number().int().min(0).max(100_000_000).nullable().optional(), priceMax: z.number().int().min(0).max(100_000_000).nullable().optional(),
      free: z.boolean().optional(), requiredForOrder: z.boolean().optional(), portionFormats: z.array(z.object({ id: z.string().min(1).max(40), name: z.string().trim().min(1).max(60), price: z.number().int().min(0).max(100_000_000) })).max(30).optional(),
    })).min(1).max(40),
  })).max(10).optional(),
  mealTime: z.enum(["matin", "midi", "soir"]).nullable().optional(),
  dailyPushReference: z.boolean().optional(),
});
const categoryBase = z.object({ name: z.string().trim().min(2).max(80), section: z.enum(["restaurant", "huile"]), order: z.number().int().min(0).max(9999).optional(), image: z.union([z.literal(""), url]).optional() });
const mediaBase = z.object({
  url, kind: z.enum(["image", "video"]), title: z.string().trim().max(120).optional(),
  placement: z.string().refine((p) => p in PLACEMENTS, "Emplacement invalide."),
});

type Def = { collection: string; section?: "restaurant" | "huile"; base: z.AnyZodObject };
export const RESOURCES: Record<string, Def> = {
  plats: { collection: "products", section: "restaurant", base: productBase },
  produits: { collection: "products", section: "huile", base: productBase },
  categories: { collection: "categories", base: categoryBase },
  media: { collection: "media", base: mediaBase },
};

/** Prix libre : « 1500 » ou fourchette « 500-5000 » (tiret, « à »). */
export function parsePrice(text: string): { min: number; max: number | null } | null {
  const cleaned = text.replace(/fcfa|cfa|f\b/gi, "");
  const parts = cleaned.split(/[-–—]|\sà\s/i).map((x) => x.replace(/\D/g, "")).filter(Boolean);
  if (parts.length < 1 || parts.length > 2) return null;
  const min = Number(parts[0]);
  const max = parts.length === 2 ? Number(parts[1]) : null;
  if (!Number.isFinite(min) || min > 100_000_000) return null;
  if (max !== null && (max <= min || max > 100_000_000)) return null;
  return { min, max };
}

/** Valide le corps et prépare le document (types cohérents : categoryId toujours ObjectId). */
export async function prepare(name: string, body: unknown, mode: "create" | "update", db: Db): Promise<{ def: Def; doc: Record<string, unknown> } | { error: string }> {
  const def = RESOURCES[name];
  if (!def) return { error: "Ressource inconnue." };
  const schema = mode === "create" ? def.base : def.base.partial();
  const p = schema.safeParse(body);
  if (!p.success) return { error: p.error.issues[0]?.message ? `${p.error.issues[0].path.join(".")} : ${p.error.issues[0].message}` : "Données invalides." };
  const doc: Record<string, unknown> = { ...p.data };
  if (def.collection === "products") {
    if (def.section && mode === "create") doc.section = def.section;
    if ("priceText" in doc) {
      const pr = parsePrice(String(doc.priceText));
      if (!pr) return { error: "Prix invalide : écrivez un prix (1500) ou une fourchette (500-5000)." };
      doc.price = pr.min; doc.priceMax = pr.max; delete doc.priceText;
      if (pr.max) doc.promoPrice = null;
    }
    if (Array.isArray(doc.variants)) doc.variants = (doc.variants as { id: string; label: string; image?: string; description?: string }[]).map((v) => ({ id: v.id, label: v.label, image: v.image || "", description: v.description || "" }));
    if (Array.isArray(doc.portionFormats)) {
      const formats = doc.portionFormats as { id: string; name: string; price: number }[];
      const ids = new Set<string>();
      for (const f of formats) { if (ids.has(f.id)) return { error: "Deux formats de portions possèdent le même identifiant." }; ids.add(f.id); f.name = f.name.trim(); }
    }
    if (Array.isArray(doc.optionGroups)) {
      type Item = { id: string; label: string; image?: string; description?: string; priceMin?: number | null; priceMax?: number | null; free?: boolean; requiredForOrder?: boolean; portionFormats?: { id: string; name: string; price: number }[] };
      const groups = doc.optionGroups as { id: string; label: string; role?: "variant" | "sauce" | "extra"; required?: boolean; multiple?: boolean; items: Item[] }[];
      for (const g of groups) for (const it of g.items) {
        if (it.portionFormats) { const ids = new Set<string>(); for (const f of it.portionFormats) { if (ids.has(f.id)) return { error: `Format en double pour « ${it.label} ».` }; ids.add(f.id); } }
        let min = typeof it.priceMin === "number" ? it.priceMin : null;
        let max = typeof it.priceMax === "number" ? it.priceMax : null;
        if (min === null && max !== null) { min = max; }
        if (min !== null && max === null) max = min;
        if (min !== null && max !== null && max < min) return { error: `« ${it.label} » : le prix maximum doit être supérieur ou égal au prix minimum.` };
        if (g.role === "sauce") {
          // Sauce « exclusive / gratuite » (par défaut) : aucun prix. Sauce payante : prix minimum et maximum obligatoires.
          if (it.free === false) { if (min === null) return { error: `« ${it.label} » : sauce payante, indiquez le prix minimum et maximum.` }; }
          else { it.free = true; min = null; max = null; }
        }
        if (g.role === "extra") {
          if (it.free === true) { min = null; max = null; }
          else if (min === null) return { error: `« ${it.label} » : indiquez le prix minimum et maximum, ou cochez « Gratuit ».` };
        }
        it.priceMin = min; it.priceMax = max; it.image = it.image || ""; it.description = it.description || "";
      }
      const variantGroups = groups.filter((g) => g.role === "variant" && g.items.length > 0);
      for (const group of variantGroups) {
        for (const item of group.items) {
          if (typeof item.priceMin !== "number") return { error: `« ${item.label} » : indiquez le prix minimum de cette variante.` };
          if (typeof item.priceMax === "number" && item.priceMax < item.priceMin) return { error: `« ${item.label} » : le prix maximum doit être supérieur ou égal au prix minimum.` };
        }
      }
      if (doc.requireMandatoryExtra === true && !groups.some((g) => g.role === "extra" && g.items.some((it) => it.requiredForOrder === true))) {
        return { error: "Activez au moins un accompagnement obligatoire dans le formulaire du plat." };
      }
      doc.optionGroups = groups.map((g) => ({ id: g.id, label: g.label, ...(g.role ? { role: g.role } : {}), required: Boolean(g.required), multiple: g.role === "variant" ? doc.allowMultipleVariants !== false : Boolean(g.multiple), items: g.items }));
      doc.variants = []; // l'ancien système de variantes est remplacé par les groupes d'accompagnements
      if (variantGroups.length > 0) {
        // Dès qu'il existe des variantes actives, le prix du plat parent est neutralisé.
        doc.price = 0;
        doc.priceMax = null;
        doc.promoPrice = null;
      }
    }
    if (Array.isArray(doc.composedDishes)) {
      const presets = doc.composedDishes as { id: string; name: string; description?: string; image?: string; price: number; components: string[] }[];
      const ids = new Set<string>();
      for (const preset of presets) {
        if (ids.has(preset.id)) return { error: "Deux plats déjà composés possèdent le même identifiant." };
        ids.add(preset.id);
        preset.components = preset.components.map((x) => x.trim()).filter(Boolean);
        if (!preset.components.length) return { error: `Ajoutez au moins un élément à la composition « ${preset.name} ».` };
        preset.description = preset.description || "";
        preset.image = preset.image || "";
      }
    }
    if ("categoryId" in doc || "categoryIds" in doc) {
      const rawIds = Array.isArray(doc.categoryIds) ? doc.categoryIds : (doc.categoryId ? [String(doc.categoryId)] : []);
      const ids = [...new Set(rawIds.map((v) => String(v)).filter(Boolean))];
      const objectIds = ids.map((v) => oid(v));

      // Sépare les ObjectId valides des valeurs nulles pour satisfaire TypeScript.
      const validObjectIds = objectIds.filter((v): v is ObjectId => v !== null);

      if (validObjectIds.length !== objectIds.length) {
        return { error: "Une spécialité sélectionnée est invalide." };
      }

      if (validObjectIds.length) {
        const found = await db.collection("categories").countDocuments({
          _id: { $in: validObjectIds },
          section: def.section,
        });
        if (found !== validObjectIds.length) {
          return { error: "Une spécialité sélectionnée n’existe pas." };
        }
      }

      doc.categoryIds = validObjectIds;
      doc.categoryId = validObjectIds[0] || null; // compatibilité avec les anciennes versions
    }
    if (typeof doc.promoPrice === "number" && typeof doc.price === "number" && doc.promoPrice >= doc.price) doc.promoPrice = null;
    if (mode === "create") {
      const images = Array.isArray(doc.images) ? doc.images as string[] : [];
      if (!images.length || !images[0]) return { error: "Ajoutez une image principale du plat avant de l’enregistrer." };
      doc.available = doc.available ?? true; doc.images = images; doc.videos = doc.videos ?? []; doc.createdAt = new Date().toISOString();
    }
  }
  if (def.collection === "categories" && mode === "create") doc.order = doc.order ?? 0;
  if (def.collection === "media" && mode === "create") doc.createdAt = new Date().toISOString();
  return { def, doc };
}
