import {
  settingsAddress,
  settingsPageById,
  settingsPagePath,
} from "@repo/hooks/settings-pages";
import type { SettingsPageView } from "@repo/hooks/settings-search";

const ROLES_PATH = settingsPagePath(settingsPageById("roles"));

/** A view opened on it: a tier or a role by its id, Groups, or the transfer. */
export function rolesViewAddress(view: SettingsPageView, item?: string) {
  const query = new URLSearchParams({ view, ...(item ? { item } : {}) });
  return `${ROLES_PATH}?${query}`;
}

/** What an address of Settings opens inside its page. */
export function levelAt(address: string) {
  const [pathname = "", search] = address.split("?");
  return settingsAddress(pathname, search);
}
