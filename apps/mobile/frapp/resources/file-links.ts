import { RESOURCES_WORDS } from "@repo/hooks";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { copyText } from "@repo/ui/phone/copy";

/** Copies a web address as it is: an event's web link. */
export function copyAddress(address: string) {
  copyText(
    address,
    RESOURCES_WORDS.linkCopied,
    "Copy file link",
    RESOURCES_WORDS.copyFailed,
  );
}

/** Copies a page's address on the web dashboard, which opens in this app too. */
export function copyPageLink(path: string) {
  copyAddress(`${webAppOrigin()}${path}`);
}
