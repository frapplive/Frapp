import { FrappNotFound } from "@/frapp/shell/system-pages";

/**
 * An address the new Frapp has no page for, or a page that called
 * `notFound()`: the new look, inside the shell (3H, #7693; board
 * P3HNotFound). Today's `app/not-found.tsx` would draw today's page.
 */
export default function NewFrappNotFound() {
  return <FrappNotFound />;
}
