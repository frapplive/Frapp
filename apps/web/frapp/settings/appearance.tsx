"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, type KeyboardEvent } from "react";
import {
  SHAPE_SET_ORDER,
  scaleForWeb,
  shapeSets,
  webSpace,
  type ShapeSetName,
} from "@repo/theme/tokens";
import { SHAPE_WORDS } from "@repo/validation";
import { useShape } from "../shape";
import { CHAT_PATH, PAGE_PATHS, shellPage } from "../shell/pages";
import { cn } from "../ui/cn";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";

/**
 * One width for every set's drawing, so the three names start on one edge
 * whatever padding a set draws inside it. Worked out from the space scale:
 * no size token names a drawing this page alone has.
 */
const PREVIEW_WIDTH = webSpace[12] + webSpace[12];

/**
 * A set, drawn: a pane holding a button and a field, in that set's own
 * corners and its own step of spacing. It reads the set's numbers, never
 * the stylesheet's variables, so the three drawings differ whichever set
 * the page itself is drawn in, at web's base scale as the stylesheet draws
 * them (#7025). For the eye only: the row's name and line
 * say the same to a screen reader.
 */
function ShapePreview({ set }: { set: ShapeSetName }) {
  const { radius, size } = shapeSets[set];
  return (
    // One height too, the tallest set's, so the three rows are one height.
    <div aria-hidden="true" className="fr:flex fr:h-14 fr:items-center">
      <div
        data-shape-preview={set}
        className="fr:flex fr:items-center fr:gap-1.5 fr:border fr:border-line fr:bg-pane"
        style={{
          width: PREVIEW_WIDTH,
          borderRadius: scaleForWeb(radius.pane),
          // The window's inset is the set's step of spacing at this scale;
          // a pane's own padding would leave no room for what it holds.
          padding: scaleForWeb(size.windowInset),
        }}
      >
        <span
          data-part="button"
          className="fr:h-6 fr:w-8 fr:shrink-0 fr:bg-main-button"
          style={{ borderRadius: scaleForWeb(radius.button) }}
        />
        <span
          data-part="field"
          className="fr:h-6 fr:min-w-0 fr:flex-1 fr:border fr:border-field-edge fr:bg-fill-field"
          style={{ borderRadius: scaleForWeb(radius.field) }}
        />
      </div>
    </div>
  );
}

/**
 * The radio a row's name is. It is stretched over the whole row by its
 * `after`, as a row that opens something is (`../ui/row`), so a press
 * anywhere on the row picks the set and the row has one name.
 */
const RADIO_CLASS =
  "fr:block fr:w-full fr:cursor-pointer fr:truncate fr:rounded-none fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-body fr:font-semibold fr:text-text fr:outline-none fr:after:absolute fr:after:inset-0 fr:focus-visible:after:outline-3 fr:focus-visible:after:-outline-offset-3 fr:focus-visible:after:outline-focus";

/**
 * Appearance: the member's own corners and spacing (#6720), one group of
 * three sets. A pick is the commit: it redraws the app at once and is saved
 * to the account (`useShape`), so there is no Save.
 *
 * It is the group alone, with no pane or header of its own, so Settings'
 * window can mount it as its Appearance page unchanged when its stage
 * builds it (#6456).
 *
 * The sets are one radio group: Tab reaches the picked one, the arrow keys,
 * Home and End move between them, and Space or Enter picks.
 */
export function AppearanceSettings() {
  const [shape, setShape] = useShape();
  const radios = useRef(new Map<ShapeSetName, HTMLButtonElement>());

  // The keys only move the focus: Space, Enter or a press picks. A pick
  // saves to the account and redraws the whole app, so stepping past a set
  // on the way to another must not save it. A key held with a modifier is
  // the browser's (Alt and Left is Back).
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const sets = SHAPE_SET_ORDER;
    const at = sets.findIndex(
      (set) => radios.current.get(set) === document.activeElement,
    );
    if (at === -1) return;
    const to =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? (at + 1) % sets.length
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? (at - 1 + sets.length) % sets.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? sets.length - 1
              : -1;
    const next = sets[to];
    if (!next) return;
    event.preventDefault();
    radios.current.get(next)?.focus();
  };

  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={SHAPE_WORDS.title} />
      <div
        role="radiogroup"
        aria-label={SHAPE_WORDS.title}
        onKeyDown={onKeyDown}
      >
        <Group>
          {SHAPE_SET_ORDER.map((set) => {
            const picked = set === shape;
            return (
              <Row
                key={set}
                current={picked}
                className={cn(
                  !picked &&
                    "fr:hover:bg-fill-hover fr:has-[:active]:bg-fill-active",
                )}
                lead={<ShapePreview set={set} />}
                title={
                  <button
                    type="button"
                    role="radio"
                    aria-checked={picked}
                    tabIndex={picked ? 0 : -1}
                    ref={(node) => {
                      if (node) radios.current.set(set, node);
                      else radios.current.delete(set);
                    }}
                    onClick={() => {
                      if (!picked) setShape(set);
                    }}
                    className={RADIO_CLASS}
                  >
                    {SHAPE_WORDS.sets[set]}
                  </button>
                }
                meta={SHAPE_WORDS.lines[set]}
                trailing={
                  picked ? (
                    <Check
                      aria-hidden="true"
                      data-picked=""
                      className="fr:size-icon"
                    />
                  ) : null
                }
              />
            );
          })}
        </Group>
      </div>
    </section>
  );
}

/**
 * Appearance as a page beside chat, served at `/settings/appearance`: the
 * pane, its name in the header and its close. Your menu at the foot of the
 * sidebar opens it on its own until Settings' window is built (#6456),
 * which then holds `AppearanceSettings` as one of its pages.
 */
export function AppearancePage() {
  const page = shellPage(PAGE_PATHS.appearance);
  const router = useRouter();
  return (
    <Pane>
      <PaneHeader
        title={page.title}
        onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>
        <AppearanceSettings />
      </PaneBody>
    </Pane>
  );
}
