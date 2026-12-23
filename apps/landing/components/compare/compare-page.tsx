import Link from "next/link";
import { Crest } from "../site/crest";
import { FlipButton, FrappCard } from "../site/frapp-card";
import { PageLink } from "../site/recorded-link";
import { SiteShell } from "../site/site-shell";
import { ROUTES } from "../../lib/site";
import { Glow } from "../site/glow";

/*
 * The compare pages (#6538), from the canvas's `VsGroupMe` and `VsDiscord`
 * boards (Paul called them good 2026-12-01). The cards draw Frapp's own
 * features; the table is ticks only, and keeps the rows the other app wins.
 * Each competitor row was checked against its own help pages: GroupMe
 * topics, calendar events, polls, pins and SMS
 * (support.microsoft.com/groupme), Discord threads, roles, polls, events,
 * voice and bots (support.discord.com). GroupMe has desktop apps, so there
 * is no desktop row.
 */

export type Other = "groupme" | "discord";

type Row = { label: string; other: boolean; frapp: boolean };

const FRAPP_ONLY: Row[] = [
  { label: "Required events, with attendance", other: false, frapp: true },
  { label: "Tasks with an owner and a due date", other: false, frapp: true },
  {
    label: "Meeting minutes, drafted from a recording",
    other: false,
    frapp: true,
  },
  { label: "Documents in folders", other: false, frapp: true },
  { label: "Answers from the chapter's records", other: false, frapp: true },
];

const PAGES: Record<
  Other,
  { name: string; title: string; lead: string; rows: Row[] }
> = {
  groupme: {
    name: "GroupMe",
    title: "Frapp and GroupMe",
    lead: "The group chat works the way you know. Attendance, the tasks, the minutes, the documents and the answers are new.",
    rows: [
      { label: "Group chat and direct messages", other: true, frapp: true },
      {
        label: "A topic or channel for each subject",
        other: true,
        frapp: true,
      },
      { label: "Pinned messages and polls", other: true, frapp: true },
      { label: "Events on a calendar", other: true, frapp: true },
      ...FRAPP_ONLY,
      {
        label: "Chatting by text message, without the app",
        other: true,
        frapp: false,
      },
    ],
  },
  discord: {
    name: "Discord",
    title: "Frapp and Discord",
    lead: "The channels work the way you know. The calendar, the tasks, the minutes, the documents and the answers are new.",
    rows: [
      { label: "Channels and direct messages", other: true, frapp: true },
      { label: "Threads, reactions and pins", other: true, frapp: true },
      {
        label: "Roles that decide who sees a channel",
        other: true,
        frapp: true,
      },
      { label: "Polls", other: true, frapp: true },
      { label: "Events", other: true, frapp: true },
      ...FRAPP_ONLY,
      { label: "Voice channels and screen sharing", other: true, frapp: false },
      { label: "Bots", other: true, frapp: false },
    ],
  },
};

export const COMPARE_PAGES = PAGES;

function Tick({ on }: { on: boolean }) {
  if (!on) {
    return (
      <>
        <span aria-hidden="true">&ndash;</span>
        <span className="sr-only">No</span>
      </>
    );
  }
  return (
    <>
      <span className="ok" aria-hidden="true">
        <svg
          viewBox="0 0 16 16"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
      </span>
      <span className="sr-only">Yes</span>
    </>
  );
}

