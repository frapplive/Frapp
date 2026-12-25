import { ScreenPicture } from "../building/screen-picture";
import styles from "./minutes-room.module.css";
import countAfterNarrow from "./pictures/count-after-narrow.webp";
import countAfterWide from "./pictures/count-after-wide.webp";
import countBeforeNarrow from "./pictures/count-before-narrow.webp";
import countBeforeWide from "./pictures/count-before-wide.webp";
import newestNarrow from "./pictures/newest-minutes-narrow.webp";
import newestWide from "./pictures/newest-minutes-wide.webp";
import olderAfterNarrow from "./pictures/older-after-narrow.webp";
import olderAfterWide from "./pictures/older-after-wide.webp";
import olderBeforeNarrow from "./pictures/older-before-narrow.webp";
import olderBeforeWide from "./pictures/older-before-wide.webp";
import pathNarrow from "./pictures/folder-path-narrow.webp";
import pathWide from "./pictures/folder-path-wide.webp";

const TIGHT = "(max-width: 1099px)";

type Crops = Pick<
  React.ComponentProps<typeof ScreenPicture>,
  "wide" | "narrow"
>;

const PATH: Crops = { wide: pathWide, narrow: pathNarrow };
/** How many are posted, before these minutes and after. */
const COUNT: readonly Crops[] = [
  { wide: countBeforeWide, narrow: countBeforeNarrow },
  { wide: countAfterWide, narrow: countAfterNarrow },
];
const NEWEST: Crops = { wide: newestWide, narrow: newestNarrow };
/** The ones from before, which are the top of the list until there's a newer one over them. */
const OLDER: readonly Crops[] = [
  { wide: olderBeforeWide, narrow: olderBeforeNarrow },
  { wide: olderAfterWide, narrow: olderAfterNarrow },
];

const Part = (crops: Crops) => (
  <ScreenPicture {...crops} narrowAt={TIGHT} alt="" />
);

/** The Meeting Minutes folder in Documents, with room for the new ones once they're `posted`. */
export function MinutesFolder({
  posted,
  top,
}: {
  posted: boolean;
  /** Its top, down to where the new ones come in. */
  top: React.Ref<HTMLDivElement>;
}) {
  return (
    <div
      className={styles.folder}
      role="img"
      aria-label={
        posted
          ? "Documents, Meeting Minutes, 4 posted. The newest is the weekly meeting of Sunday, November 15: Formal is Saturday, December 5."
          : "Documents, Meeting Minutes, 3 posted: the weekly meetings of November 8, November 1 and October 25."
      }
      data-posted={posted || undefined}
      data-pipe="folder"
    >
      <Part {...PATH} />
      <div ref={top} className={`${styles.beforeAndAfter} ${styles.count}`}>
        {COUNT.map((crops) => (
          <Part key={crops.wide.src} {...crops} />
        ))}
      </div>
      <div className={styles.list}>
        <div className={styles.newest}>
          <div>
            <Part {...NEWEST} />
          </div>
        </div>
        <div className={styles.beforeAndAfter}>
          {OLDER.map((crops) => (
            <Part key={crops.wide.src} {...crops} />
          ))}
        </div>
      </div>
    </div>
  );
}
