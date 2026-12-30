# Retouches IA et brouillons — 30/12/2026

## Modifications effectuées

1. **Variantes sélectionnables**
   - La valeur par défaut `vMulti=true` est conservée.
   - Les consignes système de Gemini définissent explicitement `vMulti` : coché = plusieurs variantes différentes dans une même commande ; décoché = une seule variante.
   - Gemini doit distinguer ce réglage de `vReq` (sélection obligatoire) et de `portionFormatsEnabled` (formats de portion liés à une variante).
   - Dans l'administration, le libellé de la case est désormais « Le client peut choisir plusieurs variantes », avec une explication adaptée. Le texte d'aide indique que l'option est cochée par défaut.

2. **Disponibilité des brouillons IA**
   - Le formulaire préparé par l'IA reçoit `available: false`.
   - Le document brouillon enregistré et ses `draftData` reçoivent également `available: false`.
   - Le brouillon reste donc indisponible jusqu'à ce que l'administrateur modifie ce réglage.

3. **Écriture des noms**
   - La consigne existante de renvoyer les noms en MAJUSCULES est conservée.
   - La consigne précise maintenant que les majuscules concernent les lettres et non la taille visuelle des caractères.
   - La taille et le style graphique restent contrôlés par l'interface, pas par Gemini.

## Fichiers modifiés

- `src/app/api/admin/ai/dishes/route.ts`
- `src/components/DishManager.tsx`

Aucune modification n'a été apportée aux commandes, aux paiements, à la livraison, aux cartes ou aux autres modules.

## Vérification

L'archive source a été extraite et les deux fichiers ciblés ont été modifiés. L'intégrité de l'archive ZIP finale est vérifiée. La compilation Next.js n'a pas été exécutée dans cet environnement, car les dépendances `node_modules` ne sont pas présentes.
