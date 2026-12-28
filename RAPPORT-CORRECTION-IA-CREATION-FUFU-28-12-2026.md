# Rapport de correction — Assistant IA de création de plats

Date : 28 décembre 2026

## Version de départ

Correction réalisée à partir du ZIP fourni dans cette conversation :
`Bon-Gout-Grand-Kloto-main (2)(1).zip`

## Problème observé pendant le test FUFU

Le récapitulatif reconnaissait le nombre d'éléments (3 variantes, 3 sauces et 4 viandes/poissons), mais affichait tous les noms comme « Sans nom ». Il signalait également les sauces gratuites comme si elles étaient payantes et ne retrouvait pas la spécialité AFRICAINE lorsque le modèle renvoyait une faute de frappe.

## Corrections apportées

Fichier modifié :
`src/app/api/admin/ai/dishes/route.ts`

1. **Extraction des listes numérotées**
   - Le parseur arrêtait une section dès qu'il rencontrait le premier élément numéroté.
   - Les séparateurs de fin de section ont été corrigés : les lignes `1.`, `2.`, `3.` restent maintenant dans la liste.
   - Les variantes, sauces, viandes et poissons sont récupérés depuis le texte original même si Gemini renvoie des libellés vides.
   - Les listes de boissons utilisent également cette logique corrigée.

2. **Nettoyage des noms**
   - Les mentions de statut comme « GRATUITE » et « SUPPLÉMENT PAYANT » ne sont plus ajoutées au nom de l'option.
   - Les noms du plat, variantes, sauces, viandes, poissons, accompagnements, boissons, portions et recettes composées sont normalisés en MAJUSCULES avant leur insertion dans le formulaire.

3. **Gratuité et supplément payant**
   - Une mention explicite « les sauces sont gratuites » impose `free: true`, même si la réponse de Gemini indique à tort `false`.
   - Une mention explicite « supplément payant » est convertie en `free: false`.
   - Aucun prix absent n'est inventé.
   - Les avertissements distinguent désormais les noms manquants des prix manquants.

4. **Spécialité**
   - La spécialité est récupérée en priorité depuis le texte original de l'administrateur.
   - Les variantes usuelles AFRICAINE/AFRICAIN, EUROPÉENNE/EUROPÉEN et AMÉRICAINE/AMÉRICAIN sont rapprochées du nom réellement présent dans la liste des catégories.
   - Une faute de frappe produite par Gemini ne remplace donc plus la spécialité correctement écrite par l'administrateur.
   - Aucune nouvelle catégorie n'est créée.

## Tests techniques ciblés effectués

Le parseur et la préparation du formulaire ont été exécutés localement sur un exemple correspondant au test FUFU.

Résultats attendus et obtenus :
- Variantes : `FUFU D'IGNAME`, `FUFU DE MANIOC`, `FUFU DE BANANE`.
- Sauces : `SAUCE ARACHIDE`, `SAUCE TOMATE`, `SAUCE CLAIRE`, toutes avec `free: true`.
- Suppléments : `POULET`, `BŒUF`, `POISSON`, `CHÈVRE`, tous avec `free: false`.
- Spécialité : correspondance AFRICAINE vers le nom réel `Africain` dans le jeu de test.
- Aucun prix de supplément inventé.
- Seul avertissement restant dans le jeu de test : les prix des suppléments payants sont à compléter.

La transpilation syntaxique du fichier API modifié ne retourne aucune erreur.

## Limite de vérification

Le ZIP source ne contient pas `node_modules` ni de fichier `package-lock.json`. Le build complet `npm run build` n'a donc pas été exécuté dans cet environnement. Les tests effectués sont des tests ciblés du parseur, de l'enrichissement et de la préparation du formulaire ; ils ne remplacent pas le build Vercel ni le test réel avec Gemini et la base MongoDB.

## Procédure de test après déploiement

1. Remplacer le contenu du dépôt avec ce ZIP.
2. Déployer sur Vercel.
3. Relancer le test FUFU avec la consigne de test déjà utilisée.
4. Vérifier le récapitulatif avant de créer le brouillon.
5. Vérifier que les prix des quatre suppléments restent à compléter, sans prix inventé.
