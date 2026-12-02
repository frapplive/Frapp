"use client";

import { CHECKOUT_LANDING_PATHNAMES } from "@/components/billing/billing-paths";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  formatReleaseNoteDate,
  releaseNoteChangesByDate,
  whatsNewPreview,
} from "@repo/validation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EYEBROW } from "@/components/ui/typography";
import { ReleaseNoteChangeCard } from "@/components/whats-new/release-note-change-card";
import { useWhatsNewDecision } from "@/lib/whats-new-decision";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";

/**
 * Opens What's new by itself, once, after an update brings a new entry or new
 * lines in the newest one (#3943). The rule is `decideWhatsNew` in
 * `@repo/validation`, the phone's too, decided for both web apps by
 * `useWhatsNewDecision` (`lib/whats-new-decision.ts`); `lib/whats-new.ts` says what the
 * browser feeds it. Mounted in the dashboard shell.
 *
 * A small dialog, closed by Esc, the X or a click outside, that glances at
 * what this browser hasn't shown: the first few changes as cards under their
 * dates (`whatsNewPreview`, the same cards the page draws, web's own and the
 * latest deploy's first) and a link to the rest.
 * The page at `/whats-new` is the one full list (#5571: one surface, not the
 * same content twice).
 *
 * It waits its turn. Nothing is decided until the member's account and
 * chapter are known, so a member with no chapter (the chapter wizard) is
 * never checked. A visit a new member's welcome card owns
 * (`lib/onboarding/welcome-due.ts`) records the entry without showing it. And when it is time to open, it stands down if another dialog
 * or menu is up (the Terms prompt, an invite, anything the member opened) or
 * the route is one it must not cover: the entry stays unread, the account
 * menu's What's new row carries a mark, and the next navigation tries again.
 *
 * The entry is recorded as seen when the dialog opens, so a reload with it
 * open doesn't bring it back, and the account records it too (#4043): a
 * browser whose account has already seen the entry it would open, because
 * another device showed it, doesn't open it; it records it and leaves the
 * account menu's row marked until What's new is opened here. It waits for the
 * account's answer (`useAccountWhatsNewSeen`, a few seconds at most) and goes
 * by its own marker without one.
 */

/**
 * Routes it never opens over: the checkout landings
 * (`CHECKOUT_LANDING_PATHNAMES`), and `/whats-new`, which is the notes
 * themselves.
 */
const SUPPRESSED_PREFIXES = [
  ...CHECKOUT_LANDING_PATHNAMES,
  "/whats-new",
] as const;

export { WHATS_NEW_OPEN_DELAY_MS } from "@/lib/whats-new-decision";

export function WhatsNewHost() {
  const pathname = usePathname();
  const fresh = useFreshReleaseLines();
  const { shown, close } = useWhatsNewDecision(pathname, SUPPRESSED_PREFIXES);

  if (!shown) return null;
  const preview = whatsNewPreview(shown, "web", fresh);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="flex max-h-[min(85dvh,40rem)] flex-col gap-0 p-0 sm:max-w-md">
        <DialogHeader className="px-6 pb-4 pt-6">
          <DialogTitle>What&apos;s new</DialogTitle>
          <DialogDescription className="sr-only">
            What changed in Frapp since you were last here.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6">
          {releaseNoteChangesByDate(preview.changes).map((day) => (
            <section
              key={day.date}
              aria-labelledby={`whats-new-dialog-${day.date}`}
              className="space-y-2"
            >
              <h3
                id={`whats-new-dialog-${day.date}`}
                className={`${EYEBROW} text-muted`}
              >
                {formatReleaseNoteDate(day.date)}
              </h3>
              <ul className="space-y-2">
                {day.changes.map((change) => (
                  <ReleaseNoteChangeCard
                    key={change.line}
                    line={change.line}
                    place={change.place}
                    showPlace
                  />
                ))}
              </ul>
            </section>
          ))}
          {/*
            No Got it: the X, Esc and a click outside close a read-only
            dialog, and a button would be a second close (components.md
            § Chrome weight). The one action is the way to the full list.
          */}
          <Button variant="link" size="sm" className="px-0" asChild>
            <Link href="/whats-new" onClick={close}>
              See all updates
            </Link>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
