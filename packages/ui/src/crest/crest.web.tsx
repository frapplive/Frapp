import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";
import { useId } from "react";
import { asDrawn } from "../look/slot";
import { webLook } from "../look/web";
import type { CrestLook } from "./crest.look";
import { CREST_LIGHT, type CrestProps } from "./crest.model";

const uiClass = webLook<CrestLook>("crest");

/** Frapp's crest. It says nothing by itself: the words beside it do. */
export function Crest({ size, light }: CrestProps) {
  const id = useId();
  const { strength, gone } = CREST_LIGHT[size === "large" ? "large" : "line"];
  const around = typeof light === "function" ? light : asDrawn;
  return (
    <span aria-hidden="true" className={uiClass("frame", { size })}>
      {light ? (
        <span
          className={uiClass(
            "light",
            { size },
            "fr:pointer-events-none fr:text-house-gold",
          )}
        >
          {around(
            <svg className={uiClass("fade")}>
              <defs>
                <radialGradient id={id}>
                  <stop
                    offset={0}
                    stopColor="currentColor"
                    stopOpacity={strength}
                  />
                  <stop
                    offset={gone}
                    stopColor="currentColor"
                    stopOpacity={0}
                  />
                </radialGradient>
              </defs>
              <rect width="100%" height="100%" fill={`url(#${id})`} />
            </svg>,
          )}
        </span>
      ) : null}
      <svg viewBox={FRAPP_CREST_VIEW_BOX} className={uiClass("mark", { size })}>
        <path
          d={FRAPP_CREST_PATH}
          fillRule="evenodd"
          className={uiClass("shape")}
        />
      </svg>
    </span>
  );
}
