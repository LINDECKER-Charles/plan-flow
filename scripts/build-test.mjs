// Build the test edition separately so a test can never overwrite the deliverable.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';

if (process.platform !== 'win32') throw new Error('Cette édition est destinée à Windows.');
const target = resolve('target/verification');
const output = resolve('artifacts/Plan Flow Test');
const env = { ...process.env, CARGO_TARGET_DIR: target };
const options = { env, stdio: 'inherit' };
mkdirSync(output, { recursive: true });
execFileSync('cargo', ['build', '--locked', '--release', '-p', 'plan-flow-cli', '--features', 'test-edition'], options);
execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'build', '--no-bundle', '--config', 'src-tauri/test.conf.json'], options);
copyFileSync(join(target,'release','plan-flow-test.exe'),join(output,'plan-flow-test.exe'));
copyFileSync(join(target,'release','plan-flow-cli.exe'),join(output,'plan-flow-test-cli.exe'));
console.log('Plan Flow Test',output);
