"use client";

import { useMemberDisplayNames } from "@repo/hooks";
import { MEMBER_STATUS_TONE } from "@repo/hooks/member-status";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import type { ProfileFigure } from "@repo/hooks/profile-records";
import { ownStatusEntries, useOwnStatus } from "../shell/own-status";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { Menu, type MenuEntry } from "../ui/menu";
import { usePaneBleed } from "../ui/pane";
import { SkeletonWords } from "../ui/states";
import { S } from "../ui/symbol";
import { FigureBars } from "./profile-bars";

const TONE_CLASSES = {
  ok: "fr:bg-ok",
  warn: "fr:bg-warn",
  bad: "fr:bg-bad",
  faint: "fr:bg-text-faint",
} as const;

/**
 * The top of your own Profile (Paul's picks, 2026-12-14), the phone's
 * `profile-top.tsx` on the web: your photo as a poster across the pane,
 * fading into it, or a large portrait circle when you have none; a press on
 * either opens Change photo. Under it your name, your status as one quiet
 * line with its dot (no pill), which opens the four statuses and your own
 * line, and your points, service hours and study hours as three numbers,
 * each opening its page. Each number is drawn only where the chapter uses its module.
 */
export function ProfileTop({
  name,
  userId,
  photoUrl,
  photoEntries,
  figures,
  figuresComing,
  onCustomStatus,
}: {
  name: string;
  userId: string;
  photoUrl: string | null;
  /** Change photo's rows: upload, and remove when you have one. */
  photoEntries: MenuEntry[];
  figures: { figure: ProfileFigure; onOpen: () => void }[];
  /** The numbers are on their way, so their places are held. */
  figuresComing: boolean;
  onCustomStatus: () => void;
}) {
  const faces = useMemberDisplayNames();
  const own = useOwnStatus();
  // The photo bleeds to the pane's sides, whichever edge the pane has (#6769).
  const bleedClass = usePaneBleed();
  const statusEntries: MenuEntry[] = [
    ...ownStatusEntries(own.status, own.setStatus),
    "separator",
    {
      label: WORDS.customStatus,
      icon: <S.edit aria-hidden="true" />,
      onSelect: onCustomStatus,
    },
  ];
  const shown = photoUrl ?? faces.avatarFor(userId);
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <Menu
        label={WORDS.changePhoto}
        align="start"
        entries={photoEntries}
        trigger={
          shown ? (
            <button
              type="button"
              aria-label={WORDS.changePhoto}
              className={cn(
                "fr:block fr:aspect-square fr:cursor-pointer fr:overflow-hidden fr:border-0 fr:bg-transparent fr:p-0",
                FOCUS_CLASS,
                bleedClass,
              )}
            >
              {/* A member's own photo, already stored small (#2912). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={shown}
                alt=""
                className="fr:size-full fr:object-cover fr:mask-b-from-60% fr:mask-b-to-100%"
              />
            </button>
          ) : (
            <button
              type="button"
              aria-label={WORDS.changePhoto}
              className={cn(
                "fr:cursor-pointer fr:self-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0",
                FOCUS_CLASS,
              )}
            >
              <Face
                size="portrait"
                name={name}
                tint={faces.avatarTintFor(userId)}
              />
            </button>
          )
        }
      />
      <div
        className={cn(
          "fr:flex fr:min-w-0 fr:flex-col fr:gap-1",
          shown ? "fr:-mt-12" : "fr:items-center fr:text-center",
        )}
      >
        <h2 className="fr:m-0 fr:max-w-full fr:truncate fr:text-display">
          {name}
        </h2>
        {own.status ? (
          <Menu
            label={WORDS.status}
            align="start"
            entries={statusEntries}
            trigger={
              <button
                type="button"
                aria-label={`${WORDS.status}: ${own.line}${own.until ? `, ${own.until}` : ""}`}
                className={cn(
                  "fr:inline-flex fr:max-w-full fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-meta fr:text-text-muted fr:hover:text-text",
                  shown ? "fr:self-start" : "fr:self-center",
                  FOCUS_CLASS,
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "fr:size-dot fr:shrink-0 fr:rounded-full",
                    TONE_CLASSES[MEMBER_STATUS_TONE[own.status]],
                  )}
                />
                <span className="fr:truncate">{own.line}</span>
                {own.until ? (
                  <span className="fr:shrink-0">· {own.until}</span>
                ) : null}
              </button>
            }
          />
        ) : own.coming ? (
          <span aria-hidden="true" className="fr:block fr:w-2/5">
            <SkeletonWords size="meta" width="full" />
          </span>
        ) : null}
      </div>
      {figuresComing ? (
        <div className={cn("fr:flex", !shown && "fr:justify-center")}>
          <FigureBars />
        </div>
      ) : figures.length > 0 ? (
        <div className={cn("fr:flex fr:gap-6", !shown && "fr:justify-center")}>
          {figures.map(({ figure, onOpen }) => (
            <button
              key={figure.label}
              type="button"
              aria-label={figure.spoken}
              onClick={onOpen}
              className={cn(
                "fr:flex fr:cursor-pointer fr:flex-col fr:items-start fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:font-sans",
                FOCUS_CLASS,
              )}
            >
              <span className="fr:text-title fr:font-semibold fr:text-text">
                {figure.figure}
              </span>
              <span className="fr:text-meta fr:text-text-muted">
                {figure.label}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
