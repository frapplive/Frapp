import type { Metadata } from "next";
import { routeMetadata } from "../../lib/route-metadata";
import { LegalDocument } from "../components/legal-document";

export const metadata: Metadata = routeMetadata({
  title: "Privacy Policy · Frapp",
  description:
    "What the Frapp mobile app and web dashboard collect, how it is used, which providers process it, how long it is kept, and how to reach us.",
  path: "/privacy",
});

// A material change here moves `lastUpdated` below and bumps
// `LEGAL_POLICY_VERSION` in the API, which asks every user to accept
// again. Any change to the text updates this page's pin in
// scripts/ci/__tests__/legal-policy-version.test.mjs, which enforces both. The
// rule: spec/behavior/legal.md § Acceptance record.

const sections = [
  {
    heading: "1. Information We Collect",
    paragraphs: [
      "Frapp collects account and profile information such as name, email, role metadata, and chapter membership details.",
      "Depending on feature usage, Frapp may process chat content, uploaded files, event participation data, and location signals for study sessions and event check-in.",
      "In direct messages, the other people in a conversation can see whether you've read their latest message. Turn off Read receipts in Settings to stop sharing this; you then won't see whether others have read yours. Frapp shows only whether a message was read, not when.",
      "Members of other chapters can read the suggestions and comments you post. Your name, there and on your upvotes, shows only to your own chapter and to us.",
      "The mobile app asks for device permissions only for the feature that needs them, and only when you use it: the camera, when you tap Scan code, to read an event check-in code, or when you tap the camera to take a photo to send in chapter chat or add to an album, or attach a photo to a question for Frapp Intelligence; your photo library to set your profile photo, add your chapter's logo, pick a photo you send in chapter chat, pick a photo to add to an album or to your chapter's documents, add a photo to a task or as proof you finished one, attach a photo as proof of your service hours, or save a chapter photo to your library when you tap Save, or attach a photo to a question for Frapp Intelligence; the microphone and your phone's speech recognition, when you tap the mic to dictate a question to Frapp Intelligence (Frapp's AI features, section 4) or a chat message: on most phones your words are turned into text on the phone itself, and otherwise by Apple or Google, whose recogniser your phone uses, and then, for a question and for chapter channels, never direct messages, Frapp Intelligence tidies the text before you choose whether to send it; the microphone, when an officer records a chapter meeting to write its minutes, and only after they tap Record; your precise location, only while the app is open, to confirm you are inside a chapter study zone or at an event you are checking in to, and, when an officer shows an event's check-in code, to let members within about 100 yards of that officer's phone check in. The location of a phone showing a check-in code is kept only until check-in closes. Frapp never tracks location in the background. Notifications, if you turn them on, store a push token for your device so the chapter can reach you, with your phone's platform, operating system version and model, never the name you gave it.",
      "If you join the waitlist on frapp.live, we keep the email address you enter, and your school and chapter or organization if you add them, so we can tell you when your chapter can start. We send you one confirmation email through Resend. We use this only to contact you about Frapp, it is never sent to our analytics, and we delete it when you ask: reply to that email or write to team@frapp.live.",
      "Frapp collects crash and error diagnostics so we can fix problems. On signed-in product surfaces, identifiers in those reports are pseudonymized before they leave our systems. On the public marketing site (frapp.live), crash reports and page or call-to-action analytics are anonymous: they are not tied to a Frapp account and are not linked to you after you sign in. Diagnostic reports contain no chat or document content. Frapp does not use advertising identifiers and does not track you across other companies' apps or websites.",
      "To find and fix problems, Frapp records which buttons, screens and menus you use in the app, and what happened next, such as a message that something failed. It never records what you type or the content of messages, documents or photos. Your chapter can turn this off in its settings.",
    ],
  },
  {
    heading: "2. How We Use Information",
    paragraphs: [
      "We use data to operate chapter workflows, authenticate users, deliver notifications, and maintain platform security.",
      "We do not sell chapter or member personal information to third-party advertisers.",
    ],
  },
  {
    heading: "3. Service Providers",
    paragraphs: [
      "Frapp uses trusted infrastructure providers such as Supabase (data/auth/storage), Render and Vercel (hosting), Stripe (billing), Expo (push delivery), Resend (sign-in, invite and waitlist email delivery), Sentry (crash and error diagnostics), and PostHog (product and marketing analytics) to deliver core functionality.",
      "On the marketing site, Sentry receives anonymous crash reports and PostHog receives anonymous page views and call-to-action clicks. Session replay is not recorded in production. These providers process data only as needed to operate the service under contractual protections.",
      "When an officer draws a chapter study zone on the web dashboard, their browser loads the map from OpenFreeMap and sends place searches to Photon by komoot, free public map services Frapp has no agreement with. OpenFreeMap receives the officer's IP address and the area of the map shown. Photon receives the officer's IP address, what the officer types to search, the chapter's school name when no zone exists yet, and a nearby point from the zone being drawn or the chapter's zones, to rank results. Neither receives any other member's data.",
    ],
  },
  {
    heading: "4. Frapp Intelligence",
    paragraphs: [
      "Frapp Intelligence (called Frapp AI in earlier versions of the app) is the name for Frapp's AI features, such as asking about your chapter, channel summaries and drafting meeting minutes. They work with Anthropic, Google and AssemblyAI. You turn Frapp Intelligence on for your account when you sign up or later in Settings, and each feature is on for your chapter unless its president turns it off. When a feature runs, Frapp sends it what it needs: your question; any photo you attach to a question in Ask Frapp; the reason you give when you ask for more time on a task, with the task's name; the text of a backwork file when Frapp Intelligence fills in its details, with anything you covered removed; your chapter's documents, announcements, events, tasks and posted minutes; roster details (name, role, groups, class year, points, service hours and what they were for, study time, dues status and attendance, never your phone number, email or address); messages in chapter channels from members who have Frapp Intelligence on, never direct messages; and, for meeting features, an officer's notes and a meeting's recording and transcript. AssemblyAI receives only meeting recordings, to transcribe them.",
      "These companies process it only to return a result to Frapp, and Frapp's agreements with them do not allow them to use it to train their models. A provider may hold a request for a short time to check for abuse, on its own terms. Frapp does not keep the text of your questions or of AI answers, except as this section says. An answer, summary, draft or suggestion you report to us is kept encrypted for 30 days.",
      "A suggestion waiting for a decision is kept for up to 14 days, with any words it quotes and an encrypted copy of the question behind it. Apart from the record of changes below, those words are deleted within a day of it being added, dismissed or expiring. When you confirm, edit or dismiss something Frapp Intelligence suggested, such as an event or a task you asked it for, Frapp keeps a record of what you changed for 90 days, so the Frapp team can see what it got wrong and make it better: which parts you kept or changed, with the people, roles, times and numbers involved, and, if you have Frapp Intelligence on, the words it suggested and the words you saved, with your question, encrypted. Words drawn from members' chat messages are never kept this way. Frapp Intelligence also reads this record when it makes later suggestions in the same chapter, so it learns what your chapter changes: suggestions for other members see only which parts were kept or changed, with the people, roles, times and numbers involved, and the minutes they can already read, while your question and the words you saved shape only suggestions made for you. No model is trained on it. That record is deleted sooner if you leave the chapter, delete your account or turn Frapp Intelligence off.",
      "Agenda items Frapp Intelligence suggests for a meeting, with a short reason for each, are kept with the event even after they are added or dismissed. Later suggestions for meetings with the same people invited learn from them. They are deleted when the event, or the minutes they came from, is deleted. The notes officers take for drafting minutes are deleted when the minutes are posted, and are never kept longer than 30 days. A meeting recording is kept for the secretary to play back until the minutes are posted, then deleted, and never longer than 30 days. Its transcript is kept with the posted minutes, for members who can read them and for Frapp Intelligence's answers, until the minutes are deleted. Your request for more time, with Frapp Intelligence's short note on the reason, is kept with the task, and deleted if the task is deleted or you delete your account. Frapp keeps a search index of your chapter's records, and of channel messages from members who have Frapp Intelligence on, so answers can point to their sources.",
      "For each question you ask, Frapp keeps a record of how it was handled, without your question or the answer: which features were used, how long it took, what it cost, and whether you rated the answer. That record is kept for 90 days, or until you leave the chapter, delete your account or turn Frapp Intelligence off, and the same numbers go to our product analytics under a pseudonym. Frapp also keeps a record of each request it sends to an AI company, to track cost and hold spending limits: who it ran for, which feature and model, how much was used and what it cost, never any words. This record has no end date, and stops showing your name if you delete your account. Your answer to turning Frapp Intelligence on, and when you gave it, is kept until you delete your account.",
      "If you use Ask Frapp, we store your questions, the photos you attach to them, and Frapp's answers so you can return to past chats on any device. They are visible only to you. Chats, with their photos, are deleted after 90 days without use, when you delete them, when you turn off AI features, when you leave the chapter, or when you delete your account. Words from chapter messages that a member has excluded from AI are removed from stored answers.",
      "You can turn Frapp Intelligence off any time in Settings. Your channel messages then stop being read and leave the index within a day, and anything an AI feature kept that quotes you is deleted. Your chapter's own records, such as documents, announcements, roster details and minutes that name you, can still be used while your president has a feature on.",
    ],
  },
  {
    heading: "5. Data Retention",
    paragraphs: [
      "If a chapter subscription is canceled, chapter data is retained and remains available in a limited access mode according to product policy.",
      "Users can delete their account in the app or dashboard (see the Support page), or by emailing team@frapp.live. Certain records may be retained in anonymized form for audit and legal compliance obligations.",
    ],
  },
  {
    heading: "6. Security and Controls",
    paragraphs: [
      "Frapp uses role-based access controls, tenant isolation patterns, and secure transport to protect chapter data.",
      "No internet service is perfectly secure, but we continuously monitor and improve controls against evolving threats.",
    ],
  },
  {
    heading: "7. Contact",
    paragraphs: [
      "For privacy requests or questions, contact team@frapp.live.",
      "If policy terms materially change, Frapp will provide notice before those changes take effect.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="Privacy Policy"
      lastUpdated="November 2026"
      sections={sections}
    />
  );
}
