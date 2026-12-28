import {
  EMAIL_CODE_WORDS as WORDS,
  type EmailCodeForm,
} from "@repo/hooks/email-code-form";
import type { EmailCodeProps } from "./email-code.model";

const nothing = () => undefined;

/** The form as `useEmailCodeForm` gives it, before anything is typed. */
const BLANK: EmailCodeForm = {
  sentTo: null,
  codeLength: 6,
  email: "",
  setEmail: nothing,
  code: "",
  setCode: nothing,
  error: null,
  refuse: nothing,
  wrongCodes: 0,
  changed: false,
  pending: false,
  checking: false,
  wait: 0,
  main: { label: "Send code", unmet: WORDS.emailNeeded, press: nothing },
  check: nothing,
  resend: nothing,
  useAnother: nothing,
  reset: nothing,
};
const SENT: EmailCodeForm = {
  ...BLANK,
  sentTo: "sam@example.edu",
  email: "sam@example.edu",
  changed: true,
  main: { label: "Confirm", unmet: WORDS.codeNeeded, press: nothing },
};

export const emailCodeStates: Record<
  string,
  Pick<EmailCodeProps, "title" | "line" | "field" | "form" | "track">
> = Object.fromEntries(
  Object.entries<EmailCodeForm>({
    "the address": BLANK,
    "an address that isn't one": {
      ...BLANK,
      email: "sam",
      changed: true,
      error: "That isn't an email address.",
      main: { ...BLANK.main, unmet: null },
    },
    "another address, while the last code is fresh": { ...BLANK, wait: 24 },
    "the code": SENT,
    "the code, just sent": { ...SENT, wait: 30 },
    "a wrong code": { ...SENT, error: "That code is wrong.", wrongCodes: 1 },
  }).map(([name, form]) => [
    name,
    {
      title: "Add an email",
      line: "Your council sees it.",
      field: { label: "Email", placeholder: "you@example.com" },
      track: "contact-email",
      form,
    },
  ]),
);
