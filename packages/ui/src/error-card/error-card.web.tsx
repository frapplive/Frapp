"use client";

import { useErrorCardRecord } from "@repo/hooks/error-card-record";
import type { ReactNode } from "react";
import { Button } from "../button/button.web";
import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { ErrorCardLook } from "./error-card.look";
import {
  type ErrorCardProps,
  errorSays,
  RETRY_TRACK,
} from "./error-card.model";

const uiClass = webLook<ErrorCardLook>("error-card");

/**
 * The error card: in plain words what happened and what to do, with one quiet
 * button to try again; never a status code or a server's message. A part of a
 * page that failed to load draws this where it would have been, so it never
 * reads as empty or zero.
 */
export function ErrorCard(props: ErrorCardProps) {
  useErrorCardRecord(props.error);
  const { title, line, retry, onRetry } = errorSays(props);
  return (
    <StateCard
      problem
      title={title}
      line={line}
      action={
        onRetry ? (
          <Button
            label={retry}
            track={RETRY_TRACK}
            size="small"
            pending={props.retrying}
            onClick={onRetry}
          />
        ) : null
      }
    />
  );
}

/**
 * The card alone, with nothing recorded: `ErrorCard` draws it, and so does
 * the page's frame, which the server sends with its cards hidden
 * (`frapp/shell/start-notes.tsx`).
 */
export function StateCard({
  problem = false,
  title,
  line,
  action,
}: {
  /** Something went wrong: the symbol, and said at once by a screen reader. */
  problem?: boolean;
  title: string;
  line?: string | null;
  action?: ReactNode;
}) {
  return (
    <div
      role={problem ? "alert" : "status"}
      className={uiClass("frame", {}, "fr:shrink")}
    >
      {problem ? <Symbol name="problem" className="fr:text-bad" /> : null}
      <div className={uiClass("words")}>
        <p className={uiClass("title")}>{title}</p>
        {line ? <p className={uiClass("line")}>{line}</p> : null}
      </div>
      {action}
    </div>
  );
}
