# Desktop releases

How the two desktop apps, **Frapp Staging** and **Frapp** (`apps/desktop`, [ADR-29](../../../spec/architecture/adr/adr-29.md)) are signed, published and updated ([#4843](https://github.com/frapplive/Frapp/issues/4843)). The app itself is described in [`spec/architecture/README.md` § 3.4a](../../../spec/architecture/README.md#34a-desktop-appsdesktop).

> **First signed release 2026-11-30.** Frapp Staging 0.1.0 for Windows was built, signed by Azure Artifact Signing as "Paul Carlson", uploaded and served through `api-staging.frapp.live` by a run by hand ([46518474620](https://github.com/frapplive/Frapp/actions/runs/46518474620)). The automatic path below ([#6409](https://github.com/frapplive/Frapp/issues/6409)) reuses those jobs. Its first run follows the staging deploy of its own merge: the release workflow is part of the wrapper's fingerprint, and no release before it recorded one, so that run builds both apps and gives Frapp Staging to everyone.

## Two apps

The chapter lives on staging, so the app its members install is **Frapp Staging** (Paul, 2026-11-30). It is the same shell built as another variant (`apps/desktop/src/shared/variant.ts`), the way the phone has Frapp and Frapp Staging:

| | Frapp Staging | Frapp |
| --- | --- | --- |
| Opens | `app.staging.frapp.live` | `app.frapp.live` |
| App id | `live.frapp.desktop.staging` | `live.frapp.desktop` |
| Sign-in link | `frapp-desktop-staging://` | `frapp-desktop://` |
| Packaging file | `electron-builder.staging.yml` | `electron-builder.yml` |
| Files | `Frapp-Staging-Setup-<v>.exe`, `Frapp-Staging-<v>-universal.dmg`, `Frapp-Staging-<v>-universal-mac.zip` | `Frapp-Setup-<v>.exe`, `Frapp-<v>-universal.dmg`, `Frapp-<v>-universal-mac.zip` |
| Bucket | `gs://frapp-live-downloads-staging`, nonprod project | `gs://frapp-live-downloads`, prod project |
| Update address | `https://api-staging.frapp.live/v1/desktop/updates` | `https://api.frapp.live/v1/desktop/updates` |
| Download address (always the newest version on `latest`; what the web app's Get the desktop app bar and any shared link use, #6423) | `https://api-staging.frapp.live/v1/desktop/downloads/windows`, `.../mac` | `https://api.frapp.live/v1/desktop/downloads/windows`, `.../mac` |
| Package name (Windows install folder, update download folder) | `frapp-staging` | `frapp` |
| GitHub environment for `publish` and `point` | `staging` | `production` (Paul approves) |

Both install on one computer without touching each other: each has its own settings folder, session, sign-in link and update feed. Both are signed with the same certificates. Releases are automatic ([below](#automatic-releases)); a run of **Desktop release** by hand picks the app with its `environment` input, which defaults to `staging`.

Everything below reads the same for either app; where a name differs, the table above has it.

## How it fits together

```text
Desktop release (after each Deploy staging, or by hand on main)
  plan      ubuntu, no secrets     `staging` environment: fingerprint the wrapper, assign the version,
                                   read what staging's latest offers, decide what to build
  build     ubuntu, no secrets     npm ci once, compile apps/desktop/dist for each app
  sign      macOS + Windows        `automation` environment: package, sign, notarize, verify;
                                   installs only the pinned packaging tools (tools/desktop-release);
                                   Frapp's signed files are kept 90 days for Deploy production
  publish   ubuntu                 `staging` (or a by-hand run's environment): upload, point beta
                                   (and latest, when automatic)
  alert     ubuntu                 emails the owner when a job failed

Deploy production
  desktop   ubuntu                 `production` environment, approved with the deploy: after the
                                   deploy succeeds, publish the kept signed Frapp to beta and latest

gs://<the app's bucket>/desktop/          private bucket, the environment's project
  the app's installer, dmg, zip and AppImage
  feeds/<v>/latest.yml, latest-mac.yml, latest-linux.yml   that version's feeds, kept
  feeds/<v>/wrapper.json                  that version's wrapper fingerprint and commit
  hold.json                               a wrapper pulled back by hand, which automatic runs skip
  beta.yml, beta-mac.yml, beta-linux.yml  what apps on "Get Updates Early (Beta)" read
  latest.yml, latest-mac.yml, latest-linux.yml   what every other app reads

installed app -> GET <the app's update address>/<file>
              -> 302 to a link into the bucket that works for one hour
```

- **Versions are plain and assigned** (`0.1.2972`): `apps/desktop/package.json`'s major and minor, and the number of commits in the released commit's history as the patch (`scripts/ci/plan-desktop-release.mjs`). `main` only moves forward, so a later commit always gets a higher version, which is what installed apps compare. Nobody raises the version by hand; raise the minor in `package.json` only to mark a bigger change. A channel is a feed file, never a version suffix, so promoting a release moves a feed and rebuilds nothing.
- **The bucket is private**, as the organization requires ([`google-cloud.md`](google-cloud.md): no public buckets). The API signs each link as its own identity with no key file (`apps/api/src/infrastructure/google/gcs-signed-url.client.ts`), and only for a file the bucket holds: the route is public, so a name that merely looks right gets a 404 and costs no signature. The API re-reads the bucket's file list every minute, and ten seconds after a miss (`apps/api/src/application/services/desktop-update/desktop-update.service.ts`; name rules in `apps/api/src/domain/constants/desktop-updates.ts`).
- **Updates download whole files.** Partial downloads are off (`apps/desktop/src/main/updater.ts`), because each byte range would be its own trip through the redirect, so a release uploads no `.blockmap` files.
- **A downloaded update installs while the window is closed** ([#6593](https://github.com/frapplive/Frapp/issues/6593)). Closing the window keeps the app running beside the clock, so an update that waited for the app to quit never installed: Paul's copy sat on 0.1.0 through every release until 2026-12-02. Once an update has downloaded and the window is closed, the app restarts itself onto it and comes back with its window still closed (`restartsQuietly` in `apps/desktop/src/shared/update-policy.ts`, checked when the download ends and every minute after). A hidden window counts as closed, and so does a minimized one, which is where the X puts it on Windows when the member turns on "Keep on the taskbar when closed" (#6603, #7808). It never restarts under an open window; there the page's **Restart to update** line and the menu's **Restart to Update** are the way in, and otherwise the update installs at the next restart or quit. Since 2026-12-03 the shell raises no system notification for a downloaded update; the page asks over the bridge (`updateStatus`, `restartToUpdate`) instead. The same status says when the copy doesn't update itself or its last two tries failed (`UPDATE_FAILURES_BEFORE_FALLBACK`), and only then does the page offer the download. A version whose quiet restart didn't take is not tried that way again. Not yet run on an installed Windows or Mac copy.
- **A copy that is behind says so.** Inside a copy from before #6595, or a current copy whose own updating is off or failing, the web app compares the version the shell reports with the one the downloads route offers and shows a line with a download link when the shell is older; a newer copy gets only Restart to update, once its own download is waiting ([`web-dashboard/README.md` § Update the desktop app](../../../spec/ui/web-dashboard/README.md#update-the-desktop-app-inside-the-app)). This comes from the web side, so it reaches copies too old to carry the fix above. Every Sentry event from the web app inside the shell carries `desktop.version` and `desktop.platform` tags (`apps/web/lib/desktop/use-desktop-runtime.ts`). Each load also records the copy on the member's account (`user_settings.desktop_app_version`, `desktop_app_platform`, `desktop_app_seen_at`, #6614), so installs are counted with `select desktop_app_platform, desktop_app_version, count(*) from user_settings where desktop_app_seen_at is not null group by 1, 2;`, and PostHog events from inside the app carry `client: desktop`, `desktop_version` and `desktop_platform`. The shell has no error reporting of its own, so it holds its last failed check, download or install, and a quiet restart that did not take, and the web app asks for it over the bridge (`takeUpdateProblem`) when it opens and every minute and sends it to Sentry as a warning whose title names the step and the error (`WHAT_FAILED` in `update-problem.ts`), grouped by step and offered version and tagged `desktop.update.kind`, `desktop.update.running`, `desktop.update.offered` and `desktop.update.failed_at` (#6595; `apps/desktop/src/shared/update-report.ts`, `apps/web/lib/desktop/update-problem.ts`). Each failure is handed over once: only the error's first line is kept (an HTTP error's address and headers change on every try), so a later check that fails the same way sends nothing, and the last 20 reported are remembered across launches. A quiet-restart mark the app has since got past is not reported. A failure the page took but couldn't deliver (Sentry unreachable, a reload mid-call) is not sent again. A build that doesn't update itself never holds one, and a copy older than this change still sends nothing.
- **Only a signed release updates itself.** `apps/desktop/electron-builder.base.yml`, which both packaging files extend, sets `publish: null`; the `sign` job alone passes the update address, which electron-builder writes into the app as `app-update.yml`. A build without that file (a `Desktop build` artifact, a local `npm run dist`) never checks for updates, so an unsigned copy can't pull a release it would then fail to verify. Don't hand `Desktop build` installers to testers: they stay on that build forever.
- **The packaging tools are pinned.** The `sign` job holds the certificates, so it runs `npm ci --ignore-scripts` in `tools/desktop-release` (electron-builder and its whole tree, from that folder's own lockfile) and nothing from the repo's lockfile. Raise electron-builder there and in `apps/desktop/package.json` together. That lockfile also overrides `tar` to 8 ([#6569](https://github.com/frapplive/Frapp/issues/6569)), so the `sign` job's tree differs from the one `npm run dist -w apps/desktop` resolves: electron-builder's own file-mode `tar` calls work on tar 8, but node-gyp's streaming extract does not, and it runs only on a native-module rebuild, which `npmRebuild: false` in `apps/desktop/electron-builder.base.yml` keeps off. A green Desktop build check would not catch turning that on; the first signed release would fail. One piece is not pinned: electron-builder installs Microsoft's `TrustedSigning` PowerShell module at whatever version is newest ([#6082](https://github.com/frapplive/Frapp/issues/6082)).
- **An installed app never moves to an older version.** Pointing a channel back stops new installs of a bad release; installs that already took it stay until a higher version is published.
- **Each API serves only its own bucket** (`desktopReleasesBucket` in `apps/api/src/domain/constants/desktop-updates.ts`), so staging can hand out nothing of production's and the reverse. An API whose bucket doesn't exist yet answers 503 on the route.
- **The two packaging files name each app's own sign-in link, and the shared base names none.** electron-builder joins a list in an extending file onto its base's list, so a scheme in the base would be claimed by both apps (`apps/desktop/src/shared/variant.spec.ts` holds this).

## Automatic releases

Since [#6409](https://github.com/frapplive/Frapp/issues/6409) (Paul, 2026-11-30: "I never need to do this again"), a change to the app reaches installed copies with no step by hand, and a web change starts no build: the app is a window on the web app.

**What counts as a change.** The wrapper's fingerprint (`scripts/ci/desktop-fingerprint.mjs`) hashes every tracked file under `apps/desktop` except unit tests (with `package.json`'s `version` left out), `tools/desktop-release`, the brand images the packaging files name, the TypeScript base config, the root lockfile's entries for what the shell bundles (`electron-updater` and its dependencies, nothing else), and `.github/workflows/desktop-release.yml`. A test holds the bundled list to the shell's imports.

**Frapp Staging.** After every successful **Deploy staging**, **Desktop release** runs for the commit it shipped. `plan` reads, per OS, which wrapper staging's `latest` channel gives everyone (the `wrapper.json` kept beside the version it offers). Where that isn't this commit's wrapper, it builds, signs and publishes Frapp Staging to **beta and latest**, so every install takes it. A revert to an earlier wrapper therefore ships too, under a new and higher version, since installs never move to a lower one. Beside each of those it builds and signs **Frapp** at the same version, and it also signs Frapp for any OS with no kept signed build of this wrapper; it publishes nothing for Frapp. The signed Frapp files are an Actions artifact, `desktop-production-signed-<os>-<fingerprint>`, kept 90 days; only one uploaded by this repository's own run on `main` counts, and the newest wins.

**Frapp.** **Deploy production**'s `desktop` job names the `production` environment and needs only `validate`, as the deploy does, so both wait at the reviewer gate together and the one review approves both (GitHub approves an environment for every job of the run waiting on it; read from GitHub's docs, not yet seen on a run). It then waits for the deploy job, and only if that succeeded compares the fingerprint of the shipped commit with the record kept beside the version production's `latest` channel offers (`feeds/<v>/wrapper.json`). If they differ it publishes the newest kept signed build of that fingerprint to beta and latest (`scripts/ci/desktop-production.mjs`). A rollback publishes nothing: when the shipped commit is older than the one `latest`'s version was built from, the job leaves that OS alone with a notice, because installs never move to an older version. If a second approval prompt ever appears on a Deploy production run, approve it, and correct this paragraph.

**Retries.** One OS failing never holds back the other: `publish` puts out whichever signed, and the next run builds the one still missing, because staging's `latest` still offers another wrapper there. To retry a failed run without waiting for the next merge, use **Re-run failed jobs** or **Re-run all jobs**: a re-run keeps the commit, so it keeps the version. A version's files are written over freely until a channel names it, and never after; a retry of the same wrapper then uploads nothing and gives the channels it hadn't moved the version's kept feed, so their checksums always match the files in the bucket.

**Pulled-back releases stay pulled back.** Pointing `latest` back at an older version ([below](#promoting-staging-and-pulling-a-release)) writes `hold.json` in that app's bucket, naming the wrapper it moved away from. Automatic runs (Frapp Staging's plan and Deploy production's `desktop` job) leave a held wrapper alone with a notice, so a web-only merge doesn't put it back. The hold lasts until the wrapper changes (the fix merges) or `latest` is pointed at that wrapper again by hand. Each app has its own hold: pulling a release back from Frapp Staging doesn't stop Deploy production publishing the same wrapper to Frapp, so ship production only after the fix.

**Failures email the owner.** The `alert` job (and Deploy production's `desktop-outcome`) raise an `incident` issue assigned to Paul through `scripts/ci/mobile-release-alert.mjs`, as a failed phone build does: one email per change in what fails, closed by the next automatic run whose jobs all succeed. A job that never got a machine counts as failed.

**When Deploy production has no signed build.** It depends on whether one is still coming.

- **Late.** A Desktop release, or the staging deploy it follows, hasn't finished. The `desktop` job stays green with a warning naming that run, the OS keeps the version it has, and the next Deploy production publishes the build. Nothing to do, and no email. An alert already open stays open until the build is out. A production deploy soon after a merge can always get there first, because signing starts only after staging's deploy and GitHub is sometimes short of Macs.
- **Lost.** Nothing running will sign it: the build expired after 90 days, or its signing failed or never got a machine. The job fails for that OS. The next merge that deploys to staging signs the missing build. To have it sooner after a failure, open the last Desktop release that failed and choose **Re-run failed jobs**. Either way the next Deploy production publishes it.
- **It can't wait for the next Deploy production.** Run **Desktop release** by hand with `environment` `production` and `commit` set to the shipped commit, approve it, then `point` latest at the version it printed. Don't leave `commit` blank: that builds `main`'s tip, whose wrapper production may not have shipped.

## One-time setup

Owner-only. In a chat these are walked one at a time.

### 1. The buckets

In Cloud Shell, on `main`, once per environment:

```bash
bash scripts/gcp/desktop-downloads.sh staging cs-project-6vw9f5xp
bash scripts/gcp/desktop-downloads.sh production cs-project-nyit2x59
```

Each makes that environment's private bucket and three grants (the deployer writes, the API reads and signs), and ends with a `Done` block. Production's was made on 2026-11-30, by the script's earlier one-argument form; running it again changes nothing. Nothing in the API's configuration changes, but the environment must be running a build that has the route and reads its own bucket: staging gets one with every merge, and production needs **Deploy production** on a commit at or after the one that added it.

To check: `curl -sI https://api-staging.frapp.live/v1/desktop/updates/latest.yml` (or `api.frapp.live` for production) answers `302` with a `storage.googleapis.com` address in `location` once a release has been promoted; before that it answers `404`, as it does for any file the bucket doesn't hold. A `503` means the API could not read the bucket or sign; its log line `Desktop update link unavailable: <reason>` says why (`list_403` is the missing read grant, `sign_403` the missing sign-as-itself grant, `no_runtime_token` an API not on Cloud Run).

### 2. Signing secrets

All twelve are secrets of the **`automation`** GitHub environment (Settings, Environments, automation), which admits `main` only and has no reviewers ([`agent-infra.md` § GitHub environments and bootstrap secrets](../../ci-cd/agent-infra.md#github-environments-and-bootstrap-secrets)). They are GitHub secrets, not Infisical ones: only the `sign` job reads them. The job stops before packaging and names any that are missing.

| Secret | What it is |
| --- | --- |
| `MAC_CERTIFICATE_P12_BASE64` | The **Developer ID Application** certificate with its private key, exported from Keychain Access as `.p12`, then base64 (`base64 -i cert.p12 \| pbcopy`) |
| `MAC_CERTIFICATE_PASSWORD` | The password set when exporting that `.p12` |
| `APPLE_API_KEY_P8` | The whole text of an App Store Connect API key file (`AuthKey_XXXX.p8`), for notarization. A team key with the Developer role is enough |
| `APPLE_API_KEY_ID` | That key's Key ID |
| `APPLE_API_ISSUER` | The Issuer ID shown above the keys list in App Store Connect |
| `AZURE_TENANT_ID` | The Microsoft Entra tenant of the app registration below |
| `AZURE_CLIENT_ID` | The app registration's Application (client) ID |
| `AZURE_CLIENT_SECRET` | A client secret of that app registration. It expires (two years at most); the Windows `sign` job fails with an Azure sign-in error when it has. The one in use was made 2026-11-30 for two years (`az ad sp create-for-rbac --name frapp-desktop-signing --years 2`), so it stops working about **2028-11-30**; the identity validation behind the certificate profile expires sooner, 2027-11-30 |
| `AZURE_SIGNING_ENDPOINT` | The Artifact Signing account's regional address, such as `https://eus.codesigning.azure.net` |
| `AZURE_SIGNING_ACCOUNT` | The Artifact Signing account's name |
| `AZURE_SIGNING_PROFILE` | The certificate profile's name |
| `AZURE_SIGNING_PUBLISHER_NAME` | The certificate's subject name, exactly as Azure shows it (Paul's legal name, his pick on 2026-11-24). It is written into the app, and an installed copy refuses an update signed under another name |

The app registration needs the **Artifact Signing Certificate Profile Signer** role on the certificate profile. Azure's identity validation must be complete before a certificate profile can be made.

> Changing the publisher name later (an individual certificate to a company one) needs one bridging release that lists both names in `publisherName`, signed under the old one, before any release signed under the new one. Without it every installed Windows copy refuses the update.

## Releasing by hand

Rarely needed now ([Automatic releases](#automatic-releases)); this is the path for a release the automatic one can't make, or to try a build on beta first.

1. Actions, **Desktop release**, Run workflow on `main`, `environment` the app to release (`staging` unless it is Frapp itself), action `release`. It builds `main`'s tip, or the commit of `main` named in `commit` (a full commit id; anything not on `main` is refused), every time, under that commit's assigned version (the run summary names it). A version a channel already offers from another wrapper is refused: run it from a newer commit.
2. `build` and `sign` need no click. The macOS job fails if Gatekeeper would reject the app (`spctl`, `stapler validate`); the Windows job fails unless the installer's signature is valid and its signer is exactly `AZURE_SIGNING_PUBLISHER_NAME`, the name installed copies will check. Both fail if the packaged app doesn't carry its environment's update address, and the macOS job fails if the app's id is its twin's.
3. For `production`, approve the gate on `publish`; a `staging` run needs no click. It uploads the files, keeps the version's feeds and record, and points **beta** at it. No ordinary install moves.
4. Try it: install the previous version, tick **Get Updates Early (Beta)** in the app's menu, and wait for "Frapp Staging X is ready" (or "Frapp X is ready" for production).

### One OS at a time

The `platforms` input (`all`, `mac`, `windows`, `linux`; default `all`) runs a release by hand or a `point` for one OS: only that OS is built and signed, so the run needs only that OS's signing secrets, and only its files and feed move. After a one-OS release, promote with the same `platforms` value; a `point` for `all` at a version one OS lacks fails and writes nothing, which includes every version from before Linux shipped (#6550): point at one of those once per OS it has. Automatic runs handle each OS on its own already.

### Linux

Linux (#6550, 2026-12-01) is one file per app, an AppImage (`Frapp-<version>.AppImage`, `Frapp-Staging-<version>.AppImage`), built on an Ubuntu runner in the same `sign` matrix and published with the others. It differs from the other two in these ways:

- **Nothing signs it.** No store and no system checks a Linux app's publisher, so its leg reads no secret and costs nothing to set up. An install trusts an update by the address it was built with (its environment's API, over HTTPS) and the checksum the feed there gives.
- **There is no installer.** A member downloads the file, marks it executable (`chmod +x`, or the file manager's Properties) and runs it. Some distributions need FUSE 2 installed first (Ubuntu 22.04 and later: `sudo apt install libfuse2`, or `libfuse2t64` on 24.04).
- **It registers itself.** At each launch the app writes its own entry into the member's applications folder (`~/.local/share/applications/<app id>.desktop`), which puts it in the app menu and has it answer the browser sign-in's link (`apps/desktop/src/shared/linux-entry.ts`). Deleting the AppImage leaves that entry behind for the member to remove.
- **It updates in place.** The app only updates itself when run as the AppImage; the new version is saved in the same folder under its own name, and the entry follows it at the next launch.
- **The unread mark depends on the desktop.** The count is given to the system's launcher badge, which only some desktops draw, and the tray icon needs a desktop with a tray. The web bar promises neither on Linux.
- **The web bar never offers Open in the desktop app** on Linux: no account setting records a Linux install.

Deploy production publishing a commit from before Linux shipped reports Linux as failed, because no build of that wrapper was kept for it; Mac and Windows still publish.

## Promoting, staging and pulling a release

All three are the same run: Actions, **Desktop release**, the app's `environment`, action `point` (then, for `production`, the approval).

| Goal | channel | version | percent |
| --- | --- | --- | --- |
| Give a tested beta to everyone | `latest` | the version | blank |
| Give it to a share of installs first | `latest` | the version | a percent, such as `20`; run again with a higher number, then blank |
| Stop offering a bad release | the channel it is on | the version before it | blank |

A release that was promoted is on both channels: pull it from `latest` and from `beta`, one run each. Pulling `latest` back puts the wrapper on hold ([Automatic releases](#automatic-releases)), and the next automatic run says so in its summary; merge the fix (or a revert) to move on. A run reads and checks every feed it is about before it writes any, so two OSes end up on different versions only when a run names one OS.

## What is verified and what is not

- **Checked against the tools (2026-11-25):** `gcloud storage` flags and `CLOUDSDK_AUTH_ACCESS_TOKEN` (gcloud's own source); `azureSignOptions`, the `AZURE_*` sign-in variables, `CSC_LINK` and the `APPLE_API_*` notarization variables (electron-builder 26.18.1's source); the updater following redirects, reading `<channel>.yml`, and checking the Windows publisher (electron-updater 6.8.11's source); packaging from a checkout with no `node_modules`; `publish: null` leaving `app-update.yml` out and `-c.publish.provider=generic -c.publish.url=...` writing it; the link's signing text against `@google-cloud/storage`.
- **Derived, not run:** that GitHub's macOS and Windows runners carry `gh`, and its Ubuntu runner `gcloud`; `spctl` and `stapler` accepting the notarized app; the first sign-as-itself call on Cloud Run, and the bucket listing it makes first (`roles/storage.objectViewer` carries `storage.objects.list` per Google's role reference); the Windows signer's `SimpleName` equalling the certificate's subject name.
- **Automatic releases (2026-11-30, #6409):** the plan was run against the real GitHub API (fingerprint, version `0.1.2972`, all four builds planned), and a staging build packaged locally with the assigned version carried it in the app and the right update address. Derived, not run: the `plan` job's sign-in to staging's Google project (the same `staging` environment `publish` already signs in from), Deploy production's one approval for two jobs, and the hold, revert and rollback paths, which unit tests cover against a fake bucket. Five review agents read the change before its PR, each finding checked by a separate agent.
- **Reviewed once (2026-11-25):** five review agents read the change before its PR; their findings were fixed without a second, independent check of each.
- **Linux (2026-12-01, #6550):** run in a Linux sandbox, not on a member's desktop: electron-builder 26.18.1 packages `Frapp-Staging-<version>.AppImage` with `latest-linux.yml` and the update address in `resources/app-update.yml`; started headless, the app asks its feed for an update and writes its menu entry with the AppImage's path and icon. Not run anywhere: an update downloading and replacing the file, the sign-in link opening the app from a browser, the tray and badge on any real desktop, and the Ubuntu runner's leg of the workflow (its first automatic run is the check).
- **The staging app (2026-11-30):** checked locally that electron-builder 26.18.1 merges each packaging file onto the base as described (its own config loader, both files), that a staging build packages on Linux under the staging names, and that the variant is written into the bundle and a mistyped one fails the build. Read from electron-builder's source, not run: a one-click Windows install goes into a folder named for the package, which is why each packaging file sets its own `extraMetadata.name` (both would otherwise install into `desktop`). Derived, not run: the Mac and Windows file names (the `Desktop build` workflow checks them on its first run), the staging deployer's sign-in from the `staging` GitHub environment for this workflow, and macOS treating the two ids as separate apps.
