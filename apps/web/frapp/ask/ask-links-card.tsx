"use client";

import { useContext, useRef, useState } from "react";
import {
  askLinkLines,
  askLinkRows,
  useAskLinkActions,
  useAskLinkTask,
  type AskLinkAction,
  type AskLinkRow,
  useAskLinkPicture,
} from "@repo/hooks/use-ask-links";
import {
  ASK_LINK_WORDS,
  documentWebHref,
  moreLabel,
  type AskAnswer,
  type AskLink,
} from "@repo/validation";
import { ownPath } from "../chat/own-link";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { taskPagePath } from "../tasks/task-paths";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { DoneLink } from "@repo/ui/web/done-link";
import { LinkPicture } from "@repo/ui/web/link-picture";
import { Popover } from "@repo/ui/web/popover";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { Symbol } from "@repo/ui/web/symbol";
import { toast } from "@repo/ui/web/toast";
import { AskLinkSymbol } from "./ask-link";
import { LinkFilingPanel } from "./link-filing-panel";
import { SourceOpened } from "./ask-sources";
import { askSourceHref } from "./source-href";
import { copyText } from "@repo/ui/web/copy";
import { useOpen, useRouter } from "@repo/ui/web/page-move";

/** Two buttons and the dots on one line; narrower, the second is in the dots. */
const TWO_BUTTONS_WIDTH = 392;

/**
 * The links in an answer, under its words (#8555, Paul 2026-12-21:
 * `spec/behavior/ai.md` § Links in an answer): what each is, the site it
 * goes to, who posted it and where, and what can be done with it. One link
 * has its picture and its two likely actions as buttons; several take a
 * short row each, with every action behind the row's dots. Nothing happens
 * without a press.
 */

export function AskLinksCard({
  answer,
  links,
}: {
  answer: AskAnswer;
  /** `answer.links`, under the names they read by (`useAskLinks`). */
  links: readonly AskLink[];
}) {
  const task = useAskLinkTask(answer);
  const rows = askLinkRows(links, answer.sources);
  const { ref, width } = useElementWidth<HTMLDivElement>();
  return (
    <Group ref={ref} aria-label={ASK_LINK_WORDS.links}>
      {rows.map((row) => (
        <LinkItem
          key={row.link.url}
          row={row}
          task={task}
          alone={rows.length === 1}
          narrow={width !== null && width < TWO_BUTTONS_WIDTH}
        />
      ))}
    </Group>
  );
}

/** What a card with one link says in buttons; its dots hold the rest. */
const BUTTONS = ["add", "in-documents", "attach", "on-task"] as const;

