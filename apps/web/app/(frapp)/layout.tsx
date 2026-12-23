import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { AppMoved } from "@/frapp/root/app-moved";
import { LastInput } from "@/frapp/ui/last-input";

/**
 * Every page of the new Frapp, before each route group's own root: on a
 * staging whose chapter moved to production (#7334) the "Your chapter has
 * moved" notice stands in place of all of them, signed in or not (`AppMoved`). On
 * any other deployment it draws its pages untouched.
 */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <LastInput />
      <AppMoved>{children}</AppMoved>
    </>
  );
}
