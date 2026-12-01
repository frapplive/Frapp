"use client";

import { Pane } from "../ui/pane";

/**
 * The component gallery. A stub: the page and its route exist so the route's
 * specs can name it; #6445 fills it with every component in every state.
 */
export function Gallery() {
  return (
    <Pane>
      <header className="fr:flex fr:h-pane-header fr:items-center fr:px-pane-pad">
        <h1 className="fr:text-display">Gallery</h1>
      </header>
    </Pane>
  );
}
