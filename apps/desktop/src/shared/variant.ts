/**
 * Which Frapp this build is (ADR-29, note of 2026-11-30).
 *
 * There are two desktop apps, as there are two phone apps (`Frapp` and
 * `Frapp Staging`, #4917): each opens one environment's web app, has its own
 * name, installer, sign-in link and settings folder, and so installs beside
 * the other without either touching the other's session or updates.
 *
 * The variant is fixed when the app is built: `scripts/bundle.mjs` writes it
 * into the bundle in place of `process.env.FRAPP_DESKTOP_VARIANT`, so nothing
 * on a member's computer can turn one app into the other. Packaging takes the matching names from
 * `electron-builder.yml` or `electron-builder.staging.yml`; `variant.spec.ts`
 * holds the two files and this table together.
 */
export type VariantName = "production" | "staging";

export type Variant = {
  readonly name: VariantName;
  /** What the member sees: the window, the tray, the menus, notifications. */
  readonly appName: string;
  /** The OS's id for the app; Windows files notifications under it. */
  readonly appId: string;
  /** The web app this build opens. */
  readonly origin: string;
  /** The link scheme a browser sign-in comes back on (`auth-link.ts`). */
  readonly authScheme: string;
};

export const VARIANTS: Readonly<Record<VariantName, Variant>> = {
  production: {
    name: "production",
    appName: "Frapp",
    appId: "live.frapp.desktop",
    origin: "https://app.frapp.live",
    authScheme: "frapp-desktop",
  },
  staging: {
    name: "staging",
    appName: "Frapp Staging",
    appId: "live.frapp.desktop.staging",
    origin: "https://app.staging.frapp.live",
    authScheme: "frapp-desktop-staging",
  },
};

export const VARIANT_ENV = "FRAPP_DESKTOP_VARIANT";

/**
 * The variant a build-time value names. Unset is production, so a plain
 * `npm run dist` builds what it always has. Any other value is refused: a
 * typo must fail the build, not quietly ship the production app under a
 * staging release.
 */
export function variantNamed(value: string | undefined): Variant {
  if (value === undefined || value === "" || value === "production") return VARIANTS.production;
  if (value === "staging") return VARIANTS.staging;
  throw new Error(`${VARIANT_ENV} is "${value}"; it must be production or staging.`);
}
