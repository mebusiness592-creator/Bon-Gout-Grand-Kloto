# Rapport — Assistants clients, panier et paiement

## Assistants IA côté client
- L'assistant conversationnel client est accessible depuis l'icône flottante sur les pages publiques et depuis le profil client.
- La discussion reste temporaire dans le navigateur ; les messages et images ne sont pas enregistrés dans une collection de conversations MongoDB.
- L'assistant accepte les messages écrits, la dictée vocale et les images. Les réponses prennent en charge les titres, listes, tableaux, liens, blocs de code et images Markdown.
- L'icône flottante peut être déplacée à l'écran.
- Si l'IA client est désactivée dans les paramètres administrateur, l'icône flottante et le lien Assistant IA du profil disparaissent ; les routes API refusent également les appels.
- Sur une fiche de plat, le client peut décrire naturellement son choix ou le dicter. L'IA interprète quantité, variantes, formats, sauces et accompagnements, puis préremplit uniquement des choix du catalogue de ce plat. Le client vérifie et ajoute lui-même au panier.
- Depuis la discussion du profil, lorsqu'une demande de commande est reconnue, le client est dirigé vers la fiche du plat concerné avec sa demande ; l'assistant de la fiche prépare ensuite les sélections.
- Les prix, options, formats, quantités et disponibilités sont revérifiés côté serveur. Une vérification déterministe corrige aussi un prix fixe annoncé par le client lorsqu'il est différent du tarif catalogue identifiable.

## Panier
- Après un ajout depuis une fiche de plat, le panier s'ouvre automatiquement.
- Le panier conserve les articles et mémorise la fiche à laquelle le client peut revenir grâce au bouton « Retour au plat ».
- Le parcours ne confirme pas la commande automatiquement.

## Paiement Mobile Money
- Sur la page de finalisation, le code USSD est calculé côté serveur à partir du vrai total et reste masqué à l'écran.
- Le client peut utiliser « Copier le code USSD » sans afficher le code.
- « Valider ma commande » enregistre la commande et lance la redirection vers le composeur téléphonique. Le bouton est désactivé pendant le traitement afin d'éviter les doubles soumissions.
- Après le retour du téléphone, la page de confirmation existante reste en place avec le bouton « Confirmer que j'ai payé ».
- Le code n'est pas affiché dans cette page de confirmation et le bouton de composition séparé n'est pas utilisé.

## Formulaire de commande
- Seuls le nom et le numéro de téléphone sont obligatoires. Adresse de livraison, ville/quartier, position GPS et informations complémentaires sont facultatifs.
- Le champ « Informations complémentaires » est réduit à une hauteur initiale compacte, avec possibilité de l'agrandir si nécessaire.

## Fichiers principaux concernés dans cette série
- `src/components/CheckoutForm.tsx`
- `src/app/api/orders/route.ts`
- `src/app/api/ai/order/route.ts`
- `src/app/api/ai/discover/route.ts`
- `src/components/ProductOrder.tsx`
- `src/components/SiteAssistant.tsx`
- `src/app/globals.css`
- `src/app/(site)/commande/[id]/page.tsx`

## Vérifications et limites
- La syntaxe TypeScript/TSX des fichiers modifiés a été vérifiée par transpilation : aucune erreur de syntaxe détectée.
- Une vérification TypeScript globale a été tentée, mais ne peut pas conclure car les dépendances du projet (`next`, `react`, `mongodb`, `zod` et leurs types) ne sont pas installées dans cet environnement.
- Le build Next.js complet et les tests réels nécessitant MongoDB, Gemini, un navigateur mobile et les opérateurs TMoney/Flooz restent à effectuer dans l'environnement configuré du restaurant.
- La redirection vers `tel:` dépend toujours du navigateur et du système du téléphone ; aucun site ne peut forcer tous les appareils à ouvrir l'application Téléphone.
