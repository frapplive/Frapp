import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { HouseProvider } from "@/frapp/house/house";
import { AppMoved } from "@/frapp/root/app-moved";
import { LastInput } from "@/frapp/ui/last-input";

/**
 * Every page of the new Frapp, before each route group's own root: on a
 * staging whose chapter moved to production (#7334) the "Your chapter has
 * moved" notice stands in place of all of them, signed in or not (`AppMoved`). On
 * any other deployment it draws its pages untouched. The house behind the
 * pages before the app is mounted here too (`HouseProvider`), so it stays up
 * from one of them to the next and while the app opens after them.
 */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <LastInput />
      <AppMoved>
        <HouseProvider>{children}</HouseProvider>
      </AppMoved>
    </>
  );
}
