import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { HouseProvider } from "@/frapp/house/house";
import { AppMoved } from "@/frapp/root/app-moved";
import { watchStartScript } from "@/frapp/root/watch-start";
import { LastInput } from "@/frapp/ui/last-input";

/**
 * Every page of the new Frapp, before each route group's own root: on a
 * staging whose chapter moved to production (#7334) the "Your chapter has
 * moved" notice stands in place of all of them, signed in or not (`AppMoved`). On
 * any other deployment it draws its pages untouched. The house behind the
 * pages before the app is mounted here too (`HouseProvider`), so it stays up
 * from one of them to the next and while the app opens after them. The watch
 * over a page that never starts is here for the same reason: a sign-in or an
 * invite page left with no code is as stuck as the app (`watchStart`).
 */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* First, so a page whose files don't arrive still gets going. */}
      <script dangerouslySetInnerHTML={{ __html: watchStartScript() }} />
      <LastInput />
      <AppMoved>
        <HouseProvider>{children}</HouseProvider>
      </AppMoved>
    </>
  );
}
