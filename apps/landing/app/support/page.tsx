import type { Metadata } from "next";
import { routeMetadata } from "../../lib/route-metadata";
import { LegalDocument } from "../components/legal-document";

export const metadata: Metadata = routeMetadata({
  title: "Support · Frapp",
  description:
    "How to get help with the Frapp mobile app and web dashboard, report a problem, or request account deletion.",
  path: "/support",
});

// Both app stores require a public support URL on the listing, and Apple's
// review checks that it answers the questions a member would actually have:
// how to reach a human, how to report a problem, and how to delete an account.
// Reuses the legal-document shell so it stays on the same header/footer as
// Terms, Privacy and FERPA rather than becoming a fourth visual style.
const sections = [
  {
    heading: "1. Contact",
    paragraphs: [
      "Email team@frapp.live about anything: trouble signing in, billing or a bug. Include the email address on your Frapp account.",
      "We aim to respond within two business days.",
    ],
  },
  {
    heading: "2. Joining a chapter",
    paragraphs: [
      "An officer in your chapter can send you an invite link or code. If yours doesn't work, ask for a new one.",
    ],
  },
  {
    heading: "3. Notifications",
    paragraphs: [
      "You can turn notifications off, set quiet hours or mute one channel in the app.",
    ],
  },
  {
    heading: "4. Deleting your account",
    paragraphs: [
      "In Frapp, open Settings, then Account, and choose Delete account. If you can't get there, email team@frapp.live from the address on your account and we'll delete it for you.",
      "This removes your profile, contact details and sign-in, and it can't be undone. What you added to your chapter stays, without your name on it.",
    ],
  },
  {
    heading: "5. Reporting a security issue",
    paragraphs: [
      "If you find a security vulnerability, email team@frapp.live instead of posting it publicly.",
    ],
  },
];

export default function SupportPage() {
  return (
    <LegalDocument
      title="Support"
      lastUpdated="December 2026"
      sections={sections}
    />
  );
}
