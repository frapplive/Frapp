"use client";

import { useMemo } from "react";
import { useRoles } from "@repo/hooks";
import {
  gateCatalog,
  gateHolders,
} from "@repo/hooks/discord-import/gate-catalog";
import { asArray } from "@/lib/utils";
import type { PermissionCatalogEntry } from "./permission-checkbox-grid";

/**
 * What a ROLE_GATED channel can be gated on, and who holds each option.
 *
 * The system catalog lists only Frapp's own permissions, but a gate can be
 * any string a role holds: a chapter's custom permissions, and the
 * `channels:read:<role>` permission a Discord import gives each role it gates
 * a channel on (#2818). Without them, chat admin showed an imported channel
 * as gated on "1 permission" with nothing ticked, and nobody could see or
 * change who reads it. The role names beside each option are what tells an
 * admin who that is; a permission string alone does not.
 *
 * Shared by chat admin's create panel and in-page edit pane and the Discord
 * import's channel step, which choose the same thing.
 */
export function useGateCatalog(systemCatalog: PermissionCatalogEntry[]): {
  catalog: PermissionCatalogEntry[];
  /**
   * Undefined until the roles have loaded, so the grid claims nothing about
   * who holds what rather than "no role holds this" for every option.
   */
  holders: ReadonlyMap<string, readonly string[]> | undefined;
} {
  const rolesQuery = useRoles();
  const roles = useMemo(
    () => asArray<{ name?: string; permissions?: string[] }>(rolesQuery.data),
    [rolesQuery.data],
  );
  const catalog = useMemo(
    () => gateCatalog(systemCatalog, roles),
    [systemCatalog, roles],
  );
  const rolesLoaded = rolesQuery.data !== undefined;
  const holders = useMemo(() => {
    return rolesLoaded ? gateHolders(roles) : undefined;
  }, [roles, rolesLoaded]);
  return { catalog, holders };
}
