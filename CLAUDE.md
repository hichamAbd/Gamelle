# Gamelle

Planificateur de repas de la semaine, en français, pour une personne (par défaut). Appli web perso, publiée sur GitHub Pages : https://hichamabd.github.io/Gamelle/

Le propriétaire n'est pas développeur et travaille depuis un iPhone : messages courts, mots simples, pas de code dans la conversation.

## Le brief (décidé lors de l'entretien)

- **But** : planifier ses repas de la semaine, en déduire la liste de courses, et placer les restes.
- **Semaine** : lundi → dimanche. Il ajoute les repas jour par jour (petit-déjeuner, déjeuner, goûter, dîner ou un nom libre). Un repas = une de ses recettes, des restes, ou « Je commande » (plat à emporter, avec une note).
- **Recettes** : saisies par lui (pas de recettes intégrées, pas d'import web). Nom, icône (emoji), portions, ingrédients une ligne chacun (« 200 g de riz », « 2 oignons », « sel, poivre »), étapes facultatives, favori ♥.
- **Restes** : s'il cuisine plus de portions qu'il n'y a de convives, les portions en trop apparaissent dans « Restes à placer ». Il les place lui-même (l'appli ne les place pas toute seule). Alerte au-delà de 3 jours (réglable), sauf si marqué « au congélo ». Les restes ne peuvent pas être placés avant la cuisson.
- **Courses** : pour la semaine lundi → dimanche, quantités additionnées (mise à l'échelle selon les portions cuisinées), triées par rayon (deviné, corrigeable et mémorisé), ingrédients « toujours au placard » exclus (sel, poivre, eau par défaut), articles ajoutés à la main, cases à cocher, envoi en texte.
- **Frigo** : il coche ce qu'il a, l'appli classe ses recettes par ingrédients disponibles.
- **Côté ludique** : mascotte « Gamelle » (une gamelle avec un visage, humeurs : happy, hungry, party, worried, wink), phrases taquines en tutoiement, confettis + toast quand chaque jour de la semaine a au moins un repas, compteur de semaines bouclées d'affilée et de portions sauvées.
- **Look** : direction « Marché » : vert herbe, fond vert très pâle, Bitter (titres) + DM Sans (texte). Clair et sombre suivent le réglage du téléphone, pas de bouton.
- **Annuler** : toast « Annuler » après chaque suppression ou modification importante (instantané complet de l'état).
- **Sauvegarde automatique** (ajoutée le 2 déc. 2026, à sa demande : c'est sa façon de gérer les données, comme VibeCheck) : voir plus bas. Plus de boutons d'export/import manuels.
- **Plus tard (pas encore fait)** : suivi du budget, scan OCR des tickets de caisse pour proposer des recettes.

## Règles de la maison

- Aucune requête vers un serveur extérieur : polices, icônes et code sont dans le dépôt. La politique de sécurité du contenu (`index.html`) n'autorise que les fichiers de l'appli. Pas de style en ligne dans le HTML (bloqué par cette politique) : utiliser des classes, ou `el.style.setProperty` en JavaScript.
- Pas de suivi, pas de pub, pas de compte, pas de cookie.
- Sur le téléphone : `localStorage` `gamelle:state` (l'état) et `gamelle:sync` (clé GitHub, clé de chiffrement, version du fichier distant, en attente ou pas).
- Seule sortie autorisée : `https://api.github.com` (dans `connect-src`), pour la sauvegarde automatique.
- Tous les noms de stockage commencent par `gamelle` (plusieurs applis partagent hichamabd.github.io). Cache du service worker : `gamelle-vN`.
- Dépôt public : aucune donnée perso, aucun secret.
- iPhone : zones sûres respectées, champs en 16 px minimum, cibles tactiles ≥ 44 px, `prefers-reduced-motion` respecté.

## Fichiers

- `index.html` : la page, la barre d'onglets.
- `css/app.css` : tout le style (variables de couleur en haut, mode sombre juste après).
- `js/app.js` : rendu des 4 écrans (Semaine, Recettes, Courses, Frigo), fenêtres du bas (« sheets »), actions (`ACTIONS`, déclenchées par `data-act`).
- `js/store.js` : état, sauvegarde, annulation, dates, calculs (restes, liste de courses, semaines bouclées).
- `js/ingredients.js` : lecture des lignes d'ingrédients, unités, rayons (dictionnaire), emojis.
- `js/mascot.js` : SVG de la mascotte et ses phrases. `js/icons.js` : icônes.
- `sw.js` : hors ligne. **Changer `CACHE` (gamelle-v1 → v2…) à chaque modification de fichier**, et ajouter tout nouveau fichier à `FILES`.
- `fonts/` : Bitter et DM Sans, réduites au latin (licences OFL incluses).
- `icons/` : icônes de l'appli (la mascotte sur fond vert).

## Sauvegarde automatique (js/sync.js, js/github.js, js/crypto.js)

- Chaque enregistrement local (`S.save()`) appelle `Sync.changed()` ; l'envoi part 2,5 s après le dernier changement, et tout de suite quand l'appli passe en arrière-plan ou revient en ligne.
- Le téléphone chiffre tout l'état (AES-256-GCM, clé aléatoire de 256 bits, contexte `gamelle/state/v1`) et l'écrit dans `gamelle.json` sur la branche **`data`** du dépôt (API Contents, avec le `sha` lu avant). Jamais sur `gh-pages` : une sauvegarde ne relance pas la publication du site.
- Clé GitHub « fine-grained » limitée au dépôt Gamelle, droit Contents en écriture, lien de création pré-rempli (`TOKEN_URL`). Elle reste sur le téléphone.
- Fichier-clé `gamelle-fichier-cle.json` : la clé de chiffrement, verrouillée par un code à 6 chiffres (PBKDF2-SHA256, 600 000 tours, contexte `gamelle/key-file/v1`). Sur un nouveau téléphone : clé GitHub + fichier-clé + code → tout revient. Sans fichier-clé, « Remplacer par ce téléphone » écrase l'ancienne sauvegarde avec une nouvelle clé.
- À l'ouverture et au retour dans l'appli (au plus toutes les 15 s), `Sync.pull()` récupère la version distante si elle a changé.
- Conflit (409, deux appareils) : la version dont `updatedAt` est la plus récente gagne, en entier. Limite acceptée : si deux appareils modifient entre deux synchronisations, les changements du plus ancien sont perdus. Il utilise un seul téléphone.
- Ce qui est public : l'existence du fichier chiffré et l'heure des sauvegardes (commits « Sauvegarde »). Le contenu est illisible.
- Tester sans GitHub : intercepter `https://api.github.com/**` dans Playwright avec un faux qui gère GET/PUT contents, POST git/trees, git/commits, git/refs, 401 et 409.

## Publication

Une seule branche, `gh-pages`, servie directement par GitHub Pages. Pousser dessus suffit, sans pull request. Vérifier ensuite : `gh api repos/hichamAbd/Gamelle --jq .has_pages` et le dernier « pages build and deployment » dans `gh api repos/hichamAbd/Gamelle/actions/runs`.

L'appli figure sur son Shelf (dépôt hichamAbd/Shelf, `js/apps.js`). Si le nom, le but ou l'adresse change, mettre l'entrée du Shelf à jour.

## Tester

Servir le dossier (`python3 -m http.server`) et l'ouvrir dans un navigateur sans tête à 390 px et 320 px, en clair et en sombre : ajouter une recette, la planifier avec des restes, placer les restes, ouvrir Courses et Frigo.
