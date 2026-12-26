import type { TicketColour } from "@repo/theme/paper";
import type { ReactNode } from "react";

export type FileTileProps = {
  /** What kind of file it is, in the letters people know it by, or a symbol. */
  says: string | { mark: ReactNode };
  color: TicketColour;
};
