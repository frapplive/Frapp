import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { addressWith } from "@/lib/address/address";
import { PLACE_PATHS } from "../shell/pages";

const P = WEB_ADDRESS_PARAMS.rush;

/** What the address calls the link with no code, which has no id. */
const MAIN_LINK = "main";

/** Sign-ups is the view a link to its form or a code opens over. */
const signupsWith = (changes: Record<string, string>) =>
  addressWith(PLACE_PATHS.recruitment, { [P.view]: "signups", ...changes });

/** The sign-up form, to change what it asks. */
export const SIGNUP_FORM_ADDRESS = signupsWith({ [P.form]: "1" });

/** One of the form's codes, by its id; `null` is the link with no code. */
export const signupCodeAddress = (codeId: string | null): string =>
  signupsWith({ [P.code]: codeId ?? MAIN_LINK });

/** The code an address's `code=` names, as `RushSignupCode.id` has it. */
export const signupCodeId = (param: string): string | null =>
  param === MAIN_LINK ? null : param;
