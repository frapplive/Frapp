import { contrastRatio, parseHex } from "@repo/color";
import { FOUND_WORDS } from "@repo/validation";
import { color } from "@repo/theme/tokens";
import { previewTitle, type InvitePreview } from "@/frapp/onboarding/join/invite-preview";

/**
 * The picture a join link previews with (Cutover 4.4, #6562; board `mf3` in
 * `spec/ui/reference/onboarding/paths/`), drawn by `next/og` at 1200 by 630
 * for `app/join-card/route.tsx`: the chapter's house at night, its mark in
 * the gable in the chapter's colour, the sharer's room lit with their
 * initials and an empty dashed room beside it, and the share sheet's two
 * lines under it.
 *
 * Only the sharer's initials and the chapter's mark and colour are drawn:
 * never another member, a full name or a face. A link that doesn't work, or
 * one the API couldn't read, draws Frapp's gold outline instead, so the
 * preview always has a picture.
 *
 * Satori lays out flexbox only, so the rooms are a fixed grid of rows rather
 * than `layoutHouse`'s floors: the picture shows a house, not its count. It
 * lives beside its route rather than in `frapp/`: it is a picture drawn with
 * inline styles at fixed pixel sizes (Satori has no stylesheet), not a screen
 * of the new tree, whose lint asks for token classes.
 */
export const JOIN_CARD_SIZE = { width: 1200, height: 630 } as const;

const COLUMNS = 7;
const ROWS = 5;
const ROOM = 40;
const GAP = 8;
const PAD = 16;
const BODY_WIDTH = COLUMNS * ROOM + (COLUMNS - 1) * GAP + PAD * 2;
const BODY_HEIGHT = ROWS * ROOM + (ROWS - 1) * GAP + PAD * 2;
const OVERHANG = 22;
const ROOF_HEIGHT = 104;
const ROOF_WIDTH = BODY_WIDTH + OVERHANG * 2;
const GABLE = 60;
/** The sharer's room and the empty one, as on the board: a dark room between. */
const MINE = { row: 3, column: 2 };
const SEAT = { row: 3, column: 4 };

const INK_DARK = color.ground;
const INK_LIGHT = "#ffffff";

export type JoinCardModel = {
  title: string;
  line: string;
  /** Frapp's gold outline: no chapter to draw. */
  outline: boolean;
  /** The gable's and the lit room's colour. */
  accent: string;
  /** Text on the accent. */
  accentInk: string;
  mark: string | null;
  initials: string | null;
};

/** What the picture draws, from the preview (null for the plain card). */
export function joinCardModel(preview: InvitePreview | null): JoinCardModel {
  const live = preview?.live === true;
  const accent = (live && preview.accent) || color.houseGold;
  return {
    title: previewTitle(preview),
    line: FOUND_WORDS.previewLine,
    outline: !live,
    accent,
    accentInk: inkOn(accent),
    mark: live ? preview.mark : null,
    initials: live ? preview.sharerInitials : null,
  };
}

/** Dark or white text, whichever reads better on the colour. */
function inkOn(background: string): string {
  const rgb = parseHex(background);
  const dark = parseHex(INK_DARK);
  const light = parseHex(INK_LIGHT);
  if (!rgb || !dark || !light) return INK_DARK;
  return contrastRatio(rgb, dark) >= contrastRatio(rgb, light) ? INK_DARK : INK_LIGHT;
}

function Room({
  model,
  row,
  column,
}: {
  model: JoinCardModel;
  row: number;
  column: number;
}) {
  const base = {
    width: ROOM,
    height: ROOM,
    borderRadius: 10,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  } as const;
  const isMine = row === MINE.row && column === MINE.column;
  const isSeat = row === SEAT.row && column === SEAT.column;
  if (model.outline) {
    return (
      <div
        style={{
          ...base,
          border: `2px ${isSeat ? "dashed" : "solid"} ${
            isSeat ? color.houseGold : "rgba(231, 200, 107, 0.28)"
          }`,
        }}
      />
    );
  }
  if (isMine && model.initials) {
    return (
      <div
        style={{
          ...base,
          backgroundColor: model.accent,
          color: model.accentInk,
          fontSize: 15,
          fontWeight: 700,
          boxShadow: `0 0 28px ${model.accent}`,
        }}
      >
        {model.initials}
      </div>
    );
  }
  if (isSeat) {
    return (
      <div
        style={{ ...base, border: "2px dashed rgba(255, 255, 255, 0.55)" }}
      />
    );
  }
  return (
    <div
      style={{
        ...base,
        backgroundColor: color.houseDark,
        border: `1px solid ${color.houseDarkEdge}`,
      }}
    />
  );
}

/** The picture, as the element `ImageResponse` renders. */
export function JoinCard({ model }: { model: JoinCardModel }) {
  const stroke = model.outline ? color.houseGold : color.houseRoofEdge;
  const roofFill = model.outline ? "none" : "#111016";
  const bodyStyle = model.outline
    ? { border: `2px solid ${color.houseGold}` }
    : { backgroundColor: "#15141a", border: `1px solid ${color.houseEdge}` };
  const chimneyX = ROOF_WIDTH * 0.72;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        backgroundColor: color.ground,
        backgroundImage: "linear-gradient(180deg, #0d1022 0%, #12152b 55%, #0b0a0d 100%)",
        fontFamily: "Figtree",
        color: "#f5f5f5",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          marginTop: 34,
          position: "relative",
        }}
      >
        <svg
          width={ROOF_WIDTH}
          height={ROOF_HEIGHT}
          viewBox={`0 0 ${ROOF_WIDTH} ${ROOF_HEIGHT}`}
        >
          <rect
            x={chimneyX}
            y={14}
            width={24}
            height={ROOF_HEIGHT * 0.5}
            fill={roofFill}
            stroke={stroke}
            strokeWidth={2}
          />
          <path
            d={`M1 ${ROOF_HEIGHT - 1} L${ROOF_WIDTH / 2} 2 L${ROOF_WIDTH - 1} ${ROOF_HEIGHT - 1} Z`}
            fill={roofFill}
            stroke={stroke}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </svg>
        <div
          style={{
            position: "absolute",
            top: ROOF_HEIGHT - GABLE - 16,
            left: ROOF_WIDTH / 2 - GABLE / 2,
            width: GABLE,
            height: GABLE,
            borderRadius: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: model.mark && model.mark.length > 2 ? 20 : 28,
            fontWeight: 700,
            ...(model.mark
              ? { backgroundColor: model.accent, color: model.accentInk }
              : { border: `2px solid ${color.houseGold}` }),
          }}
        >
          {model.mark ?? ""}
        </div>
        <div
          style={{
            width: BODY_WIDTH,
            height: BODY_HEIGHT,
            padding: PAD,
            borderRadius: 18,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            ...bodyStyle,
          }}
        >
          {Array.from({ length: ROWS }, (_, row) => (
            <div
              key={row}
              style={{ display: "flex", justifyContent: "space-between" }}
            >
              {Array.from({ length: COLUMNS }, (_, column) => (
                <Room key={column} model={model} row={row} column={column} />
              ))}
            </div>
          ))}
        </div>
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
