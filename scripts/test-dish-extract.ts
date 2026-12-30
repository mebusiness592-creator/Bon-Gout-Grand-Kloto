// Tests hors ligne de la fiabilisation des plats générés par l'IA : `npx tsx scripts/test-dish-extract.ts`
import { reconcileDish, parseSource, type AiDishLike, type AiItem } from "../src/lib/ai/dishExtract";
import { categoryKey, findMatchingCategory } from "../src/lib/ai/categoryMatch";
let fails = 0; const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log("  ÉCHEC :", m); } else console.log("  ok :", m); };
const it = (label: string, extra: Partial<AiItem> = {}): AiItem => ({ label, description: "", priceMin: null, priceMax: null, portionFormats: [], ...extra });
const dish = (o: Partial<AiDishLike>): AiDishLike => ({ name: "", description: "", variants: [], sauces: [], extras: [], drinks: [], ...o });
const labels = (l: AiItem[]) => l.map((x) => x.label);

console.log("0. Correspondance des spécialités existantes");
const categories = [{ name: "Africains", id: "1" }, { name: "Européens", id: "2" }, { name: "Américains", id: "3" }];
ok(categoryKey("AFRICAINE") === "africain", "AFRICAINE normalisée");
ok(findMatchingCategory(categories, "AFRICAINE")?.id === "1", "AFRICAINE correspond à la catégorie existante Africains");
ok(findMatchingCategory([{ name: "Spécialités Africains", id: "1" }], "AFRICAINE")?.id === "1", "préfixe Spécialités et pluriel acceptés");

console.log("1. FUFU (texte du cahier des charges) avec une réponse IA défectueuse");
const FUFU = `Plat : FUFU.

Description : plat traditionnel africain préparé à partir de différentes bases alimentaires, servi avec une sauce au choix et pouvant être accompagné de viande ou de poisson.

Spécialité : AFRICAINE.

Variantes :
- FUFU D'IGNAME : 500 à 5 000 FCFA.
- FUFU DE MANIOC : 500 à 5 000 FCFA.
- FUFU DE BANANE : 500 à 5 000 FCFA.

Sauces gratuites :
- SAUCE ARACHIDE.
- SAUCE TOMATE.
- SAUCE CLAIRE.

Viandes et poissons payants :
- POULET.
- BŒUF.
- POISSON.
- CHÈVRE.

Les prix des viandes et poissons doivent rester à compléter manuellement. Aucun prix ne doit être inventé.
Aucune boisson ni autre rubrique supplémentaire n'était demandée.`;
const p = parseSource(FUFU);
ok(labels(p.sections.variants as never).length === 3 && p.sections.variants[2].priceMax === 5000, "3 variantes lues avec 500–5000");
ok(p.sections.sauces.length === 3 && p.sections.sauces.every((x) => x.free === true), "3 sauces gratuites");
ok(p.sections.extras.length === 4 && p.sections.extras.every((x) => x.free === false), "4 suppléments payants");
ok(p.sections.drinks.length === 0, "aucune boisson (la consigne finale n'est pas une rubrique)");
const bad = dish({
  name: "fufu", variants: [it("FUFU D'IGNAME", { priceMin: 500, priceMax: 5000 }), it("")],
  sauces: [it("SAUCE TOMATE", { free: true }), it("POULET", { free: true }), it("BŒUF", { free: true }), it("CRÉER UNE RUBRIQUE BOISSONS", { free: true }), it("Variantes")],
  extras: [it(""), it(""), it("POISSON", { priceMin: 1500, priceMax: 2500 })],
});
const r = reconcileDish(bad, FUFU).dish;
ok(r.name === "FUFU", "nom du plat conservé");
ok(labels(r.variants).join("|") === "FUFU D'IGNAME|FUFU DE MANIOC|FUFU DE BANANE", "les 3 variantes sont là : " + labels(r.variants).join("|"));
ok(r.variants.every((v) => v.priceMin === 500 && v.priceMax === 5000), "prix des variantes 500–5000");
ok(labels(r.sauces).sort().join("|") === "SAUCE ARACHIDE|SAUCE CLAIRE|SAUCE TOMATE", "3 sauces exactement : " + labels(r.sauces).join("|"));
ok(r.sauces.every((s) => s.free === true), "sauces gratuites");
ok(labels(r.extras).sort().join("|") === "BŒUF|CHÈVRE|POISSON|POULET", "4 viandes/poissons dans la bonne rubrique : " + labels(r.extras).join("|"));
ok(r.extras.every((e) => e.free === false && e.priceMin === null && e.priceMax === null), "aucun prix inventé, tous payants : " + JSON.stringify(r.extras.map((e) => e.priceMin)));
ok(r.drinks.length === 0, "aucune boisson");
ok(!r.sauces.some((s) => /CRÉER|VARIANTES/.test(s.label)), "consigne et titre non transformés en éléments");
ok(r.description.startsWith("plat traditionnel africain"), "description du texte conservée");


