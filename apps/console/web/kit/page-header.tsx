import type { ReactNode } from "react";
import { useLocation } from "react-router";

import { Link } from "../link.js";
import { Count } from "./count.js";

interface PageHeaderProps {
  title: string;
  /** A page's views. Each is an address, so Back steps through the tabs a person opened. A tab with a count shows it as a badge, and none at zero.
   * A tab's own `current` marks it when the address carries more than the tab's own (a list opened on it, "Show all"). */
  tabs?: readonly { label: string; to: string; count?: number; current?: boolean }[];
  /** The `to` of the tab being shown, when the page reads its tab from the address itself (an unknown `?tab=` is its default). Left out, the tab whose `to` is the address. */
  current?: string;
  /** What the page adds at the end of its top row. */
  children?: ReactNode;
}

/** A page's top row: its name, its tabs, then whatever the page adds. */
export function PageHeader({ title, tabs = [], current, children }: PageHeaderProps) {
  const { pathname, search } = useLocation();
  return (
    <header className="hd">
      <h1>{title}</h1>
      {tabs.length > 0 ? (
        <nav className="seg" aria-label={`${title} views`}>
          {tabs.map((tab) => (
            <Link key={tab.to} to={tab.to} current={tab.current ?? tab.to === (current ?? pathname + search)}>
              {tab.label}
              <Count value={tab.count} />
            </Link>
          ))}
        </nav>
      ) : null}
      <span className="fx" />
      {children}
    </header>
  );
}
