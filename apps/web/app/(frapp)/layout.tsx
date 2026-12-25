import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { HouseProvider } from "@/frapp/house/house";
import { LastInput } from "@/frapp/ui/last-input";

/**
 * Every page of the new Frapp, before each route group's own root. The house
 * behind the pages before the app is mounted here (`HouseProvider`), so it
 * stays up from one of them to the next and while the app opens after them.
 */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <LastInput />
      <HouseProvider>{children}</HouseProvider>
    </>
  );
}
