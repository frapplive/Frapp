import type { Metadata } from "next";
import { Gallery } from "@/frapp/gallery/gallery";

export const metadata: Metadata = { title: "Gallery" };

/**
 * The new Frapp's component gallery (cutover Stage 1, #6445): every
 * component of the new tree in every state. Served at `/gallery` to an
 * account previewing the new app, and to nobody else; it is the design
 * system's workbench, not a member's page, so no sidebar row leads to it.
 */
export default function NewFrappGalleryPage() {
  return <Gallery />;
}
