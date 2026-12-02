/**
 * The legal pages live on the marketing site (spec/behavior/legal.md). Override
 * per environment with NEXT_PUBLIC_LANDING_URL; the default is production, so
 * the links resolve even when nothing is configured. Mirrors mobile's
 * `EXPO_PUBLIC_LANDING_URL` in `apps/mobile/lib/more/legal.ts`.
 *
 * Defined once, in `frapp/legal-links.ts`, which the new Frapp reads too
 * (#6447); this module keeps the path the current app imports.
 */
export { FERPA_URL, PRIVACY_URL, TERMS_URL } from "@/frapp/legal-links";
