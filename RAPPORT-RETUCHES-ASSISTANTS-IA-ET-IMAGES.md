# Rapport — Retouches complètes des assistants IA

Date : 22 décembre 2026

## Assistant IA client

- L'assistant de profil dispose maintenant d'un repli en réponse textuelle lorsque la réponse JSON structurée de Gemini échoue. Lorsqu'une demande de commande contient clairement le nom exact d'un plat disponible, la redirection peut être conservée de façon déterministe.
- Sur la fiche d'un plat, la demande IA reçoit la sélection déjà présente : variantes, options, formats, formule et quantité.
- Les sélections déjà faites sont conservées lors d'une simple modification de quantité ou d'une demande qui ne change pas les options.
- Les noms exacts des variantes, sauces, accompagnements et formules du catalogue sont reconnus en priorité, sans créer d'identifiants ni de prix.
- Les formules déjà composées sont reconnues par leur nom et pré-sélectionnées.
- La quantité est reconnue en chiffres et pour les principaux nombres écrits en lettres.

## Assistant IA administration

- Le traitement de création récupère les noms et prix explicitement fournis dans les sections du texte lorsque la réponse du modèle laisse des champs vides.
- Les descriptions de plat et de variante peuvent être générées lorsqu'elles sont absentes. Les descriptions de secours restent neutres et n'inventent pas d'ingrédients.
- Les accompagnements sont séparés des viandes et poissons ; une section indiquant qu'aucun accompagnement n'est à créer reste vide.
- Ajout d'un espace « Retoucher un plat existant avec l'IA » : sélection d'un plat existant, instruction de retouche et mise à jour des seuls champs demandés, après validation par le schéma actuel du formulaire.
- Ajout d'une recherche d'images dans la discussion IA. Lorsque des candidats image sont retournés, l'administrateur peut choisir et importer une image dans Cloudinary.
- Ajout d'une importation par URL HTTPS et d'un téléversement local pour l'image principale des brouillons. Une image choisie peut aussi remplacer l'image du plat existant sélectionné.

## Actions sur les messages

- Sous les messages de l'utilisateur, côté client et administration : Copier, Modifier et Réessayer.
- Sous les réponses IA, côté client et administration : Copier et Lecture vocale en français.

## Dictée vocale

- Activation du mode continu et des résultats intermédiaires.
- Redémarrage de la reconnaissance après une fin de session du navigateur tant que l'utilisateur n'a pas arrêté le microphone.
- Seuls les segments finalisés sont ajoutés au texte afin d'éviter de répéter les mots intermédiaires.

## Préservation

- Les corrections restent limitées aux assistants IA, à la sélection des images et aux routes nécessaires.
- Les parcours panier, paiement, livraison, Google Maps et les autres fonctionnalités du restaurant n'ont pas été volontairement modifiés.

## Vérifications et limites

- Transpilation syntaxique TypeScript/TSX : 129 fichiers contrôlés, aucune erreur de syntaxe détectée.
- Le contrôle TypeScript complet et le build Next.js n'ont pas pu être validés : les dépendances du projet ne sont pas présentes dans l'environnement de travail (`node_modules` absent).
- Les tests réels nécessitant MongoDB, Gemini, Cloudinary, un navigateur et les appareils clients restent à effectuer après déploiement.
- Les images provenant d'Internet doivent être choisies avec attention : l'administrateur doit s'assurer qu'il dispose du droit de les réutiliser.
