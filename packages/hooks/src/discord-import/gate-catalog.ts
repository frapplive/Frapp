/**
 * What a role-gated channel can be gated on, and who holds each option.
 *
 * The system catalog lists only Frapp's own permissions, but a gate can be
 * any string a role holds: a chapter's custom permissions, and the
 * `channels:read:<role>` permission a Discord import gives each role it
 * gates a channel on (#2818). Without them an imported channel showed as
 * gated on "1 permission" with nothing ticked. The role names beside each
 * option are what tells an admin who that is; a permission string alone
 * does not.
 *
 * Pure, so the Discord import's channel step in both UI trees reads the
 * same list.
 */
export interface PermissionCatalogEntry {
  key: string;
  permission: string;
}

export interface GateRole {
  name?: string;
  permissions?: string[];
}

/** The system catalog, then every other permission a role holds, once. */
export function gateCatalog(
  systemCatalog: readonly PermissionCatalogEntry[],
  roles: readonly GateRole[],
): PermissionCatalogEntry[] {
  const known = new Set(systemCatalog.map((entry) => entry.permission));
  const extra: PermissionCatalogEntry[] = [];
  for (const role of roles) {
    for (const permission of role.permissions ?? []) {
      if (permission === "*" || known.has(permission)) continue;
      known.add(permission);
      extra.push({ key: permission, permission });
    }
  }
  return [...systemCatalog, ...extra];
}

/** Per permission, the names of the roles that hold it. */
export function gateHolders(roles: readonly GateRole[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const role of roles) {
    for (const permission of role.permissions ?? []) {
      map.set(permission, [...(map.get(permission) ?? []), role.name ?? ""]);
    }
  }
  return map;
}

/**
 * The options a permission list shows: the catalog, then any selected
 * permission it lacks (a gate can outlive every role that held it, and an
 * option not shown can't be unticked), never the `*` wildcard.
 */
export function gateOptions(
  catalog: readonly PermissionCatalogEntry[],
  selected: ReadonlySet<string>,
): PermissionCatalogEntry[] {
  const listed = new Set(catalog.map((entry) => entry.permission));
  return [
    ...catalog,
    ...[...selected]
      .filter((permission) => !listed.has(permission))
      .map((permission) => ({ key: permission, permission })),
  ].filter((entry) => entry.permission !== "*");
}
