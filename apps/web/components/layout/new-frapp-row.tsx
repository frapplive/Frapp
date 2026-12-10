"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Sparkle } from "lucide-react";
import {
  newFrappFailureCopy,
  useNewFrappPreview,
  useSetNewFrappPreview,
} from "@repo/hooks";
import { NEW_FRAPP_ROW_WORDS } from "@repo/validation";
import { Badge } from "@/components/ui/badge";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { toast } from "@/lib/hooks/use-toast";
import {
  NEW_FRAPP_ROUTES,
  readNewFrappCookie,
  writeNewFrappCookie,
} from "@/frapp/preview.js";

/**
 * "New Frapp", in your menu (cutover Stage 0, #6443; `spec/ui/cutover.md`).
 * Every account sees it since 2026-12-10; if the API ever answers
 * `allowed: false`, this draws no row. A neutral Beta tag trails the label
 * (#6484), in the words the phone's row uses too (`NEW_FRAPP_ROW_WORDS`).
 *
 * Turning it on sets the `frapp_new` cookie and opens Messages, which the new
 * app now serves. Deleted at the cutover sweep (#6440).
 */
export function NewFrappRow({ onDone }: { onDone?: () => void }) {
  const preview = useNewFrappPreview();
  const setPreview = useSetNewFrappPreview();
  if (!preview.data?.allowed) return null;
  return (
    <DropdownMenuItem
      disabled={setPreview.isPending}
      onSelect={(event) => {
        event.preventDefault();
        setPreview.mutate(true, {
          onSuccess: () => {
            writeNewFrappCookie(true);
            onDone?.();
            window.location.assign("/messages");
          },
          onError: (error) => {
            const { title, body } = newFrappFailureCopy("open", error);
            toast({ title: `${title}. ${body}`, variant: "destructive" });
          },
        });
      }}
    >
      <Sparkle className="h-4 w-4" aria-hidden="true" />
      <span>{NEW_FRAPP_ROW_WORDS.label}</span>
      <Badge variant="outline" className="ml-auto">
        {NEW_FRAPP_ROW_WORDS.beta}
      </Badge>
    </DropdownMenuItem>
  );
}

/**
 * Keeps this browser's cookie in step with the account, so a switch flipped
 * on the phone reaches the web on its next load. Mounted with your menu, open
 * or not. One small read a session (`useNewFrappPreview`).
 */
export function NewFrappCookieSync() {
  const preview = useNewFrappPreview();
  const pathname = usePathname();
  const on = preview.data?.on ?? false;

  useEffect(() => {
    if (!preview.isSuccess || on === readNewFrappCookie()) return;
    writeNewFrappCookie(on);
    if (on && NEW_FRAPP_ROUTES.some((route) => inRoute(pathname, route))) {
      window.location.reload();
    }
  }, [preview.isSuccess, on, pathname]);

  return null;
}

function inRoute(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}
