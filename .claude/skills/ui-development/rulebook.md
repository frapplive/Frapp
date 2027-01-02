# Frapp's UI rulebook

**"A screen should let the member do what makes sense to do on that screen in context."** (Paul, 2026-12-21)

When two lines below pull against each other, that sentence decides.

## How to use it

- Follow established UI principles, such as Apple's Human Interface Guidelines, Material and Nielsen Norman Group. This page doesn't repeat them. It holds only what is particular to Frapp.
- Every line is a default with its reason. When the reason doesn't hold on your screen, break the line and say so in the pull request.
- Paul can change any line by saying so. Edit the line; don't add a second one.
- A line marked **check** is held by lint or a test, whose message says the fix. Those are the only fixed ones.
- A component's own rules are in [`frapp-ui.md`](../../../spec/ui/design-system/frapp-ui.md), and the look is the picked boards in [`spec/ui/reference/`](../../../spec/ui/reference/MANIFEST.md).

## The five that matter most

| Default | Why | Break it when |
| --- | --- | --- |
| **Don't explain.** Say what someone can do in one plain sentence and leave the rest to assumption. Never say how Frapp works, what a page is for, what a control does or what to press next. If a line isn't exactly true, shorten it until it is; never add a condition. This covers the app, the site, forms, emails and legal pages (legal wording still goes to Paul first). Name things the way people already do: Assigned, Draft, Posted. | Paul: "Let some stuff be left to assumption." | Something failed, something can't be undone, a list is empty, or a grey control needs its reason. One sentence then. What the law asks for stays whole, and help someone opened (a help page, an i mark) explains. |
| **The same on web and phone.** Same names, options, order and symbols, shipped together. | People use both, and nobody should learn Frapp twice. | The platform has its own way, such as swipe back or right-click. The words stay the same. |
| **Destructive actions take an extra step.** Last in the menu, red, and confirmed. | A slip shouldn't cost anyone their work. | It undoes in one tap. Then do it at once and offer Undo. |
| **Rare actions live behind the three dots.** What most visits come to do stays in view. | A screen showing every option shows none of them. | Only one or two actions exist. Show them as buttons. |
| **Accurate and complete, or not there.** A number that couldn't load shows a dash, never a zero. A part that failed says so. Nothing is drawn without data behind it. | A wrong number is worse than a gap, because people act on it. | Never for a fact. A shape that holds the place while data loads is fine. |

## Where things go

| Default | Why | Break it when |
| --- | --- | --- |
| **Each thing has one page, and its actions live there.** A row opens it and keeps at most its one most-used action. | Paul: "I'm so tired of having multiple screens where you can only carry out some actions when you get to the task or event a certain way." | A list exists to be worked through, such as taking attendance. |
| **Merge before you add a page.** A setting about one thing lives on that thing. | Fewer places to look. | The job has its own regular visit. |
| **A tap changes the thing tapped, where it is.** | Tapping Who should not open a whole editor. | The change needs several fields together. |
| **A short pick or a few actions open beside what was pressed.** A sheet on the phone is for a search, a long list or a form. | A sheet covers what the person was looking at. | The options don't fit beside it. |
| **A record or a form docks in the page,** never as a card floating over the side. | Paul turned overlay side cards down. | It is a short question, which is a centred dialog on web and the bar's own on the phone. |
| **Page actions sit in the page's header on web and in the bar at the foot on the phone** (the main one and the page's search; the rest are in the "...", and Back is at the phone's top left), and a list starts with the viewer's own items. | Nothing stands between the title and the content, and a thumb reaches the foot of a phone. | A control needs the full width. |
| **Every page shows its way back** and has its own address. **check** | Back, reload and a shared link should all work. | |
| **Going back returns you to the view you left:** the same month, filters and place in the list. | Paul: "if you drill into anything and go back out, you should be taken to the same presets you came from." | A link opened from elsewhere names its own view. |
| **A page uses the whole panel it is given.** Never pin a narrow column to the left and leave the rest empty. With the room, its groups stand side by side (`TwoColumns` on web), and a control stays near its label. | Paul, of Settings stopping two thirds of the way across: "tell tale AI pattern". | It is read as lines, such as a conversation. That keeps a readable width, in the middle. |
| **What someone can't use isn't drawn.** A fact they can't change is shown as a fact, with a small lock. | A dead control reads as broken. | It will work again soon, such as when offline. Then it is greyed with its reason. |

## Lists, forms and states

| Default | Why | Break it when |
| --- | --- | --- |
| **Compact rows, not cards.** A face or symbol, a title, and one quiet line of facts. | A chapter has long lists, and people scan them. | It is an event, a task or a prospect, which each have one shape everywhere; the one thing a settings page is about, on its plate; or a moment worth slowing down for. |
| **Long names shorten, long lists get a search, counts stop at 99+.** | A real chapter has over 100 roles and about 40 channels. | |
| **The main button is grey until it can be pressed.** | It shows that something is still needed. | |
| **Never lose work.** Leaving a form keeps a draft or asks "Discard your changes?" | People get interrupted. | Nothing was changed. |
| **Use Frapp's own pickers and dialogs,** not the browser's. **check** | The browser's look different on every machine. | The phone's own date picker, which people know. |
| **Waiting is quiet and nothing moves.** Grey text until sent. Loading draws the shape of what is coming. | A jump makes people press the wrong thing. | Frapp Intelligence is thinking: its gold light breathes, and nothing beside it moves. |
| **A failed action is an error toast,** never a line added to the page. | A line pushes the page around and stays after it stops being true. | A field's own error, which sits on the field. |
| **An empty place is a picture, a joke and the first action** (`EmptyPlace`), never a line of narration.  | Paul: "It shouldn't just be a line of text. Let's go above and beyond." | Something is wrong, gone or not theirs, or it is one quiet section among others: one plain line (`EmptyLine`). |
| **Status is a symbol, with its word on hover or tap.** | Rows of text pills are noise. | Two states would share a symbol and the difference matters. |
| **One connection notice for the whole screen.** | Three at once was a real bug. | |

