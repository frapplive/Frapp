import { chapterInitials, START_WORDS } from "@repo/validation";
import { chapterOnTheStreet } from "@repo/hooks/start-house";
import { inkOn, toneOf } from "@repo/house-scene/colours";
import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { accent, color } from "@repo/theme/tokens";
import {
  previewWords,
  type InvitePreview,
} from "@/frapp/start/invite/invite-preview";
import drawing from "./house.json";

/**
 * The picture a join link previews with (#6562), drawn by `next/og` at 1200 by
 * 630 for `app/join-card/route.tsx`: the first page as a computer shows it,
 * with the words down the left and the chapter's own house beside them, its
 * letters on its flag and its colour on its door.
 *
 * `next/og` has no canvas, so the house is drawn ahead of time
 * (`scripts/join-card.mjs`). Its picture is clear where the chapter's colour
 * goes: the colour is painted under it, and the letters go on top.
 *
 * Only the chapter's name, letters and colour and how many are in it are
 * drawn: never a member but the first name of whoever shared the link. A link
 * that doesn't work, or one the API couldn't read, draws Frapp's own house
 * instead, so the preview always has a picture.
 *
 * It lives beside its route rather than in `frapp/`: it is a picture drawn
 * with inline styles at fixed pixel sizes (Satori has no stylesheet), not a
 * screen of the new tree, whose lint asks for token classes.
 */
export const JOIN_CARD_SIZE = { width: 1200, height: 630 } as const;

/** The words' column: in from the edge, and as wide as the dark behind it. */
const COLUMN = { left: 60, width: 420 };
/** The title, as big as its longest word lets it be. */
const TITLE = { largest: 46, smallest: 30, lines: 7 };
/** Of a letter's size: how much Satori has over the line it stands on, and how far a canvas puts that line under its middle. */
const FIGTREE = { over: 0.86, middle: 0.26 };

const WIDE: Partial<Record<string, number>> = drawing.wide;
/** How wide `text` is at a size of 1. A letter the font hasn't got is as wide as any. */
const wide = (text: string): number =>
  [...text].reduce((sum, letter) => sum + (WIDE[letter] ?? 1), 0);

export type JoinCardModel = {
  title: string;
  line: string;
  /** The chapter's own house, or null for Frapp's. */
  house: { accent: string; letters: string } | null;
};

/** What the picture draws, from the preview (null for the plain card). */
export function joinCardModel(preview: InvitePreview | null): JoinCardModel {
  const words = previewWords(preview);
  if (!preview?.live) return { ...words, house: null };
  const name = preview.chapterName;
  const own = chapterOnTheStreet(
    { accent: preview.accent, name },
    preview.letters,
  );
  return {
    ...words,
    house: {
      accent: own.accent,
      // A flag with a box on it, for a letter the font hasn't got, is worse than none.
      letters:
        [own.letters ?? "", chapterInitials(name)].find((letters) =>
          [...letters].every((letter) => letter in WIDE),
        ) ?? "",
    },
  };
}

type Place = NonNullable<(typeof drawing.parts)[number]["letters"]>;

/** The chapter's letters where they go on the house, made smaller until they fit, as the house does it. */
function Letters({
  letters,
  place,
  ink,
}: {
  letters: string;
  place: Place;
  ink: string;
}) {
  const size = Math.min(
    letters.length > 2 ? place.more : place.two,
    place.room / wide(letters),
  );
  const line = place.y + (place.from === "middle" ? FIGTREE.middle * size : 0);
  const left = place.x - (wide(letters) * size) / 2;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        // Not `left` and `top`, which Satori rounds to whole dots.
        transform: `translate(${left}px, ${line - FIGTREE.over * size}px)`,
        display: "flex",
        fontFamily: "Figtree Letters",
        fontSize: size,
        lineHeight: 1,
        whiteSpace: "nowrap",
        color: ink,
      }}
    >
      {letters}
    </div>
  );
}

/** The picture, as the element `ImageResponse` renders. `street` is the drawing of its house, as a data URL. */
export function JoinCard({
  model,
  street,
}: {
  model: JoinCardModel;
  street: string | undefined;
}) {
  const tone = model.house && toneOf(model.house.accent);
  const parts = tone
    ? drawing.parts.map((part) => ({ ...part, paint: tone(part.shade) }))
    : [];
  const longest = Math.max(...model.title.split(" ").map(wide));
  const size = Math.max(
    TITLE.smallest,
    Math.min(TITLE.largest, COLUMN.width / longest),
  );
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        backgroundColor: color.ground,
        fontFamily: "Figtree, Figtree Letters",
        color: color.text,
      }}
    >
      {parts.map(({ box, paint }) => (
        <div
          key={box.y}
          style={{
            position: "absolute",
            left: box.x,
            top: box.y,
            width: box.width,
            height: box.height,
            backgroundColor: paint,
          }}
        />
      ))}
      {street ? (
        // As a background and not as an `<img>`, which takes half as long again to draw.
        <div
          style={{
            position: "absolute",
            ...JOIN_CARD_SIZE,
            backgroundImage: `url(${street})`,
            backgroundSize: "1200px 630px",
            backgroundRepeat: "no-repeat",
          }}
        />
      ) : null}
      {parts.map(({ letters, paint, box }) =>
        letters && street && model.house ? (
          <Letters
            key={box.y}
            letters={model.house.letters}
            place={letters}
            ink={inkOn(paint)}
          />
        ) : null,
      )}
      <div
        style={{
          position: "absolute",
          left: COLUMN.left,
          top: 0,
          width: COLUMN.width,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          <svg width={50} height={60} viewBox={FRAPP_CREST_VIEW_BOX}>
            <path
              d={FRAPP_CREST_PATH}
              fill={accent.primary}
              fillRule="evenodd"
            />
          </svg>
          <div style={{ marginLeft: 14, fontSize: 44, fontWeight: 700 }}>
            {START_WORDS.brand}
          </div>
        </div>
        <div
          style={{
            display: "block",
            marginTop: 30,
            fontSize: size,
            fontWeight: 700,
            letterSpacing: "-0.01em",
            lineHeight: 1.18,
            lineClamp: TITLE.lines,
            textWrap: "balance",
            // Only a word too long for the column is broken, or balancing breaks them all.
            wordBreak: longest * size > COLUMN.width ? "break-word" : "normal",
          }}
        >
          {model.title}
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 18,
            fontSize: 26,
            lineHeight: 1.3,
            textWrap: "balance",
            color: color.textMuted,
          }}
        >
          {model.line}
        </div>
      </div>
    </div>
  );
}
