import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { guard, json } from "@/lib/guard";
import { prepare } from "@/lib/resources";

export async function POST(req: NextRequest, ctx: { params: Promise<{ resource: string }> }) {
  const g = await guard(req);
  if ("error" in g) return g.error;
  const db = await getDb();
  const resource = (await ctx.params).resource;
  const body = await req.json().catch(() => null);
  if (resource === "plats" && body && typeof body === "object" && !Array.isArray(body) && (body as Record<string, unknown>).draft === true) {
    const raw = body as Record<string, unknown>;
    if (!raw.draftData || typeof raw.draftData !== "object" || Array.isArray(raw.draftData)) return json({ error: "Données du brouillon invalides." }, 400);
    const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 120) : "Brouillon sans nom";
    const res = await db.collection("products").insertOne({ section: "restaurant", draft: true, draftData: raw.draftData, name, available: false, createdAt: new Date().toISOString() });
    return json({ ok: true, id: res.insertedId.toString(), draft: true });
  }
  const r = await prepare(resource, body, "create", db);
  if ("error" in r) return json({ error: r.error }, 400);
  if (r.def.collection === "products" && r.doc.homeFeatured === true) {
    const count = await db.collection("products").countDocuments({ section: r.def.section, homeFeatured: true });
    if (count >= 4) return json({ error: "Vous pouvez sélectionner au maximum 4 plats en vedette sur l’accueil." }, 400);
  }
  const res = await db.collection(r.def.collection).insertOne(r.doc);
  return json({ ok: true, id: res.insertedId.toString() });
}
