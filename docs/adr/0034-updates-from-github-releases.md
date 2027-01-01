# ADR-0034: A version tag makes a release, and the app offers it as an update

- **Status:** Accepted. Amended by ADR-0043
- **Date:** 2026-12-27
- **Deciders:** Hieu (wants a tag to become an update that the app offers; for Hieu's own use for now); Claude (the details)

## Context

Until now the app was installed by building it on this PC and running the installer by
hand. The installed copy was soon weeks behind. The repository is public on GitHub.

## Decision

- **GitHub does everything.** Actions run the checks on every push and build a release from
  a tag `v1.2.3`; GitHub Releases hold the installer (since ADR-0035 also our own setup window) and `latest.json`, which the app reads.
  There is no server of our own.
- **Tauri's updater** (`tauri-plugin-updater` 2) looks, downloads and installs. It is called
  from Rust, like every other command, so the window needs no new permission.
- **Every update is signed** with a key only Hieu has. The app has the public half and
  refuses anything else. The signature also carries the version
  (`requireSignedVersion`), so an old installer cannot pass for a new one.
- **Our own release script, not `tauri-action`:** no program of a third party runs in the
  job that has the key, and the same script can be tried on this PC.
- **The version stands in one place,** the root `package.json`. `npm version` writes it,
  and, since [ADR-0038](0038-rules-protect-the-repository.md), the tag comes after the merge.
- **The app offers, and never insists:** a quiet line in the Library with what is new, Update
  and Later (a comet since [ADR-0043](0043-a-new-version-comes-as-a-comet.md), which also splits
  downloading from installing). It installs only while the Library shows, never during Play,
  because Windows must close the app to install.
- **What is new** comes from `CHANGELOG.md`; a version without a part there is not released.

## Alternatives considered

- **Installing by itself, without asking:** the app would close at a bad moment.
- **The Microsoft Store:** an account and a review for every version.
- **A Windows certificate** against the "unknown publisher" warning: it costs money, and only
  the first download by hand shows the warning. Look at it again when others use the app.

## Consequences

- The first version with the updater (0.2.0) must be installed by hand.
- If the private key is lost, installed apps can never update again; a new installer must be
  downloaded by hand. So it needs a backup.
- The app now makes one kind of request to the internet by itself: it asks GitHub for
  `latest.json` when the Library opens, at most once in 6 hours. Nothing about the games or
  the player is sent.
- The program is public in the releases, as its code is. No game, script or translation is in it.
