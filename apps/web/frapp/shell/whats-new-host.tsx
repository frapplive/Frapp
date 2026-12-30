"use client";

import { usePathname } from "next/navigation";
import {
  WHATS_NEW_HOST_WORDS,
  formatReleaseNoteDate,
  releaseNoteChangesByDate,
  whatsNewPreview,
} from "@repo/validation";
import { useWhatsNewDecision } from "@/lib/whats-new-decision";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";
import { useHouseOverApp } from "../house/house";
import { usePageSeen } from "../new-version/use-page-seen";
import { cn } from "../ui/cn";
import { Dialog } from "@repo/ui/web/dialog";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { ReleaseLine } from "@repo/ui/web/release-line";
import { PAGE_PATHS } from "./pages";
import { Link } from "@repo/ui/web/page-move";

/** The notes themselves: never opened over. */
const SUPPRESSED_PREFIXES = [PAGE_PATHS.whatsNew] as const;

const SEE_ALL_CLASS =
  "fr:self-start fr:rounded-control fr:text-label fr:font-semibold fr:text-accent-text";

/**
 * What's new opening by itself in the new Frapp (#6447), once, after an
 * update brings a new entry or new lines in the newest one. The rule is
 * today's, `decideWhatsNew` in `@repo/validation`, fed from the same
 * browser markers today's host keeps (`lib/whats-new.ts`, open to the new
 * tree by name), so a tester who moves between the two apps is shown an
 * entry once, not once per app. The account's own record (#4043) is read
 * and written the same way.
 *
 * It waits its turn as today's does: nothing is decided until the account
 * and chapter are known, and it stands down while another dialog or menu is
 * up or on `/whats-new` itself; the account menu's What's new row then
 * carries the dot until the notes are read. Someone signing in sees their
 * chapter first: it doesn't begin to wait until the house is off the app.
 *
 * Drawn as the system's dialog: the first few changes under their dates,
 * each with the part of the app it changed, and the one way to the rest.
 * No Got it: Escape and a click on the dim close it.
 */
export { WHATS_NEW_OPEN_DELAY_MS } from "@/lib/whats-new-decision";

export function WhatsNewHost() {
  const pathname = usePathname();
  const fresh = useFreshReleaseLines();
  const houseOver = useHouseOverApp();
  // Nor in an app that loaded a new version while hidden: it would be marked
  // seen with nobody there.
  const pageSeen = usePageSeen();
  const { shown, close } = useWhatsNewDecision(
    pathname,
    SUPPRESSED_PREFIXES,
    houseOver || !pageSeen,
  );

  if (!shown) return null;
  const preview = whatsNewPreview(shown, "web", fresh);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={WHATS_NEW_HOST_WORDS.title}
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        {releaseNoteChangesByDate(preview.changes).map((day) => (
          <section
            key={day.date}
            aria-labelledby={`whats-new-${day.date}`}
            className="fr:flex fr:flex-col fr:gap-2"
          >
            <h3
              id={`whats-new-${day.date}`}
              className="fr:m-0 fr:text-small fr:font-semibold fr:text-text-muted"
            >
              {formatReleaseNoteDate(day.date)}
            </h3>
            <div role="list" className="fr:flex fr:flex-col fr:gap-2">
              {day.changes.map((change) => (
                <ReleaseLine key={change.line} change={change} />
              ))}
            </div>
          </section>
        ))}
        <Link
          href={PAGE_PATHS.whatsNew}
          onClick={close}
          className={cn(SEE_ALL_CLASS, FOCUS_CLASS)}
        >
          {WHATS_NEW_HOST_WORDS.seeAll}
        </Link>
      </div>
    </Dialog>
  );
}
