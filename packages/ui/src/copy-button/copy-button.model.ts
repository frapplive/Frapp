import { COPY_STATE_WORDS, type CopyShown } from "@repo/hooks/use-copy-state";
import type { ButtonProps, ButtonSize } from "../button/button.model";
import type {
  IconButtonProps,
  IconButtonSize,
} from "../icon-button/icon-button.model";

export type CopyButtonProps = Pick<IconButtonProps, "symbol" | "surface"> & {
  size?: IconButtonSize;
  value: string;
  /** "Copy email". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  /** The toast's line when the clipboard refuses. */
  failed: string;
};

export type CopyWordsButtonProps = Pick<ButtonProps, "pending" | "unmet"> & {
  /** `small` in a row; the size of the button it stands beside elsewhere. */
  size?: ButtonSize;
  /** "Copy the link". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  /** From the screen's `useCopying`: a link may be copied by the press that made it. */
  shown: CopyShown | null;
  onCopy: () => void;
};

/** What the button in words says, by how its press went. */
export const copyWordsPicks = ({
  label,
  shown,
  track = label,
  pending,
  unmet,
}: Omit<CopyWordsButtonProps, "onCopy" | "size">) =>
  ({
    variant: shown === "failed" ? "quietDanger" : "quiet",
    symbol: shown === "copied" ? "check" : undefined,
    label: shown ? COPY_STATE_WORDS[shown] : label,
    track,
    pending,
    unmet,
  }) as const;
