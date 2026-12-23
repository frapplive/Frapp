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
        text: "Frapp is for people 17 and older. It keeps your name and email, and whatever you add to your profile, such as a photo, phone number, birthday, pronouns, major and city. A chapter can add fields of its own. Members of your chapter can see your email and phone number. Your birthday stays hidden unless you share it, and then they see the month and day.",
      },
      {
        lead: "What you do in your chapter.",
        text: "Frapp keeps your role and groups, your messages, files and photos, the events you're invited to and whether you came, your reasons for being excused, your tasks, points, service hours and study time, and your votes in polls and on bids. Officers can see more of this than other members, as each chapter decides. Polls aren't anonymous. Your vote on a bid is deleted once the result is in, unless your chapter chose to keep who voted how.",
      },
      {
        lead: "What others see in chat.",
        text: "Nobody in your chapter, officers included, can open a direct message they aren't in. An officer who manages channels can add themselves to a private channel. In direct messages, the others can see whether you've read their latest message, but not when. Turn off Read receipts in Settings to stop this; you then won't see theirs either. Members of your chapter can see when you're online, unless you choose Invisible, and people in a conversation can see when you're typing.",
      },
      {
        lead: "Reported messages.",
        text: "When someone reports a message, Frapp keeps a copy, even if the message is deleted. The officers who handle reports can read the copy, even of a direct message, but aren't shown who reported it.",
      },
      {
        lead: "Suggestions for Frapp.",
        text: "Members of other chapters can read the suggestions and comments you post. Your name, there and on your upvotes, shows only to your own chapter and to us.",
      },
      {
        lead: "If a chapter is recruiting you.",
        text: "If you fill in an interest form, the chapter gets your name, email, class year, phone number and answers. Members can also add you by hand, and keep notes, ratings and a record of contact. Some schools have a council that runs recruitment for its chapters on Frapp. Each chapter you pick on the council's form gets this too. From either form, the council's officers see your name, email, class year, the chapters you picked and the one you joined, and some can see your phone number. The council can share all of that with your school. If an officer invites you by email, Frapp keeps that address with the invite.",
      },
      {
        lead: "Phone permissions.",
        text: "The app asks only when you use something that needs it:",
      },
      {
        lead: "Camera and photo library:",
        text: "when you take, pick or save a photo, such as for your profile, a conversation or a question for Frapp Intelligence (Frapp's AI features, section 4).",
      },
      {
        lead: "Microphone and speech recognition:",
        text: "when you tap the mic to dictate. On most phones the phone itself turns your words into text, and on the rest Apple or Google does. In chapter channels and questions, never direct messages, Frapp Intelligence then tidies the text before you choose whether to send it.",
      },
      {
        lead: "Microphone, to record a meeting:",
        text: "from when an officer taps Record until they stop it, even while the phone is locked.",
      },
      { lead: "Notifications:", text: "only after you tap to turn them on." },
      {
        lead: "Location:",
        text: "the app no longer uses it. Older versions still can, only while they're open, to check people in to an event or to time study hours.",
      },
      {
        lead: "Your devices.",
        text: "When you sign in on a phone, Frapp keeps its model, its iOS or Android version, whether its notifications are on and the code used to send them, never the name you gave the phone. Officers who can invite members or manage roles can see whether your notifications are on, whether you have an iPhone or Android, and the day you last opened the app. Frapp also keeps a list of the devices you're signed in on, the version of each app you last used, and your time zone.",
      },
      {
        lead: "The waitlist.",
        text: "If you joined the waitlist on frapp.live, we keep your email address, and your school and chapter or organization if you added them, only to contact you about Frapp. It never goes to our analytics, and we delete it if you write to team@frapp.live.",
      },
      {
        lead: "Crashes and errors.",
        text: "When Frapp crashes or hits an error, it sends us a report with a code in place of your name and no chat or documents in it. On frapp.live, crash reports, page views and button clicks aren't linked to a Frapp account.",
      },
      {
        lead: "How you use the app.",
        text: "To find and fix problems, Frapp records which buttons, screens and menus you use, and what happened next, but never what you type, a picture of your screen, or what's in your messages, documents or photos. Your chapter can turn this off in its settings. Whatever that setting says, our servers log what the app asks them for, with your account, your IP address and any words you search for, and keep it about 30 days. Our analytics get part of that log, with a code in place of your name and no IP address or searches.",
      },
      {
        lead: "Cookies and ads.",
        text: "The web app uses cookies to keep you signed in and remember a few choices, and our analytics set one there and on frapp.live. None of ours are for ads. Frapp doesn't use advertising identifiers or track you across other companies' apps or websites.",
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
      {
        lead: "Cloudflare",
        text: "holds a private backup copy of the database and files, made every night.",
      },
      {
        lead: "Expo",
        text: "delivers notifications and app updates. A notification about a message, even a direct message, carries the sender's name and the start of the message. It goes through Apple or Google, even if your phone has notifications turned off.",
      },
      {
        lead: "Resend",
        text: "sends our email, such as sign-in codes, invites, waitlist confirmations and recruitment form receipts.",
      },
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
        lead: "GIFs.",
        text: "GIFs come from KLIPY, under its own terms. It gets the words you search for and can see the IP address of anyone who views a GIF. Frapp doesn't tell it who you are.",
      },
      {
        lead: "Links and videos.",
        text: "When someone posts a link, even in a direct message, our servers open it to show its title and picture, so the website sees Frapp and not you. A YouTube, Instagram or TikTok video loads from that company, under its own terms, once you press play.",
      },
      {
        lead: "Accounts you connect.",
        text: "If you sign in with Google or Apple, that company knows you use Frapp, and gives us your email, and your name if you share it. If you connect Google Calendar, Frapp adds your chapter's events and your tasks with due dates to a new calendar there, and can't see your others. If you make a calendar link, anyone who has it can see those events and tasks until you reset it. If you link Discord, Frapp keeps your Discord name and id, so messages your chapter imported from Discord show as yours. If an officer connects a Google Drive folder, Frapp copies its files into your chapter's documents.",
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
      "Frapp Intelligence is the name for Frapp's AI features, such as asking about your chapter, channel summaries and drafting meeting minutes. It's off for you until you turn it on, and you must be 18 or older to do that. For the chapter as a whole, each feature is on unless your president turns it off.",
      {
        lead: "What it sends.",
        text: "Frapp sends Anthropic, Google or AssemblyAI what its features need, which can be:",
      },
      {
        lead: "Questions:",
        text: "what you ask and any photo with it, and what you dictate, to tidy it.",
      },
      {
        lead: "Messages:",
        text: "from chapter channels, private ones included, by members who have Frapp Intelligence on, including what they posted before turning it on. Never direct messages.",
      },
      {
        lead: "Chapter records:",
        text: "documents, announcements, events, tasks and posted minutes.",
      },
      {
        lead: "Roster details:",
        text: "name, role, groups, class year, points, service hours and what they were for, study time and attendance. Never your phone number, email or address.",
      },
      {
        lead: "Tasks and files:",
        text: "your reason for wanting more time on a task, and the text of a backwork file (past coursework) when it fills in the file's details, without anything you covered.",
      },
      {
        lead: "Meetings:",
        text: "officers' notes, the recording and the transcript. A recording includes everyone who speaks, whatever their own setting. AssemblyAI turns it into text, and gets your chapter's member names so it spells them right.",
      },
      "An answer uses only what the person asking can already open.",
      {
        lead: "What those companies can do with it.",
        text: "They aren't allowed to train their models on it, which for AssemblyAI covers recordings sent since December 23, 2026. They can hold it for a short time to check for abuse, on their own terms.",
      },
      {
        lead: "Turning it off.",
        text: "You can turn it off any time in Settings. It stops using your channel messages within a day, and anything it kept that quotes them is deleted, apart from what you reported yourself. Turning it off, leaving the chapter or deleting your account also deletes your Ask Frapp chats and the 90-day records below. Your chapter's records that name you, such as documents, roster details, minutes and transcripts of meetings you spoke in, can still be used while your president has a feature on.",
      },
      {
        lead: "Ask Frapp.",
        text: "Frapp keeps your questions, photos and answers so you can go back to them on any device. Nobody in your chapter can see them. You can delete a chat, and it goes by itself after 90 days without use. If an answer used someone's channel messages and they turn Frapp Intelligence off, that answer is removed.",
      },
      {
        lead: "Suggestions it makes.",
        text: "A suggestion, such as an event or a task, waits up to 14 days for a decision. The words it quotes and the question behind it are deleted within a day of it being added, dismissed or expiring, apart from one record. For 90 days Frapp keeps whether you added, changed or dismissed it, and details such as its people and times, so our team can fix mistakes and later suggestions in your chapter can improve. If you have Frapp Intelligence on, that record includes your question, the words it suggested and the words you saved, encrypted, and those shape only suggestions made for you. Words from chat messages are never kept this way, and no model is trained on any of it.",
      },
      {
        lead: "Meetings.",
        text: "The recording, which the secretary can play back, and officers' meeting notes are deleted when the minutes are posted or after about 30 days, whichever comes first. The transcript stays with the posted minutes, for members who can read them and for Frapp Intelligence's answers, until the minutes are deleted. Frapp never identifies anyone by their voice. Suggested agenda items, used or not, are kept to improve later suggestions for the same people, until the event or the minutes they came from are deleted.",
      },
      {
        lead: "Records of use.",
        text: "To find answers, Frapp keeps a searchable copy of your chapter's records, and of channel messages from members who have Frapp Intelligence on. For 90 days it also keeps a record of each question you ask, without your words or the answer: the features used, the time, the cost and your rating. Our analytics get the same, with a code in place of your name. With no end date, Frapp also records who each request to an AI company ran for, the feature, the model, the usage and the cost, never any words. Your name comes off that if you delete your account. Your yes or no to Frapp Intelligence, and its date, is kept until you delete your account. If you ask for more time on a task, your request and Frapp Intelligence's short note on it are kept until the task or your account is deleted.",
      },
      {
        lead: "What you report.",
        text: "Anything Frapp Intelligence wrote that you report to us is kept for 30 days, with any note you add, even if you turn it off.",
      },
    ],
  },
  {
    heading: "5. Keeping and Deleting Data",
    paragraphs: [
      {
        lead: "Deleting your account.",
        text: "You can delete your account in Settings, under Account, or by emailing team@frapp.live. That removes your profile, contact details and sign-in. What you added to your chapter stays as long as the chapter's data does, without your name on it. That includes messages, direct messages, files, photos, points, service hours, attendance and your reasons for being excused. If someone typed your name or posted a photo of you, that stays too.",
      },
      {
        lead: "If your chapter stops paying.",
        text: "Its data is kept and you can still read it, but most of Frapp, including deleting what you added, stops working until it pays again. We may delete the data once the chapter has been canceled for more than two years with nobody signing in, and we email its last known admin at least 30 days before.",
      },
      {
        lead: "Recruitment.",
        text: "The email you get after filling in a form has a link to take your answers back, which works once and for a year. If the form asked for your school email, your answers are deleted within 180 days of recruiting closing, or of your last form if that's later. If it didn't, they have no end date. A chapter's own record of you, such as your name and its notes, stays. You can write to team@frapp.live to ask for any of it to be removed.",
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
      "Each chapter's data is kept apart from every other chapter's, and connections to Frapp are encrypted.",
      "Messages are not end-to-end encrypted. The people who run Frapp can open the database, messages included, to fix problems and keep it safe.",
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
