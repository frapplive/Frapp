/**
 * Modules switched off for **every** chapter during the beta, whatever the
 * chapter's own `enabled_modules` says (`spec/product/modules.md` § Beta-off
 * modules). Dues is here because it was taken out, to be rebuilt fresh
 * (Paul, 2026-12-18, #8258).
 *
 * It works through `isModuleEnabled`, so every surface that already reads the
 * module gate hides the module, and any `@RequireModule` route or
 * `assertModuleEnabled` write for it is refused. Settings → Modules leaves
 * these out rather than offering a switch that cannot turn on. Nothing is
 * deleted: removing a key here turns the module back on with the chapter's
 * own setting as it was. For dues that brings back no screen, only the
 * Billing notification switch (`shownNotificationCategories`).
 */
export const BETA_OFF_MODULES: readonly string[] = Object.freeze(["dues"]);

/** Whether `key` is switched off for every chapter during the beta. */
export function isBetaOffModule(key: string): boolean {
  return BETA_OFF_MODULES.includes(key);
}
