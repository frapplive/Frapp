"use client";

import { type KeyboardEvent, useRef } from "react";
import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { cn } from "../../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { pressAttributes } from "@repo/ui/web/press-name";
import { rovingTarget } from "@repo/ui/web/roving";
import { AwayProvider } from "../away";
import { Stage } from "../stage";
import { Later, Says } from "../words";
import type { HeldLogo } from "./held-logo";

/**
 * The chapter's color, up on its wall as it is picked, and its logo. While the
 * room is still taking the chapter in, the words wait, and a press anywhere is
 * enough of that.
 */
export function ColorStep({
  flow,
  logo,
  back,
}: {
  flow: FoundFlow;
  logo: HeldLogo;
  /** To Find your chapter, a page back, which the browser's Back does itself. */
  back: () => void;
}) {
  const hanging = flow.step === "hang";
  return (
    <div
      className="fr:contents"
      onPointerDown={hanging ? flow.goOn : undefined}
    >
      <AwayProvider value={hanging ? "leaving" : "no"}>
        <Stage
          step="color"
          label={START_WORDS.colorTitle}
          view={flow.house}
          back={back}
          browserBack={null}
        >
          <Says title={START_WORDS.colorTitle} />
          <Dots flow={flow} />
          <Button
            label={START_WORDS.continue}
            variant="main"
            wide
            onClick={flow.toName}
          />
          <Later
            label={logo.url ? START_WORDS.changeLogo : START_WORDS.addLogo}
            lead={
              logo.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- the file itself, still in this browser.
                <img
                  src={logo.url}
                  alt=""
                  className="fr:size-icon fr:rounded-mark fr:object-cover"
                />
              ) : null
            }
            onClick={logo.pick}
          />
          {logo.input}
        </Stage>
      </AwayProvider>
    </div>
  );
}

function Dots({ flow }: { flow: FoundFlow }) {
  const { dots, accent } = flow;
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const at = dots.findIndex(
    ({ hex }) => hex.toLowerCase() === accent.toLowerCase(),
  );
  const move = (event: KeyboardEvent) => {
    const to = rovingTarget(event, dots, at);
    if (!to) return;
    event.preventDefault();
    flow.pick(to.hex);
    buttons.current.get(to.hex)?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={START_WORDS.colorTitle}
      onKeyDown={move}
      className="fr:flex"
    >
      {dots.map(({ name, hex }, index) => {
        const picked = index === at;
        return (
          <HoverWord key={hex} word={name} verbatim>
            <button
              {...pressAttributes("color-step: color")}
              ref={(node) => {
                if (node) buttons.current.set(hex, node);
                else buttons.current.delete(hex);
              }}
              type="button"
              role="radio"
              aria-label={name}
              aria-checked={picked}
              tabIndex={picked ? 0 : -1}
              onClick={() => flow.pick(hex)}
              className={cn(
                "fr:group fr:flex fr:h-touch fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:items-center fr:justify-center fr:rounded-control fr:border-0 fr:bg-transparent fr:p-0",
                FOCUS_CLASS,
              )}
            >
              <span
                className={cn(
                  // As wide as eight of them leave it on the narrowest phone, so
                  // the ring never reaches the next one.
                  "fr:flex fr:aspect-square fr:w-full fr:max-w-10 fr:rounded-full fr:border-2 fr:p-0.5 fr:transition-colors",
                  picked
                    ? "fr:border-text fr:bg-ground"
                    : "fr:border-transparent fr:group-hover:border-line-strong",
                )}
              >
                <span
                  className="fr:flex-1 fr:rounded-full fr:border fr:border-control-edge"
                  style={{ backgroundColor: hex }}
                />
              </span>
            </button>
          </HoverWord>
        );
      })}
    </div>
  );
}
