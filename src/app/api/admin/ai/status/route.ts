import { NextRequest } from "next/server";
import { guard, json } from "@/lib/guard";
import { getSettings } from "@/lib/settings";
import { consumeAiQuota, generateText, getAiStatus } from "@/lib/ai/gemini";

export async function GET(req: NextRequest) {
  const g = await guard(req, ["admin", "staff"]);
  if ("error" in g) return g.error;
  const settings = await getSettings();
  if (!settings.ai.enabled || !settings.ai.adminEnabled) return json({ error: "Assistant IA désactivé dans les paramètres." }, 403);
  try { return json(await getAiStatus(settings.ai.preferredModel)); }
  catch { return json({ error: "État de l'assistant momentanément indisponible." }, 503); }
}

export async function POST(req: NextRequest) {
  const g = await guard(req, ["admin", "staff"]);
  if ("error" in g) return g.error;
  const settings = await getSettings();
  if (!settings.ai.enabled || !settings.ai.adminEnabled) return json({ error: "Assistant IA désactivé dans les paramètres." }, 403);
  try {
    await consumeAiQuota("admin", g.user.id, settings.ai);
    const answer = await generateText({ system: "Tu es un test de connexion. Réponds uniquement par le mot OK.", prompt: "Test de connexion." , preferredModel: settings.ai.preferredModel });
    return json({ ok: true, answer: answer.trim().slice(0, 20), status: await getAiStatus(settings.ai.preferredModel) });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Test de connexion impossible.";
    const status = message.includes("limite quotidienne") ? 429 : message.includes("Configuration Gemini") || message.includes("GEMINI_API_KEY") ? 503 : 503;
    return json({ error: message }, status);
  }
}
