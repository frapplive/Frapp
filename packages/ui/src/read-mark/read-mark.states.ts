import type { ReadMarkProps } from "./read-mark.model";

export const readMarkStates: Record<string, ReadMarkProps> = {
  sent: { status: "sent" },
  read: { status: "read" },
};
