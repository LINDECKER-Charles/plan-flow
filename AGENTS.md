# Plan Flow

L’application associe Angular et Ionic à Tauri. Les règles métier sont partagées entre le bureau et la CLI dans `crates/core`. Conserver cette séparation. La prévisualisation web utilise uniquement le stockage du navigateur.

Pour tester sur des données fictives, utiliser uniquement l’édition Plan Flow Test (`npm run build:test`, puis `python scripts/test-desktop.py`). Son exécutable et sa CLI utilisent `PLAN_FLOW_TEST_DB` ou une base séparée par défaut. Pour les tests de CLI, passer `--db` avec une base temporaire dédiée. Laisser la version de travail ouverte pendant les tests. Les tests ne doivent jamais publier sur un service réel. Les commandes de contrôle sont dans [CONTRIBUTING.md](CONTRIBUTING.md).

Pour gérer des publications, suivre [docs/cli.md](docs/cli.md). Ne jamais valider une étape sur la seule base de son échéance. Attendre la réalisation effective. Respecter les prérequis et fournir une preuve pour chaque étape de publication validée. Une préparation ne demande pas de preuve.

## commit

Conventional Commits en français. Les tests suivent le périmètre du code testé.

| Chemin | Scope |
| --- | --- |
| `crates/core/**`, `crates/cli/**` | `core` |
| `src-tauri/**`, `scripts/test-desktop.py` | `app` |
| `src/**`, `public/**` | `ui` |
| `docs/**`, `*.md` | `docs` |
| `.github/workflows/**` | `ci` sans scope |
| Manifeste, outils et configuration de compilation | `build` sans scope |
