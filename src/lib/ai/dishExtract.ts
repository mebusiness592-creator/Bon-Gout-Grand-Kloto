/**
 * Extraction fiable des plats : le modèle IA produit une sortie structurée stricte, puis CE module la vérifie
 * contre le texte réellement saisi par l'administrateur (aucune dépendance : fonctions pures, testables hors ligne).
 *
 * Règles :
 *  - un nom, un prix ou un statut de gratuité n'existe que s'il figure dans le texte de l'administrateur ;
 *  - un titre de rubrique ou une consigne n'est JAMAIS un élément du menu ;
 *  - un élément rangé dans la mauvaise rubrique par l'IA est replacé dans celle où le texte le liste ;
 *  - un élément listé dans le texte mais oublié par l'IA est ajouté ; les noms gardent l'orthographe du texte.
 */
export type Section = "variants" | "sauces" | "extras" | "drinks";
export const SECTIONS: Section[] = ["variants", "sauces", "extras", "drinks"];
export const SECTION_LABEL: Record<Section, string> = { variants: "variantes", sauces: "sauces", extras: "viandes / poissons / accompagnements", drinks: "boissons" };

export type Parsed = { label: string; free?: boolean; priceMin?: number; priceMax?: number };
export type ParsedSource = {
  name?: string; description?: string;
  sections: Record<Section, Parsed[]>;
  sectionPrice: Partial<Record<Section, { min: number; max?: number }>>;
  globalFreeSauces: boolean;
};
export type AiItem = { label: string; description: string; priceMin: number | null; priceMax: number | null; free?: boolean; requiredForOrder?: boolean; portionFormats: { name: string; price: number | null }[] };
export type AiDishLike = { name: string; description: string; variants: AiItem[]; sauces: AiItem[]; extras: AiItem[]; drinks: AiItem[] };

/** Minuscules, sans accents ni ligatures, apostrophes unifiées : sert uniquement aux comparaisons. */
export const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/gi, "oe").replace(/[’‘`´]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();

const stripDeco = (s: string) => s.replace(/\*\*|__|`/g, "").replace(/^[\s>#]+/, "").trim();
const BULLET = /^\s*(?:[-*•–—▪●]|\d+\s*[.)])\s+/;
const isBullet = (s: string) => BULLET.test(s);
const toInt = (s: string) => Number(s.replace(/[\s.,\u00a0\u202f]/g, ""));

/** Consignes adressées à l'IA : jamais des éléments du menu. */
const INSTRUCTION = /^(?:creer|cree|creez|creation|proposer|propose|ajouter|ajoute|prevoir|prevois|ne\s|n'|aucun|aucune|neant|non\b|a definir|a completer|important|remarque|note\b|attention|verifier|verifie|respecter|respecte|utiliser|utilise|mettre|mets|laisser|laisse|prepare|preparer|attends|attendre|doit|doivent|les prix|le prix|chaque|pour chaque|pour chacune|tout|toute|tous|toutes|merci|exemple|test)\b/;
const INSTRUCTION_ANYWHERE = /\b(?:ne cree|ne transforme|n'invente|n'ajoute|ne laisse|ne valide|doit etre|doivent etre|doivent rester|a completer manuellement|prix minimum|prix maximum|attends ma confirmation|prepare uniquement)\b/;

const SECTION_WORDS = "(?:(variantes|declinaisons)|(sauces)|(viandes(?:\\s*(?:et|/|ou|,)\\s*poissons)?|poissons(?:\\s*(?:et|/|ou|,)\\s*viandes)?|supplements|accompagnements|garnitures)|(boissons))";
const QUALIFIERS = "(?:\\s+(?:gratuites?|payantes?|payants?|incluses?|inclus|offertes?|au choix|disponibles|proposees?|proposes?|supplementaires|facultatives?|facultatifs?|obligatoires?))*";
const HEADING = new RegExp(`^(?:les\\s+)?${SECTION_WORDS}${QUALIFIERS}\\s*(\\([^)]*\\))?$`);
const STOP_HEADING = /^(?:important|regles?|consignes?|instructions?|remarques?|notes?|prix|gestion des prix|description|specialites?|categories?|plat|nom|nom du plat|images?|photos?|videos?|formules?|portions?|tests?|resultat attendu|erreurs?)$/;

type Heading = { kind: "section"; section: Section; free?: boolean; price?: { min: number; max?: number }; inline: string } | { kind: "stop" };

function headingOf(raw: string): Heading | null {
  const t0 = stripDeco(raw).replace(/^\d+\s*[.)]\s*/, "").replace(/[*_]+$/g, "").trim();
  if (!t0) return null;
  const colon = t0.search(/[:：]/);
  const pre = colon >= 0 ? t0.slice(0, colon) : t0;
  const inline = colon >= 0 ? t0.slice(colon + 1).trim() : "";
  const p = norm(pre).replace(/[.\s]+$/, "").replace(/\s+du\s+plat$/, "");
  // « Accompagnements (boissons) » / « Accompagnements (viandes et poissons) »
  const acc = /^accompagnements?\s*\(\s*(boissons?|viandes?[^)]*|poissons?[^)]*)\)$/.exec(p);
  let section: Section | null = null;
  let m: RegExpExecArray | null = null;
  if (acc) section = /^boisson/.test(acc[1]) ? "drinks" : "extras";
  else if ((m = HEADING.exec(p))) section = m[1] ? "variants" : m[2] ? "sauces" : m[3] ? "extras" : "drinks";
  if (section) {
    const free = /\b(gratuit|inclus|offert)/.test(p) ? true : /\bpayant/.test(p) ? false : undefined;
    const parenthesis = /\(([^)]*)\)/.exec(pre)?.[1] || "";
    const price = parseMoney(parenthesis) || undefined;
    return { kind: "section", section, ...(free === undefined ? {} : { free }), ...(price ? { price } : {}), inline };
  }
  if (STOP_HEADING.test(p) && (colon >= 0 || p === t0.toLowerCase())) return { kind: "stop" };
  return null;
}

