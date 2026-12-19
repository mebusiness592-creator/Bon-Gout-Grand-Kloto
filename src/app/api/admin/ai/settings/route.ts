import { NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { guard, json } from "@/lib/guard";

const schema = z.object({
  enabled: z.boolean(),
  adminEnabled: z.boolean(),
  customerEnabled: z.boolean(),
  preferredModel: z.string().trim().max(120),
  adminDailyLimit: z.number().int().min(1).max(10000),
  customerDailyLimit: z.number().int().min(1).max(1000),
  globalDailyLimit: z.number().int().min(1).max(50000),
});

export async function PUT(req: NextRequest) {
  const g = await guard(req, ["admin"]);
  if ("error" in g) return g.error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Paramètres IA invalides." }, 400);
  await (await getDb()).collection("settings").updateOne({ _id: "main" as never }, { $set: { ai: parsed.data } }, { upsert: true });
  return json({ ok: true });
}
