> **NEW LOOK BUILT** ([#6138](https://github.com/frapplive/Frapp/issues/6138), 2026-12-09). The marketing site moved off Signet onto the app's new look (`@repo/theme/frapp.css`) ahead of the app's own cutover, and turned from a sign-up page into a chapter waitlist, because production has no app to join yet. The Signet site, its boards under `reference/` and its decisions D1 to D9 are retired, except the four carried below. The site's screens are drawn on the shared tokens; rendering the app's real components from a shared package comes after the app's cutover flip.

# UI/UX Specification: Marketing site (frapp.live)

> Frapp's storefront: a waitlist for chapters. What it is for, the owner's picks it is built to, the pages and what each carries, the copy rules, what its drawn screens may show, and the route, search and social-card facts that are easy to break. Token-level truth is the app's new look ([`../cutover.md`](../cutover.md), [`../reference/`](../reference/MANIFEST.md)); this page owns only what is the site's own.

## What the site is for

Production has no app a chapter can join yet, so every call to action is **Join the waitlist**. Paul set the direction on 2026-12-02: a waitlist people would feel they missed out on, with desktop, phone and web made plain. His picks, each taken on a card and not to be re-asked:

| Pick | Taken | What the site does |
| --- | --- | --- |
| Who joins | Chapters, anyone can sign theirs up | One email field. After joining, `/joined` asks for the school and the chapter or organization, both optional |
| Why join early | Founding chapters | The first 25 chapters (`FOUNDING_CHAPTER_COUNT` in `@repo/validation`) get their first semester free. The closing band carries it on every page but Chapters, which states it in its own section |
| Referral | On the Chapters page only, two months each | "Refer a chapter" sits on `/chapters` and nowhere else: the chapter that refers and the chapter it brings each get two free months (Paul, 2026-12-09). Nothing on the site or in the API tracks a referral yet; it is credited by hand |
| Testing versions | Build versions in, compare later | Every page view, call to action and sign-up carries `SITE_VERSION` ([`lib/site.ts`](../../../apps/landing/lib/site.ts)); compare once about 400 visitors have seen a version |
| Apps page | A platforms page, no buttons | iPhone, Android, Mac, Windows and web, each drawn. No store or download link until the stores open |
| Where sign-ups live | Our own database | `POST /v1/waitlist` stores the address and mails a confirmation through Resend ([#7520](https://github.com/frapplive/Frapp/issues/7520)); no outside list service |

Two findings from that research bind the copy. GroupMe has Mac and Windows apps, so no page may say otherwise and the compare tables carry no desktop row. And the landing's analytics are anonymous by design: the sign-up event carries where it happened and the version, never the address.

## Decisions carried from the Signet site

D1 to D9 were taken on 2026-09-18 for the Signet site ([#2364](https://github.com/pdcarlson/Frapp/issues/2364)). Four still hold; the rest (the gold, pricing on the page, the motion sheet, the phone board width, hero B) went with the site they were about.

| # | Decision | What it means now |
| --- | --- | --- |
| D2 | Privacy and Terms are not in the top nav | They sit in the footer's legal row |
| D5 | Sentence case on buttons and links | Every control and link, the nav's and footer's included |
| D7 | No "Documentation" link | The repo's contributor docs are not customer docs |
| D8 | The brand tagline stays out of the page body until Ask ships | The `<head>` title, the Open Graph and Twitter titles and the share card say "Frapp. Ask your chapter anything." ([`../brand-identity.md`](../brand-identity.md) §1 locks it). The page body leads on the site's own headline, `TAGLINE` in [`lib/site.ts`](../../../apps/landing/lib/site.ts). The app's signed-out screens follow the same rule and cite this row. _Changed 2026-12-14 in #7939 (Paul's decision to list the site in search): the share card and its alt keep the tagline, but the home `<head>`, Open Graph and Twitter titles now say what Frapp is for in searchable words, `HOME_TITLE` and `HOME_DESCRIPTION` in [`lib/site.ts`](../../../apps/landing/lib/site.ts)._ |

## Section inventory (as built)

Every page renders inside [`SiteShell`](../../../apps/landing/components/site/site-shell.tsx): a "Skip to content" link first in the tab order, the nav, one `<main id="content">`, then either the closing band and footer or the footer alone. The nav holds the crest and "Frapp", a Features menu, Chapters, Apps, About, Sign in (the web app's `/sign-in`, reported as `log-in`) and, once the page scrolls and the wide nav docks into a pill, **Join the waitlist**, which goes to `/chapters`. The footer lists the features, the platforms (each to `/apps`), About, Chapters, What's new, Compare and Support, then Privacy, Terms and FERPA.

| Route | Page | What it carries |
| --- | --- | --- |
| `/` | Home | The hero (the headline, the email field, the chat), then Chat, the platforms band, Events, Minutes, Tasks, Ask and a week in a chapter, each drawn as the app's own screen, the list of features, then the closing band with the founding offer |
| `/chat`, `/events`, `/tasks`, `/minutes`, `/documents`, `/ask` | One page per feature | Copy in [`feature-pages.ts`](../../../apps/landing/components/feature/feature-pages.ts): a hero with the email field, the feature's scene, and "Frapp Intelligence in …" with the cards that show what Frapp does for you there |
| `/chapters` | Chapters | Where Frapp started (the one real chapter, drawn without names), "Your chapter goes here." with the email field, and the founding and referral offers. Its closing band leaves the offer out, since the page just said it |
| `/apps` | Apps | The three devices drawn and the five platforms listed. No links out |
| `/compare/groupme`, `/compare/discord` | Compare | "Frapp and X": the features X does not have, drawn as cards, then a tick table with the rows X wins kept. Every competitor cell is checked on the competitor's own help pages on the day it changes |
| `/about` | About | What Frapp is, how it is built, and how to send feedback or get support |
| `/changelog` | What's new | `RELEASE_NOTES` from `@repo/validation`, the list the apps' What's new reads, so it never holds entries of its own |
| `/joined` | After joining | "You are on the list.", then add your school and chapter, and send Frapp to your exec board. Not indexed and not in the sitemap |
| `/terms`, `/privacy`, `/ferpa`, `/support` | Legal and support | One prose layout. `/support` is the public support URL both app stores require |
| `/join` | Not a page | Redirects to the web app's `/join` with the invite query intact ([`../../product/surfaces.md`](../../product/surfaces.md) Landing) |

There is no Blog until there are real posts, no pricing (the founding offer and the referral's free months are the only price-like claims), and no testimonial or figure that is not real.

### Two compositions

Each page has a wide composition at 1024 and up, laid out on a 1440 frame that scales in steps, and a phone composition below 1024. Where the canvas draws the two as separate boards (Home, the feature pages, Chapters, Apps), they are separate markup (`.only-wide`, `.only-narrow`); the prose pages, About, compare and `/joined` are one markup that reflows. [`app/site.css`](../../../apps/landing/app/site.css) says how. One `h1` per composition, so Home's two compositions carry two. `tests/visual/fold.spec.ts` checks every route at 320, 390, 768, 1023, 1024, 1280 and 1440 wide for sideways scroll, that Home's headline and email field sit in the fold at 1440×900 and 390×844, and that exactly one composition shows on each side of 1024.

### What the frames may draw

The scenes are the app's screens drawn as static, labelled markup on the shared tokens, never images. What they may show is bounded by `spec/behavior/` and the new-look boards, not by what would sell:

- Only what the app does. An @Frapp question and its answer are seen by the asker alone until they post it, so the viewer is the one who asks. No RSVP, no dues card, no read marker on a message (`app/pages.spec.ts` checks the first two).
- Made-up demo people and chapters only. The repo is public: no real member's name, ever.
- The viewer's own state is drawn as the app draws it, as symbols, not narrated.
- Motion plays once when a scene comes into view and is drawn finished under reduced motion ([`components/scenes/motion.ts`](../../../apps/landing/components/scenes/motion.ts)).

Where the scenes come from: the approved canvas, which is not committed (it lives in the project's shared files, `brand-reframe-2026-11-27/canvas/`). When the app's screens change, the scenes follow them by hand until the app's components move into a shared package the site can render.

## Marketing copy rules

Copy obeys [`../design-system/writing.md`](../design-system/writing.md), plus these, owned here:

- **No em dashes** in anything the site renders: page text, titles, descriptions, the JSON-LD. [`app/pages.spec.ts`](../../../apps/landing/app/pages.spec.ts) renders every page, the legal pages and the 404 included, and fails on one, and `packages/validation/src/release-notes.spec.ts` holds the changelog's lines to it. `/joined` renders its copy only in the browser, so that page's own strings are a review rule.
- **Say each fact once per page**, and never show an internal rule (Paul, 2026-12-02). A page does not explain how the site decides things.
- **No narrated directions.** Show the state; grey out a main action until what it needs is there (the join button stays inactive until an address is typed).
- **No Greek letters and never "Signet".** `app/pages.spec.ts` checks both.
- **Sentence case** on every control and link (D5).

## Waitlist

The form posts `{ email, siteVersion }` to `POST /v1/waitlist` on `NEXT_PUBLIC_API_URL` and keeps the returned token in local storage (`frapp.waitlist.token`), so `/joined` can add the school and organization through `POST /v1/waitlist/details`. A details call the API refuses with `waitlist.details.invalid` means the browser holds a token the API no longer knows; `/joined` then asks the visitor to join again. Rate limits are in [`../../behavior/README.md`](../../behavior/README.md). The API's CORS list admits `https://www.frapp.live` and `https://staging.frapp.live`; the apex only redirects.

## Route facts

- **Sign in** goes to the web app's `/sign-in`, built by [`buildAuthUrls`](../../../apps/landing/lib/auth-urls.ts) from `NEXT_PUBLIC_APP_URL`. There is no `/login` route.
- **The analytics ids are not the labels.** Sign in reports `log-in`, as it always has, so one funnel survives every relabel. The closed lists of calls to action and surfaces are [`lib/posthog/events.ts`](../../../apps/landing/lib/posthog/events.ts).
- **The build needs `NEXT_PUBLIC_API_URL`**, and a production build fails unless it is `https://api.frapp.live` ([`ENV_REFERENCE.md`](../../../docs/internal/environment/ENV_REFERENCE.md)).
- **Each page exports its own metadata** through [`routeMetadata`](../../../apps/landing/lib/route-metadata.ts), with a literal title and path. The home page is the exception: its `<head>` is the root layout's (`HOME_TITLE`), and the page exports only its canonical.

## Search

The marketing site is listed in search since 2026-12-14 (Paul's decision on [#7939](https://github.com/frapplive/Frapp/issues/7939)); the web app stays hidden until public launch ([#4758](https://github.com/frapplive/Frapp/issues/4758)). Each site has its own switch in [`packages/validation/search-indexing.mjs`](../../../packages/validation/search-indexing.mjs); off, a site's pages say `noindex, nofollow` in their robots meta and an `X-Robots-Tag` header ([`app/robots.spec.ts`](../../../apps/landing/app/robots.spec.ts)).

- **One host.** The site is served at `https://www.frapp.live` (the apex redirects there), `SITE_URL` in [`lib/site.ts`](../../../apps/landing/lib/site.ts). robots.txt advertises `https://www.frapp.live/sitemap.xml`, and every sitemap URL, canonical and structured-data URL uses that host.
- **Canonicals.** Every page the sitemap lists names itself as canonical (`routeMetadata`, and the home page's own `alternates`). `/joined` is noindex, has no canonical, and is left out of the sitemap.
- **Words people search with.** Each pitch page's title or description says it is for fraternities and sororities or their chapters; the legal and support pages and What's new keep plain titles. No Greek letters, ever.
- **Structured data.** The home page carries one JSON-LD graph: `SoftwareApplication`, `Organization` and `WebSite`.
- **The help pages' own sitemap.** robots.txt also advertises `https://www.frapp.live/help/sitemap.xml`, which Mintlify serves.
- **Dates.** The sitemap dates a page only where the site knows when it changed: What's new, from its newest entry.
- **The web app, while hidden,** lets Googlebot and Bingbot open every page and turns other crawlers away from all but the app-link files and the invite page, whose preview a chat app draws ([`robots.ts`](../../../apps/web/app/robots.ts)). A search engine reads `noindex` only on a page it may open.

## OG image (gotcha)

Do not point `openGraph.images` at a static `/og-image.png`: no such file exists. The social image is the App Router route [`app/opengraph-image.tsx`](../../../apps/landing/app/opengraph-image.tsx) (1200×630, prerendered at build). Satori cannot read the WOFF2 the browser uses, so the card reads the two static Figtree TTFs vendored beside it in `packages/theme/fonts/`.

## Brand files that stay although the site does not draw them

`public/brand/signet-emblem-B.png` is the mark in every auth email (`https://frapp.live/brand/signet-emblem-B.png`), so it must stay. `app/opengraph-emblem.png` is read by nothing now (the share card draws the crest as a path) and stays only because it is a target in `SYNCED` ([`scripts/lib/brand-pixels.mjs`](../../../scripts/lib/brand-pixels.mjs)); removing it means removing it from that list and its tests in the same change.