function LinkItem({
  row,
  task,
  alone,
  narrow,
}: {
  row: AskLinkRow;
  task: ReturnType<typeof useAskLinkTask>;
  alone: boolean;
  /** The side panel, as on the phone: one button, the rest in the dots. */
  narrow: boolean;
}) {
  const router = useRouter();
  const opened = useContext(SourceOpened);
  const open = useOpen();
  const item = useAskLinkActions(row, task, toast);
  const [filing, setFiling] = useState(false);
  const [sending, setSending] = useState(false);
  const dots = useRef<HTMLSpanElement>(null);

  const own = ownPath(row.link.url);
  const entryOf = (action: AskLinkAction): MenuEntry => {
    switch (action) {
      case "add":
        return {
          label: ASK_LINK_WORDS.addToDocuments,
          icon: "newFolder",
          // Its folder picker takes the focus.
          movesFocus: true,
          onSelect: () => setFiling(true),
        };
      case "in-documents":
        return {
          label: ASK_LINK_WORDS.inDocuments,
          icon: "check",
          onSelect: () => router.push(documentWebHref(item.document!.id)),
        };
      case "attach":
        return {
          label: ASK_LINK_WORDS.attachTo(item.task!.title),
          track: ASK_LINK_WORDS.attachToTask,
          icon: "task",
          disabled: item.attaching,
          onSelect: item.attach,
        };
      case "on-task":
        return {
          label: ASK_LINK_WORDS.onYourTask,
          icon: "check",
          onSelect: () => router.push(taskPagePath(item.task!.id)),
        };
      case "send":
        return {
          label: ASK_LINK_WORDS.sendInChat,
          icon: "message",
          onSelect: () => setSending(true),
        };
      case "message":
        return {
          label: ASK_LINK_WORDS.goToMessage,
          icon: "chat",
          onSelect: () => {
            opened?.();
            open(askSourceHref(row.source!)!, "middle");
          },
        };
      case "copy":
        return {
          label: ASK_LINK_WORDS.copyLink,
          icon: "link",
          onSelect: () =>
            copyText(row.link.url, ASK_LINK_WORDS.linkCopied, "Answer link"),
        };
    }
  };

  const buttons = alone
    ? BUTTONS.filter((action) => item.actions.includes(action)).slice(
        0,
        narrow ? 1 : undefined,
      )
    : [];
  // The buttons' row stands from the start for someone who will most likely
  // have one, so the dots and what is under them never move as it comes.
  const barred =
    buttons.length > 0 ||
    (alone && (item.awaited.documents || item.awaited.task));
  const menu = item.actions.filter(
    (action) => !buttons.some((button) => button === action),
  );
  const more = (
    <MoreMenu
      label={moreLabel(row.name)}
      size="small"
      entries={menu.map(entryOf)}
    />
  );
  const panel = (
    <LinkFilingPanel
      link={row.link.url}
      filing={item.filing}
      askAgain={item.askAgain}
      onAdded={(document, line) => {
        setFiling(false);
        item.added(document, line);
      }}
      onFailed={(reason) => {
        setFiling(false);
        item.failed(reason);
      }}
    />
  );
  const filingPopover = {
    open: filing,
    onOpenChange: (open: boolean) => {
      if (open) item.clearFailure();
      setFiling(open);
    },
    padded: false,
    // The panel's folders give way in a short window, so Add stays in view.
    className: "fr:flex fr:flex-col",
    label: ASK_LINK_WORDS.addToDocuments,
  };

  const failure = item.failure ? (
    <p
      role="alert"
      className={cn(
        "fr:m-0 fr:text-meta fr:text-bad",
        !alone && "fr:px-control-inset fr:pb-2.5",
      )}
    >
      {item.failure}
    </p>
  ) : null;

  return (
    <>
      <Row
        track="ask-link: card"
        href={own ?? row.link.url}
        newTab={!own}
        lead={
          alone ? <PictureOf row={row} /> : <AskLinkSymbol mark={row.mark} />
        }
        title={row.name}
        {...askLinkLines(row, alone)}
        trailing={
          barred ? (
            <Symbol name="opens" size="small" className="fr:text-text-muted" />
          ) : alone ? (
            more
          ) : (
            <Popover
              {...filingPopover}
              align="end"
              anchor={
                <span ref={dots} className="fr:flex">
                  {more}
                </span>
              }
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                dots.current?.querySelector("button")?.focus();
              }}
            >
              {panel}
            </Popover>
          )
        }
      />
      {barred ? (
        <div
          role="listitem"
          className="fr:flex fr:flex-col fr:gap-2 fr:border-t fr:border-line fr:px-control-inset fr:py-2.5"
        >
          <div className="fr:flex fr:min-h-control-small fr:items-center fr:gap-2">
            <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-wrap fr:items-center fr:gap-2">
              {buttons.map((action) => {
                switch (action) {
                  case "add":
                    return (
                      <Popover
                        key={action}
                        {...filingPopover}
                        trigger={
                          <Button
                            label={ASK_LINK_WORDS.addToDocuments}
                            symbol="newFolder"
                            size="small"
                          />
                        }
                      >
                        {panel}
                      </Popover>
                    );
                  case "in-documents":
                    return (
                      <DoneLink
                        key={action}
                        label={ASK_LINK_WORDS.inDocuments}
                        href={documentWebHref(item.document!.id)}
                      />
                    );
                  case "attach":
                    return (
                      <Button
                        label={ASK_LINK_WORDS.attachToTask}
                        symbol="task"
                        key={action}
                        size="small"
                        pending={item.attaching}
                        onClick={item.attach}
                      />
                    );
                  case "on-task":
                    return (
                      <DoneLink
                        key={action}
                        label={ASK_LINK_WORDS.onYourTask}
                        href={taskPagePath(item.task!.id)}
                      />
                    );
                }
              })}
            </div>
            {more}
          </div>
          {failure}
        </div>
      ) : (
        failure
      )}
      {sending ? (
        <SendInChatPicker
          words={row.link.url}
          onClose={() => setSending(false)}
        />
      ) : null}
    </>
  );
}

/** The link's preview picture, or its mark. */
const PictureOf = ({ row }: { row: AskLinkRow }) => (
  <LinkPicture
    src={useAskLinkPicture(row)}
    mark={<AskLinkSymbol mark={row.mark} />}
  />
);
