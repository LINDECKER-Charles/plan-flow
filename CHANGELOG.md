# Journal des versions

## 0.4.0

- Le **Mode relecture** affiche une étape à la fois dans toute la fenêtre, avec les textes, les aperçus des médias et les preuves, y compris les saisies non enregistrées.
- Parcourez les étapes avec **←** et **→**. **Début** et **Fin** rejoignent les deux extrémités. **Échap** revient à l’édition de la dernière étape lue, sans enregistrer ni valider la fiche.

## 0.3.0

- La préparation se valide sans preuve. Les étapes de publication effectuées exigent toujours une preuve.
- Chaque étape peut dépendre de plusieurs autres. Les étapes indépendantes sont réalisables en parallèle et la réouverture se limite à la branche concernée.
- Les champs de texte et de lien peuvent reprendre automatiquement une URL validée depuis un prérequis, sans répéter le lien.
- Les icônes et les tags appartiennent aux publications uniquement.
- La vue **Suivi** compare les étapes des publications et ouvre la case choisie. Le filtre **Nexus publié · à compléter** retrouve les fiches déjà en ligne dont le suivi reste incomplet.
- La CLI accepte les modifications groupées dans une seule transaction avec `save-batch`.

## 0.2.0

- Tous les modèles deviennent modifiables, y compris les anciens modèles figés.
- Les étapes sont réparties entre préparation et publication. Une étape facultative peut être passée explicitement, dans l’interface ou avec la commande `skip`.
- Les tags permettent de regrouper les publications dans la liste et de filtrer le calendrier.
- Les images et vidéos liées disposent d’un aperçu. Une image peut servir d’icône dans le calendrier.
- Le calendrier indique les zones de dépôt et conserve l’heure lors du déplacement. Des infobulles expliquent les boutons au survol et au clavier.
- La croix masque la fenêtre dans la zone de notification. Un clic sur l’icône ou le raccourci rouvre la même instance. La commande **Quitter** protège les saisies non enregistrées.
- L’édition de test utilise sa propre identité Windows, sa propre CLI et sa propre base SQLite.

## 0.1.0

- Calendrier mensuel, brouillons sans date et déplacement par glisser-déposer.
- Modèles réutilisables et figés, variantes indépendantes et champs à quantité fixe ou libre.
- Modèle de publication d’un mod sur Nexus Mods, YouTube, Instagram et TikTok.
- Preuves obligatoires, liens réutilisables, réouverture et suivi des révisions.
- Application Windows x64 avec CLI JSON partageant la même base locale.
