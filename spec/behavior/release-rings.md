# Release Rings

A release ring decides which build of the web, phone and desktop apps a person gets: **beta** is the newest one, **stable** is the last one released to everyone (#7333). Both rings use the same API and the same data. Rings choose the app's build and nothing else.

## Who is on which ring

The first line that fits decides:

1. A person with a ring of their own has that ring.
2. A person who belongs to a beta chapter is on beta.
3. Everyone else is on stable.

- Alumni follow their chapter like everyone else in it (Paul, 2026-12-22; before that they stayed on stable).
- A ring belongs to the person, not to the chapter they have open, because a device runs one build. Someone in a beta chapter and a stable one is on beta.
- A wrong ring strands someone on a build, so anything unexpected is stable: an account that was deleted, a chapter that is gone, a value that isn't `beta`. An app that can't read its ring keeps the build it is on.
- The apps read the ring with their first screen, never as a request of its own.

## On the web

- Everyone opens `app.frapp.live`, on either ring. A beta member's browser carries a cookie, and Vercel answers it there with the newest build. Links, the sign-in, drafts and the installed desktop app therefore work the same on both rings.
- The app reads the ring when it opens. If the browser is on the other ring's build, it sets or clears the cookie and reloads once, before the member has started anything. A ring changed while the app is open, or read late, takes effect the next time it is opened.
- The cookie lasts two days, and the beta build renews it each time it reads the ring. So a member whose browser can't open the beta build is back on stable within two days of being taken off beta. When beta is broken for everyone, it is rolled back instead.
- An open app takes a new version by itself while its member is away, in a browser and in the desktop app: hidden for a minute, or on screen and untouched for ten (Paul, 2026-12-29). It asks at most every 15 minutes, and never reloads over something a reload would lose: words in a field, a form, an attached file, a recording, an upload, an open dialog, sound playing, or an answer still being written. In the desktop app it also waits five minutes after a notification, because a click on one is answered by the page that raised it.
- A press between the shell's pages, Back and Forward included, stays in the build that is open ([`../ui/web-dashboard/README.md` § Addresses](../ui/web-dashboard/README.md#addresses)). A page whose code hadn't been fetched before a deploy took it away loads the new version, unless that would lose something. Switching chapter loads the app again on purpose, and a page outside the shell (sign-in, founding a chapter) comes from whichever build is out.
- An app that loaded while hidden marks nothing as read until somebody looks at it.
- What only the page remembers and nobody typed goes with it: a suggestion card's picks, "While you were away", when they were last active, and which notifications were raised.
- The app asks which version is out at `/frapp-version`. It can't live under `/.well-known/`, because Vercel never rewrites that path and a beta browser would be told of the released build.
- A load the app caused is recorded (not the one that crosses to or from a legacy page): `app-reloaded` in PostHog, and `move.reloaded` on the press that caused one ([`observability.md` § Click to content](observability.md#click-to-content)).
- Sign-in and the public pages come from whichever build the browser was last given.
- Errors in Sentry carry the tag `ring`, and usage events in PostHog the property `release_ring`: which ring's build sent them.

## On the phone

- A ring is an update channel. The store app is built on `production`, which is stable's; a beta member's app asks for the `beta` channel's updates instead, and remembers it across launches. It is the one app from the store on either ring.
- The app reads the ring at launch and whenever it changes. If it is on the other ring's channel, it downloads that channel's newest update, which then runs like any other: on the next launch, on a return after ten minutes away, or when the member presses Restart to update. A change of ring never restarts the app.
- The app changes ring at most once a launch. A ring that changes again waits for the next one.
- If beta has no update for the installed version, the app stays on stable and tries again the next time it is opened. Going back to stable always works: with no update there, the app runs the build from the store, as every stable phone does.
- The move back works from any build on either ring, because the code that follows the ring is in both. The one exception is a phone sent back to a store build older than that code: it stays on beta's channel until beta's next update. Stable's channel gets its updates when a release is promoted ([§ Releasing](#releasing)).
- Development builds and Expo Go have no ring.
- Errors in Sentry carry the running channel as `expo.updates.channel`, and usage events in PostHog as `app_update_channel`.

## What a member sees

- The foot of Settings says which version the app is, such as **Frapp 0.52.0**, on web and phone. It is the release's own number, so a bug report can name it.
- A member on beta has a **Beta** tag beside it. Nobody else sees the word.
- Local builds have no number to show, so they have no line unless the member is on beta.

## Releasing

- **Every merge ships to beta.** Deploy production puts the new API live for everyone, watches it for ten minutes, and only then gives the build to beta: the web app, the phones' update and the desktop app's beta channel. Stable's apps don't move. The deploy is tagged `vX.Y.Z`.
- **Promote** is the owner's click that gives stable what beta runs now, or an earlier release beta has had. It moves the web app, the landing site, the phones and the desktop app, builds nothing, and tags the release `stable/vX.Y.Z`. Its summary says what stable gets, and beta's new errors, before the owner approves.
- Stable never gets a build that beta hasn't run, or one that was rolled back.
- Stable never gets a build whose apps call something the API has dropped or changed since, on production now or on `main` for the next deploy (#8990). Promote then moves nothing, lists the calls, and names the newest release beta has run without one, or says no recent one is. It moves nothing either when it can't compare, such as when the API doesn't answer.
- **One API serves both rings.** So a change to the API must keep working for the app stable members have, on the web as well as the phone. `check:api-breaking:shipped` compares each change with the release stable runs and the one it would go back to, and blocks one that would break them.
- The desktop app is a window on the web app, so its ring is the web app's. Its own shell has a beta channel, which a member turns on in the app's menu.

## Going back

**Roll back** is one workflow for all of it, on the owner's click. It moves things to a release that already shipped, so it builds nothing.

| Choice | What goes back |
| --- | --- |
| `api` | The API, for everyone, and the apps of each ring that would then be newer than it |
| `beta` | Beta's web app and phones |
| `stable` | Stable's web app, landing site and phones |

- It goes to the release before the one running, or to an older one named in `to`. Run twice, it goes back twice. A release that was taken back is never picked again by itself.
- When the API doesn't answer, nothing can say what it runs, so `api` needs a release in `to`.
- When the apps it goes back to call something the API has dropped or changed since, the run lists the calls before the owner approves. It never refuses for that, because what it goes back from may be worse. For `beta` and `stable` it names an earlier release without one, or says no recent one is.
- A run that stopped half way is finished by running it again with the same release in `to`.
- `api` also takes a newer release in `to`, to undo going back too far.
- The next merge would deploy over an `api` or `beta` rollback. So would a deploy already running. The run moves everything first, then fails until `PRODUCTION_AUTO_DEPLOY` is `off` and no deploy is running.
- The database stays as it is. Every deploy proves that the build it replaces starts on the new database, so one release back is safe to start; further back is not proven, and the run says so before the owner approves.
- The desktop app stays as it is: an installed copy never takes an older version (`frapp-internal/releases/desktop-by-hand.mdx` § Promoting, staging and pulling a release).

## Setting a ring

- A chapter's ring is set by hand, on its row in `chapter_release_rings`. No client can write a ring: the tables have no policy, and only the API reaches them.
- One person's ring is set by an officer, from **Put on beta** or **Take off beta** in the ⋯ of that member's card. It is offered to an officer who is on beta, about any member whose name they may correct ([`members.md` § Profiles](members.md#profiles)): it needs `roles:manage`, and never works on yourself, on someone ranked above you, or on someone who is also in another chapter.
- Giving a person the ring they would get anyway clears their own, so they follow their chapter again.
- Logs show who changed it, as a change of app version.
- A person's own ring goes with their account when it is deleted.
