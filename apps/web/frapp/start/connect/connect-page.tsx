"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { timing } from "@repo/theme/tokens";
import { START_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { FindLine, FindRow, FindWords } from "@repo/ui/web/find-card";
import { LinkButton } from "@repo/ui/web/link-button";
import { Menu } from "@repo/ui/web/menu";
import { dismissToast, toast } from "@repo/ui/web/toast";
import { Symbol } from "@repo/ui/web/symbol";
import { signInPath } from "@/lib/auth/redirect";
import { HOME_PATH } from "../../routes";
import { AwayProvider } from "../away";
import { Failed } from "../failed";
import { Card } from "../find/cards";
import { Stage, useAround } from "../stage";
import { Document, Later, Says, SmallPrint, TermsLine } from "../words";
import { YourMark } from "../your-mark";
import { type Connect, useConnect } from "./use-connect";
import { useRouter } from "@repo/ui/web/page-move";

/** What Supabase Auth's OAuth server calls the question it sends here. */
const REQUEST_PARAM = "authorization_id";

/**
 * Connecting a member's own Claude or ChatGPT to one of their chapters
 * (#8039), at the chapter's own house. The app sends the browser here through
 * Supabase Auth, and either answer sends it back. A phone's browser gets the
 * same page; there is no such screen in the phone app, since the app that asks
 * opens a browser.
 */
export function ConnectPage() {
  return (
    <Suspense>
      <Connecting />
    </Suspense>
  );
}

function Connecting() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const here = `${pathname}?${params}`;
  const connect = useConnect(params.get(REQUEST_PARAM), here);
  const { step, app, signedOut, failure } = connect;
  useFailureToast(failure, {
    track: failure?.track ?? "connect-app: answer failed",
    retry: () => failure?.again(),
  });

  // `proxy.ts` signs a visit in before it gets here: this is a session that
  // ended since.
  useEffect(() => {
    if (signedOut) router.replace(signInPath(here));
  }, [signedOut, here, router]);

  const title = {
    opening: START_WORDS.connect,
    unread: connect.unread?.title ?? "",
    over: START_WORDS.connectOver,
    unknown: START_WORDS.connectUnknown,
    refused: START_WORDS.connectRefused(app?.name ?? ""),
    ask: START_WORDS.connectTitle(app?.name ?? ""),
    done: START_WORDS.connected(app?.name ?? ""),
    declined: START_WORDS.closeTabTitle,
  }[step];
  return (
    <AwayProvider value={connect.away}>
      <Stage
        step={step}
        label={title}
        view={connect.house}
        brand="stays"
        layers={<Progress connect={connect} />}
      >
        <Words title={title} connect={connect} />
      </Stage>
    </AwayProvider>
  );
}

/**
 * The house shows that it is connecting. This says it: to a screen reader at
 * once, and on the page when a slow network leaves the lights waiting.
 */
function Progress({ connect: { app, connecting } }: { connect: Connect }) {
  const words = connecting && app ? START_WORDS.connecting(app.name) : null;
  useEffect(() => {
    if (!words) return;
    let id: number | undefined;
    const timer = setTimeout(() => {
      id = toast({
        line: words,
        track: "connect-app: still connecting",
        lasting: true,
      });
    }, timing.connectSlow);
    return () => {
      clearTimeout(timer);
      if (id !== undefined) dismissToast(id);
    };
  }, [words]);
  return (
    <p role="status" className="fr:sr-only">
      {words}
    </p>
  );
}

