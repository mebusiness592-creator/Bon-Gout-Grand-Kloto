import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import type { AiSettings } from "@/lib/settings";
import { z } from "zod";

type ModelState = { unavailableUntil?: number; pausedUntil?: number; reason?: string };
type ModelInfo = { name: string; displayName?: string; supportedGenerationMethods?: string[] };
type ModelList = { models?: ModelInfo[] };

declare global {
  // eslint-disable-next-line no-var
  var __bgGeminiModels: { at: number; names: string[] } | undefined;
  // eslint-disable-next-line no-var
  var __bgGeminiHealth: Record<string, ModelState> | undefined;
}

const API = "https://generativelanguage.googleapis.com/v1beta";
const CACHE_MS = 4 * 60 * 60 * 1000;
const now = () => Date.now();
const safeModelName = (name: string) => name.replace(/^models\//, "");

export class AiUnavailableError extends Error {
  constructor(message = "Assistant momentanément indisponible. Réessayez plus tard.") { super(message); this.name = "AiUnavailableError"; }
}
export class AiConfigError extends Error {
  constructor(message = "Configuration Gemini invalide. Vérifiez la clé API dans les variables d'environnement.") { super(message); this.name = "AiConfigError"; }
}
export class AiQuotaError extends Error {
  constructor(message = "La limite quotidienne de l'assistant IA est atteinte. Réessayez demain.") { super(message); this.name = "AiQuotaError"; }
}

function getHealth() {
  if (!global.__bgGeminiHealth) global.__bgGeminiHealth = {};
  return global.__bgGeminiHealth;
}

async function loadHealth() {
  const health = getHealth();
  try {
    const doc = await (await getDb()).collection("ai_state").findOne({ _id: "models" as never });
    if (doc && doc.health && typeof doc.health === "object") Object.assign(health, doc.health);
  } catch { /* La mémoire reste utilisable si MongoDB est momentanément indisponible. */ }
  return health;
}

async function saveHealth() {
  try { await (await getDb()).collection("ai_state").updateOne({ _id: "models" as never }, { $set: { health: getHealth(), updatedAt: new Date() } }, { upsert: true }); }
  catch { /* L'état mémoire reste actif pour l'instance courante. */ }
}

function isTextModel(name: string) {
  const n = name.toLowerCase();
  return !/(embedding|imagen|image|tts|audio|live|veo|aqa|robotics|computer-use)/.test(n);
}

function sortModels(names: string[]) {
  const stable = names.filter((n) => !/(preview|exp)/i.test(n));
  const experimental = names.filter((n) => /(preview|exp)/i.test(n));
  const rank = (n: string) => /flash-lite/i.test(n) ? 0 : /flash/i.test(n) ? 1 : /pro/i.test(n) ? 2 : 3;
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const sort = (a: string, b: string) => rank(a) - rank(b) || collator.compare(b, a);
  return [...stable.sort(sort), ...experimental.sort(sort)];
}

export async function discoverModels(force = false): Promise<string[]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiConfigError("Clé GEMINI_API_KEY absente. Ajoutez-la aux variables d'environnement du serveur.");
  if (!force && global.__bgGeminiModels && now() - global.__bgGeminiModels.at < CACHE_MS) return global.__bgGeminiModels.names;
  let response: Response;
  try { response = await fetch(`${API}/models?key=${encodeURIComponent(key)}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) }); }
  catch { throw new AiUnavailableError("Impossible de contacter Gemini pour détecter les modèles disponibles."); }
  if (response.status === 400 || response.status === 401 || response.status === 403) throw new AiConfigError();
  if (!response.ok) throw new AiUnavailableError("Impossible de récupérer la liste des modèles Gemini.");
  const data = await response.json() as ModelList;
  const names = (data.models || []).filter((m) => m.supportedGenerationMethods?.includes("generateContent") && isTextModel(m.name)).map((m) => safeModelName(m.name));
  const ordered = sortModels([...new Set(names)]);
  if (!ordered.length) throw new AiUnavailableError("Aucun modèle Gemini compatible avec la génération de texte n'est disponible.");
  global.__bgGeminiModels = { at: now(), names: ordered };
  return ordered;
}

export async function getAiStatus(preferredModel = "") {
  const keyConfigured = Boolean(process.env.GEMINI_API_KEY);
  let models: string[] = [];
  let detectionError = "";
  if (keyConfigured) {
    try { models = await discoverModels(); }
    catch (e) { detectionError = e instanceof Error ? e.message : "Détection impossible."; }
  }
  const health = await loadHealth();
  const db = await getDb();
  const day = new Date().toISOString().slice(0, 10);
  const usage = await db.collection("ai_usage").findOne({ _id: day as never });
  const state = await db.collection("ai_state").findOne({ _id: "models" as never });
  const preferred = preferredModel.trim() || process.env.GEMINI_MODELS?.split(",")[0]?.trim() || "";
  const preferredName = preferred.replace(/^models\//, "");
  const ordered = preferred ? [preferredName, ...models.filter((m) => m !== preferredName)] : models;
  const detected = new Set(models);
  return {
    keyConfigured,
    detectionError,
    models: ordered.map((name) => {
      const s = health[name] || {};
      const until = Math.max(s.unavailableUntil || 0, s.pausedUntil || 0);
      return { name, status: !detected.has(name) ? "non détecté" : s.unavailableUntil && s.unavailableUntil > now() ? "indisponible" : s.pausedUntil && s.pausedUntil > now() ? "en pause" : "OK", until: until > now() ? new Date(until).toISOString() : null, reason: s.reason || "" };
    }),
    lastUsedModel: typeof state?.lastUsedModel === "string" ? state.lastUsedModel : "",
    callsToday: Number(usage?.total || 0),
    adminCallsToday: Number(usage?.admin || 0),
    clientCallsToday: Number(usage?.clientsTotal || 0),
  };
}

export async function consumeAiQuota(kind: "admin" | "client", identity: string, limits: AiSettings) {
  const db = await getDb();
  const day = new Date().toISOString().slice(0, 10);
  const clientHash = createHash("sha256").update(identity).digest("hex").slice(0, 24);
  const clientField = `clients.${clientHash}`;
  const kindField = kind === "admin" ? "admin" : "clientsTotal";
  const limit = kind === "admin" ? limits.adminDailyLimit : limits.customerDailyLimit;
  const filter: Record<string, unknown> = { _id: day, total: { $lt: limits.globalDailyLimit }, [kindField]: { $lt: limit } };
  if (kind === "client") filter.$or = [{ [clientField]: { $exists: false } }, { [clientField]: { $lt: limits.customerDailyLimit } }];
  const update: Record<string, unknown> = { $inc: { total: 1, [kindField]: 1, ...(kind === "client" ? { [clientField]: 1 } : {}) }, $setOnInsert: { createdAt: new Date() } };
  const result = await db.collection("ai_usage").updateOne(filter as never, update as never);
  if (result.matchedCount) return;
  const existing = await db.collection("ai_usage").findOne({ _id: day as never });
  if (!existing) {
    try { await db.collection("ai_usage").insertOne({ _id: day as never, total: 1, admin: kind === "admin" ? 1 : 0, clientsTotal: kind === "client" ? 1 : 0, clients: kind === "client" ? { [clientHash]: 1 } : {}, createdAt: new Date() }); return; }
    catch { /* Une autre requête a créé le compteur ; la vérification ci-dessous renverra une limite si nécessaire. */ }
    const retry = await db.collection("ai_usage").updateOne(filter as never, update as never);
    if (retry.matchedCount) return;
  }
  throw new AiQuotaError();
}

function retryDelayMs(errorText: string) {
  const match = errorText.match(/retryDelay\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i);
  if (match) return Math.max(60_000, Number(match[1]) * 1000);
  if (/per day|daily|per_day|daily limit/i.test(errorText)) return 6 * 60 * 60 * 1000;
  return 60_000;
}

type GeminiImageInput = { mimeType: string; data: string };

async function requestModel(model: string, system: string, prompt: string, jsonMode: boolean, images: GeminiImageInput[] = [], responseSchema?: object) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiConfigError("Clé GEMINI_API_KEY absente.");
  const call = (schema?: object) => fetch(`${API}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(schema ? 40_000 : 25_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }, ...images.map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.data } }))] }],
      // Sortie structurée : le modèle est contraint de respecter les noms de champs (plus de « label » absent ou renommé).
      generationConfig: { temperature: 0.1, ...(jsonMode ? { responseMimeType: "application/json" } : {}), ...(jsonMode && schema ? { responseSchema: schema } : {}) },
    }),
  });
  let response = await call(responseSchema);
  // Certains modèles refusent un schéma : on retente une fois sans schéma (le JSON reste validé côté serveur).
  if (response.status === 400 && responseSchema) response = await call(undefined);
  const raw = await response.text();
  if (!response.ok) {
    const message = raw.slice(0, 2500);
    const error = new Error(message) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  const data = JSON.parse(raw) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
}

