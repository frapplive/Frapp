import type { ReactNode } from "react";
import { useLocation } from "react-router";

import { Link } from "../link.js";

interface PageHeaderProps {
  title: string;
  /** A page's views. Each is an address, so Back steps through the tabs a person opened. */
  tabs?: readonly { label: string; to: string }[];
  /** What the page adds at the end of its top row. */
  children?: ReactNode;
}

/** A page's top row: its name, its tabs, then whatever the page adds. */
export function PageHeader({ title, tabs = [], children }: PageHeaderProps) {
  const { pathname, search } = useLocation();
  return (
    <header className="hd">
      <h1>{title}</h1>
      {tabs.length > 0 ? (
        <nav className="seg" aria-label={`${title} views`}>
          {tabs.map((tab) => (
            <Link key={tab.to} to={tab.to} current={tab.to === pathname + search}>
              {tab.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <span className="fx" />
      {children}
    </header>
  );
}
