"use client";

import { faceTint } from "@repo/theme/tokens";
import {
  FIRST_SCREEN_SCENE,
  firstScreenArrival,
  type FirstScreenPerson,
  type FirstScreenPost,
} from "@repo/validation";
import { TypingDots } from "../../chat/typing-row";
import { Chip } from "../../ui/chip";
import { ChoiceMark } from "../../ui/choice-mark";
import { cn } from "../../ui/cn";
import { Face, FaceStack } from "../../ui/face";
import {
  CardLine,
  CardShell,
  CardTitle,
  CardType,
} from "../../ui/message-card";
import { Arriving } from "../arriving";

const tintOf = (who: FirstScreenPerson) =>
  faceTint[FIRST_SCREEN_SCENE.tint[who]];

/**
 * The first screen's picture on web (#8311): a made-up chapter using Frapp,
 * its channel's posts arriving one after another, then someone typing. The
 * phone's `chapter-in-use.tsx`, from the same scene (`FIRST_SCREEN_SCENE`),
 * drawn with the pieces a real channel is drawn with: `Face`, the message
 * card's shell, the typing dots.
 *
 * It is a picture: it takes no clicks, and a screen reader hears one line
 * for all of it. Each part fades up into the place it keeps, so nothing that
 * has arrived moves; someone who asks for less motion sees it whole from the
 * start.
 *
 * It fills the height it is given, and what gives way in a short window is
 * the newest part: the column wraps, so a part that doesn't fit whole goes
 * to a second column that is never drawn, and nothing is ever cut through
 * (Paul, 2026-12-19, of the house: "hardly fits in the plot").
 */
export function ChapterInUse({ className }: { className?: string }) {
  const { chapter, channel, posts, typing, label } = FIRST_SCREEN_SCENE;
  return (
    <div
      role="img"
      aria-label={label}
      data-slot="chapter-in-use"
      className={cn(
        "fr:pointer-events-none fr:flex fr:min-h-0 fr:flex-col fr:flex-wrap fr:content-start fr:gap-4 fr:overflow-hidden fr:select-none",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="fr:flex fr:min-h-control fr:w-full fr:items-center fr:gap-2.5 fr:rounded-group fr:border fr:border-line fr:bg-pane fr:px-2.5"
      >
        <Face name={chapter} shape="thing" size="small" />
        <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold fr:text-text">
          {chapter}
        </span>
        <span className="fr:text-meta fr:text-text-muted"># {channel}</span>
      </div>
      {posts.map((post, index) => (
        <Arriving
          key={post.from}
          aria-hidden="true"
          className="fr:w-full"
          delay={firstScreenArrival(index)}
        >
          <Post post={post} />
        </Arriving>
      ))}
      <Arriving
        aria-hidden="true"
        className="fr:w-full"
        delay={firstScreenArrival(posts.length)}
      >
        <div className="fr:flex fr:min-h-face-medium fr:items-center fr:gap-2.5">
          <span className="fr:flex fr:w-face fr:justify-center">
            <Face name={typing} tint={tintOf(typing)} size="small" />
          </span>
          <TypingDots />
        </div>
      </Arriving>
    </div>
  );
}

function Post({ post }: { post: FirstScreenPost }) {
  const { card } = post;
  return (
    <div className="fr:flex fr:gap-2.5">
      <span className="fr:flex fr:w-face fr:shrink-0 fr:justify-center">
        <Face name={post.from} tint={tintOf(post.from)} />
      </span>
      <div className="fr:min-w-0 fr:flex-1">
        <p className="fr:m-0 fr:truncate">
          <span className="fr:text-body fr:font-semibold fr:text-text">
            {post.from}
          </span>{" "}
          <span className="fr:text-small fr:text-text-faint">{post.at}</span>
        </p>
        <p className="fr:m-0 fr:text-body fr:text-text">{post.words}</p>
        {card?.kind === "event" ? (
          <CardShell stripe="sky">
            <CardType>{card.type}</CardType>
            <CardTitle text={card.title} />
            <CardLine>{card.line}</CardLine>
            <div className="fr:mt-2.5 fr:flex fr:items-center fr:gap-2">
              <FaceStack>
                {card.going.map((who) => (
                  <Face key={who} name={who} tint={tintOf(who)} size="small" />
                ))}
              </FaceStack>
              <CardLine className="fr:flex-1">{card.count}</CardLine>
              <Chip tone="on">{card.answer}</Chip>
            </div>
          </CardShell>
        ) : card?.kind === "task" ? (
          <CardShell>
            <div className="fr:flex fr:items-center fr:gap-3">
              <ChoiceMark shape="round" checked />
              <div className="fr:min-w-0 fr:flex-1">
                <CardTitle text={card.title} />
                <CardLine>{card.line}</CardLine>
              </div>
            </div>
          </CardShell>
        ) : null}
      </div>
    </div>
  );
}
