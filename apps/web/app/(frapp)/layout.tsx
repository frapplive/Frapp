import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { HouseProvider } from "@/frapp/house/house";
import { watchStartScript } from "@/frapp/root/watch-start";
import { LastInput } from "@repo/ui/web/last-input";

/**
 * Every page of the new Frapp, before each route group's own root. The house
 * behind the pages before the app is mounted here (`HouseProvider`), so it
 * stays up from one of them to the next and while the app opens after them.
 * The watch over a page that never starts is here because a sign-in or an
 * invite page left with no code is as stuck as the app (`watchStart`).
 */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* First, so a page whose files don't arrive still gets going. */}
      <script dangerouslySetInnerHTML={{ __html: watchStartScript() }} />
      <LastInput />
      <HouseProvider>{children}</HouseProvider>
    </>
  );
}
