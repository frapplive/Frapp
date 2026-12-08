"use client";

import { Image as ImageIcon, ImagePlus, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { FOCUS_CLASS } from "../../ui/focus";
import { PageTitle } from "./page-title";
import { Pane, PaneBody } from "../../ui/pane";
import { NewButton, PaneHeader } from "../../ui/pane-header";

/**
 * Photos (proposed, #7423): under More on web, as the inventory proposes.
 * Albums are a grid of covers, newest first, because a photo is the one
 * thing in Frapp a member finds by looking rather than by reading (Google
 * Photos' Albums, GroupMe's Gallery). An album opens as its own page:
 * every photo in a grid, Add photos as its one main action, rename and
 * delete behind "...".
 *
 * The grey tiles are stand-ins for photos; no real picture is drawn.
 */
export const ALBUMS = [
  { name: "Formal 2026", meta: "84 photos" },
  { name: "Philanthropy 5K", meta: "37 photos" },
  { name: "Bid Day Fall 2026", meta: "122 photos" },
  { name: "Brotherhood retreat at Lake Arrowhead", meta: "51 photos" },
  { name: "Homecoming", meta: "19 photos" },
  { name: "Composite 2026", meta: "64 photos" },
] as const;

function PhotoTile({ label, className }: { label: string; className?: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        "fr:flex fr:aspect-square fr:items-center fr:justify-center fr:rounded-group fr:bg-fill-active fr:text-text-faint",
        className,
      )}
    >
      <ImageIcon aria-hidden="true" className="fr:size-icon" />
    </div>
  );
}

/** Photos: the chapter's albums. */
export function PhotosSheet() {
  const [query, setQuery] = useState("");
  const shown = ALBUMS.filter((album) =>
    album.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <Pane>
      <PaneHeader
        title="Photos"
        search={{ value: query, onChange: setQuery, placeholder: `Search ${ALBUMS.length} albums` }}
        action={<NewButton thing="album" />}
        onClose={() => {}}
      />
      <PaneBody>
        <div className="fr:grid fr:grid-cols-4 fr:gap-4">
          {shown.map((album) => (
            <button
              key={album.name}
              type="button"
              className={cn(
                "fr:flex fr:min-w-0 fr:cursor-pointer fr:flex-col fr:gap-2 fr:rounded-group fr:border-0 fr:bg-transparent fr:p-0 fr:text-left",
                FOCUS_CLASS,
              )}
            >
              <PhotoTile label={`${album.name}, cover photo`} />
              <span className="fr:min-w-0">
                <span className="fr:block fr:truncate fr:text-body fr:font-semibold fr:text-text">
                  {album.name}
                </span>
                <span className="fr:block fr:truncate fr:text-meta fr:text-text-muted">
                  {album.meta}
                </span>
              </span>
            </button>
          ))}
        </div>
      </PaneBody>
    </Pane>
  );
}

/**
 * One album: its photos in the order they were added. Add photos opens
 * Upload and From a channel together; Rename, Change cover and Delete
 * album are for its maker and whoever manages albums.
 */
export function AlbumSheet() {
  return (
    <Pane>
      <PaneHeader
        title="Formal 2026"
        back={{ to: "Photos", onBack: () => {} }}
        action={<Button variant="main">Add photos</Button>}
        more={[
          { label: "Rename album", icon: <Pencil aria-hidden="true" />, onSelect: () => {} },
          { label: "Change cover", icon: <ImagePlus aria-hidden="true" />, onSelect: () => {} },
          "separator",
          { label: "Delete album", icon: <Trash2 aria-hidden="true" />, onSelect: () => {}, danger: true },
        ]}
        onClose={() => {}}
      />
      <PaneBody>
        <PageTitle title="Formal 2026" meta="84 photos" />
        <div className="fr:grid fr:grid-cols-6 fr:gap-1.5">
          {Array.from({ length: 24 }, (_, index) => (
            <PhotoTile key={index} label={`Photo ${index + 1}`} />
          ))}
        </div>
      </PaneBody>
    </Pane>
  );
}
