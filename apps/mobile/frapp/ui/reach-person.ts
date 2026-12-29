import { Linking } from "react-native";
import { MEMBER_CONTACT_COPY as COPY } from "@repo/validation";
import { errorToast } from "@repo/ui/phone/toast";

const FAILED = {
  tel: { line: COPY.callFailed, track: "reach person: call failed" },
  sms: { line: COPY.textFailed, track: "reach person: text failed" },
  mailto: { line: COPY.emailFailed, track: "reach person: email failed" },
} as const;

/** Where somebody is reached: a number or an email, after its scheme. */
export type PersonAddress = `${keyof typeof FAILED}:${string}`;

/**
 * Opens the phone's own calling, texting or email app on somebody, and says
 * so when there is none to open.
 */
export function reachPerson(address: PersonAddress) {
  const scheme = address.slice(0, address.indexOf(":")) as keyof typeof FAILED;
  void Linking.openURL(address).catch(() => errorToast(FAILED[scheme]));
}
