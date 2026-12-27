# Piloter Plan Flow avec un agent

L’installateur Windows place `plan-flow-cli.exe` à côté de `plan-flow.exe`. L’onglet **Agents** donne le chemin exact et les commandes à copier. Depuis les sources, exécuter `cargo build -p plan-flow-cli` pour produire `target/debug/plan-flow-cli.exe`. Les deux interfaces partagent la base, même fenêtre fermée. Sous Windows elle se situe dans `%LOCALAPPDATA%\PlanFlow\plan-flow.sqlite3`. Utiliser `--db chemin` pour isoler les essais. Préciser l’auteur avec `--actor Codex` ou `--actor Claude` avant la commande (défaut `cli`). Ces noms sont déclaratifs.

Chaque commande renvoie une valeur JSON sur stdout. En cas d’échec, lire `{"error":"…"}` sur stderr et le code de sortie 1. Entrées UTF-8 sur stdin. Cet exemple PowerShell 7 utilise une base d’essai neuve depuis le dépôt.

```powershell
$OutputEncoding = [System.Text.Encoding]::UTF8
$cli = '.\target\debug\plan-flow-cli.exe'
$options = @('--db', '.\essai.sqlite3', '--actor', 'Codex')
$models = & $cli @options list | ConvertFrom-Json
$publication = & $cli @options instantiate $models[0].id | ConvertFrom-Json
$publication.title = 'Mon mod v1.2'
$publication | ConvertTo-Json -Depth 20 | & $cli @options save
& $cli @options history $publication.id
```

- `list` renvoie les documents et `get ID` un document complet.
- `save` lit un document entier sur stdin. Pour préparer ou corriger, partir de la dernière réponse, modifier les champs souhaités et conserver la révision. En cas de conflit, relire et réappliquer les changements. Chaque succès renvoie le document avec sa nouvelle révision.
- `instantiate ID` copie un modèle en publication indépendante. Chaque modèle reste modifiable. Les modifications et la suppression du modèle préservent les copies existantes. L’ancien champ `frozen` est ignoré en entrée et omis en sortie.
- `complete ID REV STEP` attend une chaîne JSON sur stdin avec la preuve réelle, par exemple une URL publique entre guillemets. STEP désigne l’identifiant de l’étape. Vérifier la publication avant de valider. Le moteur vérifie la syntaxe HTTP(S) ou la présence de texte. Il ne consulte aucun service distant.
- `skip ID REV STEP` passe explicitement une étape facultative sans exiger de preuve ni de valeurs minimales. Le moteur renseigne `skipped: true`, `done: false`, `doneBy` et `doneAt`.
- `reopen ID REV STEP` rouvre cette étape et les suivantes en réinitialisant `done` et `skipped` et en conservant les preuves en brouillon.
- `history ID` renvoie les révisions par ordre décroissant avec date UTC, auteur et opération. `delete ID REV` supprime le document de la liste. L’historique SQLite conserve les versions antérieures.

Pour créer un modèle, envoyer à `save` ce document en remplaçant son identifiant par un UUID neuf. Pour créer directement une publication, choisir `kind: "publication"`.

```json
{
  "id":"a8727ada-bacc-4b79-b416-4ca348ecf9e3","rev":0,"kind":"template",
  "title":"Annonce","notes":"","scheduledAt":null,"tags":["Mod"],"icon":null,"templateId":null,
  "steps":[{
    "phase":"publication","optional":false,"skipped":false,
    "id":"post","title":"Publier","channel":"other","proofKind":"url",
    "fields":[{"id":"caption","label":"Légende","kind":"text","min":1,"max":1,"values":[]}],
    "proof":"","done":false,"doneBy":null,"doneAt":null
  }]
}
```

Les modèles et publications acceptent une liste `tags` (vide par défaut) modifiable avec `save` et copiée à la création. Le moteur retire les espaces aux extrémités, ignore les entrées vides et conserve la première graphie de chaque tag sans distinguer la casse. Limite de 32 tags de 48 caractères chacun.

`scheduledAt` accepte une date locale `YYYY-MM-DDTHH:mm`. Canaux disponibles : `nexus`, `youtube`, `instagram`, `tiktok`, `other`. Les preuves sont de type `url` ou `text`. Les champs acceptent `text`, `url`, `video`, `image`, `file`. La validation porte sur le format des références de médias. Aucun fichier n’est ouvert ni copié. Les bornes comptent les valeurs, avec minimum 0 pour un champ facultatif et maximum null pour une liste illimitée. Les étapes de préparation (`phase: "preparation"`) précèdent celles de publication (`phase: "publication"`). Traiter les étapes dans l’ordre avec `complete` ou, si `optional` vaut vrai, `skip`. Une étape facultative effectuée exige aussi une preuve. Les anciens documents prennent par défaut la phase publication, sauf l’étape standard des illustrations en première position qui passe en préparation. Les indicateurs `optional` et `skipped` valent faux par défaut. L’icône du calendrier (`icon`) accepte une référence d’image ou null et se copie avec le modèle. Le moteur renseigne l’auteur et la date de validation.

## Échéances et contrôles

Le choix du chemin commence par l’option `--db`, variable d’environnement non vide `PLAN_FLOW_DB` (également lue par l’interface), puis base locale par défaut. Le dossier parent est créé si nécessaire.

`due` retourne les publications planifiées encore ouvertes par date croissante, jusqu’à la minute locale actuelle incluse. `due 2026-12-27T14:00` fixe une borne explicite. L’agent peut consulter cette liste avant de préparer une publication.

Les modèles ont une date nulle et des preuves vides. Le maximum renseigné est strictement positif. À la validation, les fichiers acceptent les URL HTTP(S) ou les chemins absolus Windows et Unix. Les images acceptent les extensions png jpg jpeg webp gif bmp svg avif heic tiff tif. Les vidéos acceptent les extensions mp4 mkv webm mov avi m4v wmv flv mpg mpeg. Les preuves URL excluent localhost et les adresses privées courantes.
