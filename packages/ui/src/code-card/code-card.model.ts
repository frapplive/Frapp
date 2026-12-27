import type { ReactNode } from "react";
import type { Around } from "../look/slot";
import type { ScanCodeProps } from "../scan-code/scan-code.model";

export type CodeCardProps = {
  /** What scanning it does: "Scan to sign up for rush". */
  title: string;
  code: ScanCodeProps;
  /** What a press on the code does. */
  aroundCode?: Around;
  /** Its link as a person reads it out: "app.frapp.live/f/94vqd4wd9a". */
  link: string;
  /** Which code it is, over the title, where there are several. */
  above?: ReactNode;
  /** What copies the link, after it. */
  copy?: ReactNode;
  /** What else can be done with it, in one line that shares the width. */
  actions?: ReactNode;
};
