import type { Metadata } from "next";
import { JoinedSteps } from "../../components/joined/joined-steps";
import { SiteShell } from "../../components/site/site-shell";
import { routeMetadata } from "../../lib/route-metadata";

// A page for people who just joined, not one to find in a search.
export const metadata: Metadata = routeMetadata({
  title: "You are on the list · Frapp",
  description: "Add your school and chapter, and send Frapp to your exec board.",
  path: "/joined",
  noindex: true,
});

/** After joining: the details step and the share step, from the canvas's `Joined` board. */
export default function JoinedPage() {
  return (
    <SiteShell ending="footer">
      <JoinedSteps />
    </SiteShell>
  );
}
