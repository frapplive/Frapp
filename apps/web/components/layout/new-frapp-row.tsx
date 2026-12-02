"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Sparkle } from "lucide-react";
import {
  newFrappFailureCopy,
  useNewFrappPreview,
  useSetNewFrappPreview,
} from "@repo/hooks";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { toast } from "@/lib/hooks/use-toast";
import {
  NEW_FRAPP_ROUTES,
  readNewFrappCookie,
  writeNewFrappCookie,
} from "@/frapp/preview.js";

/**
 * "New Frapp", in your menu, for an account on the preview allowlist only
 * (cutover Stage 0, #6443; `spec/ui/cutover.md`). Everyone else gets nothing:
 * the API answers `allowed: false` and this draws no row.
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
      <span>New Frapp</span>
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
