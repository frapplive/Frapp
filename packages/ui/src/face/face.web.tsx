"use client";

import { faceLabel } from "@repo/validation";
import {
  chapterPlate,
  type MarkedChapter,
} from "../chapter-mark/chapter-mark.model";
import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { FaceLook } from "./face.look";
import { faceDrawn, type FaceProps, type FaceSize } from "./face.model";
import { usePhoto } from "./use-photo";

export type { FaceSize };

const uiClass = webLook<FaceLook>("face");

/** The picture of a person or of a thing. */
export function Face(props: FaceProps) {
  const { name, src, away = null, symbol, badge, gold, on, chapter } = props;
  const { photo, without, onLoad, onError } = usePhoto(src);
  const { picks, fill, ink, symbolSize, letters } = faceDrawn(props);
  const face = (
    <span
      role="img"
      aria-label={faceLabel(name, away)}
      style={{ backgroundColor: away ? undefined : fill, color: ink }}
      className={uiClass("frame", picks, "fr:select-none")}
    >
      {away ? (
        <span className={uiClass("fill")} style={{ backgroundColor: fill }} />
      ) : null}
      {without && symbol ? (
        // Over the fill, which is laid on the frame.
        <Symbol name={symbol} size={symbolSize} className="fr:relative" />
      ) : null}
      {without && letters ? (
        <span
          aria-hidden="true"
          style={{ color: ink }}
          className={uiClass("letters", picks, "fr:relative")}
        >
          {letters}
        </span>
      ) : null}
      {photo ? (
        <img
          src={photo}
          alt=""
          // A face is a person, not a file: dragging it lifted a ghost of
          // the picture out of the row.
          draggable={false}
          onLoad={onLoad}
          onError={onError}
          className={uiClass("photo", picks, "fr:object-cover")}
        />
      ) : null}
      {gold ? <span className={uiClass("gold")} /> : null}
    </span>
  );
  if (!badge && !chapter) return face;
  return (
    <span className="fr:relative fr:grid fr:shrink-0">
      {face}
      {chapter ? (
        <ChapterLetters chapter={chapter} on={on} />
      ) : (
        <span
          aria-hidden="true"
          className={uiClass("badge", { on }, "fr:-right-1 fr:-bottom-1")}
        >
          {typeof badge === "string" ? (
            <span className={uiClass("mark")}>{badge}</span>
          ) : (
            badge
          )}
        </span>
      )}
    </span>
  );
}

function ChapterLetters({
  chapter,
  on,
}: Pick<FaceProps, "on"> & { chapter: MarkedChapter }) {
  const { letters, stub, ink } = chapterPlate(chapter);
  return (
    <span
      aria-hidden="true"
      className={uiClass("chapter", { on }, "fr:-right-2 fr:-bottom-1.5")}
      style={{ backgroundColor: stub }}
    >
      <span className={uiClass("said", { ink }, "fr:max-w-full fr:truncate")}>
        {letters}
      </span>
    </span>
  );
}
