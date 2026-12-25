# Frapp's design system

Frapp has one design system. The live screens are `apps/web/frapp` and `apps/mobile/frapp`. This page says where each part of it is written down, and holds three standards every screen meets: its states, its gates and accessibility. The old text, which specified the look before it, is in Git history at `d12b766`.

## Start here: the new UI

The look is drawn, not written: the picked boards in [`../reference/`](../reference/MANIFEST.md) rank first ([`../README.md` § Precedence](../README.md#precedence)). The code holds every value. These pages hold what neither can: what a thing is for, and the rules for using it.

| Page                                                                                                                                            | Holds                                                                 | The values or the code                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------- |
| [`tokens.md`](tokens.md)                                                                                                                        | What each group of tokens is for, and the rules                       | `packages/theme/src/tokens.ts`                |
| [`frapp-ui.md`](frapp-ui.md)                                                                                                                    | The components: what each is for, and its rules                       | `apps/web/frapp/ui/`, `apps/mobile/frapp/ui/` |
| [`accent-engine.md`](accent-engine.md)                                                                                                          | How a chapter's one colour becomes the roles the UI paints with       | `packages/chapter-theme/`                     |
| [`iconography.md`](iconography.md)                                                                                                              | Icons: colour, labels, and one icon for each meaning                  | `packages/theme/src/symbols.ts`               |
| [`writing.md`](writing.md)                                                                                                                      | Voice, and what a string must never say                               | The shared packages it names                  |
| [`rulebook.md`](../../../.claude/skills/ui-development/rulebook.md) | What a good Frapp screen does, and the defaults particular to Frapp | The `ui-development` skill |

- A few pieces of the old look still run at the root of each app until the sweep ([`../cutover.md` § The new tree's own root](../cutover.md#the-new-trees-own-root)). Never design from them.
- A QR code is always dark on white, even on a dark screen, because a phone's camera has to read it.

### The design system page

Paul's design system page is a private Claude artifact made from this repo by `npm run design-system:page`. Never edit the page itself: change the repo and run it again. Its link is on [#6448](https://github.com/frapplive/Frapp/issues/6448).

The sections below keep their old numbers because code and other pages cite them by number.

## 4. State completeness standard

- Every view that reads something draws all of its states: loading, empty, failed with a way to try again, and offline. A change says that it worked.
- A screen draws them with the kit's `Skeleton`, `EmptyPlace`, `EmptyLine`, `ErrorCard` and toast, on both apps, never its own.
- A refresh that fails keeps what is on the screen and says so. The failed state is only for having nothing to show.
- A count that couldn't be read is a dash, and with nothing to count there is no "0 of 0".
- A disabled query is not a loading state. TanStack Query keeps `isPending` true for a query that is switched off, so a skeleton drawn on `isPending` alone never goes away. Loading is `isPending && isFetching`, or paused with nothing cached, which is offline. `isPending` with `fetchStatus: "idle"` means there is nothing to load, such as no permission or no chapter.
- The same goes for the read that decides whether a screen shows at all. A cached answer is used whatever the refetch is doing. A check that couldn't be made says so and offers to try again. It is never a blank screen.

## 5. Entitlement gating standard (fail fast)

A user must never be able to complete work the server will reject. When the app already knows an action is unavailable, the control that starts it says so.

- Three gates have a match in the app: the member's permission (`can`), the chapter's subscription (`usePaidWriteHold`) and the chapter's modules (`isModuleEnabled`).
- The subscription gate is for writes only. A chat only chapter can still read everything it owns, so never gate a read on it.
- A page a chat only chapter can only read opens on one row that says so (`ReadOnlyRow`), and what starts something new there is gone. A settings page that locks whole draws its controls as facts (`LockedHere`). Chat, Members and Roles have no row, because they still work.
- Gate every write on a screen, not only the main one. A screen that blocks one button and leaves the others live says writes are blocked and then offers three.
- The app never works out for itself whether a chapter is chat only. It reads `chat_only` from `GET /v1/chapters/current`, and holds nothing when that is unknown, because locking out a chapter that pays is worse than a late refusal. While the chapter is still being read, a press waits.
- `subscription_status` and `past_due_since` must stay in what `GET /v1/chapters/current` returns, because installed builds decide from them.
- Which routes the server exempts, and why: [`api-architecture.md` § Subscription enforcement](../../../docs/guides/api-architecture.md#subscription-enforcement-chapterguard). Don't gate those in the app, or a lapsed chapter is locked out of what it is entitled to.

### What "fail fast" means concretely

1. **Gate the trigger, not the submit.** Never open a form that cannot succeed.
2. **Say why, and say what fixes it.** A disabled control with no explanation is its own dead end. So is an enabled control that silently does nothing, gate or no gate. On the phone, the reason never names a price or offers a way to pay, because we told App Review that the app takes no payment (`apps/mobile/store/README.md`).
3. **Keep the recovery path reachable.** Whatever clears the block stays enabled. Never gate someone out of the screen that ungates them.
4. **Disable, don't hide, for recoverable states,** such as being offline. A chat only chapter is the exception for what starts something new, because its page already says why at the top. Hiding makes the app look broken. Hide only for a permission the member doesn't hold, a module that is off, a feature nobody has set up and this member can't ([`modules.md` § Not-set-up features](../../product/modules.md#not-set-up-features)), and a control whose only job is something this build can't do, which App Review rejects as a placeholder. A permission that couldn't be read is not a denial.
5. **The server gate stays regardless.** A gate in the app is a courtesy, never a security boundary.

## 6. Accessibility baseline (release gate)

- Every control that takes the keyboard shows when it has focus, and focus moves in the order things are drawn.
- On web, a skip link takes the keyboard past the sidebar to the page (WCAG 2.4.1). It is the first thing Tab reaches, and shows only while it has the focus.
- A button that is only an icon has a label.
- Text has a contrast of at least 4.5:1, and anything else that carries meaning 3:1. The exceptions are the scrollbar thumb (owner, 2026-11-05) and a grey control's fill, which has no outline at rest (owner, 2026-12-19 and 2026-12-22).
- A dialog hides what it covers from screen readers, takes focus when it opens, holds it while it is open and gives it back to whatever opened it. Radix gives it back only for a dialog opened by its own trigger, so a dialog opened from state has to remember its opener. A pane gives it back the same way when it closes (`useFocusBack`).
- Under reduced motion nothing moves; a fade may stay. Nothing waits for a motion to finish, and nothing is said only by one.

How to check these, and what evidence a PR needs: [`docs/guides/accessibility-testing.md`](../../../docs/guides/accessibility-testing.md).
