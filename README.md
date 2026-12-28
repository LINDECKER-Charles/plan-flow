# Plan Flow

Préparez vos publications, placez-les sur un calendrier et conservez les preuves de mise en ligne. Plan Flow fonctionne localement sur Windows. Un humain et un agent externe peuvent travailler sur les mêmes données.

[**Télécharger la version Windows x64**](https://github.com/LINDECKER-Charles/plan-flow/releases/latest) · [Guide des agents](docs/cli.md) · [Développement](CONTRIBUTING.md)

![Calendrier mensuel avec plusieurs publications fictives, leur progression et les brouillons](docs/screenshots/calendrier.png)

## Première publication

1. Cliquez sur **Planifier** dans le calendrier ou sur **Préparer un brouillon** pour commencer sans date.
2. Choisissez **Publication d’un mod** ou une publication vierge. Donnez-lui un titre. L’heure initiale de 18 h est modifiable et suit l’heure locale du PC.
3. Renseignez les champs dans l’ordre qui vous convient. Les fichiers restent à leur emplacement. **Enregistrer** conserve aussi les préparations incomplètes.
4. Validez les préparations dès que leurs champs et prérequis sont prêts, sans fournir de preuve. Pour une publication effectuée, joignez le lien public ou le texte demandé.
5. Pour corriger une validation, cliquez sur **Rouvrir**. Seules l’étape rouverte et les étapes qui en dépendent repassent en attente. Les preuves restent consultables. L’historique indique les auteurs et les dates de modification.

Pour déplacer une publication, glissez sa carte sur un autre jour du calendrier. Son heure est conservée. Un brouillon peut être déposé directement sur une date. Vous pouvez aussi modifier la date et l’heure dans la fiche.

## Relire une publication

Dans la fiche, cliquez sur **Mode relecture** à côté d’**Enregistrer**. L’étape en cours occupe toute la fenêtre. Vous pouvez relire les textes en entier, agrandir les images, lire les vidéos et vérifier les preuves, même avant d’enregistrer.

Utilisez **←** et **→** pour parcourir les étapes dans l’ordre de la fiche, y compris les étapes bloquées ou déjà traitées. **Début** rejoint la première et **Fin** la dernière. **Échap** ferme l’image agrandie ou revient à l’éditeur sur l’étape affichée. La relecture ne valide aucune étape et conserve vos saisies.

![Relecture de la deuxième étape d’une publication fictive](docs/screenshots/relecture.png)

## Retrouver ses publications

Dans **Publications → Suivi**, chaque ligne correspond à une publication. Cliquez sur une case pour ouvrir directement l’étape. Utilisez le filtre **Nexus publié · à compléter** pour repérer les mods en ligne dont les autres tâches restent à vérifier. Les boutons **Préparation** et **Publication** permettent de se concentrer sur une phase.

![Comparaison des étapes sur des fiches de démonstration](docs/screenshots/suivi.png)

Les tags et l’icône du calendrier sont propres à chaque publication. Dans la fiche, entrez un ou plusieurs **Tags** avec Entrée ou une virgule. Les tags existants sont proposés pendant la saisie. Dans **Publications**, cliquez sur le bouton **Grouper par tag** à côté du filtre. Une publication rattachée à deux groupes apparaît dans chacun et reste une seule fiche. Les publications sans tag disposent de leur propre groupe. Le filtre **Tous les tags** est partagé avec le calendrier. Quand un tag est sélectionné, une nouvelle publication le reprend automatiquement.

![Publications fictives regroupées par tag](docs/screenshots/tags.png)

Les champs image et vidéo affichent un aperçu à partir d’un chemin de fichier local ou d’un lien HTTP(S) direct. Cliquez sur l’image pour l’agrandir. Le bouton **Icône** près du titre permet de choisir une image liée, un autre fichier ou un lien. Enregistrez la fiche pour retrouver la vignette sur le calendrier.

La lecture dépend des formats pris en charge par WebView2. L’aperçu d’une image locale est limité à 32 Mio. Une page de plateforme vidéo reste un lien à ouvrir. Les aperçus distants contactent l’hôte du média.

![Édition d’une fiche Nexus Mods et ajout de sa preuve, avec données fictives](docs/screenshots/publication.png)

## Adapter un modèle

Dans **Modèles**, ouvrez le modèle à modifier ou créez le vôtre. Tous les modèles restent éditables, même ceux qui étaient figés dans la version 0.1. Les changements s’appliquent aux futures publications. Les fiches déjà créées gardent leurs propres étapes, contenus et preuves.

Dans les **Réglages** d’une étape, choisissez **Préparation** ou **Publication**. Sous **Prérequis**, cochez les étapes dont la réalisation est nécessaire. Par exemple, la vidéo YouTube peut débloquer à la fois le Reel et les miniatures. Sans prérequis, les deux tâches peuvent être traitées indépendamment. L’ordre visuel reste libre dans chaque phase. Les anciennes fiches conservent leur enchaînement initial. Cochez **Étape facultative** pour autoriser le bouton **Passer**. Ce bouton enregistre le choix et son auteur, sans exiger de preuve. Le passage explicite débloque la suite. Les étapes facultatives réalisées suivent les mêmes règles de preuve que les autres étapes de leur phase.

Sur un champ de texte ou de lien d’une publication, **Insérer automatiquement le lien de** permet de choisir une étape de publication préalable avec une preuve URL. Une fois la preuve enregistrée, Plan Flow ajoute le lien au brouillon de description s’il manque. L’agent ou l’humain reste responsable de la mise en ligne sur la plateforme.

Choisissez les canaux, réordonnez les étapes et ajoutez des champs de texte, de lien, d’image, de vidéo ou de fichier. Saisissez les contenus à reprendre par défaut. Un minimum de 0 rend un champ facultatif. Pour exiger trois images, fixez les deux bornes à 3. Laissez le maximum vide pour une collection de taille libre.

Pour conserver une variante, dupliquez le modèle ou utilisez **Enregistrer comme modèle** sur une publication. Cette opération conserve les valeurs des champs et retire les preuves, les validations, les tags et l’icône.

## Claude, Codex et autres agents

Le panneau **Agents** donne le chemin de la CLI et les commandes à copier. L’installateur inclut `plan-flow-cli.exe`. Il peut lister les échéances avec `due`, créer des modèles, préremplir les champs, corriger une fiche ou valider une étape avec sa preuve. Consultez le [contrat JSON et les exemples PowerShell](docs/cli.md).

Le déclenchement de l’agent et les publications sur les plateformes restent à votre charge. Plan Flow contrôle le format des chemins et des preuves au moment de la validation. L’agent ou l’humain vérifie l’existence des fichiers et l’accessibilité des liens. Les captures utilisent une base fictive distincte.

## Fermer et rouvrir Plan Flow

La croix masque la fenêtre en conservant la fiche ouverte. Pour la retrouver, cliquez sur l’icône Plan Flow près de l’horloge Windows, éventuellement dans les icônes cachées, ou relancez votre raccourci. Un clic droit sur l’icône donne accès à **Ouvrir** et **Quitter**. La commande **Quitter** demande confirmation si une fiche contient des modifications non enregistrées.

## Données locales

La base SQLite `%LOCALAPPDATA%\PlanFlow\plan-flow.sqlite3` contient descriptions, chemins de fichiers, liens, preuves et historique des révisions, y compris les anciennes versions des documents supprimés. Elle n’est pas chiffrée par l’application. N’y stockez aucun identifiant sensible. Pour la sauvegarder, utilisez **Quitter** dans la zone de notification et attendez la fin des écritures des agents avant de copier le fichier. Sauvegardez vos médias séparément.

## Architecture

- **Angular 22 et Ionic 9** pour l’interface en français et la navigation, avec le thème de Nexus Stats Desktop.
- **Tauri 2 et Rust** pour la fenêtre, le sélecteur de fichiers natif et la liaison avec le moteur.
- **Rust et SQLite** pour les règles métier partagées, les transactions et le contrôle de révision entre clients. Aucun serveur requis.

Voir le [guide de contribution](CONTRIBUTING.md), les [crédits](THIRD_PARTY.md) et la [licence MIT](LICENSE).