function Words({ title, connect }: { title: string; connect: Connect }) {
  const { step, app, chapter, unread, decline, wordsGone, email } = connect;
  const { beside } = useAround();
  if (wordsGone && !beside) return null;
  switch (step) {
    case "opening":
      return null;
    case "unread":
      return unread ? <Failed {...unread} /> : null;
    case "over":
    case "unknown":
      return (
        <>
          <Says
            title={title}
            line={step === "over" ? START_WORDS.connectOverLine : null}
          />
          <Button
            label={START_WORDS.openFrapp}
            variant="main"
            wide
            // The app's pages have a root of their own.
            onClick={() => window.location.assign(HOME_PATH)}
          />
        </>
      );
    case "done":
      return (
        <Says
          title={title}
          line={connect.tabStays ? START_WORDS.closeTab : null}
          stays
        />
      );
    case "declined":
      return <Says title={title} stays />;
    case "refused":
      // No account can connect an app Frapp doesn't offer yet.
      return app?.offered === false ? (
        <>
          <Says title={title} />
          <Button
            label={START_WORDS.backTo(app.name)}
            track="connect-app: back to the app"
            variant="main"
            wide
            onClick={decline}
          />
        </>
      ) : (
        <>
          <Says
            title={title}
            line={email ? START_WORDS.signedInAs(email) : null}
          />
          {chapter ? <Chapter connect={connect} fixed /> : null}
          <Button
            label={START_WORDS.switchAccount}
            variant="main"
            wide
            onClick={connect.switchAccount}
          />
          <Later
            label={START_WORDS.backTo(app?.name ?? "")}
            track="connect-app: back to the app"
            onClick={decline}
          />
        </>
      );
    case "ask":
      return app ? (
        <>
          <Says title={title} />
          <Chapter connect={connect} />
          <Account connect={connect} />
          <Reads recruitment={connect.recruitment} />
          <Button
            label={START_WORDS.connect}
            variant="main"
            wide
            onClick={connect.connect}
          />
          <Later label={START_WORDS.notNow} onClick={decline} />
          <SmallPrint>
            {START_WORDS.connectTerms.lead(app.name)}
            <Document href={app.terms}>
              {START_WORDS.connectTerms.terms}
            </Document>
            {START_WORDS.connectTerms.middle}
            <Document href={app.privacy}>
              {START_WORDS.connectTerms.privacy}
            </Document>
            {START_WORDS.connectTerms.tail}
            <br />
            {START_WORDS.connectReturn(app.site)}
          </SmallPrint>
          {connect.termsDue ? <TermsLine /> : null}
        </>
      ) : null;
  }
}

/** Whose account it is, and the way to another. */
function Account({ connect: { email, switchAccount } }: { connect: Connect }) {
  if (!email) return null;
  return (
    <p className="fr:m-0 fr:flex fr:flex-wrap fr:gap-x-2 fr:px-1 fr:text-meta fr:text-text-muted">
      <span className="fr:wrap-anywhere">{email}</span>
      <LinkButton
        tone="words"
        underlined
        size="meta"
        label={START_WORDS.switchAccount}
        onClick={switchAccount}
      />
    </p>
  );
}

/** The chapter it is for. In several, a press changes it, and the house. */
function Chapter({
  connect: { chapter, chapters, pick },
  fixed = false,
}: {
  connect: Connect;
  fixed?: boolean;
}) {
  if (!chapter) return null;
  const { id, name, school } = chapter;
  const words = (
    <>
      <YourMark chapter={chapter} />
      <FindWords title={name} detail={school} />
    </>
  );
  if (fixed || chapters.length < 2) {
    return (
      <Card>
        <FindLine>{words}</FindLine>
      </Card>
    );
  }
  return (
    <Card>
      <Menu
        label={START_WORDS.changeChapter}
        align="start"
        entries={chapters.map((other) => ({
          label: other.name,
          track: "connect-app: pick a chapter",
          detail: other.school,
          mark: <YourMark chapter={other} size="small" />,
          checked: other.id === id,
          onSelect: () => pick(other.id),
        }))}
        trigger={
          <FindRow
            track="connect-app: change chapter"
            label={`${START_WORDS.changeChapter}: ${name}, ${school}`}
          >
            {words}
            <span className="fr:flex fr:text-text-faint">
              <Symbol name="expand" size="regular" />
            </span>
          </FindRow>
        }
      />
    </Card>
  );
}

/** What the app can read of the chapter, and what it never can. */
function Reads({ recruitment }: { recruitment: string }) {
  return (
    <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1.5 fr:px-1 fr:py-0 fr:text-body">
      {START_WORDS.connectReads.map((line) => (
        <li key={line} className="fr:flex fr:items-center fr:gap-2.5">
          <span className="fr:flex fr:text-ok">
            <Symbol name="check" size="regular" />
          </span>
          <span className="fr:text-text">{line}</span>
        </li>
      ))}
      <li className="fr:flex fr:items-start fr:gap-2.5 fr:text-text-muted">
        <span className="fr:flex fr:shrink-0 fr:text-text-faint">
          <Symbol name="minus" size="regular" />
        </span>
        {START_WORDS.connectNever(recruitment)}
      </li>
    </ul>
  );
}
