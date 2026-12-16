export const NOTIFICATION_PROVIDER = 'NOTIFICATION_PROVIDER';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, any>;
  priority?: 'URGENT' | 'NORMAL' | 'SILENT';
  /**
   * Notification category (`chat`, `events`, `announcements`, …). Carried for
   * delivery telemetry only — the push transport does not send it to the
   * device; the client groups on `data.target` instead. Lets `push_delivery`
   * records be sliced by category (`spec/behavior/observability.md`).
   */
  category?: string;
  /**
   * What the phone stacks this push with. iOS groups every push sharing a
   * `threadId` into one stack in Notification Center (`aps.thread-id`); Android
   * ignores it. Chat pushes set it per channel, so a DM stacks per person and a
   * channel per channel (`spec/behavior/notifications.md` § Grouping and
   * clearing). Absent, iOS stacks the push with the app's others.
   */
  threadId?: string;
  /**
   * The action buttons the phone shows on this push: an Expo `categoryId`
   * the app registered at startup (`@repo/validation`
   * `push-action-categories.ts`), such as the excuse push's Approve and
   * Decline (#4686). A build that never registered it shows the push without
   * buttons.
   */
  categoryId?: string;
  /**
   * The person a chat push comes from, so the phone draws it as a message
   * from them with their photo, the way iMessage and WhatsApp do (#6024).
   * Set only on chat pushes with a named sender. iOS draws it through the
   * app's Notification Service Extension
   * (`apps/mobile/targets/notification-service`), which reads this from
   * `data.communication`; a build without the extension shows the push as
   * before. Android draws it through the app's own notification receiver
   * (`apps/mobile/modules/chat-push`, #6035), which needs the push as a
   * data-only message, so only a token whose build said it draws chat pushes
   * ({@link PushTarget.drawsChatPushes}) gets one; every other Android token
   * gets the push as before.
   */
  communication?: PushCommunication;
}

/** Who a chat push is from, and the conversation it belongs to. */
export interface PushCommunication {
  senderId: string;
  senderName: string;
  /**
   * A signed, short-lived URL to the sender's profile photo, or absent when
   * they have none (the phone then draws their initials).
   */
  senderImageUrl?: string;
  /**
   * The conversation's name when it has more than two people (`#general`, a
   * named group DM). Absent for a DM, which the phone draws as one-to-one.
   */
  groupName?: string;
}

/** One device to push to: its Expo token, and what its build can draw. */
export interface PushTarget {
  token: string;
  /**
   * The build draws chat pushes itself (`push_tokens.draws_chat_pushes`), so
   * a push with `communication` goes to it as a data-only message.
   */
  drawsChatPushes: boolean;
}

export interface SendToUserResult {
  /**
   * Tokens Expo reported as permanently undeliverable (`DeviceNotRegistered`)
   * — safe to prune from `push_tokens`. Never populated for a transient or
   * app-level failure (rate limits, oversized payload, bad credentials): those
   * say nothing about whether the specific token is still valid.
   */
  invalidTokens: string[];
  /**
   * Every push Expo accepted (an `ok` ticket), to be checked against its
   * receipt later (#1517): acceptance only means Expo took it, not that Apple
   * or Google delivered it.
   */
  accepted: AcceptedPush[];
}

/** A push Expo accepted: its ticket id, the token, and its category. */
export interface AcceptedPush {
  ticketId: string;
  token: string;
  category: string;
}

/** A ticket whose receipt is to be read, with its push's category. */
export interface PendingReceipt {
  ticketId: string;
  category: string;
}

/** What reading a batch of receipts found. */
export interface PushReceiptCheck {
  /** Tickets whose receipt was read, ok or not: done with. */
  read: string[];
  /**
   * Tickets whose receipt said the device is gone (`DeviceNotRegistered`),
   * whose token may be pruned. The same single-code rule as
   * {@link SendToUserResult.invalidTokens}.
   */
  dead: string[];
}

/** One recipient's devices and payload within a multi-recipient push batch. */
export interface PushBatchEntry {
  targets: PushTarget[];
  payload: PushPayload;
}

export interface INotificationProvider {
  sendToUser(
    targets: PushTarget[],
    payload: PushPayload,
  ): Promise<SendToUserResult>;
  sendBatch(entries: readonly PushBatchEntry[]): Promise<SendToUserResult>;
  /**
   * Read the receipts of pushes sent earlier. A ticket whose receipt isn't
   * ready yet is left out of `read`, so it is asked for again next time.
   */
  checkReceipts(tickets: readonly PendingReceipt[]): Promise<PushReceiptCheck>;
}
