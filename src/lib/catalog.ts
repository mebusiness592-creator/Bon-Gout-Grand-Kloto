import { getDb, oid, plain } from "./db";
import type { Category, MediaItem, Product, Section } from "./types";

export async function getCategories(section?: Section): Promise<Category[]> {
  try {
    const q = section ? { section } : {};
    return plain(await (await getDb()).collection("categories").find(q).sort({ order: 1, name: 1 }).toArray());
  } catch { return []; }
}
export async function getCategory(id: string): Promise<Category | null> {
  const _id = oid(id);
  if (!_id) return null;
  try { const d = await (await getDb()).collection("categories").findOne({ _id }); return d ? plain(d) : null; } catch { return null; }
}
export async function getProducts(o: { section?: Section; categoryId?: string; q?: string; limit?: number; featured?: boolean; onlyAvailable?: boolean }): Promise<Product[]> {
  try {
    const f: Record<string, unknown> = { draft: { $ne: true } };
    if (o.section) f.section = o.section;
    if (o.featured) f.featured = true;
    if (o.onlyAvailable) f.available = true;
    const and: Record<string, unknown>[] = [];
    const cid = o.categoryId ? oid(o.categoryId) : null;
    if (cid) and.push({ $or: [{ categoryId: cid }, { categoryIds: cid }] });
    if (o.q) {
      const rx = new RegExp(o.q.trim().slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      and.push({ $or: [{ name: rx }, { description: rx }] });
    }
    if (and.length) f.$and = and;
    let cur = (await getDb()).collection("products").find(f).sort({ available: -1, createdAt: -1 });
    if (o.limit) cur = cur.limit(o.limit);
    return plain(await cur.toArray());
  } catch { return []; }
}
/** Quatre plats pour l’accueil : les choix manuels sont prioritaires, puis le reste tourne par groupes quotidiens. */
export async function getHomeFeaturedProducts(): Promise<Product[]> {
  try {
    const all = plain<Product[]>(await (await getDb()).collection("products")
      .find({ section: "restaurant", available: { $ne: false }, draft: { $ne: true } })
      .sort({ createdAt: 1, _id: 1 }).toArray());
    if (!all.length) return [];
    const manual = all.filter((p) => p.homeFeatured === true).slice(0, 4);
    const pool = all.filter((p) => !manual.some((m) => m._id === p._id));
    const slots = Math.max(0, 4 - manual.length);
    if (!slots || !pool.length) return manual.slice(0, 4);
    const day = Math.floor(Date.now() / 86_400_000);
    const start = (day * slots) % pool.length;
    const rotated = Array.from({ length: pool.length }, (_, i) => pool[(start + i) % pool.length]);
    return [...manual, ...rotated.slice(0, slots)].slice(0, 4);
  } catch { return []; }
}

export async function getProduct(id: string): Promise<Product | null> {
  const _id = oid(id);
  if (!_id) return null;
  try { const d = await (await getDb()).collection("products").findOne({ _id, draft: { $ne: true } }); return d ? plain(d) : null; } catch { return null; }
}
export async function getMedia(placement?: string, limit?: number): Promise<MediaItem[]> {
  try {
    const f = placement ? { placement } : {};
    let cursor = (await getDb()).collection("media").find(f).sort({ createdAt: -1 });
    if (typeof limit === "number" && limit > 0) cursor = cursor.limit(limit);
    return plain(await cursor.toArray());
  } catch { return []; }
}
