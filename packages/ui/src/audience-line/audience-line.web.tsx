import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { AudienceLineLook } from "./audience-line.look";
import type { AudienceLineProps } from "./audience-line.model";

const uiClass = webLook<AudienceLineLook>("audience-line");

/**
 * Who will see photos from a locked channel, said before they are added: Add
 * photos, and chat's New album. The lock is the channel list's.
 */
export function AudienceLine({ lock = true, children }: AudienceLineProps) {
  return (
    <p role="status" className={uiClass("line", {}, "fr:m-0")}>
      {lock ? <Symbol name="lock" size="small" /> : null}
      <span className={uiClass("words")}>{children}</span>
    </p>
  );
}
