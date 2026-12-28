import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { START_WORDS } from "@repo/validation";
import { webLook } from "../look/web";
import type { FrappLockupLook } from "./frapp-lockup.look";
import { frappLockupPicks, type FrappLockupProps } from "./frapp-lockup.model";

const uiClass = webLook<FrappLockupLook>("frapp-lockup");

/**
 * Frapp's crest and its name side by side. The crest is Frapp's gold, never a
 * chapter's color (`spec/ui/brand-identity.md` § 2).
 */
export function FrappLockup(props: FrappLockupProps) {
  const picks = frappLockupPicks(props);
  return (
    <div
      role="img"
      aria-label={START_WORDS.brand}
      className={uiClass("frame", picks)}
    >
      <svg
        aria-hidden="true"
        viewBox={FRAPP_CREST_VIEW_BOX}
        className={uiClass("mark", picks, "fr:fill-accent-primary")}
      >
        <path d={FRAPP_CREST_PATH} fillRule="evenodd" />
      </svg>
      <span aria-hidden="true" className={uiClass("name", picks)}>
        {START_WORDS.brand}
      </span>
    </div>
  );
}
