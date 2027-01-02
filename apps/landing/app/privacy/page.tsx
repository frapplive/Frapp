import type { Metadata } from "next";
import { routeMetadata } from "../../lib/route-metadata";
import { LegalDocument } from "../components/legal-document";

export const metadata: Metadata = routeMetadata({
  title: "Privacy Policy · Frapp",
  description:
    "What the Frapp mobile app and web dashboard collect, how it is used, which providers process it, how long it is kept, and how to reach us.",
  path: "/privacy",
});

// A material change here moves `lastUpdated` below, and once the page is live
// moves `LEGAL_POLICY_VERSION` in the API, which asks every user to accept
// again. Any change to the text updates this page's pin in
// scripts/ci/__tests__/legal-policy-version.test.mjs. The rule:
// spec/behavior/legal.md § Changing a page.

const sections = [
  {
    heading: "1. Information We Collect",
    paragraphs: [
      {
        lead: "Your account and profile.",
        text: "Frapp is for people 17 and older. It keeps your name and email, and what you add to your profile, such as a photo, phone number, birthday, pronouns, major, city and anything else your chapter asks for. Members of your chapter can see your email and phone number. You can choose to share multiple emails and set a preferred contact address. Your birthday stays hidden unless you share it.",
      },
      {
        lead: "What you do in your chapter.",
        text: "Frapp keeps your role, groups, messages, files, photos, event invites, attendance, reasons for being excused, tasks, points, service hours, study time and votes. Officers can see more of this than other members, as each chapter decides. Polls aren't anonymous.",
      },
      {
        lead: "What others see in chat.",
        text: "Nobody in your chapter, officers included, can open a direct message they aren't in. Officers who manage channels can open private channels. People can see when you're online or typing, and whether you've read their direct messages. You can turn off read receipts and choose to look offline.",
      },
      {
        lead: "Reported messages.",
        text: "The officers who handle reports can read a copy of a reported message, even if it was a direct message or has been deleted. They aren't shown who reported it. In a conversation with another chapter, reports come to us instead.",
      },
      {
        lead: "Other chapters at your school.",
        text: "If you're an officer, officers of other chapters and councils at your school can see your name, photo, class, bio, chapter and role, and message you. If you're not, people at other chapters can do that only if you let them find you. In a conversation with other chapters, everyone in it can see your name, photo, chapter and role. No officer can open a conversation with another chapter that they aren't in.",
      },
      {
        lead: "Suggestions for Frapp.",
        text: "Members of other chapters can read the suggestions and comments you post. Your name, there and on your upvotes, shows only to your own chapter and to us.",
      },
      {
        lead: "If a chapter is recruiting you.",
        text: "When you fill in an interest form, the chapter gets your name, email, class year, phone number and answers. If a council runs recruitment at your school, it gets your contact details, your class year, which chapters you picked and which one you joined, and it can share them with the school. The chapters you pick on a council's form get your details too. Members can also add or invite you themselves, and keep notes and ratings about you.",
      },
      {
        lead: "Councils.",
        text: "If your chapter joins a council, the council can see its officers' names, roles and emails, and those officers share channels with the council and its other chapters. When you check in at a council's event, the council sees your name, chapter and role.",
      },
      {
        lead: "Permissions.",
        text: "The app asks for your camera, photos, microphone, speech recognition and notifications only when you use something that needs them. When you dictate, your words are turned into text by your phone, or by Apple or Google. Officers can record a meeting, even while their phone is locked. On the web, the microphone is used only when an officer records a meeting, after they press Record. The app no longer uses your location, though older versions still can, to check you in to an event or time study hours.",
      },
      {
        lead: "Your devices.",
        text: "Frapp keeps your phone's model and system version, the code used to send it notifications, your app version, your time zone and the devices you're signed in on. Some officers can see whether your notifications are on, whether you have an iPhone or Android, and the day you last opened the app.",
      },
      {
        lead: "The waitlist.",
        text: "If you joined the waitlist on frapp.live, we keep the email, school and chapter you gave, only to contact you about Frapp, and delete them if you ask.",
      },
      {
        lead: "Crashes and how you use Frapp.",
        text: "Frapp records crashes, errors and which buttons and screens you use, with a code in place of your name. That never includes what you type, a picture of your screen, or what's in your messages, documents or photos. Your chapter can turn off the part about buttons and screens. For about 30 days, our servers also keep a log with your account, your IP address and what you search for. Our analytics get part of that log, without your name, IP address or searches.",
      },
      {
        lead: "Cookies and ads.",
        text: "The web app and frapp.live use cookies to keep you signed in, remember your choices and see how Frapp is used. None of ours are for ads, and Frapp doesn't track you across other companies' apps or websites.",
      },
    ],
  },
  {
    heading: "2. How We Use Information",
    paragraphs: [
      "We use your information to run Frapp for your chapter, sign you in, send notifications and email, handle billing, find and fix problems, make Frapp better and keep it secure.",
      "We don't sell anyone's personal information.",
    ],
  },
  {
    heading: "3. Sharing Your Information",
    paragraphs: [
      "These companies handle data for Frapp, under their agreements with us:",
      { lead: "Supabase", text: "holds the database, sign-in and files." },
      { lead: "Google Cloud", text: "runs our servers." },
      {
        lead: "Vercel",
        text: "hosts the web app and frapp.live, and Mintlify hosts our help pages.",
      },
      { lead: "Cloudflare", text: "holds our backups." },
      {
        lead: "Expo",
        text: "delivers app updates, and notifications through Apple and Google. A notification about a message, even a direct message, carries the sender's name and the start of the message. It goes out even if your phone has notifications turned off.",
      },
      { lead: "Resend", text: "sends our email." },
      {
        lead: "Stripe",
        text: "handles billing. Card numbers go to Stripe, never to Frapp.",
      },
      {
        lead: "Sentry",
        text: "receives crash and error reports, and PostHog receives our analytics.",
      },
      {
        lead: "Anthropic, Google and AssemblyAI",
        text: "run Frapp Intelligence (section 4).",
      },
      {
        lead: "GIFs, videos and links.",
        text: "GIFs come from KLIPY, and videos from YouTube, Instagram and TikTok, on their own terms. Those companies can see your IP address when a GIF shows or you play a video, and KLIPY gets your GIF searches. When someone posts a link, even in a direct message, our servers open it to show a preview.",
      },
      {
        lead: "Accounts you connect.",
        text: "If you sign in with Google or Apple, we get your email and name. If you connect Google Calendar, Frapp adds your events and tasks to a new calendar there and can't see your other calendars. If you make a calendar link, anyone who has it can see your events and tasks until you reset it. If you link Discord, we keep your Discord name and id, so messages your chapter imported from Discord show as yours. If an officer connects a Google Drive folder, Frapp copies its files into your chapter's documents.",
      },
      {
        lead: "AI apps members connect.",
        text: "If your chapter allows it, a member can connect their own AI app, such as Claude, to Frapp. When they ask it something, Frapp sends it what they can already open: events, tasks, posted minutes, and members' names and roles, which can include yours. It never gets chat messages, anything on the Recruitment page, or the phone number, email and address on your profile. Minutes, tasks and events can still mention recruitment. That company handles what it gets under its own terms and privacy policy, not this one, and may use it to train its AI, depending on that member's settings there. Disconnecting stops it reading anything new, but doesn't delete what it already has. We keep a record of each time it reads from Frapp.",
      },
      {
        lead: "Legal requests or a sale.",
        text: "We hand over information when the law requires it, such as for a court order. If Frapp is ever sold, the new owner gets your information under this policy.",
      },
    ],
  },
  {
    heading: "4. Frapp Intelligence (AI)",
    paragraphs: [
      "Frapp Intelligence is Frapp's AI. It answers questions about your chapter, sums up channels, drafts meeting minutes and suggests events and tasks. It's off for you until you turn it on, and you must be 18 or older to do that. Your president can turn its features off for the chapter. AI apps that members connect themselves are separate from Frapp Intelligence (section 3).",
      {
        lead: "What it sends.",
        text: "Frapp sends Anthropic, Google or AssemblyAI what you ask, attach or dictate, your reason if you ask for more time on a task, and past coursework you upload, including pictures of its pages before the names on them are covered. It also sends channel messages, the names of files posted with them, and meeting notes, private channels and older messages included, from members who have Frapp Intelligence on. Whether or not you have it on, it sends your chapter's documents, events, tasks and minutes, the names of its past coursework files, roster details such as names, points and attendance, and meeting recordings, which include everyone who speaks. Frapp never sends your direct messages, or the phone number, email and address on your profile.",
      },
      "An answer uses only what the person asking can already open.",
      {
        lead: "What those companies can do with it.",
        text: "They aren't allowed to train their models on it. For AssemblyAI, that began on December 23, 2026. They can hold it for a short time to check for abuse, on their own terms.",
      },
      {
        lead: "How long we keep it.",
        text: "Nobody in your chapter can see your threads with Frapp Intelligence. You can delete them, and each one is deleted after 90 days without use. Meeting recordings, which the secretary can play back, are deleted once the minutes are posted, or after about 30 days. The transcript stays with the minutes, for members who can read them. The words of its suggestions are deleted within 90 days of someone adding or dismissing them, apart from suggested agenda items, which stay with the meeting. Anything it wrote that you report to us is kept for 30 days. We also keep a record of when you used it and which suggestions you added or dismissed, without the words, and your name comes off it if you delete your account. Frapp never identifies anyone by their voice.",
      },
      {
        lead: "Turning it off.",
        text: "You can turn it off any time in Settings. It stops using your channel messages within a day, and your threads with it are deleted. Your chapter's records that name you, such as documents, minutes and roster details, can still be used.",
      },
    ],
  },
  {
    heading: "5. Keeping and Deleting Data",
    paragraphs: [
      {
        lead: "Deleting your account.",
        text: "You can delete your account in Settings, under Account, or by emailing team@frapp.live. That removes your profile, contact details and sign-in. What you added to your chapter and your conversations, such as messages, direct messages, files, photos and reasons for being excused, stays without your name on it, and so do your points and attendance. If someone typed your name or posted a photo of you, that stays too. We delete a conversation with other chapters a year after everyone in it has left.",
      },
      {
        lead: "If your chapter stops paying.",
        text: "You keep chat, and you can still read everything else. If nobody signs in for more than two years after it cancels, we may delete the data, and we email its last known admin at least 30 days before.",
      },
      {
        lead: "Recruitment.",
        text: "You can take your answers back with the link in the email you get after filling in a form, or by writing to team@frapp.live. If the form asked for your school email, they're deleted about six months after recruiting ends. Otherwise they stay until you take them back. The chapter's own record of you, such as your name and its notes, stays until you ask us to remove it.",
      },
      {
        lead: "Backups.",
        text: "Anything you delete can stay in our backups for about 30 days.",
      },
    ],
  },
  {
    heading: "6. Security",
    paragraphs: [
      "Other chapters can see only what this policy says they can, and connections to Frapp are encrypted.",
      "Messages are not end-to-end encrypted. The people who run Frapp can open the database, messages included, to fix problems and keep Frapp safe.",
      "No internet service is perfectly secure.",
    ],
  },
  {
    heading: "7. Changes and Contact",
    paragraphs: [
      "When we make an important change to this policy, the app asks you to agree before you keep using it.",
      "For privacy requests or questions, write to team@frapp.live.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="Privacy Policy"
      lastUpdated="December 2026"
      sections={sections}
    />
  );
}
