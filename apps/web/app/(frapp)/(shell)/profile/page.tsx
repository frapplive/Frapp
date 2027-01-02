import type { Metadata } from "next";
import { ProfilePage } from "@/frapp/profile/profile-page";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/profile";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Your Profile, at `/profile`: at the side of the page it was opened from,
 * or of the Directory from a link (`opens-as.ts`).
 */
export default function NewFrappProfilePage() {
  return <ProfilePage />;
}
