"use client";

import { settingMark } from "@repo/hooks/settings-search";
import { SHAPE_SET_ORDER } from "@repo/theme/tokens";
import { DensityPicture } from "@repo/ui/web/density-picture";
import { SHAPE_WORDS } from "@repo/validation";
import { useShape } from "../shape";
import { RadioGroup, RadioPicture } from "@repo/ui/web/radio";
import { SectionHeader } from "@repo/ui/web/section-header";

/**
 * Appearance: the member's own density (#7947; corners and spacing until
 * then, #6720), as three pictures of a list. A pick is the commit: it redraws
 * the app at once and is saved to the account (`useShape`), so there is no
 * Save.
 *
 * It is the group alone, with no pane or header of its own: Settings'
 * window draws it as its Appearance page under User (3F10, #7452).
 *
 * The arrows only move the focus here, and Space, Enter or a press picks: a
 * pick saves to the account and redraws the whole app, so stepping past a set
 * on the way to another must not save it.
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
        pictures
      >
        {SHAPE_SET_ORDER.map((set) => (
          <RadioPicture
            key={set}
            value={set}
            title={SHAPE_WORDS.sets[set]}
            picture={<DensityPicture density={set} />}
          />
        ))}
      </RadioGroup>
    </section>
  );
}
