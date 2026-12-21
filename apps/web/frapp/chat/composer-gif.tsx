"use client";

import {
  composerCardEditLabel,
  composerCardThing,
  waitingGifSize,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import { useAutoplayGifs } from "@repo/hooks";
import { composerAnatomy } from "@repo/theme/tokens";
import { COMPOSER_CARD_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { pressAttributes } from "../ui/press-name";
import { LandingRing, useCardLanding } from "./card-landing";
import {
  PictureRemove,
  pictureRowClass,
  type UnderPictures,
} from "./composer-uploads";
import { GifBadge, GifStill, useGifHover } from "./gif-image";

/**
 * The GIF waiting inside the composer's box until Send (#8565; Paul,
 * 2026-12-21). It waits as a photo does: the picture itself at its own
 * shape, starting where a photo's tile starts, with the same remove on its
 * corner, and nothing drawn round it. A press on it picks another in its place. With
 * Play GIFs automatically off it holds its first frame, as everywhere else,
 * and plays under the pointer or the keyboard's focus.
 */
export function WaitingGif({
  card,
  picture,
  popKey,
  picking,
  sending,
  under,
  onChange,
  onRemove,
}: {
  card: ComposerCard;
  picture: NonNullable<ComposerCard["face"]["picture"]>;
  /** Changes with each new GIF: it pops again. */
  popKey: string;
  /** The GIF picker is open. */
  picking: boolean;
  /** On its way with Send: dimmed in place. */
  sending: boolean;
  under: UnderPictures;
  onChange: () => void;
  onRemove: () => void;
}) {
  const { body, ring } = useCardLanding(card, popKey);
  const autoplay = useAutoplayGifs();
  const { playing, on } = useGifHover();
  const { width, height } = waitingGifSize(picture, composerAnatomy.gif);
  const label = composerCardEditLabel(card);
  const still = !autoplay;
  return (
    <div
      data-part="card"
      aria-busy={sending || undefined}
      className={pictureRowClass(under)}
    >
      <div
        ref={body}
        className={cn(
          "fr:relative fr:w-fit fr:origin-bottom-left",
          sending && "fr:opacity-in-flight",
        )}
      >
        <LandingRing ref={ring} corner="tile" />
        <HoverWord word={sending ? null : label} side="top" steady>
          <button
            {...pressAttributes("composer-gif: change")}
            type="button"
            aria-label={label}
            aria-description={picture.title || undefined}
            aria-haspopup="dialog"
            aria-expanded={picking}
            aria-disabled={sending || undefined}
            onClick={sending ? undefined : onChange}
            className={cn(
              "fr:relative fr:block fr:cursor-pointer fr:overflow-hidden fr:rounded-tile fr:border fr:border-line-strong fr:bg-fill-active fr:p-0 fr:aria-disabled:cursor-default",
              FOCUS_CLASS,
            )}
            style={{ width, height }}
            {...(still ? on : {})}
          >
            {still ? (
              <GifStill
                url={picture.url}
                width={picture.width}
                height={picture.height}
                playing={playing}
                className="fr:block fr:size-full fr:object-cover"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- the GIF provider's own URL, which Next's image optimiser doesn't load.
              <img
                src={picture.url}
                alt=""
                className="fr:block fr:size-full fr:object-cover"
              />
            )}
            {still && !playing ? <GifBadge /> : null}
          </button>
        </HoverWord>
        <PictureRemove
          label={COMPOSER_CARD_WORDS.remove(composerCardThing(card))}
          track="composer-gif: remove"
          disabled={sending}
          onClick={onRemove}
        />
      </div>
    </div>
  );
}
