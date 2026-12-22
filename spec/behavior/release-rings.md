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

## Setting a ring

A chapter's ring is set by hand, on its row in `chapter_release_rings`. No client can write a ring: the tables have no policy, and only the API reaches them. A person's own ring goes with their account when it is deleted.
