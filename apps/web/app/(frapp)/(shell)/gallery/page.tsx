import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Gallery } from "@/frapp/gallery/gallery";

export const metadata: Metadata = { title: "Gallery" };

/**
 * The new Frapp's component gallery (cutover Stage 1, #6445): every
 * component of the new tree in every state, at `/gallery`. It is the design
 * system's workbench, not a member's page, so it is served by a development
 * build (`next dev`) only and is not found on every deployment (#8191).
 */
export default function NewFrappGalleryPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Gallery />;
}
