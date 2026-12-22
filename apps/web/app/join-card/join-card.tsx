import { FOUND_WORDS } from "@repo/validation";
import {
  drawHouse,
  HOUSE_MARK_INKS,
  HOUSE_PLACES,
  HOUSE_SIZE,
  houseMarkInk,
  houseSvg,
  type HouseCounts,
} from "@repo/validation/house";
import { color } from "@repo/theme/tokens";
import {
  previewTitle,
  type InvitePreview,
} from "@/frapp/onboarding/join/invite-preview";

/**
 * The picture a join link previews with (Cutover 4.4, #6562), drawn by
 * `next/og` at 1200 by 630 for `app/join-card/route.tsx`: the chapter house
 * (`drawHouse` in `@repo/validation`, as every screen paints it) in the
 * chapter's colour, a window kept for whoever opens the link, and the share
 * sheet's two lines under it.
 *
 * Only the chapter's mark and colour and how many are home are drawn: never a
 * member. A link that doesn't work, or one the API couldn't read, draws the
 * empty house instead, so the preview always has a picture.
 *
 * It lives beside its route rather than in `frapp/`: it is a picture drawn
 * with inline styles at fixed pixel sizes (Satori has no stylesheet), not a
 * screen of the new tree, whose lint asks for token classes.
 */
export const JOIN_CARD_SIZE = { width: 1200, height: 630 } as const;

const HOUSE_SCALE = 1.52;
const HOUSE_WIDTH = HOUSE_SIZE.width * HOUSE_SCALE;
const HOUSE_HEIGHT = HOUSE_SIZE.height * HOUSE_SCALE;
/** Room round the house for its glow, in its own units, so no edge cuts it. */
const GLOW = 20;
const MARK = HOUSE_PLACES.mark;

export type JoinCardModel = {
  title: string;
  line: string;
  /** No chapter to draw: the empty house. */
  plain: boolean;
  house: HouseCounts | null;
  accent: string;
  /** Text on the accent. */
  accentInk: string;
  mark: string | null;
};

/** What the picture draws, from the preview (null for the plain card). */
export function joinCardModel(preview: InvitePreview | null): JoinCardModel {
  const live = preview?.live === true;
  const accent = (live && preview.accent) || color.houseGold;
  return {
    title: previewTitle(preview),
    line: FOUND_WORDS.previewLine,
    plain: !live,
    house: live ? preview.house : null,
    accent,
    accentInk: houseMarkInk(accent) ?? HOUSE_MARK_INKS.dark,
    mark: live ? preview.mark : null,
  };
}

/** The picture, as the element `ImageResponse` renders. */
export function JoinCard({ model }: { model: JoinCardModel }) {
  const drawing = drawHouse(model.house ? "lit" : "empty", model.house);
  const width = HOUSE_WIDTH + 2 * GLOW * HOUSE_SCALE;
  const svg = houseSvg(drawing, model.accent, { width, margin: GLOW });
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        backgroundColor: color.ground,
        backgroundImage:
          "linear-gradient(180deg, #0d1022 0%, #12152b 55%, #0b0a0d 100%)",
        fontFamily: "Figtree",
        color: "#f5f5f5",
      }}
    >
      <div
        style={{
          display: "flex",
          marginTop: 34,
          position: "relative",
          width: HOUSE_WIDTH,
          height: HOUSE_HEIGHT,
        }}
      >
        {/* Satori draws an SVG only as a picture. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt=""
          width={width}
          height={HOUSE_HEIGHT + 2 * GLOW * HOUSE_SCALE}
          style={{
            position: "absolute",
            left: -GLOW * HOUSE_SCALE,
            top: -GLOW * HOUSE_SCALE,
          }}
          src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`}
        />
        {drawing.mark && model.mark ? (
          <div
            style={{
              position: "absolute",
              left: MARK.x * HOUSE_SCALE,
              top: MARK.y * HOUSE_SCALE,
              width: MARK.width * HOUSE_SCALE,
              height: MARK.height * HOUSE_SCALE,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: model.mark.length > 2 ? 10 : 14,
              fontWeight: 700,
              color: model.accentInk,
            }}
          >
            {model.mark}
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          marginTop: 34,
          maxWidth: 1080,
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: model.title.length > 44 ? 42 : 52,
            fontWeight: 700,
            letterSpacing: "-0.01em",
            textAlign: "center",
            lineHeight: 1.1,
          }}
        >
          {model.title}
        </div>
        <div
          style={{
            display: "flex",
            marginTop: 14,
            fontSize: 28,
            color: "rgba(255, 255, 255, 0.6)",
          }}
        >
          {model.line}
        </div>
      </div>
    </div>
  );
}
