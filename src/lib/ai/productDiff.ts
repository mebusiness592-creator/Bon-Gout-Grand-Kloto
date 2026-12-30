/** Comparaison avant / après d'une retouche de plat (fonctions pures). */
export type FieldChange = { field: string; label: string; status: "added" | "modified" | "removed"; before: unknown; after: unknown; details: string[] };

export const FIELD_LABEL: Record<string, string> = {
  name: "Nom du plat", description: "Description", priceText: "Prix du plat", variants: "Variantes (ancien format)",
  optionGroups: "Variantes, sauces, viandes/poissons et boissons", portionFormats: "Formats de portions", composedDishes: "Plats déjà composés",
};
/** Toujours conservés par une retouche IA : le schéma serveur ne permet pas de les modifier. */
export const ALWAYS_KEPT = ["Images", "Vidéos", "Spécialités", "Disponibilité et paramètres du plat"];

const empty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
type Item = { id?: string; label?: string; priceMin?: number | null; priceMax?: number | null; free?: boolean; description?: string };
type Group = { id?: string; label?: string; items?: Item[] };

function priceText(i: Item) { return i.free ? "gratuit" : typeof i.priceMin === "number" ? (typeof i.priceMax === "number" && i.priceMax !== i.priceMin ? `${i.priceMin}–${i.priceMax} FCFA` : `${i.priceMin} FCFA`) : "prix à compléter"; }

function groupDetails(before: Group[], after: Group[]): string[] {
  const out: string[] = [];
  const gB = new Map(before.map((g) => [g.id ?? g.label ?? "", g])), gA = new Map(after.map((g) => [g.id ?? g.label ?? "", g]));
  for (const [k, g] of gA) {
    const old = gB.get(k);
    if (!old) { out.push(`Rubrique ajoutée : ${g.label} (${(g.items || []).map((i) => i.label).join(", ")})`); continue; }
    const iB = new Map((old.items || []).map((i) => [i.id ?? i.label ?? "", i])), iA = new Map((g.items || []).map((i) => [i.id ?? i.label ?? "", i]));
    for (const [ik, it] of iA) {
      const o = iB.get(ik);
      if (!o) out.push(`${g.label} — ajouté : ${it.label} (${priceText(it)})`);
      else if (!same(o, it)) {
        const parts: string[] = [];
        if (o.label !== it.label) parts.push(`nom « ${o.label} » → « ${it.label} »`);
        if (priceText(o) !== priceText(it)) parts.push(`prix ${priceText(o)} → ${priceText(it)}`);
        if ((o.description || "") !== (it.description || "")) parts.push("description modifiée");
        out.push(`${g.label} — modifié : ${it.label}${parts.length ? ` (${parts.join(" ; ")})` : ""}`);
      }
    }
    for (const [ik, it] of iB) if (!iA.has(ik)) out.push(`${g.label} — supprimé : ${it.label}`);
  }
  for (const [k, g] of gB) if (!gA.has(k)) out.push(`Rubrique supprimée : ${g.label}`);
  return out;
}

export function diffProduct(before: Record<string, unknown>, after: Record<string, unknown>, keys: string[]): { changes: FieldChange[]; kept: string[] } {
  const changes: FieldChange[] = [];
  for (const field of keys) {
    const b = before[field], a = after[field];
    if (same(b, a)) continue; // une valeur identique n'est pas une modification
    const status: FieldChange["status"] = empty(b) && !empty(a) ? "added" : !empty(b) && empty(a) ? "removed" : "modified";
    const details = field === "optionGroups" ? groupDetails(Array.isArray(b) ? b as Group[] : [], Array.isArray(a) ? a as Group[] : []) : [];
    changes.push({ field, label: FIELD_LABEL[field] || field, status, before: b ?? null, after: a ?? null, details });
  }
  const changed = new Set(changes.map((c) => c.field));
  const kept = [...Object.keys(FIELD_LABEL).filter((k) => !changed.has(k) && k !== "variants").map((k) => FIELD_LABEL[k]), ...ALWAYS_KEPT];
  return { changes, kept };
}

/** Champs qu'une demande de retouche peut toucher, déduits de ses mots-clés (null = demande trop vague : aucune restriction, l'administrateur coche ce qu'il accepte). */
export function scopeFields(instruction: string): Set<string> | null {
  const t = instruction.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const fields = new Set<string>();
  if (/descri|texte|redige|reformul|ameliore|presentation|decrire|accroche/.test(t)) fields.add("description");
  if (/\bnom\b|renomm|appell|intitul|titre/.test(t)) fields.add("name");
  if (/prix|tarif|montant|fcfa|cout|promo/.test(t)) { fields.add("priceText"); fields.add("optionGroups"); fields.add("variants"); }
  if (/variante|sauce|viande|poisson|boisson|accompagnement|option|supplement|gratuit|payant|rubrique|ajoute|supprime|retire/.test(t)) { fields.add("optionGroups"); fields.add("variants"); }
  if (/portion|format/.test(t)) fields.add("portionFormats");
  if (/compos|recette|formule/.test(t)) fields.add("composedDishes");
  return fields.size ? fields : null;
}
