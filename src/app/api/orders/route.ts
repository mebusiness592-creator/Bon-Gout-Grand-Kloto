import { NextRequest } from "next/server";
import { z } from "zod";
import { randomBytes } from "crypto";
import { getDb, oid } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { json, sameOrigin, tooMany } from "@/lib/guard";
import { getSettings } from "@/lib/settings";
import { effectivePrice } from "@/lib/pricing";
import { groupsOf, itemKind } from "@/lib/options";
import type { OrderOption } from "@/lib/types";
import { notify } from "@/lib/notify";
import { maskedOrderReference, orderItemsLabel } from "@/lib/notificationMessages";
import { buildUssd } from "@/lib/ussd";

const schema = z.object({
  customerName: z.string().trim().min(2).max(100),
  phone: z.string().trim().regex(/^[+0-9\s().-]{6,20}$/),
  address: z.string().trim().max(500).optional().default(""),
  city: z.string().trim().max(100).optional().default(""),
  notes: z.string().trim().max(500).optional(),
  paymentMethod: z.enum(["ussd", "delivery"]),
  operator: z.enum(["TMoney", "Flooz"]).optional(),
  location: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), accuracy: z.number().optional() }).nullable().optional(),
  items: z.array(z.object({
    productId: z.string().min(1),
    composedDishId: z.string().min(1).max(40).optional(),
    unitPrice: z.number().int().min(0).max(100_000_000).optional(), portionFormatId: z.string().min(1).max(40).optional(), portionFormatIds: z.array(z.string().min(1).max(40)).max(30).optional(), quantity: z.number().int().min(1).max(30),
    options: z.array(z.object({ groupId: z.string().min(1).max(40), itemId: z.string().min(1).max(40), amount: z.number().int().min(0).max(100_000_000).optional() })).max(40).optional(),
  })).min(1).max(40),
});
type Line = { productId: string; composedDishId?: string; unitPrice?: number; portionFormatId?: string; portionFormatIds?: string[]; quantity: number; options?: { groupId: string; itemId: string; amount?: number }[] };

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: "Origine refusée." }, 403);
  if (tooMany("order:" + (req.headers.get("x-forwarded-for") || "ip"), 20)) return json({ error: "Trop de commandes. Réessayez plus tard." }, 429);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Informations de commande invalides." }, 400);
  const data = parsed.data;
  if (data.paymentMethod === "ussd" && !data.operator) return json({ error: "Choisissez votre opérateur mobile money." }, 400);
  try {
    const [db, settings, user] = await Promise.all([getDb(), getSettings(), getCurrentUser()]);
    if (!user) return json({ error: "Connectez-vous ou créez un compte pour confirmer votre commande." }, 401);
    if (data.paymentMethod === "ussd" && !settings.allowUssd) return json({ error: "Le paiement mobile est momentanément indisponible." }, 400);
    if (data.paymentMethod === "delivery" && !settings.allowCod) return json({ error: "Le paiement à la livraison est momentanément indisponible." }, 400);

    const lines = new Map<string, Line>();
    for (const it of data.items) {
      const k = `${it.productId}|${it.composedDishId ?? ""}|${it.unitPrice ?? ""}|${(it.options || []).map((o) => `${o.groupId}.${o.itemId}.${o.amount ?? ""}`).sort().join(",")}`;
      const cur = lines.get(k);
      if (cur) {
        const previousFormats = cur.portionFormatIds || (cur.portionFormatId ? [cur.portionFormatId] : []);
        const incomingFormats = it.portionFormatIds || (it.portionFormatId ? [it.portionFormatId] : []);
        const mergedFormats = [...new Set([...previousFormats, ...incomingFormats])];
        cur.quantity = Math.min(30, mergedFormats.length > previousFormats.length ? Math.max(cur.quantity, it.quantity) : cur.quantity + it.quantity);
        cur.portionFormatIds = mergedFormats;
      } else lines.set(k, { ...it, portionFormatIds: it.portionFormatIds || (it.portionFormatId ? [it.portionFormatId] : []) });
    }
    const pids = [...new Set([...lines.values()].map((l) => l.productId))];
    const ids = pids.map(oid);
    if (ids.some((x) => !x)) return json({ error: "Produit invalide." }, 400);
    const products = await db.collection("products").find({ _id: { $in: ids as NonNullable<(typeof ids)[number]>[] }, available: true, draft: { $ne: true } }).toArray();
    if (products.length !== pids.length) return json({ error: "Un produit n'est plus disponible. Actualisez votre panier." }, 400);
    const pm = new Map(products.map((p) => [p._id.toString(), p]));

    // Les prix viennent TOUJOURS de la base. Seul un prix à fourchette accepte un montant choisi, vérifié dans l'intervalle.
    const items: Record<string, unknown>[] = [];
    const qtyByProduct = new Map<string, number>();
    for (const l of lines.values()) {
      const p = pm.get(l.productId)!;
      if (l.composedDishId) {
        if (l.portionFormatId || l.portionFormatIds?.length) return json({ error: "Un plat déjà composé ne peut pas recevoir de format de portion supplémentaire." }, 400);
        if ((l.options || []).length) return json({ error: "Une recette déjà composée ne peut pas recevoir d'autres options dans cette commande." }, 400);
        const preset = Array.isArray(p.composedDishes) ? p.composedDishes.find((d: { id?: string }) => d.id === l.composedDishId) : null;
        if (!preset || typeof preset.price !== "number" || !Array.isArray(preset.components) || !preset.components.length) return json({ error: `La recette choisie pour « ${p.name} » n'est plus disponible. Actualisez votre panier.` }, 400);
        const composedDish = { id: preset.id, name: preset.name, description: preset.description || "", image: preset.image || "", price: preset.price, components: preset.components };
        items.push({ productId: l.productId, composedDish, options: [], variantLabel: preset.name, name: p.name, section: p.section, quantity: l.quantity, dishAmount: preset.price, unitPrice: preset.price, image: preset.image || p.images?.[0] || p.imageUrl || null });
        qtyByProduct.set(l.productId, (qtyByProduct.get(l.productId) || 0) + l.quantity);
        continue;
      }
      // Accompagnements : chaque choix est revérifié sur la base (groupes, éléments, limites de prix, obligatoire / multiple).
      const groups = groupsOf({ optionGroups: p.optionGroups, variants: p.variants }).map((g) => g.role === "variant" ? { ...g, multiple: p.allowMultipleVariants !== false } : g);
      const picked = l.options || [];
      const chosen: OrderOption[] = [];
      let extras = 0;
      let variantAmount: number | undefined; // somme des montants des variantes choisies
      for (const o of picked) {
        const g = groups.find((x) => x.id === o.groupId);
        const it = g?.items.find((x) => x.id === o.itemId);
        if (!g || !it) return json({ error: `Un accompagnement de « ${p.name} » n'est plus disponible. Actualisez votre panier.` }, 400);
        if (chosen.some((c) => c.groupId === g.id && c.itemId === it.id)) return json({ error: "Accompagnement en double." }, 400);
        const kind = itemKind(it);
        let amount: number | undefined;
        if (kind === "fixed") amount = it.priceMin as number;
        else if (kind === "range") {
          if (o.amount === undefined || o.amount < (it.priceMin as number) || o.amount > (it.priceMax as number)) return json({ error: `Montant invalide pour « ${it.label} » (entre ${it.priceMin} et ${it.priceMax} FCFA).` }, 400);
          amount = o.amount;
        }
        if (g.role === "variant" && amount !== undefined) {
          if (!it.portionFormats?.length) variantAmount = (variantAmount || 0) + amount;
        } else extras += amount ?? 0;
        chosen.push({
          groupId: g.id, groupLabel: g.label, itemId: it.id, label: it.label, ...(g.role ? { role: g.role } : {}),
          ...(it.free === true || (g.role === "sauce" && amount === undefined) ? { free: true } : {}), description: it.description || null, image: it.image || null,
          ...(amount === undefined ? {} : { amount }),
        });
      }
      for (const g of groups) {
        const n = chosen.filter((c) => c.groupId === g.id).length;
        if ((g.required || g.role === "variant") && n === 0) return json({ error: `Choisissez au moins un élément : ${g.label} (« ${p.name} »).` }, 400);
        if (!g.multiple && n > 1) return json({ error: `Un seul choix possible pour ${g.label}.` }, 400);
      }
      if (p.requireMandatoryExtra === true) {
        const mandatoryIds = groups.filter((g) => g.role === "extra").flatMap((g) => g.items.filter((it) => it.requiredForOrder).map((it) => ({ groupId: g.id, itemId: it.id })));
        if (!mandatoryIds.length || !mandatoryIds.some((m) => chosen.some((c) => c.groupId === m.groupId && c.itemId === m.itemId))) {
          return json({ error: `Choisissez au moins un accompagnement obligatoire pour « ${p.name} ».` }, 400);
        }
      }
      const selectedVariants = chosen.filter((c) => c.role === "variant");
      const variantGroup = groups.find((g) => g.role === "variant");
      const selectedVariantSources = selectedVariants.map((selected) => variantGroup?.items.find((it) => it.id === selected.itemId)).filter(Boolean) as { id: string; label: string; portionFormats?: { id: string; name: string; price: number }[] }[];
      const variantsRequiringFormats = selectedVariantSources.filter((variant) => Boolean(variant.portionFormats?.length));
      const requestedFormatIds = l.portionFormatIds || (l.portionFormatId ? [l.portionFormatId] : []);
      const availableFormats = selectedVariants.length
        ? selectedVariantSources.flatMap((variant) => (variant.portionFormats || []).map((format) => ({ ...format, name: `${variant.label} — ${format.name}` })))
        : (Array.isArray(p.portionFormats) ? p.portionFormats : []);
      const portionFormats = requestedFormatIds.map((id) => availableFormats.find((f) => f.id === id)).filter(Boolean) as { id: string; name: string; price: number }[];
      const variantDetails = selectedVariantSources.map((variant) => {
        const formats = (variant.portionFormats || []).filter((format) => requestedFormatIds.includes(format.id));
        const option = chosen.find((entry) => entry.role === "variant" && entry.itemId === variant.id);
        return { variantId: variant.id, variantLabel: variant.label, basePrice: formats.length ? 0 : (option?.amount || 0), portionFormats: formats };
      });
      if (portionFormats.length !== requestedFormatIds.length) return json({ error: `Un format de portion choisi pour « ${p.name} » n'est plus disponible.` }, 400);
      if (new Set(requestedFormatIds).size !== requestedFormatIds.length) return json({ error: `Un format de portion est présent plusieurs fois pour « ${p.name} ».` }, 400);
      if (variantsRequiringFormats.some((variant) => !portionFormats.some((format) => variant.portionFormats?.some((available) => available.id === format.id)))) {
        return json({ error: `Choisissez au moins un format pour chaque variante sélectionnée de « ${p.name} ».` }, 400);
      }
      if (availableFormats.length && !portionFormats.length) return json({ error: `Choisissez au moins un format de portion pour « ${p.name} ».` }, 400);
      const summary = chosen.map((c) => (c.amount ? `${c.label} (${c.amount} FCFA)` : c.label)).join(" · ");
      const min = Number(p.price);
      const max = typeof p.priceMax === "number" ? p.priceMax : null;
      let unit: number;
      if (portionFormats.length) unit = portionFormats.reduce((total, f) => total + f.price, 0) + (variantAmount || 0);
      else if (variantAmount !== undefined) unit = variantAmount;
      else if (max && max > min) {
        if (l.unitPrice === undefined || l.unitPrice < min || l.unitPrice > max) return json({ error: `Montant invalide pour « ${p.name} » (entre ${min} et ${max} FCFA).` }, 400);
        unit = l.unitPrice;
      } else unit = effectivePrice({ price: min, promoPrice: p.promoPrice });
      const orderOptions = chosen;
      const portionExtraTotal = extras * Math.max(1, portionFormats.length);
      items.push({
        productId: l.productId, options: orderOptions, variantLabel: summary || null, name: p.name, section: p.section,
        quantity: l.quantity, dishAmount: unit, ...(portionFormats.length ? { portionFormats } : {}), ...(variantDetails.length ? { variantDetails } : {}), unitPrice: unit + portionExtraTotal, image: p.images?.[0] || p.imageUrl || null,
      });
      qtyByProduct.set(l.productId, (qtyByProduct.get(l.productId) || 0) + l.quantity);
    }
    for (const p of products) {
      const q = qtyByProduct.get(p._id.toString()) as number;
      if (typeof p.stock === "number" && p.stock < q) return json({ error: `Stock insuffisant pour « ${p.name} ».` }, 400);
    }
    const subtotal = items.reduce((s, i) => s + (i.quantity as number) * (i.unitPrice as number), 0);
    const deliveryFee = settings.freeDeliveryFrom > 0 && subtotal >= settings.freeDeliveryFrom ? 0 : settings.deliveryFee;
    const sections = new Set(items.map((i) => i.section as string));
    const section = sections.size > 1 ? "mixte" : [...sections][0];

    const done: { id: unknown; q: number }[] = [];
    for (const p of products) {
      if (typeof p.stock !== "number") continue;
      const q = qtyByProduct.get(p._id.toString()) as number;
      const r = await db.collection("products").updateOne({ _id: p._id, stock: { $gte: q } }, { $inc: { stock: -q } });
      if (!r.modifiedCount) {
        for (const d of done) await db.collection("products").updateOne({ _id: d.id as never }, { $inc: { stock: d.q } });
        return json({ error: `Stock insuffisant pour « ${p.name} ».` }, 400);
      }
      done.push({ id: p._id, q });
    }

    const order = {
      reference: "BG-" + randomBytes(4).toString("hex").toUpperCase(), accessToken: randomBytes(16).toString("hex"),
      userId: user?.id || null, customerName: data.customerName, phone: data.phone, address: data.address || "",
      city: data.city || "", notes: data.notes || "", section, items, subtotal, deliveryFee, total: subtotal + deliveryFee,
      paymentMethod: data.paymentMethod, operator: data.paymentMethod === "ussd" ? data.operator : null,
      location: data.location || null, status: "pending", paymentStatus: data.paymentMethod === "ussd" ? "pending" : "cod",
      deliveryStatus: "to_prepare", history: [], createdAt: new Date().toISOString(), createdAtDate: new Date(),
    };
    const res = await db.collection("orders").insertOne(order);
    const id = res.insertedId.toString();
    if (settings.notifyNewOrders) await notify({ audience: "admin", title: "Nouvelle commande", message: `${order.customerName} a commandé : ${orderItemsLabel(items as { name?: string }[])}. Réf. ${maskedOrderReference(order.reference)}.`, orderId: id, type: "order", image: (items[0]?.image as string | null) || null });
    for (const p of products) {
      if (typeof p.stock === "number" && p.stock - (qtyByProduct.get(p._id.toString()) as number) <= 3) await notify({ audience: "admin", title: "Stock faible", message: `« ${p.name} » : il reste ${Math.max(0, p.stock - (qtyByProduct.get(p._id.toString()) as number))} en stock.`, type: "stock" });
    }
    await notify({ audience: "user", userId: user.id, title: "Commande bien reçue", message: `Nous avons bien reçu votre commande de ${orderItemsLabel(items as { name?: string }[])} (réf. ${maskedOrderReference(order.reference)}). Notre équipe la prépare avec attention.`, orderId: id, type: "order", image: (items[0]?.image as string | null) || null });
    const ussdCode = data.paymentMethod === "ussd" ? buildUssd(data.operator, order.total, order.reference, order.phone) : null;
    return json({ id, reference: order.reference, token: order.accessToken, ussdCode });
  } catch {
    return json({ error: "Impossible d'enregistrer la commande." }, 500);
  }
}