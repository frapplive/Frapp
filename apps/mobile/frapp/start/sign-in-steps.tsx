import { type ReactNode, useRef, useState } from "react";
import { Platform, StyleSheet, type TextInput, View } from "react-native";
import type { RecordInviteStep } from "@repo/hooks";
import { EMAIL_CODE_LENGTH } from "@repo/hooks/auth-error-copy";
import { countdownClock } from "@repo/hooks/sign-in";
import { houseAtSignIn } from "@repo/hooks/start-house";
import {
  type SignInFlow,
  type SignInProvider,
  useSignInFlow,
} from "@repo/hooks/use-sign-in-flow";
import type { HouseView } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import {
  describeOAuthKickoffError,
  signInProviderLayout,
} from "@/lib/auth-providers";
import { useAuthSession } from "@/lib/auth-session";
import { space } from "../theme";
import { Button } from "../ui/button";
import { CodeBoxes } from "../ui/code-boxes";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { clearFailure, errorToast } from "../ui/toast";
import { FieldRelay, Stage } from "./stage";
import { Later, Refused, Says, TermsLine } from "./words";

/** Apple or Google didn't open, until another try or another way in. */
const PROVIDER_FAILED = "sign-in: provider failed";

/** Signing in (`useSignInFlow`), through this phone's session. */
export function usePhoneSignIn({
  screen,
  onStart,
  record,
  startAt,
}: {
  /** The route, for a failure report. */
  screen: string;
  onStart?: () => void;
  record?: RecordInviteStep;
  startAt?: "ways" | "password";
}): SignInFlow {
  const session = useAuthSession();
  const flow = useSignInFlow({
    calls: {
      // Signed in, or the provider's page was closed: the session decides.
      withProvider: async (provider) => {
        clearFailure(PROVIDER_FAILED);
        await session.signInWithOAuthProvider(provider);
        return "done";
      },
      sendCode: (email) => session.sendEmailCode({ email, screen }),
      checkCode: (email, code) =>
        session.verifyEmailCode({ email, code, screen }),
      sendConfirmation: (email) => session.resendConfirmation({ email }),
      withPassword: (email, password) =>
        session.signInWithPassword({ email, password }),
    },
    describeProviderError: describeOAuthKickoffError,
    // The session has reported it (#3832).
    onProviderFailed: (line) => errorToast({ line, track: PROVIDER_FAILED }),
    onStart,
    record,
    startAt,
  });
  useFailureToast(flow.failure, {
    track:
      flow.stage === "code"
        ? "sign-in: code step failed"
        : "sign-in: email step failed",
    retry: flow.tryAgain,
  });
  return flow;
}

const PROVIDER_WORDS: Record<SignInProvider, string> = {
  apple: START_WORDS.apple,
  google: START_WORDS.google,
};

/**
 * Signing in at a house: the ways in from across the street, then the address
 * and its code (or a password) up at the door. Frapp's own house, or the house
 * of the chapter an invite is to, with the invite said over the ways in
 * (`first`).
 */
export function SignInSteps({
  flow,
  house,
  label = START_WORDS.signInLabel,
  first,
  back = null,
}: {
  flow: SignInFlow;
  house: HouseView;
  label?: string;
  first?: ReactNode;
  /** Out of the ways in. */
  back?: (() => void) | null;
}) {
  const { stage } = flow;
  const says = stepSays(flow);
  return (
    <Stage
      step={stage}
      label={says?.title ?? label}
      view={houseAtSignIn(house, flow)}
      brand={stage === "ways"}
      // A send or a check on its way finishes first.
      back={stage === "ways" ? back : () => flow.back?.()}
    >
      {says ? <Says stays title={says.title} line={says.line} /> : first}
      <FieldRelay at={stage}>
        {(at) =>
          at === "ways" ? (
            <WaysIn flow={flow} />
          ) : at === "code" ? (
            <Code flow={flow} />
          ) : (
            <Address flow={flow} withPassword={at === "password"} />
          )
        }
      </FieldRelay>
    </Stage>
  );
}

function stepSays({ stage, sent }: SignInFlow) {
  switch (stage) {
    case "ways":
      return null;
    case "email":
      return { title: START_WORDS.emailTitle, line: null };
    case "password":
      return { title: START_WORDS.passwordTitle, line: null };
    case "code": {
      const to = sent?.to ?? "";
      return sent?.confirm
        ? { title: START_WORDS.confirmTitle, line: START_WORDS.confirmLine(to) }
        : { title: START_WORDS.codeTitle, line: START_WORDS.codeLine(to) };
    }
  }
}

