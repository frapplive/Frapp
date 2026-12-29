# UI/UX Specification: Marketing site (frapp.live)

> Frapp's storefront. What it is for, the owner's picks it is built to, the pages and what each carries, the copy rules, what its drawn screens may show, and the route, search and social-card facts that are easy to break. Token-level truth is the app's look ([`../reference/`](../reference/MANIFEST.md)); this page owns only what is the site's own.

## What the site is for

Getting a chapter's president or an officer to start their chapter on Frapp by themselves. Every page's main button, **Set up your chapter**, opens the web app's `/found`. The one exception is Councils, whose **Start a council** opens `/start-council`. Paul's picks, each taken on a card and not to be re-asked:

| Pick | Taken | What the site does |
| --- | --- | --- |
| What leads | The group chat that remembers (2026-12-22) | Home's headline, and the vote Home follows from the meeting to the answer months later |
| Who can start | Open sign-up to anyone (2026-12-22, replacing the waitlist of 2026-12-02) | No form to wait behind, no card, no call. The name typed at the end of a page goes along to `/found` as `chapter` |
| The price | $39 a month with Frapp Intelligence included (2026-12-22), or $390 a year, which covers the summer (2026-12-23) | `PRICE_LINE`, `PRICE_DETAIL` and `YEARLY_PRICE` in [`lib/site.ts`](../../../apps/landing/lib/site.ts), written once and read by every page that states it. What it covers: [`positioning.md`](../../product/positioning.md#paid-tier-frapp-pro) |
| Why start early | Founding chapters | The first 25 (`FOUNDING_CHAPTER_COUNT` in `@repo/validation`) are free until August 31, 2027. Every page with the usual ending states it there, but Councils, which states a council's price. Chapters states it in its own section |
| Home | "Through the building" (2026-12-23) | A walk through a campus building, one room for each thing Frapp does |
| A page for each feature | In Home's look, built as drawn: Chat, Events and Meetings (2026-12-24), Tasks, Documents and Ask (2026-12-25) | On Chat's phone the message box is one row until somebody types, then holds their message: "the chat page should show a collapsed composer until the user starts typing and then their message and maybe an image" (Paul) |
| Councils | A page of their own, built as drawn, with the price at the end (2026-12-24) | "Put the pricing model somewhere besides the top. The idea is to make them feel this is something they can’t live without", and "Please don’t overdo it. It’s a subtle art" (Paul). The real screens make the case, and no line claims it |
| Founding chapters' say | A suggestions board, never a list of what we fixed (2026-12-23) | "Suggest something" on Home and Suggestions in the footer open the web app's `/suggestions` ([#8869](https://github.com/frapplive/Frapp/issues/8869)), where a Frapp account is needed to read |
| Referral | On the Chapters page only, two free months for both chapters (2026-12-09) | "Bring in another chapter" sits on `/chapters` and nowhere else, and opens the chapter's own link in the app's settings. The page says "once they're up and running", and what that takes stays off the site: "Keep the exact usage rules hidden please" (Paul, 2026-12-23) |
| About, Compare and Chapters | In Home's look, built as drawn (2026-12-25) | [Chapters](#chapters), [Compare](#compare) and [About](#about) |
| Apps page | A platforms page, no buttons | iPhone, Mac, Windows and web, with Android as on the way. No store or download link until the stores open |

Two findings bind the copy. GroupMe has Mac and Windows apps, so no page may say otherwise and the compare tables carry no desktop row. And the site's analytics are anonymous by design: a press on a control carries what it was, where it sat and `SITE_VERSION`, and starting a chapter says only whether a name was typed, never the name.

## Decisions carried from the first site

Taken on 2026-09-18 ([#2364](https://github.com/pdcarlson/Frapp/issues/2364)); the ones not listed went with that site.

| # | Decision | What it means now |
| --- | --- | --- |
| D2 | Privacy and Terms are not in the top nav | They sit in the footer's Legal column |
| D5 | Sentence case on buttons and links | Every control and link, the nav's and footer's included |
| D7 | No "Documentation" link | The repo's contributor docs are not customer docs |
| D8 | The brand tagline stays out of the page body | The share card says "Frapp. Ask your chapter anything." ([`../brand-identity.md`](../brand-identity.md) §1 locks it), and the app's signed-out screens follow the same rule and cite this row. The home `<head>`, Open Graph and Twitter titles say what Frapp is for in words people search with, `HOME_TITLE` and `HOME_DESCRIPTION` in [`lib/site.ts`](../../../apps/landing/lib/site.ts) (Paul's decision in #7939, 2026-12-14) |

## Section inventory (as built)

Every page renders inside [`SiteShell`](../../../apps/landing/components/site/site-shell.tsx): a "Skip to content" link first in the tab order, the nav, one `<main id="content">`, then an ending. The nav holds the crest and "Frapp", a Features menu, Pricing, Councils, Compare, Sign in and the main button; on a phone everything but the button is under Menu. The usual ending is the price, a room with your chapter's name going up on it as you type, "Share with your exec board", and the footer. About, Compare, Chapters and the legal, support and error pages end on the footer alone, with no price.

| Route | Page | What it carries |
| --- | --- | --- |
| `/` | Home | Below |
| `/chat`, `/events`, `/minutes` | Chat, Events and Meetings | [Below](#chat-events-and-meetings) |
| `/tasks`, `/documents`, `/ask` | Tasks, Documents and Ask | [Below](#tasks-documents-and-ask) |
| `/chapters` | Chapters | [Below](#chapters) |
| `/pricing` | Pricing | [Below](#pricing) |
| `/councils` | Councils | [Below](#councils) |
| `/apps` | Apps | The devices drawn and the platforms listed. No links out |
| `/compare/groupme`, `/compare/discord` | Compare | [Below](#compare) |
| `/about` | About | [Below](#about) |
| `/changelog` | What's new | `RELEASE_NOTES` from `@repo/validation`, the list the apps' What's new reads, so it never holds entries of its own |
| `/terms`, `/privacy`, `/ferpa`, `/support` | Legal and support | One prose layout. `/support` is the public support URL both app stores require |
| `/join` | Not a page | Redirects to the web app's `/join` with the invite query intact ([`../../product/surfaces.md`](../../product/surfaces.md) Landing) |

There is no Blog until there are real posts, and no testimonial or figure that is not real.

### Home

One vote, about where formal is held, runs through the page: said in chat, decided in a meeting, turned into tasks, and looked up months later. Each room has its own paint, furniture and shape, so no two screens of scrolling look the same, and the little building beside the name in the nav lights the room you're in.

| Room | What it says |
| --- | --- |
| Outside at dusk | The headline, the main button, the price in one sentence, the phone chat in front with the calendar on a laptop behind it |
| Lounge | Channels, with the people talking in each on a sofa |
| Meeting room | Recording a meeting on the phone, and the minutes Frapp wrote afterward. That a meeting can be recorded is said outright (Paul, 2026-12-23) |
| Office | What people said they'd do, piped through the floor from the minutes to the tasks on a computer |
| Library | Three questions to press. The binders each answer came from light up |
| Hallway | Four doors: what an officer, a member, Frapp Intelligence and another chapter can open |
| Front hall | The suggestions board |
| Outside again | The price, and a sign with your chapter's name on it |

The phone, the laptop and the computer are drawn from the app or are pictures of it on made-up data. When the app's screens change, these follow by hand.

### Pricing

The same campus building, for the person who has to put Frapp in a budget (Paul, 2026-12-23).

| Room | What it says |
| --- | --- |
| Lobby | What the first 25 chapters pay, with what's included and what it works on spelled out on a letter board. The second button sends the page to your treasurer |
| Gym | The $39 is for the whole chapter. A slider for how many people you have fills the bleachers, and the scoreboard says what that is for each |
| Outside at sunset | The two ways to pay, one on each floor: a window for each month, June and July dark because a chapter paying by the month can take them off, and one window for the whole year |
| Exec board's table | What a treasurer and the rest of the exec board ask: being charged automatically, not paying, running up the bill, and whether there are still spots |
| Outside at night | The same building from across the lawn, with your chapter's sign and the form |

A chapter that doesn't pay keeps chat, and can read everything else but not change it (Paul, 2026-12-23). The page says what is offered before billing charges this way ([#8877](https://github.com/frapplive/Frapp/issues/8877)), and the first 25 chapters aren't charged until September 2027.

When the 25th chapter starts, the price heading and the answers at the exec board's table stop being true for the next one, so they change that day.

### Councils

The quad outside the same campus on the day of the recruitment fair, then a walk inside, for the officers of the council the chapters belong to (Paul, 2026-12-24). It shows a council that runs recruitment.

| Room | What it says |
| --- | --- |
| Campus fair | The headline and the main button. The chapters' tents stand behind a laptop with the council's list on it. The second button sends the page to your council |
| Sign-up table | A student picks chapters on the council's form, and a line runs from each tick to the chapter that hears about it |
| Council's office | The list of everyone who signed up on the wall, and a shelf with a box for each chapter holding whoever has joined it |
| Two rooms side by side | The same student as the council sees them and as one chapter does. Notes, ratings, votes and chat are locked on the council's side, and the student's other picks on the chapter's |
| Student Life's window | The boxes a council ticks to share with its school. They work, and the window shows exactly what is ticked |
| Outside at night | What a council pays (`COUNCIL_PRICE_LINE`, from the app's own plans), the main button, and a sign that says "Your council" |

What the page leaves off, on purpose: what a council that doesn't run recruitment pays, and that Frapp approves a council before it starts. It names no real school or council. Every chapter on it is made up too, so before renaming one, search that no fraternity or sorority has the new name.

### Chat, Events and Meetings

One page for each, on the same campus as Home. Each opens on the headline with **Set up your chapter** and See pricing, walks through rooms that look nothing like each other, and ends outside at night with the price, said there for the only time, and your chapter's sign. What plays by itself in a room can also be pressed.

| Page | Room | What it says |
| --- | --- | --- |
| Chat | Front steps | The people on the steps say the messages on the phone in the doorway, the last one is a ping for you, and you type the reply |
| | Mail slot | What came in while you were away, piped to the lines of a short summary |
| | Kitchen | A poll. A vote makes that line longer |
| | House | A room for each channel, and the setting that says who's in exec's |
| | Mailboxes | Officers can't open your DMs, and Frapp Intelligence doesn't read them |
| Events | Outside at dusk | A building with a window for each day of November. Pick a lit one and it says what is on |
| | Theatre | A message in chat turns into an event with everything filled in |
| | Road | The whole chapter takes the bus and exec takes the car |
| | Bedroom | The reminder before a required event, on a lock screen |
| | Storage closet | Last year's boxes, and what the calendar offers to bring back |
| Meetings | Hall | People talking at a long table, the recorder on it, and the minutes getting written on the screen behind them |
| | Agenda boards | What people added, and what was tabled last time |
| | Coat hooks | Attendance taken in one press |
| | Study | The draft on a computer and a phone: give the last task to somebody, then post |
| | Front door | People leave with a note of what's theirs |

What these pages leave off, on purpose, because the app doesn't do it:

- **Chat:** moving over from GroupMe or Discord, voice messages, anonymous polls, seeing who read a message, and that everyone can make a poll.
- **Events:** members checking themselves in, and a two-way calendar sync. The reminder goes only to the people an event requires, so the page says "required".
- **Meetings:** knowing who said what, playing a recording back, exporting the minutes, and recording in the Mac or Windows app. Officers record, and an officer posts.

### Tasks, Documents and Ask

Built the way Chat, Events and Meetings are, on the same campus, with the same opening and ending.

| Page | Room | What it says |
| --- | --- | --- |
| Tasks | Front lawn | People doing jobs, each with a slip that says which, and your phone with who's done |
| | Copy room | One task for everybody, and how many have done it |
| | Kitchen | Tasks on the fridge that nobody has. Claim one and you're the one carrying it |
| | Raked lawn | A photo of the finished job, for you to confirm or send back |
| | Calendar | Somebody asks for more time, and you give it |
| Documents | File room | The budget on your phone is the folder in your hand |
| | Drawers | Who can open each folder |
| | Tube | Posted minutes land in Documents by themselves |
| | Cork board | An old link opens the newest bylaws |
| | Desk | An answer from Frapp Intelligence, piped from the line of the bus contract it read |
| Ask | Switchboard | Four questions to press, each plugged in to where its answer is and on to your phone |
| | Gallery | An answer's sources, each a picture on the wall |
| | Bonfire | An answer in a chat that only you see, until you post it for everyone |
| | Bowling lane | An event with everything filled in, and it's on the calendar when you create it |
| | Vault | The same question from two people, and the budget opens for one of them |

What these pages leave off, on purpose, because the app doesn't do it:

- **Tasks:** that everybody can see who is doing what, giving a task to a committee that isn't a role, and more time that approves itself.
- **Documents:** search inside files (only Frapp Intelligence reads them), version history, a preview of any file, and reading a scan. Google Drive stays off the page until it is proven in production ([#5440](https://github.com/frapplive/Frapp/issues/5440)).
- **Ask:** opening every source, searching inside threads, and that everyone can have it take actions. Study hours earn no points.

The phone screens on the six feature pages are pictures, one folder of them beside each page's components, so a new look in the app is a new set of pictures.

### Chapters

Where Frapp started, and the chapter a visitor would start (Paul, 2026-12-25). The houses and the room are the app's own drawing, the one people sign in at ([`packages/house-scene`](../../../packages/house-scene)), run live on the page, so a change to how the app draws them shows here too.

| Part | What it says |
| --- | --- |
| The house at night | Frapp started in our chapter, at a named school. The chapter itself isn't named |
| Night game | The suggestions board is the scoreboard. Upvote one, and the people in the stands who'd say the same hold up a sign |
| Your room | What the first 25 chapters pay, and a room that fills with things and people. The name typed into the form goes up on its wall, letter by letter |
| Two houses | Bring in another chapter: a string of lights runs from one house to the next and comes on. The button opens the chapter's plan in the app, where its link is |

What the page leaves off, on purpose: that a chapter gets new features first (only ours does), how many members a chapter has, what it takes to earn the free months, and any promise that a suggestion gets built.

### Compare

One page each for GroupMe and Discord, in the same drawing, with a switch between them.

| Part | What it says |
| --- | --- |
| Lawn | Two picnic blankets, with what each app has laid out on them. Come from the other Compare page and the blanket unfolds |
| Moving boxes | What Frapp has that the other app doesn't, one box each, and each opens that feature's page |
| Letter board | The same things as a table of ticks, with the rows the other app wins kept |
| Stairs | A couch on its way up, and the main button |

Every cell about another app is checked in that app's own help pages and posts on the day it changes. A cell holds a tick or a dash, never words: a difference that needs explaining is left out. What the page leaves off: a row about computers (GroupMe has Mac and Windows apps), Android until Frapp's is out, another app's price, and bringing old chats along, which Frapp doesn't do.

### About

Who makes Frapp, for somebody deciding whether to trust it with a chapter.

| Part | What it says |
| --- | --- |
| River town | We run a chapter too, and where |
| Three lists | Running a chapter takes less work every year |
| Dock | Our chapter uses every update before anybody else's does |
| Diner | What's new, as a newspaper. Its lines are real ones out of `RELEASE_NOTES`, and a test checks them |
| Front porch | Feedback is always welcome, by email, or get support |

It never says "we read every message" (Paul, 2026-11-27).

### Two compositions

Every page in Home's look, the nav and the endings are one markup that reflows, with their styles beside each component. Only Apps is still drawn twice: a wide composition at 1024 and up on a 1440 frame that scales in steps, and a phone one below 1024 (`.only-wide`, `.only-narrow` in [`app/site.css`](../../../apps/landing/app/site.css)).

[`tests/visual/fold.spec.ts`](../../../apps/landing/tests/visual/fold.spec.ts) checks the built site: no sideways scroll on any page from 320 to 1920 wide, the headline and button of every page in Home's look in the first screen on a laptop and a phone (on Compare, the headline and the switch), every room lit under reduced motion, the nav out of the way at the end of a page, the logo arriving at once every time it's pressed, the number of people by touch, and the menu, the questions, the number of people, what a council shares, the poll, the steps a scene goes through, who can open a folder, an answer's sources, an upvote on the scoreboard, the other Compare page and the start form from the keyboard. The couch on Compare waits until it is on screen, and an upvote moves nothing on the scoreboard. On a phone's screen, from the top of a page to its bottom, the stylesheet blurs nothing big, moves nothing big without end and fades in nothing bigger than half the screen.

### What the frames may draw

What a drawn screen may show is bounded by `spec/behavior/`, not by what would sell:

- Only what the app does. No RSVP, no dues card, no read marker on a message (`app/pages.spec.ts` checks the first two). Nothing says Frapp sends or accepts bids.
- An @Frapp question and its answer are seen by the asker alone until they post it, so the viewer is the one who asks.
- Made-up demo people and chapters only. The repo is public: no real member's name, ever.
- Scrolling is the browser's own, and a link to a part of a page arrives there at once. On a laptop a room's lamp comes on once when you reach it. On a phone it's already on, and under reduced motion everything is.
- Nothing big is blurred or moves without end, the colour behind a hero included, and on a phone nothing big fades in as you reach it. An iPhone's browser draws that again for every frame, and while the page scrolls it shows black instead (Paul, 2026-12-26). The houses on Chapters are the one big thing that moves without end. They stand still while the page flies past, and on a phone they are there at once.

## Marketing copy rules

Copy obeys [`../design-system/writing.md`](../design-system/writing.md), plus these, owned here:

- **No em dashes** in anything the site renders: page text, titles, descriptions, the JSON-LD. [`app/pages.spec.ts`](../../../apps/landing/app/pages.spec.ts) renders every page and fails on one, and `packages/validation/src/release-notes.spec.ts` holds the changelog's lines to it.
- **"Free" and what comes after it go in one sentence**, so nobody reads the first half alone. A summer is never called free: the year covers it, or a chapter takes it off (`app/pages.spec.ts` checks).
- **Say each fact once per page**, and never show an internal rule (Paul, 2026-12-02). A page does not explain how the site decides things, or how a feature works behind the scenes. Say what a person can do in one plain sentence and leave the rest to assumption; when a line isn't exactly true, shorten it until it is instead of adding a condition (Paul, 2026-12-23).
- **No narrated directions.** Show the state.
- **Nothing assumes who is reading.** No brother, sister or guys, "recruitment" where rush is only one chapter's word, and no "the house", which many chapters don't have.
- **A meeting is a meeting**, never "chapter" or "new business" (Paul, 2026-12-23).
- **No Greek letters and never "Signet".** `app/pages.spec.ts` checks both.

## Route facts

- **Links into the web app** (`/found`, `/start-council`, `/sign-in`, `/suggestions`, `/settings/chapter/billing`, `/join`) are built by [`buildAuthUrls` and `buildJoinUrl`](../../../apps/landing/lib/auth-urls.ts) from `NEXT_PUBLIC_APP_URL`. There is no `/login` or `/sign-up` route.
- **The analytics ids are not the labels.** Sign in reports `log-in`, as it always has, so one funnel survives every relabel. The closed lists of controls and places are [`lib/posthog/events.ts`](../../../apps/landing/lib/posthog/events.ts).
- **Each page exports its own metadata** through [`routeMetadata`](../../../apps/landing/lib/route-metadata.ts), with a literal title and path. The home page is the exception: its `<head>` is the root layout's (`HOME_TITLE`), and the page exports only its canonical.

## Search

The marketing site is listed in search since 2026-12-14 (Paul's decision on [#7939](https://github.com/frapplive/Frapp/issues/7939)); the web app stays hidden until public launch ([#4758](https://github.com/frapplive/Frapp/issues/4758)). Each site has its own switch in [`packages/validation/search-indexing.mjs`](../../../packages/validation/search-indexing.mjs); off, a site's pages say `noindex, nofollow` in their robots meta and an `X-Robots-Tag` header ([`app/robots.spec.ts`](../../../apps/landing/app/robots.spec.ts)).

- **One host.** The site is served at `https://www.frapp.live` (the apex redirects there), `SITE_URL` in [`lib/site.ts`](../../../apps/landing/lib/site.ts). robots.txt advertises `https://www.frapp.live/sitemap.xml`, and every sitemap URL, canonical and structured-data URL uses that host.
- **Canonicals.** Every page the sitemap lists names itself as canonical (`routeMetadata`, and the home page's own `alternates`).
- **Words people search with.** Each pitch page's title or description says it is for fraternities and sororities or their chapters; the legal and support pages and What's new keep plain titles. No Greek letters, ever.
- **Structured data.** The home page carries one JSON-LD graph: `SoftwareApplication`, `Organization` and `WebSite`.
- **The help pages' own sitemap.** robots.txt also advertises `https://www.frapp.live/help/sitemap.xml`, which Mintlify serves.
- **Dates.** The sitemap dates a page only where the site knows when it changed: What's new, from its newest entry.
- **Google's side is checked** every week and after each Promote: the check hands Google both sitemaps, opens every page in them, and asks Google about each one. A page that is blocked, broken, or still left out six weeks after it was added raises one alert, and so does an app page in the results while the app is hidden ([`search-console.mjs`](../../../scripts/ci/search-console.mjs)).
- **The web app, while hidden,** lets Googlebot and Bingbot open every page and turns other crawlers away from all but the app-link files and the invite page, whose preview a chat app draws ([`robots.ts`](../../../apps/web/app/robots.ts)). A search engine reads `noindex` only on a page it may open.

## OG image (gotcha)

Do not point `openGraph.images` at a static `/og-image.png`: no such file exists. The social image is the App Router route [`app/opengraph-image.tsx`](../../../apps/landing/app/opengraph-image.tsx) (1200×630, prerendered at build). Satori cannot read the WOFF2 the browser uses, so the card reads the two static Figtree TTFs vendored beside it in `packages/theme/fonts/`.

## Brand files that stay although the site does not draw them

`public/brand/signet-emblem-B.png` is the mark in every auth email (`https://frapp.live/brand/signet-emblem-B.png`), so it must stay. `app/opengraph-emblem.png` is read by nothing now (the share card draws the crest as a path) and stays only because it is a target in `SYNCED` ([`scripts/lib/brand-pixels.mjs`](../../../scripts/lib/brand-pixels.mjs)); removing it means removing it from that list and its tests in the same change.
