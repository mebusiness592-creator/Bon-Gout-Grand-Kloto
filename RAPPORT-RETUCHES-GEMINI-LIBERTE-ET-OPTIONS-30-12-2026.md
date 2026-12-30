# Retouches Gemini – liberté des descriptions et respect des options

## Modifications

- Suppression des plafonds de caractères appliqués aux descriptions des plats, variantes, options, boissons et plats composés dans les schémas de création, de brouillon et de sauvegarde.
- Suppression des attributs `maxLength` correspondants dans les champs de description de l'administration.
- Ajout d'une consigne Gemini : la longueur dépend de la demande explicite (courte, détaillée, etc.) ; sans précision, la description doit rester naturelle et proportionnée. Aucune limite de caractères n'est imposée par le code applicatif.
- Casse par défaut : nom du plat, variantes, sauces, viandes, poissons, accompagnements et boissons en majuscules ; formats de portion en casse de titre (« 1 boule », « 2 boules »). Une consigne explicite de casse peut remplacer le défaut pour la rubrique visée.
- Renforcement des règles de cases : une option non visée conserve sa valeur par défaut ; Gemini ne doit pas la modifier de sa propre initiative. La sélection de plusieurs variantes reste activée par défaut.
- Conservation de la disponibilité désactivée pour les brouillons IA, à la fois dans `form.available` et dans le document stocké.

## Fichiers modifiés

- `src/app/api/admin/ai/dishes/route.ts`
- `src/lib/ai/dishExtract.ts`
- `src/lib/resources.ts`
- `src/components/DishManager.tsx`
- `src/components/ResourceManager.tsx`
- `src/components/OptionGroupsEditor.tsx`

## Vérifications et limites

- Vérification de l'intégrité de l'archive ZIP source avant modification : réussie.
- Vérification statique des règles et des plafonds de description : effectuée.
- `tsc --noEmit` n'a pas pu constituer une validation complète : les dépendances du projet (`next`, `react`, `zod`, `mongodb`, types Node, etc.) ne sont pas installées dans cet environnement. La compilation Next.js et les tests automatisés doivent être exécutés après installation des dépendances, notamment sur Vercel.
