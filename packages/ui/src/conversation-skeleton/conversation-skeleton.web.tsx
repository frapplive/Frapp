import { CHANNEL_VIEW_WORDS } from "@repo/validation";
import { webLook } from "../look/web";
import { MessageLead, MessageShape } from "../message-frame/message-frame.web";
import { Skeleton, SkeletonFace, SkeletonLine } from "../skeleton/skeleton.web";
import type { ConversationSkeletonLook } from "./conversation-skeleton.look";
import {
  type ConversationSkeletonProps,
  shapesOf,
} from "./conversation-skeleton.model";

const uiClass = webLook<ConversationSkeletonLook>("conversation-skeleton");

const AREA_CLASS =
  "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:justify-end fr:overflow-hidden fr:pb-4";

/**
 * A conversation while its messages load: the whole message area, filled from
 * the bottom up as a full conversation is (Paul, 2026-12-08), so a short one's
 * first message lands inside it too. Three list rows at the top read as a list
 * that loads downward, which no conversation does. Each shape is a run's first
 * row, at the row's own measures. In a pane at the `side` it keeps that pane's
 * edge, where the messages will be.
 */
export function ConversationSkeleton({
  side = false,
  ...props
}: ConversationSkeletonProps & { side?: boolean }) {
  const { density, compact, shapes } = shapesOf(props);
  return (
    <Skeleton
      label={CHANNEL_VIEW_WORDS.loading}
      className={`${AREA_CLASS} ${side ? "fr:px-side-pane-pad" : "fr:px-pane-pad"}`}
    >
      {shapes.map((shape, index) => (
        <MessageShape key={index} density={density}>
          <MessageLead density={density}>
            {compact ? (
              <span className={uiClass("time")} />
            ) : (
              <SkeletonFace size="large" />
            )}
          </MessageLead>
          {compact ? (
            <div className={uiClass("leads")}>
              <span className={uiClass("name")}>
                <SkeletonLine width="full" size="meta" />
              </span>
              <span className={uiClass("line")}>
                <SkeletonLine width={shape.words[0]} />
              </span>
            </div>
          ) : (
            <div className={uiClass("words")}>
              <SkeletonLine width={shape.name} size="meta" />
              {shape.words.map((width, line) => (
                <SkeletonLine key={line} width={width} />
              ))}
            </div>
          )}
        </MessageShape>
      ))}
    </Skeleton>
  );
}
