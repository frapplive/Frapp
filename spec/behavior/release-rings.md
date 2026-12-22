# Release Rings

A release ring decides which build of the web, phone and desktop apps a person gets: **beta** is the newest one, **stable** is the last one released to everyone (#7333). Both rings use the same API and the same data. Rings choose the app's build and nothing else.

## Who is on which ring

The first line that fits decides:

1. A person with a ring of their own has that ring.
2. A person who belongs to a beta chapter, and does not hold that chapter's Alumni role, is on beta.
3. Everyone else is on stable.

- Alumni stay on stable even in a beta chapter (Paul, 2026-12-07). One of them can still be given beta as their own ring.
- A ring belongs to the person, not to the chapter they have open, because a device runs one build. Someone in a beta chapter and a stable one is on beta.
- A wrong ring strands someone on a build, so anything unexpected is stable: an account that was deleted, a chapter that is gone, a value that isn't `beta`. An app that can't read its ring keeps the build it is on.
- The apps read the ring with their first screen, never as a request of its own.

## On the web

- Everyone opens `app.frapp.live`, on either ring. A beta member's browser carries a cookie, and Vercel answers it there with the newest build. Links, the sign-in, drafts and the installed desktop app therefore work the same on both rings.
- The app reads the ring when it opens. If the browser is on the other ring's build, it sets or clears the cookie and reloads once, before the member has started anything. A ring changed while the app is open, or read late, takes effect the next time it is opened.
- The cookie lasts two days, and the beta build renews it each time it reads the ring. So a member whose browser can't open the beta build is back on stable within two days of being taken off beta. When beta is broken for everyone, it is rolled back instead.
- Sign-in and the public pages come from whichever build the browser was last given.
- Errors in Sentry carry the tag `ring`, and usage events in PostHog the property `release_ring`: which ring's build sent them.

## On the phone

- A ring is an update channel. The store app is built on `production`, which is stable's; a beta member's app asks for the `beta` channel's updates instead, and remembers it across launches. It is the one app from the store on either ring.
- The app reads the ring at launch and whenever it changes. If it is on the other ring's channel, it downloads that channel's newest update, which then runs like any other: on the next launch, on a return after ten minutes away, or when the member presses Restart to update. A change of ring never restarts the app.
- The app changes ring at most once a launch. A ring that changes again waits for the next one.
- If beta has no update for the installed version, the app stays on stable and tries again the next time it is opened. Going back to stable always works: with no update there, the app runs the build from the store, as every stable phone does.
- The move back works from any build on either ring, because every deploy gives both channels an update and the code that follows the ring is in both. The one exception is a phone sent back to a store build older than that code: it stays on beta's channel until beta's next update.
- Frapp Staging, development builds and Expo Go have no ring.
- Errors in Sentry carry the running channel as `expo.updates.channel`, and usage events in PostHog as `app_update_channel`.

## What a member sees

- The foot of Settings says which version the app is, such as **Frapp 0.52.0**, on web and phone. It is the release's own number, so a bug report can name it.
- A member on beta has a **Beta** tag beside it. Nobody else sees the word.
- Staging and local builds have no number to show, so they have no line unless the member is on beta.

## Setting a ring

- A chapter's ring is set by hand, on its row in `chapter_release_rings`. No client can write a ring: the tables have no policy, and only the API reaches them.
- One person's ring is set by an officer, from **Put on beta** or **Take off beta** in the ⋯ of that member's card. It is offered to an officer who is on beta, about any member whose name they may correct ([`members.md` § Profiles](members.md#profiles)): it needs `roles:manage`, and never works on yourself, on someone ranked above you, or on someone who is also in another chapter.
- Giving a person the ring they would get anyway clears their own, so they follow their chapter again.
- Logs show who changed it, as a change of app version.
- A person's own ring goes with their account when it is deleted.
