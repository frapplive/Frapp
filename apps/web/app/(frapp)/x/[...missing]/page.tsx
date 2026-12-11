import { notFound } from "next/navigation";

/**
 * An address under one the new Frapp serves with no page of its own
 * (`/events/anything`, rewritten to `/x/events/anything` for a previewer):
 * the new tree's not-found page, inside the shell (`../not-found.tsx`,
 * 3H #7693), never today's 404 with today's stylesheet. Every real page
 * beside it is more specific, so this answers only what nothing else does.
 */
export default function NewFrappMissingPage() {
  notFound();
}
