import { useId, useState, type ReactNode } from "react";

import { Chip } from "./chip.js";

export interface FilterGroup {
  title: string;
  /** Each choice is an address: it adds itself, or takes itself off when it is in force (`on`), so Back undoes it. */
  choices: readonly { label: string; href: string; on: boolean }[];
  /** Its choices are names a person types, such as a command: drawn in the code face. */
  mono?: boolean;
}

/** A page's filter panel, opened from its top row's Filter button: what the page adds first (a search box), then each group's chips. An empty group is not drawn. */
export function FilterPanel({ id, label, groups, children }: { id: string; label: string; groups: readonly FilterGroup[]; children?: ReactNode }) {
  return (
    <div className="ivf" id={id} role="group" aria-label={label}>
      {children}
      {groups
        .filter((group) => group.choices.length)
        .map((group) => (
          <div className="fg" key={group.title}>
            <div className="lb">{group.title}</div>
            <div className="chips">
              {group.choices.map((choice) => (
                <Chip key={choice.href} to={choice.href} on={choice.on}>
                  {group.mono ? <span className="mono">{choice.label}</span> : choice.label}
                </Chip>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

/** Whether the filter panel is open, and the id its button names: shared by the top row's button and the panel under it. */
export function useFilterPanel() {
  const [open, setOpen] = useState(false);
  const id = useId();
  return { open, toggle: () => setOpen((was) => !was), id };
}
