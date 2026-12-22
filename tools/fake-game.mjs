// npm run fake-game: starts the development app on the fake game's page
// (frontend/docs/modules/play.md, "The fake game").
import { spawn } from 'node:child_process';

const config = JSON.stringify({ build: { devUrl: 'http://localhost:1420/dev/fake-game' } });
const cli = new URL('../node_modules/@tauri-apps/cli/tauri.js', import.meta.url);
const app = spawn(process.execPath, [cli.pathname.slice(process.platform === 'win32' ? 1 : 0), 'dev', '--config', config], { stdio: 'inherit' });
app.on('exit', (code) => process.exit(code ?? 1));
