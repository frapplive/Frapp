"use client";

import {
  radius,
  SHAPE_SET_ORDER,
  shapeSets,
  space,
  type ShapeSetName,
} from "@repo/theme/tokens";
import { SHAPE_WORDS } from "@repo/validation";
import { useShape } from "../shape";
import { cn } from "../ui/cn";
import { FIELD_LINE_CLASS, FIELD_REST_CLASS } from "../ui/filled-field";
import { RadioGroup, RadioRow } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { settingMark } from "@repo/hooks/settings-search";

/**
 * One width for every set's drawing, so the three names start on one edge
 * whatever padding a set draws inside it. Worked out from the space scale:
 * no size token names a drawing this page alone has.
 */
const PREVIEW_WIDTH = space[12] + space[12];

/**
 * A density, drawn: a pane holding a button and a field, with that set's
 * own room around and between them. The corners are everyone's (#7947). It
 * reads the set's numbers, never the stylesheet's variables, so the three
 * drawings differ whichever set the page itself is drawn in. For the eye
 * only: the row's name and line say the same to a screen reader.
 */
function ShapePreview({ set }: { set: ShapeSetName }) {
  const { size } = shapeSets[set];
  return (
    // One height too, the tallest set's, so the three rows are one height.
    <div aria-hidden="true" className="fr:flex fr:h-14 fr:items-center">
      <div
        data-shape-preview={set}
        className="fr:flex fr:items-center fr:border fr:border-line fr:bg-pane"
        style={{
          width: PREVIEW_WIDTH,
          borderRadius: radius.pane,
          // The window's inset and the gap between panes are the set's
          // step of spacing at this scale; a pane's own padding would leave
          // no room for what it holds.
          padding: size.windowInset,
          gap: size.paneGap,
        }}
      >
        <span
          data-part="button"
          className="fr:h-6 fr:w-8 fr:shrink-0 fr:bg-main-button"
          style={{ borderRadius: radius.button }}
        />
        <span
          data-part="field"
          className={cn(
            "fr:h-6 fr:min-w-0 fr:flex-1",
            FIELD_LINE_CLASS,
            FIELD_REST_CLASS,
          )}
        />
      </div>
    </div>
  );
}

/**
 * Appearance: the member's own density (#7947; corners and spacing until
 * then, #6720), one group of
 * three sets. A pick is the commit: it redraws the app at once and is saved
 * to the account (`useShape`), so there is no Save.
 *
 * It is the group alone, with no pane or header of its own: Settings'
 * window draws it as its Appearance page under User (3F10, #7452).
 *
 * The sets are one radio group (`RadioGroup`). Its arrows only move the
 * focus here, and Space, Enter or a press picks: a pick saves to the
 * account and redraws the whole app, so stepping past a set on the way to
 * another must not save it.
 */
export function AppearanceSettings() {
  const [shape, setShape] = useShape();
  return (
    <section
      {...settingMark("density")}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader title={SHAPE_WORDS.title} />
      <RadioGroup
        label={SHAPE_WORDS.title}
        value={shape}
        onChange={setShape}
        arrowsPick={false}
      >
        {SHAPE_SET_ORDER.map((set) => (
          <RadioRow
            key={set}
            value={set}
            lead={<ShapePreview set={set} />}
            title={SHAPE_WORDS.sets[set]}
            meta={SHAPE_WORDS.lines[set]}
          />
        ))}
      </RadioGroup>
    </section>
  );
}