console.log("1b. Formulation exacte du test utilisateur : prix communs aux trois variantes");
const ORIGINAL_TEST = `Je veux créer un plat appelé FUFU.
Variantes du plat :
1. FUFU D'IGNAME
2. FUFU DE MANIOC
3. FUFU DE BANANE
Pour chacune des trois variantes :
- Prix minimum : 500 FCFA
- Prix maximum : 5 000 FCFA
Sauces :
1. SAUCE ARACHIDE
2. SAUCE TOMATE
3. SAUCE CLAIRE`;
const originalParsed = parseSource(ORIGINAL_TEST);
ok(originalParsed.sections.variants.length === 3, "les trois variantes numérotées sous « Variantes du plat » sont extraites");
ok(originalParsed.sections.sauces.length === 3, "les trois sauces numérotées sont extraites");
ok(originalParsed.sectionPrice.variants?.min === 500 && originalParsed.sectionPrice.variants?.max === 5000, "fourchette commune 500–5000 reconnue dans la formulation exacte");
const originalReconciled = reconcileDish(dish({ variants: [it("FUFU D'IGNAME", { priceMin: 500 }), it("FUFU DE MANIOC", { priceMin: 500 }), it("FUFU DE BANANE", { priceMin: 500 })] }), ORIGINAL_TEST).dish;
ok(originalReconciled.variants.length === 3 && originalReconciled.variants.every((v) => v.priceMin === 500 && v.priceMax === 5000), "les trois variantes récupèrent leur maximum de 5000 même si Gemini a renvoyé seulement 500");

console.log("2. Éléments inventés par l'IA");
const inv = reconcileDish(dish({ name: "SALADE", extras: [it("THON", { free: false, priceMin: 700, priceMax: 900 })] }), "Plat : Salade composée\nViandes et poissons :\n- Thon\n- Poulet");
ok(inv.dish.extras.length === 2, "THON + POULET (omis) présents");
ok(inv.dish.extras.every((e) => e.priceMin === null), "prix 700–900 retirés (absents du texte)");
ok(inv.warnings.some((w) => /inventé|figure pas|retiré/.test(w)), "avertissement émis");
const inv2 = reconcileDish(dish({ name: "X", sauces: [it("SAUCE AUX TRUFFES", { free: true })] }), "Plat : X\nSauces :\n- Sauce tomate");
ok(labels(inv2.dish.sauces).join() === "SAUCE TOMATE", "sauce inventée retirée, sauce du texte ajoutée");
ok(inv2.dish.sauces[0].free === undefined, "gratuité non précisée : non devinée");

console.log("3. Boissons, prix fixes et prix incomplets");
const T3 = `Plat : Poulet braisé\nAccompagnements (boissons) :\n- Coca 33cl : 500 FCFA\n- Eau minérale : gratuite\n- Jus de bissap\nViandes :\n* Poulet braisé - 3 500 F`;
const r3 = reconcileDish(dish({ name: "POULET BRAISÉ", drinks: [it("COCA 33CL"), it("EAU MINÉRALE", { free: true }), it("JUS DE BISSAP")] }), T3).dish;
ok(labels(r3.drinks).length === 3, "3 boissons : " + labels(r3.drinks).join("|"));
ok(r3.drinks[0].priceMin === 500 && r3.drinks[0].priceMax === null && r3.drinks[0].free === false, "Coca : prix fixe 500, payant");
ok(r3.drinks[1].free === true && r3.drinks[1].priceMin === null, "Eau : gratuite");
ok(r3.drinks[2].priceMin === null && r3.drinks[2].free === false, "Bissap : prix manquant non inventé");
ok(r3.extras.length === 1 && r3.extras[0].priceMin === 3500, "viande avec prix fixe 3 500");

console.log("4. Correction faite en cours de conversation (« précisions »)");
const r4 = reconcileDish(dish({ name: "FUFU", sauces: [it("SAUCE ARACHIDE")] }), "Plat : Fufu\nSauces :\n- Sauce arachide\n\nPRÉCISIONS : les sauces sont gratuites.").dish;
ok(r4.sauces[0].free === true, "« les sauces sont gratuites » appliqué");

console.log("5. Consignes longues et complexes");
const LONG = `Je veux créer un plat. IMPORTANT : ne crée pas de rubrique boisson.
1. Plat : Riz sauce graine
2. Variantes :
   1. Riz blanc
   2. Riz sauté
Sauces :
 - Sauce graine (gratuite)
Prépare uniquement le brouillon et attends ma confirmation.
Viandes et poissons :
 - Agouti : 2 000 à 4 000 FCFA
 - Poisson fumé`;
const r5 = reconcileDish(dish({ name: "riz sauce graine", variants: [it("Riz blanc")], sauces: [it("Sauce graine"), it("Prépare uniquement le brouillon")], extras: [it("Agouti")] }), LONG).dish;
ok(labels(r5.variants).join("|") === "RIZ BLANC|RIZ SAUTÉ", "variantes numérotées : " + labels(r5.variants).join("|"));
ok(labels(r5.sauces).join("|") === "SAUCE GRAINE" && r5.sauces[0].free === true, "sauce graine gratuite, consigne ignorée");
ok(labels(r5.extras).join("|") === "AGOUTI|POISSON FUMÉ" && r5.extras[0].priceMin === 2000 && r5.extras[0].priceMax === 4000, "suppléments : " + labels(r5.extras).join("|"));
ok(r5.drinks.length === 0, "aucune boisson créée malgré le mot « boisson » dans la consigne");
console.log(fails ? `\n${fails} échec(s)` : "\nTous les tests passent."); process.exit(fails ? 1 : 0);