/**
 * Apple first on an iPhone (App Store Guideline 4.8). Elsewhere Apple is only a
 * browser page, so Android offers Google and the code, with Apple behind a
 * quiet option for an account made on an iPhone (`signInProviderLayout`).
 */
function WaysIn({ flow }: { flow: SignInFlow }) {
  const { isConfigured } = useAuthSession();
  const [others, setOthers] = useState(false);
  const layout = signInProviderLayout(Platform.OS);
  const providers = [
    layout.primary,
    layout.secondary,
    others ? layout.tucked : null,
  ].filter((provider) => provider !== null);
  const held = !isConfigured || flow.doing !== null;
  return (
    <>
      {isConfigured ? null : <Refused>{NOT_CONFIGURED}</Refused>}
      <View style={styles.ways}>
        {providers.map((provider, index) => (
          <Button
            key={provider}
            wide
            variant={index === 0 ? "main" : "quiet"}
            label={PROVIDER_WORDS[provider]}
            brand={provider}
            pending={held}
            onPress={() => flow.pick(provider)}
          />
        ))}
        <Button
          wide
          label={START_WORDS.email}
          symbol="email"
          pending={held}
          onPress={flow.withEmail}
        />
      </View>
      {layout.tucked && !others ? (
        <Later
          label={START_WORDS.otherWays}
          held={held}
          onPress={() => setOthers(true)}
        />
      ) : null}
      <TermsLine />
    </>
  );
}

/** Said when this build has no Supabase keys. */
const NOT_CONFIGURED =
  "EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are not set for this build, so sign-in is unavailable.";

/** The address, for a code or with a password. */
function Address({
  flow,
  withPassword,
}: {
  flow: SignInFlow;
  withPassword: boolean;
}) {
  const passwordField = useRef<TextInput>(null);
  // An address typed for a code is still there: the password is what is left.
  const [toPassword] = useState(withPassword && flow.email !== "");
  const { doing } = flow;
  const pending = doing === "email" || doing === "password";
  return (
    <>
      <Field label={START_WORDS.emailLabel}>
        <TextField
          value={flow.email}
          autoFocus={!toPassword}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType={withPassword ? "username" : "emailAddress"}
          returnKeyType={withPassword ? "next" : "send"}
          // The keyboard stays up through the send, for the code.
          submitBehavior="submit"
          onChangeText={flow.typeEmail}
          onSubmitEditing={
            withPassword ? () => passwordField.current?.focus() : flow.submit
          }
        />
      </Field>
      {withPassword ? (
        <Field label={START_WORDS.passwordLabel}>
          <TextField
            ref={passwordField}
            value={flow.password}
            autoFocus={toPassword}
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            secureTextEntry
            returnKeyType="go"
            submitBehavior="submit"
            onChangeText={flow.typePassword}
            onSubmitEditing={flow.submit}
          />
        </Field>
      ) : null}
      <Refused>{flow.error}</Refused>
      <Button
        wide
        variant="main"
        label={withPassword ? START_WORDS.signIn : START_WORDS.sendCode}
        pending={pending}
        onPress={flow.submit}
      />
      {withPassword ? null : (
        <Later
          label={START_WORDS.havePassword}
          held={pending}
          onPress={flow.withPassword}
        />
      )}
    </>
  );
}

/** The six digits, checked as the last one goes in, and another email. */
function Code({ flow }: { flow: SignInFlow }) {
  const { seconds, doing } = flow;
  return (
    <>
      <CodeBoxes
        autoFocus
        value={flow.code}
        onChange={flow.typeCode}
        length={EMAIL_CODE_LENGTH}
        label={START_WORDS.codeLabel}
        checking={doing === "check"}
        wrong={flow.wrongCodes}
      />
      <Refused>{flow.error ?? flow.notice}</Refused>
      <Later
        label={
          seconds > 0
            ? START_WORDS.sendAgainIn(countdownClock(seconds))
            : START_WORDS.sendAgain
        }
        track={START_WORDS.sendAgain}
        held={seconds > 0 || doing !== null}
        onPress={flow.sendAgain}
      />
    </>
  );
}

const styles = StyleSheet.create({ ways: { gap: space[3] } });
