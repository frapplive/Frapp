import type { ReactNode } from "react";
import type { ScanCodeProps } from "../scan-code/scan-code.model";

export type CodeStageProps = {
  /** Whose form it is: the chapter's name, or the council's. */
  name: string;
  /** What scanning it does: "Scan to sign up for rush". */
  line: string;
  code: Omit<ScanCodeProps, "size">;
  /** Its link as a person reads it out: "app.frapp.live/f/94vqd4wd9a". */
  link: string;
  /** What puts it away. */
  close?: ReactNode;
};
