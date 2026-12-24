import { LEGAL_ACCEPTANCE_LABEL } from "@repo/validation";
import { PRIVACY_URL, TERMS_URL } from "../legal-links";
import { GateLink } from "./gate-frame";

const TERMS = "Terms of Service";
const PRIVACY = "Privacy Policy";

/**
 * The owner-approved sentence (`LEGAL_ACCEPTANCE_LABEL`) cut around its two
 * document names, so each can be a link without the wording being typed a
 * second time. `null` if the sentence ever stops naming both, in that order:
 * it is then shown whole, with no links, and the spec beside this fails.
 */
export function splitAcceptanceLabel(
  label: string = LEGAL_ACCEPTANCE_LABEL,
): [string, string, string] | null {
  const termsAt = label.indexOf(TERMS);
  const privacyAt = label.indexOf(PRIVACY);
  if (termsAt < 0 || privacyAt < termsAt + TERMS.length) return null;
  return [
    label.slice(0, termsAt),
    label.slice(termsAt + TERMS.length, privacyAt),
    label.slice(privacyAt + PRIVACY.length),
  ];
}

/**
 * The words of a checkbox that agrees to the Terms: the owner-approved
 * sentence with its two documents as links. Start a council draws it (#7695);
 * everywhere else the press beside `TermsLine` agrees.
 */
export function AcceptanceLabel() {
  const parts = splitAcceptanceLabel();
  return parts ? (
    <>
      {parts[0]}
      <GateLink href={TERMS_URL}>{TERMS}</GateLink>
      {parts[1]}
      <GateLink href={PRIVACY_URL}>{PRIVACY}</GateLink>
      {parts[2]}
    </>
  ) : (
    LEGAL_ACCEPTANCE_LABEL
  );
}