## Words and look

| Default | Why | Break it when |
| --- | --- | --- |
| **Built for any organization, whoever is reading.** Words, art, samples and structure never take the reader for a brother, for new, or for someone in a fraternity. Say the chapter's own word where it has one (`vocab()`), and a neutral one such as "member" where it doesn't. **check**, for "brother" and the like | Paul: "Could be someone not new at all just signing in. Could be a sorority sister." And: "so we can expand or at least not be constrained". | The chapter typed the word itself, or the screen really is about one kind, such as a council's. |
| **Dates and words are written out.** Today, a weekday this week, then "November 14". | Abbreviations read as system text. | A tight grid, such as a calendar's own headings. |
| **A filter or a view switch names a state in one word:** All, Assigned, Unmarked. | A row of phrases has to be read; a row of words is seen at a glance, and fits a phone. | A settings page can take several words, and so can a list the chapter names, such as New members. |
| **Nothing internal shows:** no ids, permission keys, raw links or error codes. | It is the chapter's app, not ours. | |
| **Who may see, post in, read or do something is called Permissions,** on its menu row and over its settings. Under it each setting says what it lets someone do: Can see, Can post, Can view. | One name to look for everywhere (#9509). | A question of its own keeps its words: who can see who voted, who can claim a task. |
| **A hover word names the thing in two to four words.** **check** | A hover that explains a rule is narration again. | |
| **No emoji in anything Frapp writes.** **check** | Members' emoji are theirs. | |
| **The chapter's colour marks what is selected, on or a link.** The main button is white, except in the phone's bar, where it takes the chapter's colour and the place you are in is white (#9140), and on what Frapp Intelligence offers to make (#9151). Gold is Frapp speaking. | Colour that means one thing can be read at a glance. | |
| **Glass for the frame, solid for what you read,** with space between floating panes. | It is the look Paul picked. | |
| **Buttons are as wide as their words.** | Full-width buttons shout. | Sign-in and setup, which have one column. |
| **Plain most of the time, special when it matters.** Joining and the first day get real art and motion. | Paul: "special, not boilerplate everywhere", and of a list drawn too richly: "just right". | |
| **A color or cream part is one end of a card, never a sheet.** The hour's end of an event, the box's end of a task, the plate a settings page is about. The rest is dark: the same color with the lights down, or grey. No white page or panel, and nothing dressed as a folder, a notepad, a sticky note, tape or a stamp. | Paul: a "giant white component on an otherwise modern looking page clashes like nothing else". | It is printed or scanned, such as a QR code. The bounty board's notices, parchment pinned to a tavern's wooden board, because the board is the point of that screen. Changed in #9525 by `gampheadband`, 2027-01-01. |
| **Every size, colour and symbol comes from the shared set.** **check** | One change should reach every screen. | |
| **Controls come in three looks.** White fill for the screen's one main action; one grey fill with no outline for every other control (quiet buttons, dropdowns, search, text fields, toggle chips); glass only for the phone's bar; nothing at the top of a phone screen is on glass. The phone's bar holds its own: a dark well for its line or search, the grey fill for Back and the quiet choices, and the chapter's colour for its button. ([`frapp-ui.md` § Three looks](../../../spec/ui/design-system/frapp-ui.md#three-looks), #8315) | Paul counted four button and dropdown shapes on one screen. | The delete confirm, which is red. |
| **Controls side by side are one height.** On the phone 44 for a control that stands on its own and 32 only inside a row or a line of chips; web keeps 32 and 36. **check** | Mixed heights read as mismatched parts. | A chip that only labels stays 26. |
| **A dropdown is a button with a chevron,** the height and fill of the button beside it. Empty, it is a dashed edge. | It reads as one family with the buttons. | |
| **On the phone the view you are in is a word under the page's name** that opens the rest, the page's filters last (`ViewWord`, #9141). No switches and no rows of tabs. Web keeps its switch in the header. | Paul: "Really not a fan of switchers." | An answer in a form, which is a `Choice`. |
| **A phone page is its name, large, on the ground,** and the name scrolls away with the page. | Paul, of a title beside glass buttons: "It looks off to me." | The content runs up under the clock (a chat, a photo), which has a small name in the middle (`TopName`). |

## How a UI change gets made

1. **Look at Mobbin first,** at whole flows and not just screens. Name the apps you borrowed from.
2. **Draw it on the real screen** before building, unless a picked board already shows it. A concept shows the change inside the real window, at its real size.
3. **Use the component that exists.** One per job. If two exist, merge them.
4. **Think of four people:** a member, a committee chair, an officer, and someone with nothing yet. Any of them could be in a sorority, or years in and only signing back in. Size it for a chapter of about 50.
5. **Fix every screen with the same problem,** not only the one that was named.
6. **Have someone other than the author look at it running** on web and the phone before it merges. If it couldn't be run, say so.
