"use client";

import { IconButton } from "../icon-button/icon-button.web";
import { Menu } from "../menu/menu.web";
import { type AddButtonProps, onlyAdd } from "./add-button.model";

export type { AddButtonProps };

/** The plus beside a heading, which adds to what the heading names. */
export function AddButton({ label, adds, surface = "filled" }: AddButtonProps) {
  if (adds.length === 0) return null;
  const only = onlyAdd(adds);
  const button = (
    <IconButton
      symbol="plus"
      size="small"
      surface={surface}
      label={label}
      word={only?.label}
      track={only?.track ?? label}
      onClick={only?.onSelect}
    />
  );
  return only ? (
    button
  ) : (
    <Menu align="start" label={label} entries={adds} trigger={button} />
  );
}
