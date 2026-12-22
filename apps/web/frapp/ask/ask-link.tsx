"use client";

import Link from "next/link";
import {
  askLinkMark,
  askLinkName,
  type AskLink,
  type AskLinkMark,
} from "@repo/validation";
import { ownPath } from "../chat/own-link";
import { BrandMark } from "../ui/brand-marks";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { pressAttributes } from "../ui/press-name";
import { S, type SymbolIcon } from "../ui/symbol";

const MARK_SYMBOLS: Record<Exclude<AskLinkMark, "drive">, SymbolIcon> = {
  form: S.document,
  frapp: S.link,
  page: S.public,
};

/** What a link goes to, by its address: Drive's own mark, or a symbol. */
export function AskLinkSymbol({
  mark,
  size = "regular",
}: {
  mark: AskLinkMark;
  size?: "small" | "regular";
}) {
  if (mark === "drive") return <BrandMark name="googleDrive" size={size} />;
  const Icon = MARK_SYMBOLS[mark];
  return (
    <Icon
      aria-hidden="true"
      className={cn(
        "fr:shrink-0",
        size === "small" ? "fr:size-icon-small" : "fr:size-icon",
      )}
    />
  );
}

/**
 * A link the server listed, in the answer's sentence (#8555, Paul
 * 2026-12-21: links "should show up more clickable"): its name in place of
 * the address, in the chapter's colour. Another site opens in its own tab; a
 * page of this dashboard opens in this window, as in a message (`ownPath`).
 */
export function AskLinkPill({ link }: { link: AskLink }) {
  const own = ownPath(link.url);
  const props = {
    ...pressAttributes("ask-link: pill"),
    className: cn(
      "fr:inline-flex fr:max-w-full fr:items-center fr:gap-1 fr:rounded-mark fr:bg-accent-subtle-bg fr:px-1.5 fr:align-bottom fr:font-semibold fr:text-accent-text fr:no-underline fr:underline-offset-2 fr:hover:underline",
      FOCUS_CLASS,
    ),
    children: (
      <>
        <AskLinkSymbol mark={askLinkMark(link.url)} size="small" />
        <span className="fr:truncate">{askLinkName(link)}</span>
      </>
    ),
  };
  return own ? (
    <Link href={own} prefetch={false} {...props} />
  ) : (
    <a href={link.url} target="_blank" rel="noopener noreferrer" {...props} />
  );
}
