# Making a release

A tag like `v0.2.0` on GitHub becomes a new version that the installed app offers by
itself ([ADR-0034](../../docs/adr/0034-updates-from-github-releases.md)).

## Every time

1. Write what is new in [`CHANGELOG.md`](../../CHANGELOG.md) under `## 0.3.0`, and commit it.
2. On `main`, with nothing left to commit:

```powershell
npm version 0.3.0      # writes the version, commits it and tags it v0.3.0
git push --follow-tags
```

GitHub does the rest in some minutes; follow it under **Actions**. If a check fails there is
no release. Fix it and use the next number: a published version never changes.

```mermaid
flowchart TB
  v["npm version 0.3.0"] -- "is it in CHANGELOG.md?" --> tag["tag v0.3.0, pushed"]
  tag --> checks["checks.yml<br/>all tests"]
  checks --> build["release.yml: tauri build<br/>+ tauri.release.conf.json"]
  key["the signing key<br/>(GitHub secret)"] --> build
  build --> setup["release.mjs setup<br/>our setup window around it"]
  setup --> pack["release.mjs pack<br/>both programs, latest.json, notes"]
  pack --> gh["GitHub Release"]
  gh -- "releases/latest/download/latest.json" --> app["the installed app"]
```

| File | What it is |
|---|---|
| `.github/workflows/checks.yml` | svelte-check, all tests and clippy, on every push to `main` and every pull request |
| `.github/workflows/release.yml` | runs the checks, builds, signs and publishes |
| `release.mjs check <version>` | stops when the version has no part in the changelog, the tag and `package.json` differ, or the public key is missing |
| `release.mjs setup` | builds our setup window around Tauri's installer ([ADR-0035](../../docs/adr/0035-our-own-setup-window.md)); run `npm run build` before |
| `release.mjs pack <folder>` | puts the two programs, `latest.json` and the notes in a folder |
| `tauri.release.conf.json` | tells Tauri to sign. Only a release uses it, so `npm run build` works without the key |

A release has two programs. **`Blue-Codex-Setup.exe`** is the one to download by hand; its address never
changes: `https://github.com/ngynmhieu/blue-codex/releases/latest/download/Blue-Codex-Setup.exe`.
**`blue-codex-update_….exe`** is for the app's own updates.

## Once: the signing key

The key proves that an update comes from you. Only you make it and see it. **Keep a copy of the
file and its password somewhere safe:** without them no installed app can update any more.

```powershell
npx tauri signer generate -w "$HOME\.tauri\blue-codex.key"
```

It asks for a password twice and makes two files. Give the secret one to GitHub:

```powershell
Get-Content -Raw "$HOME\.tauri\blue-codex.key" | gh secret set TAURI_SIGNING_PRIVATE_KEY
```

```powershell
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD
```

The content of `blue-codex.key.pub` is not secret. It goes in
`backend/crates/blue-codex-app/tauri.conf.json`, as `plugins.updater.pubkey`.

## Trying it on this PC

An update can be tried without GitHub and without touching the installed app: build two
versions with another `productName` and `identifier`, a throwaway key and the endpoint
`http://127.0.0.1:<port>/latest.json` (`dangerousInsecureTransportProtocol`), pack the newer one
with `RELEASE_URL` set to that address, serve the folder, install the older one and press Update.

To run an installer silently by hand, start it with `/S` from PowerShell. Git Bash turns `/S` into a
folder path, and the plain Windows pages open instead (there, set `MSYS_NO_PATHCONV=1` first).
