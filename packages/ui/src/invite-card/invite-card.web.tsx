import { webLook } from "../look/web";
import type { InviteCardLook } from "./invite-card.look";
import type { InviteCardProps } from "./invite-card.model";

const uiClass = webLook<InviteCardLook>("invite-card");
const LETTERS_CLASS =
  "fr:absolute fr:text-center fr:leading-none fr:font-bold fr:whitespace-nowrap";

/** The invite link as it will look where it is sent. */
export function InviteCard({ house, invited, site }: InviteCardProps) {
  const { width, height, picture, paint, letters } = house;
  return (
    <div className={uiClass("frame")}>
      <div
        aria-hidden="true"
        className={uiClass("picture", {}, "fr:relative fr:overflow-hidden")}
      >
        {paint.map(({ box, colour }) => (
          <div
            key={box.top}
            className="fr:absolute"
            style={{ ...box, backgroundColor: colour }}
          />
        ))}
        <img
          src={picture}
          alt=""
          className="fr:absolute fr:top-0 fr:left-0 fr:max-w-none"
          style={{ width, height }}
        />
        {letters.map(({ box, colour, text }) => (
          <span
            key={box.top}
            className={LETTERS_CLASS}
            style={{ ...box, color: colour, fontSize: box.height }}
          >
            {text}
          </span>
        ))}
      </div>
      <div className={uiClass("words")}>
        <p className={uiClass("invited", {}, "fr:wrap-anywhere")}>{invited}</p>
        <p className={uiClass("site")}>{site}</p>
      </div>
    </div>
  );
}
