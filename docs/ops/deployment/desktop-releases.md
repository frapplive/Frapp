# Desktop releases

How the two desktop apps, **Frapp Staging** and **Frapp** (`apps/desktop`, [ADR-29](../../../spec/architecture/adr/adr-29.md)) are signed, published and updated ([#4843](https://github.com/frapplive/Frapp/issues/4843)). The app itself is described in [`spec/architecture/README.md` § 3.4a](../../../spec/architecture/README.md#34a-desktop-appsdesktop).

> **Not yet run end to end (2026-11-25).** Everything here is built and unit-tested, and the pieces that could be checked without credentials were: packaging with nothing installed (Linux, in a clean copy), the link signature against Google's own client library, and every `gcloud` and electron-builder flag against the installed tools. No signed build, upload or update has happened yet, because the signing secrets don't exist (production's bucket has since 2026-11-30; staging's does not yet). The first `Desktop release` run is the first real test; correct this note when it has passed.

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

Both install on one computer without touching each other: each has its own settings folder, session, sign-in link and update feed. The **Desktop release** workflow's `environment` input picks the app, and defaults to `staging`. Both are signed with the same certificates, and both share one version number (`apps/desktop/package.json`).

Everything below reads the same for either app; where a name differs, the table above has it.

## How it fits together

```text
Desktop release (workflow_dispatch, main only)
  build     ubuntu, no secrets     npm ci, compile apps/desktop/dist
  sign      macOS + Windows        `automation` environment: package, sign, notarize, verify;
                                   installs only the pinned packaging tools (tools/desktop-release)
  publish   ubuntu                 the run's environment (`production`: Paul approves): upload, point beta

gs://<the app's bucket>/desktop/          private bucket, the environment's project
  the app's installer, dmg and zip
  feeds/<v>/latest.yml, latest-mac.yml    that version's feeds, kept
  beta.yml, beta-mac.yml                  what apps on "Get Updates Early (Beta)" read
  latest.yml, latest-mac.yml              what every other app reads

installed app -> GET <the app's update address>/<file>
              -> 302 to a link into the bucket that works for one hour
```

- **Versions are plain** (`0.2.0`). A channel is a feed file, never a version suffix, so promoting a release moves a feed and rebuilds nothing.
- **The bucket is private**, as the organization requires ([`google-cloud.md`](google-cloud.md): no public buckets). The API signs each link as its own identity with no key file (`apps/api/src/infrastructure/google/gcs-signed-url.client.ts`), and only for a file the bucket holds: the route is public, so a name that merely looks right gets a 404 and costs no signature. The API re-reads the bucket's file list every minute, and ten seconds after a miss (`apps/api/src/application/services/desktop-update/desktop-update.service.ts`; name rules in `apps/api/src/domain/constants/desktop-updates.ts`).
- **Updates download whole files.** Partial downloads are off (`apps/desktop/src/main/updater.ts`), because each byte range would be its own trip through the redirect, so a release uploads no `.blockmap` files.
- **Only a signed release updates itself.** `apps/desktop/electron-builder.base.yml`, which both packaging files extend, sets `publish: null`; the `sign` job alone passes the update address, which electron-builder writes into the app as `app-update.yml`. A build without that file (a `Desktop build` artifact, a local `npm run dist`) never checks for updates, so an unsigned copy can't pull a release it would then fail to verify. Don't hand `Desktop build` installers to testers: they stay on that build forever.
- **The packaging tools are pinned.** The `sign` job holds the certificates, so it runs `npm ci --ignore-scripts` in `tools/desktop-release` (electron-builder and its whole tree, from that folder's own lockfile) and nothing from the repo's lockfile. Raise electron-builder there and in `apps/desktop/package.json` together. One piece is not pinned: electron-builder installs Microsoft's `TrustedSigning` PowerShell module at whatever version is newest ([#6082](https://github.com/frapplive/Frapp/issues/6082)).
- **An installed app never moves to an older version.** Pointing a channel back stops new installs of a bad release; installs that already took it stay until a higher version is published.
- **Each API serves only its own bucket** (`desktopReleasesBucket` in `apps/api/src/domain/constants/desktop-updates.ts`), so staging can hand out nothing of production's and the reverse. An API whose bucket doesn't exist yet answers 503 on the route.
- **The two packaging files name each app's own sign-in link, and the shared base names none.** electron-builder joins a list in an extending file onto its base's list, so a scheme in the base would be claimed by both apps (`apps/desktop/src/shared/variant.spec.ts` holds this).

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

## Releasing a version

1. Raise `version` in `apps/desktop/package.json` in a PR and merge it. A version is published once: the workflow refuses one whose feeds are already in the bucket. It also refuses one that an earlier run left half uploaded (a `publish` job that died partway), because a second build is signed again and its files no longer match the ones already there. Either way the fix is the same: raise the version and release that.
2. Actions, **Desktop release**, Run workflow on `main`, `environment` the app to release (`staging` unless it is Frapp itself), action `release`.
3. `build` and `sign` need no click. The macOS job fails if Gatekeeper would reject the app (`spctl`, `stapler validate`); the Windows job fails unless the installer's signature is valid and its signer is exactly `AZURE_SIGNING_PUBLISHER_NAME`, the name installed copies will check. Both fail if the packaged app doesn't carry its environment's update address, and the macOS job fails if the app's id is its twin's.
4. For `production`, approve the gate on `publish`; a `staging` run needs no click. It uploads the files, keeps the version's feeds, and points **beta** at it. No ordinary install moves.
5. Try it: install the previous version, tick **Get Updates Early (Beta)** in the app's menu, and wait for "Frapp Staging X is ready" (or "Frapp X is ready" for production).

### One OS at a time

The `platforms` input (`all`, `mac`, `windows`; default `all`) runs a release or a `point` for one OS: only that OS is built and signed, so the run needs only that OS's signing secrets, and only its files and feed move. It exists so the Mac app can ship while the Windows certificate is still being issued (Azure's identity validation takes days to weeks). Windows can join the same version later with a `windows` run: a version is published once per OS, never twice for the same one. After a one-OS release, promote with the same `platforms` value; a `point` for `all` at a version one OS lacks fails and writes nothing.

## Promoting, staging and pulling a release

All three are the same run: Actions, **Desktop release**, the app's `environment`, action `point` (then, for `production`, the approval).

| Goal | channel | version | percent |
| --- | --- | --- | --- |
| Give a tested beta to everyone | `latest` | the version | blank |
| Give it to a share of installs first | `latest` | the version | a percent, such as `20`; run again with a higher number, then blank |
| Stop offering a bad release | the channel it is on | the version before it | blank |

A release that was promoted is on both channels: pull it from `latest` and from `beta`, one run each. A run reads and checks every feed it is about before it writes any, so Windows and Mac end up on different versions only when a run names one OS.

## What is verified and what is not

- **Checked against the tools (2026-11-25):** `gcloud storage` flags and `CLOUDSDK_AUTH_ACCESS_TOKEN` (gcloud's own source); `azureSignOptions`, the `AZURE_*` sign-in variables, `CSC_LINK` and the `APPLE_API_*` notarization variables (electron-builder 26.18.1's source); the updater following redirects, reading `<channel>.yml`, and checking the Windows publisher (electron-updater 6.8.11's source); packaging from a checkout with no `node_modules`; `publish: null` leaving `app-update.yml` out and `-c.publish.provider=generic -c.publish.url=...` writing it; the link's signing text against `@google-cloud/storage`.
- **Derived, not run:** that GitHub's macOS and Windows runners carry `gh`, and its Ubuntu runner `gcloud`; `spctl` and `stapler` accepting the notarized app; the first sign-as-itself call on Cloud Run, and the bucket listing it makes first (`roles/storage.objectViewer` carries `storage.objects.list` per Google's role reference); the Windows signer's `SimpleName` equalling the certificate's subject name.
- **Reviewed once (2026-11-25):** five review agents read the change before its PR; their findings were fixed without a second, independent check of each.
- **The staging app (2026-11-30):** checked locally that electron-builder 26.18.1 merges each packaging file onto the base as described (its own config loader, both files), that a staging build packages on Linux under the staging names, and that the variant is written into the bundle and a mistyped one fails the build. Read from electron-builder's source, not run: a one-click Windows install goes into a folder named for the package, which is why each packaging file sets its own `extraMetadata.name` (both would otherwise install into `desktop`). Derived, not run: the Mac and Windows file names (the `Desktop build` workflow checks them on its first run), the staging deployer's sign-in from the `staging` GitHub environment for this workflow, and macOS treating the two ids as separate apps.
