import type { Metadata } from "next";
import { shellPage } from "@/frapp/shell/pages";
import { SetupPage } from "@/frapp/shell/setup-page";

const PATH = "/setup";

export const metadata: Metadata = { title: shellPage(PATH).title };

/** The officer setup checklist (#6563), opened from its row in the sidebar. */
export default function NewFrappSetupPage() {
  return <SetupPage />;
}