export async function generateText(input: { system: string; prompt: string; preferredModel?: string }) {
  return generate(input, false);
}

export async function generateMultimodalText(input: { system: string; prompt: string; images: GeminiImageInput[]; preferredModel?: string }) {
  return generate(input, false);
}

function parseJsonCandidate(text: string): unknown | null {
  const cleaned = text.trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  try { return JSON.parse(cleaned) as unknown; } catch { /* Essai d'extraction ci-dessous. */ }
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first >= 0 && last > first) {
    try { return JSON.parse(cleaned.slice(first, last + 1)) as unknown; } catch { /* Réponse invalide. */ }
  }
  return null;
}

async function generate(input: { system: string; prompt: string; preferredModel?: string; images?: GeminiImageInput[]; responseSchema?: object }, jsonMode: boolean, validateJson?: (value: unknown) => boolean) {
  let candidates: string[];
  try { candidates = await discoverModels(); }
  catch (e) { if (e instanceof AiConfigError || e instanceof AiUnavailableError) throw e; throw new AiUnavailableError(); }
  const envPreferred = process.env.GEMINI_MODELS?.split(",").map((v) => v.trim().replace(/^models\//, "")).filter(Boolean) || [];
  const preferred = [input.preferredModel, ...envPreferred].filter((v): v is string => Boolean(v)).map((v) => v.replace(/^models\//, ""));
  candidates = [...new Set([...preferred, ...candidates])];
  const health = await loadHealth();
  const queue = candidates.filter((name) => (health[name]?.unavailableUntil || 0) <= now() && (health[name]?.pausedUntil || 0) <= now());
  if (!queue.length) {
    const waits = candidates.map((n) => ({ n, s: health[n] || {} })).filter(({ s }) => (s.unavailableUntil || 0) > now() || (s.pausedUntil || 0) > now());
    const quota = waits.length > 0 && waits.every(({ s }) => /quota/i.test(s.reason || ""));
    const until = Math.min(...waits.map(({ s }) => Math.max(s.unavailableUntil || 0, s.pausedUntil || 0)));
    const when = Number.isFinite(until) ? ` Réessayez vers ${new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lome" }).format(new Date(until))}.` : "";
    if (quota) throw new AiQuotaError(`Le quota de tous les modèles Gemini disponibles est atteint.${when} Aucun autre fournisseur d'IA n'est configuré sur ce site.`);
    throw new AiUnavailableError(`Aucun modèle Gemini n'est disponible pour le moment.${when}`);
  }
  let lastError: unknown;
  let sawQuota = false;
  let attempts = 0;
  for (const model of queue) {
    if (attempts >= 6) break;
    const started = now();
    // Une réponse structurée invalide est retentée une fois, puis on passe au modèle suivant.
    for (let modelTry = 0; modelTry < (jsonMode ? 2 : 1) && attempts < 6; modelTry++) {
      attempts += 1;
      try {
        const retryPrompt = modelTry === 0 || !jsonMode
          ? input.prompt
          : `${input.prompt}\n\nIMPORTANT : ta réponse précédente n'était pas un JSON valide conforme au schéma demandé. Réponds uniquement avec un objet JSON valide, sans Markdown, sans commentaire ni texte avant ou après.`;
        const text = await requestModel(model, input.system, retryPrompt, jsonMode, input.images || [], input.responseSchema);
        if (jsonMode) {
          const value = parseJsonCandidate(text);
          if (value === null || (validateJson && !validateJson(value))) {
            lastError = new Error("Réponse structurée invalide");
            continue;
          }
        }
        await (await getDb()).collection("ai_state").updateOne(
          { _id: "models" as never },
          { $set: { lastUsedModel: model, lastUsedAt: new Date(), health } },
          { upsert: true }
        );
        console.info(`[Assistant IA] type=${jsonMode ? "json" : "text"} model=${model} duration_ms=${now() - started} result=success`);
        return jsonMode ? JSON.stringify(parseJsonCandidate(text)) : text;
      } catch (e) {
        lastError = e;
        const status = (e as Error & { status?: number }).status;
        console.warn(`[Assistant IA] model=${model} duration_ms=${now() - started} status=${status || "timeout"} result=failure`);
        // 401/403, ou 400 « clé invalide » : problème de configuration. Un autre 400 ne concerne que ce modèle : on passe au suivant.
        if (status === 401 || status === 403 || (status === 400 && /api key|api_key|permission/i.test(String((e as Error).message)))) throw new AiConfigError();
        if (status === 400) { /* requête refusée : ne met pas le modèle en pause */ }
        else if (status === 404) health[model] = { unavailableUntil: now() + 24 * 60 * 60 * 1000, reason: "Modèle introuvable ou retiré" };
        else if (status === 429) { sawQuota = true; health[model] = { pausedUntil: now() + retryDelayMs(String((e as Error).message)), reason: "Quota ou débit dépassé" }; }
        else if (status === 500 || status === 503 || !status) health[model] = { pausedUntil: now() + 30_000, reason: "Erreur temporaire ou délai dépassé" };
        else health[model] = { pausedUntil: now() + 30_000, reason: "Erreur temporaire" };
        await saveHealth();
        // Les erreurs de quota/service passent directement au modèle suivant.
        break;
      }
    }
    // Une sortie JSON invalide n'est pas une panne du modèle : on essaie le suivant.
  }
  if (lastError instanceof AiConfigError) throw lastError;
  if (sawQuota) throw new AiQuotaError("Quota Gemini atteint sur les modèles essayés. Réessayez plus tard : aucun autre fournisseur d'IA n'est configuré sur ce site.");
  throw new AiUnavailableError("L'assistant rencontre momentanément une difficulté. Réessayez dans un instant.");
}

export async function generateJson<T>(input: { system: string; prompt: string; schema: z.ZodType<T, z.ZodTypeDef, any>; preferredModel?: string; responseSchema?: object }): Promise<T> {
  const raw = await generate(input, true, (value) => input.schema.safeParse(value).success);
  let parsed: unknown;
  parsed = parseJsonCandidate(raw);
  if (parsed === null) throw new AiUnavailableError("L'assistant n'a pas pu traiter cette réponse. Réessayez simplement.");
  const checked = input.schema.safeParse(parsed);
  if (!checked.success) throw new AiUnavailableError("La réponse de l'assistant ne respecte pas la structure attendue. Reformulez votre demande.");
  return checked.data;
}


type SearchCitation = { title: string; url: string };
type SearchImageCandidate = { title: string; url: string };

/** Recherche web par ancrage Google Search (outil `google_search` de generateContent).
 *  `searchPerformed` n'est vrai que si Gemini a réellement renvoyé des requêtes ou des sources : sinon la réponse
 *  vient des seules connaissances du modèle et l'interface doit le dire. */
export async function generateSearchResponse(input: { prompt: string; images?: GeminiImageInput[]; preferredModel?: string }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiConfigError("Clé GEMINI_API_KEY absente.");
  let models: string[] = [];
  try { models = await discoverModels(); } catch (e) { if (e instanceof AiConfigError) throw e; }
  const env = process.env.GEMINI_MODELS?.split(",").map((v) => v.trim().replace(/^models\//, "")).filter(Boolean) || [];
  const health = await loadHealth();
  const queue = [...new Set([input.preferredModel?.replace(/^models\//, ""), ...env, ...models])].filter((m): m is string => Boolean(m))
    .filter((m) => (health[m]?.unavailableUntil || 0) <= now() && (health[m]?.pausedUntil || 0) <= now() && !/lite/i.test(m));
  let lastStatus = 0; let lastDetail = ""; let data: GroundedResponse | null = null; let usedModel = "";
  for (const model of queue.slice(0, 4)) {
    let response: Response;
    try {
      response = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: input.prompt }, ...(input.images || []).map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.data } }))] }],
          tools: [{ google_search: {} }], generationConfig: { temperature: 0.2 },
        }),
      });
    } catch { lastDetail = "La recherche Gemini n'a pas pu être contactée."; continue; }
    const raw = await response.text();
    if (response.ok) { data = JSON.parse(raw) as GroundedResponse; usedModel = model; break; }
    lastStatus = response.status; lastDetail = raw.slice(0, 600);
    try { lastDetail = String((JSON.parse(raw) as { error?: { message?: string } }).error?.message || lastDetail); } catch { /* réponse non JSON */ }
    if (response.status === 401 || response.status === 403) throw new AiConfigError("La clé Gemini ne permet pas la recherche web. Vérifiez les accès de votre projet Google AI.");
    if (response.status === 429) { health[model] = { pausedUntil: now() + retryDelayMs(lastDetail), reason: "Quota ou débit dépassé" }; await saveHealth(); }
  }
  if (!data) {
    if (lastStatus === 429) throw new AiQuotaError("Le quota de recherche web est atteint sur les modèles disponibles. Réessayez plus tard, ou désactivez la recherche web pour une réponse sans Internet.");
    throw new AiUnavailableError(`Recherche web indisponible : ${lastDetail.slice(0, 300) || "aucun modèle n'a répondu."}`);
  }
  const cand = data.candidates?.[0];
  const reply = (cand?.content?.parts || []).map((p) => p.text || "").join("").trim();
  if (!reply) throw new AiUnavailableError("Gemini n'a pas renvoyé de résultat de recherche exploitable.");
  const meta = cand?.groundingMetadata;
  const citations: SearchCitation[] = [];
  for (const chunk of meta?.groundingChunks || []) {
    const url = chunk.web?.uri;
    if (url && /^https?:\/\//i.test(url)) citations.push({ title: (chunk.web?.title || new URL(url).hostname).slice(0, 160), url });
  }
  const sources = [...new Map(citations.map((c) => [c.url, c])).values()].slice(0, 8);
  const queries = (meta?.webSearchQueries || []).filter((q): q is string => typeof q === "string").slice(0, 6);
  const searchPerformed = queries.length > 0 || sources.length > 0;
  await (await getDb()).collection("ai_state").updateOne({ _id: "models" as never }, { $set: { lastUsedModel: usedModel, lastUsedAt: new Date() } }, { upsert: true });
  return { reply, imageSearchWidget: "", imageCandidates: [] as SearchImageCandidate[], citations: sources, model: usedModel, searchPerformed, searchQueries: queries };
}
type GroundedResponse = { candidates?: { content?: { parts?: { text?: string }[] }; groundingMetadata?: { webSearchQueries?: unknown[]; groundingChunks?: { web?: { uri?: string; title?: string } }[] } }[] };
