import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb, oid } from "@/lib/db";
import { json, sameOrigin, tooMany } from "@/lib/guard";
import { getSettings } from "@/lib/settings";
import { buildUssd } from "@/lib/ussd";
import { effectivePrice } from "@/lib/pricing";
import { groupsOf, itemKind } from "@/lib/options";

const schema = z.object({
  operator: z.enum(["TMoney", "Flooz"]), phone: z.string().trim().regex(/^[+0-9\s().-]{6,20}$/),
  items: z.array(z.object({ productId: z.string().min(1), composedDishId: z.string().optional(), unitPrice: z.number().int().min(0).optional(), portionFormatId: z.string().optional(), portionFormatIds: z.array(z.string()).max(30).optional(), quantity: z.number().int().min(1).max(30), options: z.array(z.object({ groupId: z.string(), itemId: z.string(), amount: z.number().int().min(0).optional() })).max(40).optional() })).min(1).max(40),
});

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Origine refusée." }, 403);
  if (tooMany("ussd-preview:" + (req.headers.get("x-forwarded-for") || "ip"), 30)) return json({ error: "Trop de demandes. Réessayez dans un instant." }, 429);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Informations de paiement incomplètes." }, 400);
  const settings = await getSettings();
  if (!settings.allowUssd) return json({ error: "Le paiement mobile est désactivé." }, 403);
  const ids = [...new Set(parsed.data.items.map((item) => item.productId))].map(oid);
  if (ids.some((id) => !id)) return json({ error: "Un produit du panier est invalide." }, 400);
  const products = await (await getDb()).collection("products").find({ _id: { $in: ids as NonNullable<(typeof ids)[number]>[] }, available: true, draft: { $ne: true } }).toArray();
  if (products.length !== ids.length) return json({ error: "Un produit n'est plus disponible. Actualisez le panier." }, 400);
  const byId = new Map(products.map((product) => [product._id.toString(), product]));
  let subtotal = 0;
  for (const line of parsed.data.items) {
    const product = byId.get(line.productId);
    if (!product) return json({ error: "Produit introuvable dans le panier." }, 400);
    if (line.composedDishId) {
      const preset = Array.isArray(product.composedDishes) ? product.composedDishes.find((dish: { id?: string }) => dish.id === line.composedDishId) : null;
      if (!preset || typeof preset.price !== "number") return json({ error: `La recette de « ${product.name} » n'est plus disponible.` }, 400);
      subtotal += preset.price * line.quantity; continue;
    }
    const groups = groupsOf({ optionGroups: product.optionGroups, variants: product.variants }).map((group) => group.role === "variant" ? { ...group, multiple: product.allowMultipleVariants !== false } : group);
    const selected: { groupId: string; itemId: string; role?: string }[] = [];
    let extras = 0; let variantAmount: number | undefined;
    for (const choice of line.options || []) {
      const group = groups.find((item) => item.id === choice.groupId);
      const option = group?.items.find((item) => item.id === choice.itemId);
      if (!group || !option || selected.some((item) => item.groupId === group.id && item.itemId === option.id)) return json({ error: "Une option du panier n'est plus disponible." }, 400);
      const kind = itemKind(option); let amount: number | undefined;
      if (kind === "fixed") amount = option.priceMin as number;
      else if (kind === "range") {
        if (choice.amount === undefined || choice.amount < (option.priceMin as number) || choice.amount > (option.priceMax as number)) return json({ error: `Montant invalide pour « ${option.label} ».` }, 400);
        amount = choice.amount;
      }
      if (group.role === "variant" && amount !== undefined && !option.portionFormats?.length) variantAmount = (variantAmount || 0) + amount;
      else extras += amount ?? 0;
      selected.push({ groupId: group.id, itemId: option.id, role: group.role });
    }
    for (const group of groups) {
      const count = selected.filter((choice) => choice.groupId === group.id).length;
      if ((group.required || group.role === "variant") && count === 0) return json({ error: `Choisissez ${group.label} pour « ${product.name} ».` }, 400);
      if (!group.multiple && count > 1) return json({ error: `Un seul choix est possible pour ${group.label}.` }, 400);
    }
    if (product.requireMandatoryExtra === true) {
      const required = groups.filter((group) => group.role === "extra").flatMap((group) => group.items.filter((option) => option.requiredForOrder).map((option) => `${group.id}:${option.id}`));
      if (!required.some((key) => selected.some((choice) => `${choice.groupId}:${choice.itemId}` === key))) return json({ error: `Choisissez un accompagnement obligatoire pour « ${product.name} ».` }, 400);
    }
    const variants = selected.filter((choice) => choice.role === "variant");
    const variantGroup = groups.find((group) => group.role === "variant");
    const selectedVariantItems = variants.map((choice) => variantGroup?.items.find((option) => option.id === choice.itemId)).filter(Boolean) as { id: string; portionFormats?: { id: string; price: number }[] }[];
    const formatIds = line.portionFormatIds || (line.portionFormatId ? [line.portionFormatId] : []);
    const availableFormats = variants.length ? selectedVariantItems.flatMap((variant) => variant.portionFormats || []) : (product.portionFormats || []);
    const chosenFormats = formatIds.map((id) => availableFormats.find((format: { id: string }) => format.id === id)).filter(Boolean) as { id: string; price: number }[];
    if (chosenFormats.length !== formatIds.length || new Set(formatIds).size !== formatIds.length) return json({ error: `Un format de « ${product.name} » n'est plus disponible.` }, 400);
    if (selectedVariantItems.some((variant) => variant.portionFormats?.length && !chosenFormats.some((format) => variant.portionFormats?.some((available) => available.id === format.id)))) return json({ error: `Choisissez un format pour chaque variante de « ${product.name} ».` }, 400);
    if (availableFormats.length && !chosenFormats.length) return json({ error: `Choisissez un format de portion pour « ${product.name} ».` }, 400);
    const min = Number(product.price); const max = typeof product.priceMax === "number" ? product.priceMax : null;
    let unit: number;
    if (chosenFormats.length) unit = chosenFormats.reduce((sum, format) => sum + format.price, 0) + (variantAmount || 0);
    else if (variantAmount !== undefined) unit = variantAmount;
    else if (max && max > min) {
      if (line.unitPrice === undefined || line.unitPrice < min || line.unitPrice > max) return json({ error: `Le montant de « ${product.name} » doit être compris entre ${min} et ${max} FCFA.` }, 400);
      unit = line.unitPrice;
    } else unit = effectivePrice({ price: min, promoPrice: product.promoPrice });
    unit += extras * Math.max(1, chosenFormats.length);
    subtotal += unit * line.quantity;
  }
  const deliveryFee = settings.freeDeliveryFrom > 0 && subtotal >= settings.freeDeliveryFrom ? 0 : settings.deliveryFee;
  const code = buildUssd(parsed.data.operator, subtotal + deliveryFee, "", parsed.data.phone);
  if (!code) return json({ error: `Le code ${parsed.data.operator} n'est pas configuré. Contactez le restaurant.` }, 503);
  return json({ code });
}
