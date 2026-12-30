# Rapport — audit et correction des assistants IA

## Causes réelles (module de création, test FUFU)
1. Le schéma de validation acceptait des noms vides (`default("")`) : si Gemini renommait ou omettait `label`, l'élément devenait « Sans nom » sans erreur.
2. Un « rattrapage » par expressions régulières **écrasait par position** les noms de l'IA avec des lignes du texte brut ; titres de rubriques et consignes (« Créer… », « Variantes ») devenaient des éléments, et un décalage d'un rang faisait perdre ou mélanger variantes/sauces.
3. Aucun contrôle de classement : POULET/BŒUF restaient en « sauces gratuites » ; aucun contrôle anti-invention des prix.
4. Les corrections faites après coup n'étaient pas transmises avec l'analyse précédente.

## Corrections
- `src/lib/ai/dishExtract.ts` (nouveau) : vérification déterministe de la réponse IA contre le texte réel : titres/consignes écartés, éléments replacés dans la rubrique du texte, éléments oubliés ajoutés, noms à l'orthographe du texte, prix/gratuité jamais inventés (un prix absent du texte est retiré).
- `api/admin/ai/dishes/route.ts` : sortie structurée imposée à Gemini (`responseSchema`), alias de champs (`name`→`label`), règles de prompt renforcées, précisions prioritaires + analyse précédente transmise, avertissements visibles.
- Retouche : l'écriture directe (`update`) est supprimée ; aperçu → confirmation obligatoire ; classification Ajouté / Modifié / Supprimé / Conservé, ancienne et nouvelle description côte à côte, case à cocher par champ, garde-fou de portée (une retouche de description ne peut pas toucher variantes, prix, images…). Mode diagnostic inchangé (aucune écriture).
- `gemini.ts` : erreur 400 « requête refusée » n'est plus prise pour une clé invalide ; distinction quota/erreur temporaire ; messages clairs (heure de reprise) ; pas de modèle de secours annoncé hors Gemini (aucun autre fournisseur n'est configuré) ; maximum 6 tentatives conservé.
- Recherche Internet : remplacée par l'ancrage Google Search officiel de `generateContent`. L'interface affiche « aucune recherche réellement effectuée » si Gemini n'a renvoyé ni requête ni source.
- Images : nouveau bouton/modale « Rechercher des images » (Pexels, Pixabay si clés, Wikimedia Commons sans clé), sans consommer de quota IA ; choix explicite, import Cloudinary (dossier `bon-gout-grand-kloto`) ; correction d'un bug qui renvoyait à l'onglet « création » pendant une retouche.
- Micro : cause = le cumul de texte était écrasé à chaque redémarrage de session du navigateur. Nouveau `src/lib/voice.ts` (cumul des résultats finaux, 3 s de silence, carré bleu, erreurs de permission explicites). Lecture vocale : état par message (carré noir = lecture, clic = pause, reprise, bouton d'arrêt), découpage en phrases. Utilisé côté admin et côté client.

## Tests
Réussis (hors ligne) : `npm run test:ai` — FUFU avec réponse IA défectueuse, salade/éléments inventés, boissons et prix fixes/manquants, correction en conversation, consignes longues ; aperçu des retouches et garde-fou.
Typage : fichiers nouveaux/modifiés vérifiés avec `tsc` sur des déclarations simplifiées des dépendances (aucune erreur dans les modules purs).
**Non réalisés** : `npm run build` (dépendances absentes, pas d'accès réseau), appels réels Gemini (schéma structuré, recherche ancrée), MongoDB, Cloudinary, Pexels/Pixabay/Commons, micro et synthèse vocale sur navigateur réel. Ils doivent être testés après déploiement.

## Limites
Un seul fournisseur IA (Gemini) est configuré : sans autre clé, il n'y a pas de bascule inter-fournisseurs. Les formulaires en 7 étapes, le rendu client (« Viande, poisson », « Boissons ») et la gestion des rubriques vides étaient déjà conformes et n'ont pas été modifiés. Le formatage des prix inclus dans le texte suppose la devise FCFA/F.

## Déploiement
Remplacer le dépôt, ajouter si souhaité `PEXELS_API_KEY` / `PIXABAY_API_KEY`, déployer sur Vercel, relancer le test FUFU.
