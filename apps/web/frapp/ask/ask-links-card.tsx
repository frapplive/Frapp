"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useRef, useState, type ReactNode } from "react";
import { useLinkPreviewImage } from "@repo/hooks";
import {
  askLinkLines,
  askLinkRows,
  useAskLinkActions,
  useAskLinkTask,
  type AskLinkAction,
  type AskLinkRow,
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
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { copyText } from "../ui/copy";
import { useElementWidth } from "../ui/element-width";
import { FOCUS_CLASS } from "../ui/focus";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Popover } from "../ui/popover";
import { pressAttributes } from "../ui/press-name";
import { Group, Row } from "../ui/row";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { AskLinkSymbol } from "./ask-link";
import { LinkFilingPanel } from "./link-filing-panel";
import { SourceOpened } from "./ask-sources";
import { askSourceHref } from "./source-href";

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
  const item = useAskLinkActions(row, task, toast);
  const [filing, setFiling] = useState(false);
  const [sending, setSending] = useState(false);
  // Add to Documents in the dots' menu: its picker opens once the menu has
  // closed, so the focus isn't sent back to the dots over it.
  const filingNext = useRef(false);
  const dots = useRef<HTMLSpanElement>(null);

  const own = ownPath(row.link.url);
  const entryOf = (action: AskLinkAction): MenuEntry => {
    switch (action) {
      case "add":
        return {
          label: ASK_LINK_WORDS.addToDocuments,
          icon: <S.newFolder />,
          onSelect: () => {
            filingNext.current = true;
          },
        };
      case "in-documents":
        return {
          label: ASK_LINK_WORDS.inDocuments,
          icon: <S.check />,
          onSelect: () => router.push(documentWebHref(item.document!.id)),
        };
      case "attach":
        return {
          label: ASK_LINK_WORDS.attachTo(item.task!.title),
          track: ASK_LINK_WORDS.attachToTask,
          icon: <S.done />,
          disabled: item.attaching,
          onSelect: item.attach,
        };
      case "on-task":
        return {
          label: ASK_LINK_WORDS.onYourTask,
          icon: <S.check />,
          onSelect: () => router.push(taskPagePath(item.task!.id)),
        };
      case "send":
        return {
          label: ASK_LINK_WORDS.sendInChat,
          icon: <S.message />,
          onSelect: () => setSending(true),
        };
      case "message":
        return {
          label: ASK_LINK_WORDS.goToMessage,
          icon: <S.chat />,
          onSelect: () => {
            opened?.();
            router.push(askSourceHref(row.source!)!);
          },
        };
      case "copy":
        return {
          label: ASK_LINK_WORDS.copyLink,
          icon: <S.link />,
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
      onCloseAutoFocus={(event) => {
        if (!filingNext.current) return;
        filingNext.current = false;
        event.preventDefault();
        setFiling(true);
      }}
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
          alone ? <LinkPicture row={row} /> : <AskLinkSymbol mark={row.mark} />
        }
        title={row.name}
        {...askLinkLines(row, alone)}
        trailing={
          barred ? (
            <S.opens
              aria-hidden="true"
              className="fr:size-icon-small fr:text-text-muted"
            />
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
                          <Button size="small">
                            <S.newFolder
                              aria-hidden="true"
                              className="fr:size-icon-small"
                            />
                            {ASK_LINK_WORDS.addToDocuments}
                          </Button>
                        }
                      >
                        {panel}
                      </Popover>
                    );
                  case "in-documents":
                    return (
                      <DoneLink
                        key={action}
                        href={documentWebHref(item.document!.id)}
                      >
                        {ASK_LINK_WORDS.inDocuments}
                      </DoneLink>
                    );
                  case "attach":
                    return (
                      <Button
                        key={action}
                        size="small"
                        pending={item.attaching}
                        onClick={item.attach}
                      >
                        <S.done
                          aria-hidden="true"
                          className="fr:size-icon-small"
                        />
                        {ASK_LINK_WORDS.attachToTask}
                      </Button>
                    );
                  case "on-task":
                    return (
                      <DoneLink key={action} href={taskPagePath(item.task!.id)}>
                        {ASK_LINK_WORDS.onYourTask}
                      </DoneLink>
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

/** What was done with the link, and the way to where it went. */
function DoneLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      {...pressAttributes(children)}
      href={href}
      className={cn(
        // Its press has room round the words, which stand at the card's inset.
        "fr:-ml-2 fr:inline-flex fr:h-control-small fr:items-center fr:gap-1.5 fr:rounded-button fr:px-2 fr:text-label fr:font-semibold fr:text-text fr:no-underline fr:transition-colors fr:hover:bg-fill-hover",
        FOCUS_CLASS,
      )}
    >
      <S.check aria-hidden="true" className="fr:size-icon-small fr:text-ok" />
      {children}
    </Link>
  );
}

/**
 * The link's preview picture, from the message it was posted in and never
 * from the site (`useLinkPreviewImage`), or its mark on a tile.
 */
function LinkPicture({ row }: { row: AskLinkRow }): ReactNode {
  const { message, link, mark } = row;
  const shown = link.has_image && message !== null;
  const image = useLinkPreviewImage(
    message?.channelId ?? "",
    message?.messageId ?? "",
    link.url,
    shown,
  );
  // Held while its address is on the way, so the words never shift.
  if (shown && (image.isPending || image.data)) {
    return (
      <span className="fr:block fr:h-16 fr:w-12 fr:overflow-hidden fr:rounded-chip fr:bg-fill-active">
        {image.data ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed URL into Chat's private storage; next/image would proxy it through the web host.
          <img
            src={image.data}
            alt=""
            decoding="async"
            className="fr:block fr:size-full fr:object-cover fr:object-top"
          />
        ) : null}
      </span>
    );
  }
  return (
    <span className="fr:grid fr:size-10 fr:place-items-center fr:rounded-tile fr:bg-fill-active fr:text-text">
      <AskLinkSymbol mark={mark} />
    </span>
  );
}