export function ComparePage({ other }: { other: Other }) {
  const page = PAGES[other];
  return (
    <SiteShell>
      <section className="wrap vs-head" aria-labelledby="vs-title">
        <nav className="seg" aria-label="Compare with">
          {(["groupme", "discord"] as const).map((o) => (
            <PageLink
              key={o}
              surface="page"
              href={
                o === "groupme" ? ROUTES.compareGroupMe : ROUTES.compareDiscord
              }
              aria-current={o === other ? "page" : undefined}
            >
              {PAGES[o].name}
            </PageLink>
          ))}
        </nav>
        <h1 className="d" id="vs-title">
          {page.title}
        </h1>
        <p>{page.lead}</p>
      </section>

      <section className="wrap vs-has" aria-labelledby="vs-has-title">
        <h2 className="d" id="vs-has-title">
          What Frapp has that {page.name} does not.
        </h2>
        <div className="bento">
          <div className="bc wide">
            <Glow
              style={{
                width: 420,
                height: 420,
                right: -140,
                top: -240,
                background: "#4b3b86",
                opacity: 0.8,
              }}
            />
            <div>
              <h3>
                <Link href="/events">Required events</Link>
              </h3>
              <p>
                Mark a meeting required for the roles you choose. Attendance is
                kept on the event.
              </p>
            </div>
            <div className="ob">
              <div className="mid" style={{ justifyContent: "space-between" }}>
                <div>
                  <div className="h">Weekly meeting</div>
                  <div className="s">
                    Sunday, December 6 ·{" "}
                    <span style={{ whiteSpace: "nowrap" }}>7:00 PM</span>
                  </div>
                </div>
                <span className="tg">Required</span>
              </div>
              <div className="cnt">
                <div>
                  <b>44</b>
                  <span>here</span>
                </div>
                <div>
                  <b>3</b>
                  <span>excused</span>
                </div>
                <div>
                  <b>1</b>
                  <span>not here</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bc wide">
            <Glow
              style={{
                width: 420,
                height: 420,
                right: -160,
                bottom: -260,
                background: "#8f4e3d",
                opacity: 0.6,
              }}
            />
            <div>
              <h3>
                <Link href="/tasks">Tasks</Link>
              </h3>
              <p>
                For a committee, for one person, or for whoever claims it. Each
                has a due date.
              </p>
            </div>
            <div>
              <div className="ob tk">
                <div className="h">Book the hall</div>
                <div className="s">Social committee · Due Friday</div>
              </div>
              <div className="ob tk">
                <div className="h">Send invitations</div>
                <div className="s">Miles Guerrero · Due March 1</div>
              </div>
              <div className="ob tk">
                <div className="h">Pick up the banner</div>
                <div className="mid" style={{ gap: 10 }}>
                  <span className="s">Up for grabs</span>
                  <FlipButton label="Claim" done="Yours" />
                </div>
              </div>
            </div>
          </div>

          <div className="bc tall">
            <Glow
              style={{
                width: 380,
                height: 380,
                left: -160,
                bottom: -220,
                background: "#4b3b86",
                opacity: 0.6,
              }}
            />
            <h3>
              <Link href="/minutes">Meetings</Link>
            </h3>
            <p>
              Record the meeting, and Frapp drafts the minutes. Everybody who
              said they&apos;d do something gets a task when they&apos;re
              posted.
            </p>
            <FrappCard title="Frapp found four tasks in it">
              <div className="fr">
                <div>
                  <div className="h">Ask if the alumni house is free</div>
                  <div className="s">Jordan Ellis · Due Friday</div>
                </div>
              </div>
              <div className="fr">
                <div>
                  <div className="h">Fix the back steps</div>
                  <div className="s">Tess Vaughn · Due April 10</div>
                </div>
              </div>
            </FrappCard>
          </div>

          <div className="bc tall">
            <Glow
              style={{
                width: 380,
                height: 380,
                right: -160,
                bottom: -220,
                background: "#23636e",
                opacity: 0.6,
              }}
            />
            <h3>
              <Link href="/documents">Documents</Link>
            </h3>
            <p>Folders, each open to the people it is for.</p>
            <div className="bc-list">
              {[
                ["Bylaws", "Everyone"],
                ["Budget", "Cabinet"],
                ["Recruitment", "Recruitment committee"],
              ].map(([f, who]) => (
                <div key={f} className="ob tk">
                  <div className="h">{f}</div>
                  <div className="s">{who}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bc tall">
            <Glow
              style={{
                width: 380,
                height: 380,
                right: -140,
                top: -220,
                background: "#8f4e3d",
                opacity: 0.5,
              }}
            />
            <h3>
              <Link href="/ask">Ask</Link>
            </h3>
            <p>Answered from the chapter&apos;s own records.</p>
            <FrappCard title="Frapp answered from the minutes">
              <div className="you">when is grad dinner</div>
              <div className="ft" style={{ marginTop: 10 }}>
                April 18. The hall is not booked yet.
              </div>
              <div className="fa" style={{ marginTop: 12 }}>
                <span className="src">Minutes, November 22</span>
              </div>
            </FrappCard>
          </div>
        </div>
      </section>

      <section className="wrap vs-table" aria-labelledby="vs-table-title">
        <h2 className="d" id="vs-table-title">
          Side by side.
        </h2>
        <table className="tt">
          <thead>
            <tr className="tr th">
              <th scope="col">
                <span className="sr-only">Feature</span>
              </th>
              <th scope="col">{page.name}</th>
              <th scope="col">
                <span className="mk">
                  <Crest />
                  Frapp
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((r) => (
              <tr key={r.label} className="tr">
                <th scope="row">{r.label}</th>
                <td>
                  <Tick on={r.other} />
                </td>
                <td className="frc">
                  <Tick on={r.frapp} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </SiteShell>
  );
}
