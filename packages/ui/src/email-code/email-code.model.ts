import type { EmailCodeForm } from "@repo/hooks/email-code-form";
import { schoolCodeSentLine, schoolResendWaitLine } from "@repo/validation";

export type EmailCodeProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** What the email is for, while the address is typed. */
  line?: string;
  field: { label: string; placeholder: string };
  form: EmailCodeForm;
  /** Its name in the record: "contact-email". */
  track: string;
};

/** Which of the two it is on, and the lines round what is typed. */
export const emailCodeDrawn = ({
  line,
  form: { sentTo, wait },
}: Pick<EmailCodeProps, "line" | "form">) => ({
  step: sentTo === null ? ("address" as const) : ("code" as const),
  says: sentTo === null ? line : schoolCodeSentLine(sentTo),
  wait: wait > 0 ? schoolResendWaitLine(wait) : null,
});
