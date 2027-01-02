"use client";

import { type Ref, useEffect, useRef } from "react";
import {
  type RequestRow as RequestRowModel,
  useRequestsPage,
  useRequestsRow,
} from "@repo/hooks/message-requests";
import { BETWEEN_WORDS as WORDS, MESSAGES_PAGE_WORDS } from "@repo/validation";
import { ConversationRow } from "@repo/ui/web/conversation-row";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { Pane, PaneBody } from "../ui/pane";
import { useEscapeOut, usePaneFrame } from "../ui/pane-frame";
import { PaneBack, PaneHeader } from "../ui/pane-header";
import { MessagesListSkeleton } from "./messages-frame";

/** A list of conversations or of requests, in a pane's body. */
export const LIST_CLASS = "fr:m-0 fr:flex fr:list-none fr:flex-col fr:p-0";

/**
 * The way to the requests that wait, over Messages' conversations: the newest
 * two faces and how many there are.
 */
export function RequestsRow({
  row: { title, count, spoken, faces },
  onOpen,
}: {
  row: NonNullable<ReturnType<typeof useRequestsRow>>;
  onOpen: () => void;
}) {
  return (
    <div className="fr:shrink-0">
      <Group>
        <Row
          lead={
            <span aria-hidden="true">
              <FaceStack ringed>
                {faces.map(({ id, name, face }) => (
                  <Face key={id} name={name} {...face} size="small" />
                ))}
              </FaceStack>
            </span>
          }
          title={title}
          value={count}
          label={spoken}
          track="Requests"
          onOpen={onOpen}
        />
      </Group>
    </div>
  );
}

/** One request, among the requests or, sent, among Messages' conversations. */
export function RequestRow({
  row: { title, face, line, unread },
  sent = false,
  current,
  onOpen,
}: {
  row: RequestRowModel;
  /** The member sent it, which is all it ever says of it. */
  sent?: boolean;
  /** It is the one open beside the list. */
  current: boolean;
  onOpen: () => void;
}) {
  return (
    <li>
      <ConversationRow
        title={title}
        face={face}
        line={line}
        status={sent ? "sent" : null}
        unread={unread}
        current={current}
        track="Request row"
        onClick={onOpen}
      />
    </li>
  );
}

/**
 * The requests that wait for the member, in Messages' place beside the one
 * open, or alone in a narrow window. It opens none by itself, since opening
 * one is what marks it looked at.
 */
export function RequestsPane({
  ref,
  width,
  openId,
  onOpen,
  onBack,
}: {
  ref?: Ref<HTMLElement>;
  width: "list" | "fill";
  /** The one open beside it, which says itself that it couldn't be read. */
  openId: string | null;
  onOpen: (id: string) => void;
  /** To Messages. */
  onBack: () => void;
}) {
  const { loading, failed, empty, rows } = useRequestsPage();
  // Beside the one open this is a list of the page's own, and its header knows
  // nothing of the keys pressed elsewhere on the page.
  useEscapeOut(usePaneFrame()?.top ? onBack : null);
  return (
    <Pane
      ref={ref}
      width={width}
      tabIndex={-1}
      aria-label={WORDS.requests}
      className="fr:outline-none"
    >
      <PaneHeader
        title={WORDS.requests}
        lead={<PaneBack to={MESSAGES_PAGE_WORDS.title} onBack={onBack} />}
      />
      <PaneBody keep="requests">
        {loading ? (
          <MessagesListSkeleton label={WORDS.requestsLoading} />
        ) : failed ? (
          openId === null ? (
            <ErrorCard
              title={failed.title}
              error={failed.error}
              onRetry={failed.retry}
              retrying={failed.retrying}
            />
          ) : null
        ) : empty ? (
          <EmptyLine line={empty} />
        ) : (
          <ul className={LIST_CLASS}>
            {rows.map((row) => (
              <RequestRow
                key={row.id}
                row={row}
                current={row.id === openId}
                onOpen={() => onOpen(row.id)}
              />
            ))}
          </ul>
        )}
      </PaneBody>
    </Pane>
  );
}

/** Beside the requests while none of them is open. */
export function PickRequest() {
  const { rows } = useRequestsPage();
  return (
    <Pane>
      <PaneBody className="fr:items-center fr:justify-center">
        {rows.length > 0 ? <EmptyLine line={WORDS.pickRequest} /> : null}
      </PaneBody>
    </Pane>
  );
}

/**
 * Keeps someone's place on the keyboard as the requests open, close or lose the
 * one that was just answered, since what they pressed goes with it: they carry
 * on from the next request, or from the list that is there instead. Anything
 * that has taken the focus keeps it.
 */
export function useListFocus({
  listed,
  openId,
  openAt,
}: {
  /** Which list stands there. */
  listed: "messages" | "requests";
  openId: string | null;
  /** Where the open one stands among the requests, -1 for nowhere. */
  openAt: number;
}) {
  const list = useRef<HTMLElement>(null);
  /** The list last drawn, `null` while a narrow window shows what it opened. */
  const was = useRef<{ listed: string; pane: HTMLElement | null } | null>(null);
  const at = useRef(0);
  const answered = useRef(false);
  useEffect(() => {
    if (openAt >= 0) at.current = openAt;
  }, [openAt]);
  useEffect(() => {
    const before = was.current;
    const pane = list.current;
    was.current = { listed, pane };
    if (!before) return;
    // What they pressed was beside the list, or in its place.
    const cameBack = answered.current || !before.pane;
    answered.current = false;
    const has = document.activeElement;
    if (!pane || (has && has !== document.body)) return;
    if (!cameBack && before.listed === listed) return;
    const rows = pane.querySelectorAll<HTMLElement>("li > button");
    const row =
      cameBack && listed === "requests"
        ? rows[Math.min(at.current, rows.length - 1)]
        : null;
    (row ?? pane).focus({ preventScroll: true });
  }, [listed, openId]);
  return {
    list,
    /** The open one is answered, and its address is about to change. */
    onAnswered: () => {
      answered.current = true;
    },
  };
}
