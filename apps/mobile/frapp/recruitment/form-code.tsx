import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  FORM_CODE_WORDS as WORDS,
  interestFormUrl,
  useFormCode,
  type FormCode,
} from "@repo/hooks/form-code";
import { failureLine } from "@repo/hooks/error-copy";
import { useSignUpPage } from "@repo/hooks/use-interest-form";
import { size, useNarrowPhone } from "@repo/theme/phone";
import { CodeCard } from "@repo/ui/phone/code-card";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { safeFileStem, shareRemoteFile } from "@/lib/share-remote-file";
import type { BarMain } from "@repo/ui/phone/bar-main";
import { Button } from "@repo/ui/phone/button";
import { pressTag } from "@repo/ui/phone/press-name";
import { shareLink } from "../ui/share-link";
import { errorToast } from "@repo/ui/phone/toast";
import { CodeFullScreen, markOf } from "./code-full-screen";
import { CopyButton } from "@repo/ui/phone/copy-button";

/** A form's link in full. */
export const formUrl = (path: string) => interestFormUrl(webAppOrigin(), path);

/** One of the form's codes, on the web app's origin, where the form lives. */
export const useAppFormCode = (path: string, name: string) =>
  useFormCode({ origin: webAppOrigin(), path, name });

/** The bar's button on a page that shows a form's code. */
export const shareCode = (path: string): BarMain => ({
  label: WORDS.share,
  symbol: "share",
  onPress: () => shareLink(formUrl(path), WORDS.shareFailed),
});

/**
 * A sign-up form's code, a chapter's or a council's, held up at a table: the
 * card to scan it from, the whole screen to itself, and a page to print.
 */
export function FormCodeCard({
  name,
  path,
  labelId,
  above,
}: {
  /** Which code it is: the place it is for. */
  name: string;
  /** The form's path with its code (`interestFormPath`). */
  path: string;
  /** The code's id, null for the link with none. Left out, nothing prints. */
  labelId?: string | null;
  /** Which code shows, where there are several. */
  above?: ReactNode;
}) {
  const code = useAppFormCode(path, name);
  const narrow = useNarrowPhone();
  const [full, setFull] = useState(false);
  return (
    <View style={styles.inset}>
      <CodeCard
        title={code.line}
        link={code.link}
        above={above}
        code={{
          drawing: code.drawing,
          label: code.label,
          mark: markOf(code),
          size: narrow ? "small" : "phone",
        }}
        aroundCode={(drawn) => (
          // The button under it says the same to a screen reader.
          <Pressable
            {...pressTag(WORDS.fullScreen)}
            accessible={false}
            onPress={() => setFull(true)}
            style={styles.press}
          >
            {drawn}
          </Pressable>
        )}
        copy={
          <CopyButton
            value={code.url}
            label={WORDS.copyLink}
            failed={WORDS.copyFailed}
          />
        }
        actions={
          // On a narrow phone the words take the symbols' room.
          <>
            <View style={styles.action}>
              <Button
                wide
                symbol={narrow ? undefined : "fullScreen"}
                label={WORDS.fullScreen}
                onPress={() => setFull(true)}
              />
            </View>
            {labelId === undefined ? null : (
              <View style={styles.action}>
                <PrintButton
                  symbol={narrow ? undefined : "print"}
                  code={code}
                  name={name}
                  labelId={labelId}
                />
              </View>
            )}
          </>
        }
      />
      {full ? (
        <CodeFullScreen code={code} onClose={() => setFull(false)} />
      ) : null}
    </View>
  );
}

/** Hands the page to print to the phone's own sheet, which prints or sends it. */
function PrintButton({
  symbol,
  code,
  name,
  labelId,
}: {
  symbol?: "print";
  code: FormCode;
  name: string;
  labelId: string | null;
}) {
  const page = useSignUpPage();
  const [sharing, setSharing] = useState(false);
  const print = async () => {
    setSharing(true);
    try {
      const shared = await shareRemoteFile(
        {
          key: labelId ?? "form",
          url: await page.mutateAsync(labelId),
          name: `${safeFileStem(name) || "code"}.pdf`,
          mimeType: "application/pdf",
        },
        { folder: "sign-up-pages", dialogTitle: code.line },
      );
      if (!shared) errorToast({ line: WORDS.printFailed });
    } catch (error) {
      errorToast({ line: failureLine(error, WORDS.printFailed) });
    } finally {
      setSharing(false);
    }
  };
  return (
    <Button
      wide
      symbol={symbol}
      label={WORDS.print}
      pending={sharing}
      onPress={() => void print()}
    />
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  press: { width: "100%", alignItems: "center" },
  action: { flex: 1 },
});
