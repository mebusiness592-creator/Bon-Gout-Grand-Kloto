# Retouches – Assistant client, panier et paiement mobile

## Modifications
- Paiement USSD : ajout de modèles de secours TMoney et Flooz déjà communiqués, validation des modèles et ouverture du composeur depuis un geste direct. Le code reste affiché et copiable pour la saisie manuelle si le navigateur ne lance pas l'application Téléphone.
- Panier : mise en page responsive sur petits écrans, retours à la ligne et espacement pour éviter les chevauchements entre textes, prix et commandes de quantité.
- IA de commande : consignes renforcées pour interpréter les formulations naturelles, les nombres en lettres ou chiffres, les quantités et les prix unitaires sans remplacer les tarifs fixes du catalogue.
- Nouvel assistant de découverte : icône flottante sur les pages du site, page dédiée accessible depuis le compte client, questions sur le restaurant et le menu, recherche web/images, dictée vocale et envoi d'images.
- Confidentialité : les messages et images de la discussion de découverte restent dans l'état temporaire du navigateur et ne sont pas enregistrés dans une collection de conversations MongoDB. Le serveur lit uniquement les données de menu nécessaires pour répondre.

## Limites et vérifications
- La redirection `tel:` dépend du navigateur, du système du téléphone et de l'autorisation d'ouverture des liens téléphoniques. Aucun site web ne peut forcer tous les appareils à ouvrir le composeur. Le code USSD est donc également affiché et copiable.
- La dictée utilise l'API SpeechRecognition du navigateur ; elle dépend de la prise en charge du navigateur et peut nécessiter l'autorisation du microphone.
- Les réponses IA et la recherche d'images nécessitent une clé Gemini valide et les accès correspondants côté Google AI.
- Vérification de transpilation/syntaxe TypeScript effectuée sur les fichiers modifiés. Le build Next.js complet n'a pas pu être exécuté car les dépendances du projet ne sont pas installées dans cet environnement.
