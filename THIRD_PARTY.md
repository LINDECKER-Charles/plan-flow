# Crédits et licences tierces

- [Nexus Stats Desktop](https://github.com/LINDECKER-Charles/nexus-stats-desktop) — Copyright (c) 2026 Charles Lindecker. Les styles de `src/theme/`, le composant `src/app/icon.ts` et des configurations de construction, de formatage et de CI sont adaptés de ce projet. Les conditions MIT figurent dans [LICENSE](LICENSE).
- [Inter](https://github.com/rsms/inter) — Copyright 2020 The Inter Project Authors. Police distribuée par `@fontsource-variable/inter` sous SIL Open Font License 1.1. Texte intégral dans `node_modules/@fontsource-variable/inter/LICENSE`.
- [Material Design Icons](https://pictogrammers.com/library/mdi/) — Austin Andrews et les contributeurs de Pictogrammers. Le paquet `@mdi/js` indique Apache-2.0. Sa notice `node_modules/@mdi/js/LICENSE` précise les licences propres à certaines icônes et la licence MIT du code hors icônes et polices.

Après `npm ci`, consulter les champs `license` de `package-lock.json` puis les fichiers LICENSE et NOTICE de chaque paquet installé. Pour Rust, `cargo metadata --locked --format-version 1` expose les champs `license`, `license_file` et `manifest_path` de chaque crate. Le dossier du manifeste contient les notices fournies par ses auteurs.
