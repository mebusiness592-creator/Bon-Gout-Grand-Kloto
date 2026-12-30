// `npx tsx scripts/test-product-diff.ts` : aperçu des retouches et garde-fou de portée.
import { diffProduct, scopeFields } from "../src/lib/ai/productDiff";
let fails = 0; const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log("  ÉCHEC :", m); } else console.log("  ok :", m); };
const groups = [{ id: "sauces", label: "Sauces", items: [{ id: "a", label: "ARACHIDE", free: true }, { id: "b", label: "TOMATE", free: true }] }];
const before = { name: "FUFU", description: "Ancienne description", optionGroups: groups, portionFormats: [] };
const after = { description: "Nouvelle description", optionGroups: [{ id: "sauces", label: "Sauces", items: [{ id: "a", label: "ARACHIDE", free: false, priceMin: 200, priceMax: 400 }, { id: "c", label: "CLAIRE", free: true }] }], name: "FUFU" };
const d = diffProduct(before, after, ["name", "description", "optionGroups"]);
ok(d.changes.length === 2 && !d.changes.some((c) => c.field === "name"), "nom identique = conservé, pas modifié");
ok(d.changes.find((c) => c.field === "description")?.status === "modified", "description : modifiée (ancienne et nouvelle versions disponibles)");
const g = d.changes.find((c) => c.field === "optionGroups")!;
ok(g.details.some((x) => /ajouté : CLAIRE/.test(x)) && g.details.some((x) => /supprimé : TOMATE/.test(x)) && g.details.some((x) => /modifié : ARACHIDE/.test(x)), "éléments ajoutés / supprimés / modifiés détaillés : " + g.details.join(" | "));
ok(d.kept.includes("Nom du plat") && d.kept.includes("Images"), "champs conservés listés");
const s = scopeFields("Améliore la description du plat")!;
ok(s.has("description") && !s.has("optionGroups") && !s.has("priceText"), "changer la description ne peut pas toucher variantes ni prix");
ok(scopeFields("ajoute une sauce piment gratuite")!.has("optionGroups"), "ajout de sauce autorisé sur les rubriques");
ok(scopeFields("fais quelque chose") === null, "demande vague : pas de restriction (confirmation champ par champ)");
console.log(fails ? `\n${fails} échec(s)` : "\nTous les tests passent."); process.exit(fails ? 1 : 0);
