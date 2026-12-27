# Contribuer à Plan Flow

Sous Windows, installer les outils de compilation Visual Studio C++, WebView2, rustup et Node.js 22.24.0. Exécuter ces commandes PowerShell à la racine du dépôt.

```powershell
npm install --global (Get-Content package.json -Raw | ConvertFrom-Json).packageManager
npm ci
rustup toolchain install
$env:PLAN_FLOW_DB = Join-Path $env:TEMP 'plan-flow-dev.sqlite3'
npm run desktop
```

La variable isole les données de développement pour cette session. Utiliser `npm start` pour travailler sur l’interface dans un navigateur. Les règles de validation et de persistance sont dans `crates/core`. L’interface Tauri et la [CLI](docs/cli.md) les partagent.

Avant une demande de fusion, exécuter les contrôles de la [CI Windows](.github/workflows/ci.yml). Construire l’interface avant les contrôles Rust pour que Tauri puisse l’intégrer.

```powershell
npm run format:check
npm run lint
npm run test:ci
npm run build
cargo fmt --all --check
cargo clippy --workspace --locked --all-targets -- -D warnings
cargo test --workspace --locked
npm run build:desktop
```

Décrire le scénario vérifié et joindre une capture pour les changements visuels. L’installateur se trouve dans `target/release/bundle/nsis/` et la CLI dans `target/release/plan-flow-cli.exe`.

## Vérifier la fenêtre Windows

Avec Python 3 et le paquet Python Playwright, lancer `python scripts/test-desktop.py` après la compilation. Le test démarre l'exécutable dans une WebView2 et une base temporaires distinctes. Les captures et la base fictive restent sous `artifacts/`, ignoré par Git. Il ne publie rien en ligne.
Avec le paquet Python pywinauto, définir aussi `$env:TEST_NATIVE_PICKER = "1"` pour tester la sélection de fichiers dans la boîte de dialogue Windows.
