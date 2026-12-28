"use client";

import { Face } from "../face/face.web";
import { FaceHat } from "../flair/flair.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import type { SenderFaceProps } from "./sender-face.model";

/** The face clips its photo, so the hat sits on a box around it, as tall as it. */
const HOLDER_CLASS = "fr:relative fr:grid fr:w-fit fr:rounded-full";

/**
 * The face beside a message. A press opens whose it is; the name beside it is
 * the same press, so the keyboard stops at that one alone.
 */
export function SenderFace({
  hat = false,
  onOpen,
  ...face
}: SenderFaceProps & { onOpen?: (at: HTMLElement) => void }) {
  const drawn = (
    <>
      <Face {...face} size="large" />
      {hat ? <FaceHat /> : null}
    </>
  );
  return onOpen ? (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      onClick={(event) => onOpen(event.currentTarget)}
      className={`${HOLDER_CLASS} fr:cursor-pointer ${FOCUS_CLASS} ${REACH_CLASS}`}
    >
      {drawn}
    </button>
  ) : (
    <span className={HOLDER_CLASS}>{drawn}</span>
  );
}
