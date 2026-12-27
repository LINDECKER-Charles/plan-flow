# Contribuer à Plan Flow

Sous Windows, installer les outils de compilation Visual Studio C++, WebView2, rustup et Node.js 22.24.0. Exécuter ces commandes PowerShell à la racine du dépôt.

```powershell
npm install --global (Get-Content package.json -Raw | ConvertFrom-Json).packageManager
npm ci
rustup toolchain install
$env:PLAN_FLOW_TEST_DB = Join-Path $env:TEMP 'plan-flow-dev.sqlite3'
npm run desktop
```

La commande de développement lance **Plan Flow Test**. Son identifiant Windows, sa fenêtre, son instance unique et sa base sont distincts de Plan Flow. Par défaut, la base de test est `%LOCALAPPDATA%\PlanFlowTest\plan-flow.sqlite3`. La variable `PLAN_FLOW_TEST_DB` remplace ce chemin dans l’édition de test, qui ignore `PLAN_FLOW_DB`. Utiliser `npm start` pour travailler sur l’interface dans un navigateur. Les règles de validation et de persistance sont dans `crates/core`. L’interface Tauri et la [CLI](docs/cli.md) les partagent.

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

Construire l’édition isolée avec `npm run build:test`. Les exécutables `plan-flow-test.exe` et `plan-flow-test-cli.exe` se trouvent dans `artifacts/Plan Flow Test/`. Cette étape utilise `target/verification/` et laisse l’installateur de production intact.

Avec Python 3 et le paquet Playwright, lancer `python scripts/test-desktop.py`. Le script utilise uniquement cette édition, une base fictive et un profil WebView2 temporaire. Garder l’édition de test fermée avant le lancement. L’édition de travail peut rester ouverte. Les captures restent dans `artifacts/`, ignoré par Git. Aucune publication en ligne.

Pour inclure le sélecteur natif (pywinauto), la lecture d’une mire MP4 muette (imageio-ffmpeg) et le cycle de vie Windows (pywin32), exécuter les commandes suivantes.

```powershell
$env:TEST_NATIVE_PICKER = '1'
$env:TEST_VIDEO = '1'
$env:TEST_TRAY = '1'
python scripts/test-desktop.py
```
