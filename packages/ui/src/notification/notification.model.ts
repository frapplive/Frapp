import type { FaceProps } from "../face/face.model";
import type { SymbolName } from "../symbol/symbol.model";

/** What `useNotificationList` in `@repo/hooks` says of one notification. */
type Notice = {
  title: string;
  /** The title in runs, where it begins or ends with who it is from. */
  around: { before: string; name: string; after: string } | null;
  body: string | null;
  time: string | null;
  unread: boolean;
  /** Whose face it wears; `null` for a notice no person is behind. */
  person: (Pick<FaceProps, "src" | "tint"> & { name: string | null }) | null;
  /** What that face wears on its corner. */
  badge: { mark: string } | { symbol: SymbolName } | null;
  /** The notice's own; `null` for one from Frapp, which wears its mark. */
  symbol: SymbolName | null;
  /** All of it in words, its kind among them. */
  label: string;
};

export type NotificationProps<Photo = string> = {
  item: Notice;
  /** The picture of Frapp's mark. */
  crest: Photo;
  /** Opens what it is about, or reads it; none where it does neither. */
  onPress?: () => void;
};

export const NOTIFICATION_TRACK = "Notification";

export const notificationPicks = ({ body }: Notice) =>
  ({ says: body ? undefined : "title" }) as const;
