// The parts of a release that Tauri does not make (see README.md here):
//   node tools/release/release.mjs check <version>  stops when something is not ready
//   node tools/release/release.mjs setup            our setup window, around Tauri's installer
//   node tools/release/release.mjs pack <folder>    both programs, latest.json and the notes
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
const BUILT = join(process.env.CARGO_TARGET_DIR ?? fileURLToPath(new URL('backend/target', ROOT)), 'release');
const BUNDLE = join(BUILT, 'bundle/nsis');
const DOWNLOADS = process.env.RELEASE_URL ?? 'https://github.com/ngynmhieu/blue-codex/releases/download';

/** What the changelog says under `## <version>`; null when that is missing or empty. */
export function notesOf(changelog, version) {
  const parts = changelog.replaceAll('\r\n', '\n').split(/^## /m).slice(1);
  const part = parts.find((p) => p.split('\n', 1)[0].trim() === version);
  return part?.slice(part.indexOf('\n')).trim() || null;
}

/** What a running app reads to learn about the version. */
export const manifest = ({ version, notes, signature, url, date }) => ({
  version,
  notes,
  pub_date: date.toISOString(),
  platforms: { 'windows-x86_64': { signature, url } },
});

function check(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) throw new Error(`"${version}" is not a version like 0.2.0.`);
  if (!notesOf(read('CHANGELOG.md'), version)) throw new Error(`CHANGELOG.md says nothing under "## ${version}".`);
  const { pubkey } = JSON.parse(read('backend/crates/blue-codex-app/tauri.conf.json')).plugins.updater;
  if (!pubkey) throw new Error('tauri.conf.json has no public key yet. See tools/release/README.md.');
}

/** The installer that Tauri made for this version. */
function findInstaller() {
  const { version } = JSON.parse(read('package.json'));
  const found = readdirSync(BUNDLE).filter((f) => f.endsWith(`_${version}_x64-setup.exe`));
  if (found.length !== 1) throw new Error(`Expected one installer for ${version} in ${BUNDLE}, found ${found.length}.`);
  return { version, installer: found[0] };
}

/** `tauri build` must have run before: it makes the installer and the screens. */
function setup() {
  const { installer } = findInstaller();
  const args = ['build', '--release', '--locked', '-p', 'blue-codex-app', '--bin', 'blue-codex-setup', '--features', 'setup,tauri/custom-protocol'];
  const env = { ...process.env, BLUE_CODEX_INSTALLER: join(BUNDLE, installer) };
  execFileSync('cargo', args, { cwd: fileURLToPath(new URL('backend/', ROOT)), env, stdio: 'inherit' });
}

function pack(folder) {
  const { version, installer } = findInstaller();
  const name = `blue-codex-update_${version}_x64.exe`;
  const notes = notesOf(read('CHANGELOG.md'), version) ?? '';
  const signature = readFileSync(join(BUNDLE, `${installer}.sig`), 'utf8').trim();
  const about = manifest({ version, notes, signature, url: `${DOWNLOADS}/v${version}/${name}`, date: new Date() });
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(BUNDLE, installer), join(folder, name));
  copyFileSync(join(BUILT, 'blue-codex-setup.exe'), join(folder, 'Blue-Codex-Setup.exe'));
  writeFileSync(join(folder, 'latest.json'), JSON.stringify(about, null, 2));
  writeFileSync(join(folder, 'notes.md'), notes);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, value] = process.argv.slice(2);
  try {
    if (what === 'check') {
      check(value);
      const { version } = JSON.parse(read('package.json'));
      if (process.env.GITHUB_REF_NAME && version !== value) throw new Error(`The tag says ${value}, package.json says ${version}.`);
    } else if (what === 'setup') setup();
    else if (what === 'pack') pack(value);
    else throw new Error('Use: release.mjs check <version> | setup | pack <folder>');
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