/** Montants FCFA présents dans un texte : « 500 à 5 000 FCFA », « 1500 F », « 500-5000 FCFA ». Exige une devise. */
export function parseMoney(text: string): { min: number; max?: number } | null {
  const t = text.replace(/\u00a0|\u202f/g, " ");
  const num = "(\\d{1,3}(?:[ .]\\d{3})+|\\d+)";
  const cur = "(?:fcfa|f\\s*cfa|cfa|francs?|f)\\b";
  const range = new RegExp(`${num}\\s*(?:fcfa|f\\s*cfa|cfa|francs?|f)?\\s*(?:à|a|-|–|—|et|jusqu'à)\\s*${num}\\s*${cur}`, "i").exec(t);
  if (range) { const min = toInt(range[1]), max = toInt(range[2]); if (max > min) return { min, max }; if (max === min) return { min }; }
  const single = new RegExp(`${num}\\s*${cur}`, "i").exec(t);
  if (single) return { min: toInt(single[1]) };
  return null;
}

function parseItemLine(raw: string, sectionFree?: boolean): Parsed | null {
  let t = stripDeco(raw).replace(BULLET, "").replace(/^\*+|\*+$/g, "").trim();
  if (!t) return null;
  const n = norm(t);
  if (INSTRUCTION.test(n) || INSTRUCTION_ANYWHERE.test(n)) return null;
  const freeMark = /\b(gratuit(?:e|es|s)?|inclus(?:e|es)?|offert(?:e|es)?|sans supplement)\b/.test(n);
  const paidMark = /\b(payant(?:e|es|s)?|supplement payant)\b/.test(n);
  const money = parseMoney(t);
  // le libellé s'arrête au premier séparateur suivi d'un prix, d'un statut ou d'une parenthèse
  const cut = t.search(/\s*[:：]\s*(?=\d|gratuit|inclus|offert|payant|suppl|sans\b)|\s+[-–—]\s+(?=\d|gratuit|inclus|offert|payant|suppl|sans\b)|\s*\(|\s+\d[\d\s.]*\s*(?:fcfa|f\s*cfa|cfa|francs?|f)\b/i);
  let label = (cut >= 0 ? t.slice(0, cut) : t).replace(/\s*[:：]\s*$/, "").replace(/[.\s]+$/, "").replace(/\s+/g, " ").trim();
  label = label.replace(/\s*[:–—-]?\s*(?:gratuit(?:e|es|s)?|inclus(?:e|es)?|offert(?:e|es)?|payant(?:e|es|s)?)$/i, "").trim();
  if (label.length < 2 || label.length > 70 || label.split(/\s+/).length > 8 || /[:：]$/.test(label)) return null;
  const free = paidMark ? false : freeMark ? true : sectionFree;
  return { label, ...(free === undefined ? {} : { free }), ...(money ? { priceMin: money.min, ...(money.max ? { priceMax: money.max } : {}) } : {}) };
}

export function parseSource(text: string): ParsedSource {
  const sections: Record<Section, Parsed[]> = { variants: [], sauces: [], extras: [], drinks: [] };
  const sectionPrice: ParsedSource["sectionPrice"] = {};
  let cur: Section | null = null; let curFree: boolean | undefined; let got = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!stripDeco(line)) { if (cur && got > 0) cur = null; continue; }
    const h = headingOf(line);
    if (h) {
      if (h.kind === "stop") { cur = null; continue; }
      cur = h.section; curFree = h.free; got = 0;
      if (h.price) sectionPrice[h.section] = h.price;
      if (h.inline) {
        for (const part of h.inline.split(/[;,]/)) { const it = parseItemLine(part, curFree); if (it) { sections[cur].push(it); got++; } }
      }
      continue;
    }
    if (!cur) continue;
    const it = parseItemLine(line, curFree);
    if (it) { sections[cur].push(it); got++; }
    else if (!isBullet(line)) cur = null; // une phrase libre termine la liste
  }
  const name = /^[\s*#>-]*(?:plat|nom(?:\s+du\s+plat)?)\s*[:：]\s*(.+?)\s*$/im.exec(text)?.[1]?.replace(/\*+/g, "").replace(/[.\s]+$/, "").trim();
  const description = /^[\s*#>-]*description(?:\s+du\s+plat)?\s*[:：]\s*(.+?)\s*$/im.exec(text)?.[1]?.replace(/\*+/g, "").trim();
  // Une fourchette formulée en phrase (« pour chacune des variantes, prix minimum… prix maximum… »)
  // s'applique à tous les éléments de cette rubrique, même si Gemini ne renvoie que le minimum.
  const sectionTerms: Record<Section, string> = {
    variants: "variantes?|declinaisons?",
    sauces: "sauces?",
    extras: "viandes?(?:\\s+et\\s+poissons?)?|poissons?(?:\\s+et\\s+viandes?)?|accompagnements?",
    drinks: "boissons?",
  };
  for (const section of SECTIONS) {
    const term = sectionTerms[section];
    const scoped = new RegExp(`(?:pour\\s+(?:chaque|chacune|chacun)\\s+(?:(?:des?|les)\\s+)?(?:\\w+\\s+)?(?:${term})|(?:${term})[^\\n]{0,100}\\bchacun(?:e)?\\b)[\\s\\S]{0,180}`, "i").exec(text);
    if (!scoped) continue;
    const local = scoped[0];
    const min = /prix\s+minimum[^0-9]{0,20}(\d[\d\s.\u00a0\u202f]*)/i.exec(local);
    const max = /prix\s+maximum[^0-9]{0,20}(\d[\d\s.\u00a0\u202f]*)/i.exec(local);
    if (min && max) {
      const minValue = toInt(min[1]), maxValue = toInt(max[1]);
      if (Number.isFinite(minValue) && Number.isFinite(maxValue) && maxValue >= minValue) sectionPrice[section] = { min: minValue, max: maxValue };
    }
  }
  const globalFreeSauces = /\bsauces?\b[^.\n]{0,40}\b(?:gratuit|inclus)/i.test(norm(text)) && !/\bsauces?\b[^.\n]{0,40}\bpayant/i.test(norm(text));
  return { ...(name ? { name } : {}), ...(description ? { description } : {}), sections, sectionPrice, globalFreeSauces };
}

const tokens = (s: string) => norm(s).replace(/[^a-z0-9' ]/g, " ").split(/\s+/).map((w) => w.replace(/^d'|^l'/, "").replace(/s$/, "")).filter((w) => w.length > 1);
function similarity(a: string, b: string): number {
  const na = norm(a).replace(/[^a-z0-9]/g, ""), nb = norm(b).replace(/[^a-z0-9]/g, "");
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = new Set(tokens(a)), tb = new Set(tokens(b));
  if (!ta.size || !tb.size) return 0;
  let common = 0; for (const w of ta) if (tb.has(w)) common++;
  return common / Math.max(ta.size, tb.size);
}
const bestMatch = (label: string, list: Parsed[], used?: Set<number>): { p: Parsed; i: number } | null => {
  let best: { p: Parsed; i: number; s: number } | null = null;
  list.forEach((p, i) => { if (used?.has(i)) return; const s = similarity(label, p.label); if (s >= 0.75 && (!best || s > best.s)) best = { p, i, s }; });
  return best;
};
const matchesAny = (label: string, list: Parsed[]) => bestMatch(label, list) !== null;

/** Consigne, titre de rubrique ou phrase : jamais un élément du menu, même si l'IA l'a renvoyé comme tel. */
export function isNonItem(label: string): boolean {
  const n = norm(label);
  return !n || INSTRUCTION.test(n) || INSTRUCTION_ANYWHERE.test(n) || headingOf(label) !== null || label.trim().split(/\s+/).length > 8;
}

/** Part des mots du libellé retrouvés dans le texte source. */
function traceable(label: string, srcNorm: string): number {
  const ws = tokens(label); if (!ws.length) return 0;
  const hay = new Set(tokens(srcNorm));
  return ws.filter((w) => hay.has(w)).length / ws.length;
}
const numbersIn = (text: string) => new Set((text.match(/\d[\d\s.\u00a0\u202f]*\d|\d/g) || []).map((x) => toInt(x)).filter((n) => Number.isFinite(n)));
const upper = (s: string) => s.toLocaleUpperCase("fr-FR");

/** `single` = le texte décrit un seul plat : les éléments oubliés sont alors ajoutés et le nom / la description du texte priment. */
export function reconcileDish<T extends AiDishLike>(d: T, source: string, opts: { single?: boolean } = {}): { dish: T; warnings: string[] } {
  const single = opts.single !== false;
  const parsed = parseSource(source);
  const srcNorm = norm(source);
  const nums = numbersIn(source);
  const warnings: string[] = [];
  const keep = (list: AiItem[], s: Section) => list.filter((x) => {
    if (!x.label.trim() || !isNonItem(x.label)) return true;
    warnings.push(`« ${upper(x.label.trim())} » (${SECTION_LABEL[s]}) est une consigne ou un titre, pas un élément du menu : retiré.`);
    return false;
  });
  const lists: Record<Section, AiItem[]> = { variants: keep(d.variants, "variants"), sauces: keep(d.sauces, "sauces"), extras: keep(d.extras, "extras"), drinks: keep(d.drinks, "drinks") };

  // 1. Un élément rangé dans la mauvaise rubrique est replacé là où le texte le liste.
  for (const s of SECTIONS) for (const item of [...lists[s]]) {
    if (!item.label.trim() || matchesAny(item.label, parsed.sections[s])) continue;
    const other = SECTIONS.find((o) => o !== s && matchesAny(item.label, parsed.sections[o]));
    if (single && other) { lists[s] = lists[s].filter((x) => x !== item); lists[other].push(item); warnings.push(`« ${upper(item.label)} » était classé dans « ${SECTION_LABEL[s]} » : replacé dans « ${SECTION_LABEL[other]} », comme dans votre texte.`); }
  }

  const out = {} as Record<Section, AiItem[]>;
  for (const s of SECTIONS) {
    const used = new Set<number>(); const seen = new Set<string>(); const result: AiItem[] = [];
    const push = (item: AiItem) => { const k = norm(item.label); if (seen.has(k)) return; seen.add(k); result.push(item); };
    for (const item of lists[s]) {
      const label = item.label.trim();
      if (!label) continue; // jamais d'élément « Sans nom » : le nom doit exister
      const m = bestMatch(label, parsed.sections[s], used);
      let p: Parsed | undefined;
      if (m) { used.add(m.i); p = m.p; }
      else if (traceable(label, srcNorm) < 0.8) { warnings.push(`« ${upper(label)} » ne figure pas dans votre texte : élément retiré pour ne rien inventer.`); continue; }
      push(finalize(s, { ...item, label: p ? p.label : label }, p, parsed, nums, warnings));
    }
    if (single) parsed.sections[s].forEach((p, i) => {
      if (used.has(i) || lists[s].some((x) => similarity(x.label, p.label) >= 0.75)) return;
      warnings.push(`« ${upper(p.label)} » figure dans votre texte (${SECTION_LABEL[s]}) mais l'IA l'avait oublié : ajouté.`);
      push(finalize(s, { label: p.label, description: "", priceMin: null, priceMax: null, portionFormats: [] }, p, parsed, nums, warnings));
    });
    out[s] = result;
  }

  const name = single && parsed.name && norm(parsed.name) !== norm(d.name) ? parsed.name : d.name;
  const description = single && parsed.description ? parsed.description : d.description;
  return { dish: { ...d, name: name.trim() ? upper(name.trim()) : "", description, variants: out.variants, sauces: out.sauces, extras: out.extras, drinks: out.drinks }, warnings };
}

function finalize(s: Section, item: AiItem, p: Parsed | undefined, parsed: ParsedSource, nums: Set<number>, warnings: string[]): AiItem {
  const next: AiItem = { ...item, label: upper(item.label.trim()) };
  // Prix : celui de la ligne du texte, sinon celui de la rubrique, sinon celui de l'IA SEULEMENT s'il figure dans le texte.
  const section = parsed.sectionPrice[s];
  if (p?.priceMin !== undefined) { next.priceMin = p.priceMin; next.priceMax = p.priceMax ?? null; }
  else if (section) { next.priceMin = section.min; next.priceMax = section.max ?? null; }
  else {
    const bad = [item.priceMin, item.priceMax].some((v) => typeof v === "number" && !nums.has(v));
    if (bad) { next.priceMin = null; next.priceMax = null; warnings.push(`Prix de « ${next.label} » retiré : il ne figure pas dans votre texte.`); }
  }
  // Gratuité : jamais déduite. Variantes : sans objet.
  if (s === "variants") delete next.free;
  else if (s === "sauces") {
    const explicit = p?.free ?? (parsed.globalFreeSauces ? true : undefined);
    if (explicit === undefined) delete next.free; else next.free = explicit;
  } else next.free = p?.free === true;
  if (next.free === true) { next.priceMin = null; next.priceMax = null; }
  return next;
}
