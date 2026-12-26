import { Ending } from "../building/lawn";
import words from "../building/words.module.css";
import { SiteShell } from "../site/site-shell";
import { Cloth } from "./blanket";
import { LetterBoard } from "./letter-board";
import { MovingBoxes } from "./moving-boxes";
import { MovingIn } from "./moving-in";
import { COMPARE_PAGES, laidOut, type Other } from "./pages";
import { Picnic } from "./picnic";
import { Sheet } from "./things/sheet";

/**
 * Frapp beside another chat app (`spec/ui/landing/README.md` § Compare), on
 * moving day. A thing laid out on a blanket is the same thing on the board,
 * and in a box. Everybody drawn is made up.
 */
export function ComparePage({ other }: { other: Other }) {
  const things = new Set([
    ...laidOut(other, "other"),
    ...laidOut(other, "frapp"),
  ]);
  return (
    <SiteShell boards={false} ending={<Ending ground="#1a1830" />}>
      <div className={words.words}>
        <Sheet things={[...things]}>
          <Cloth owner={other} />
          <Cloth owner="frapp" />
        </Sheet>
        <Picnic other={other} />
        <MovingBoxes name={COMPARE_PAGES[other].name} />
        <LetterBoard other={other} />
        <MovingIn />
      </div>
    </SiteShell>
  );
}
