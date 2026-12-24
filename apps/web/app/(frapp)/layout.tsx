import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { LastInput } from "@/frapp/ui/last-input";

/** Every page of the new Frapp, before each route group's own root. */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <LastInput />
      {children}
    </>
  );
}
