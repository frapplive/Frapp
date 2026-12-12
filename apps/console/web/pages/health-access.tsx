import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useLocation } from "react-router";

import { postForm } from "../api.js";
import { Button } from "../kit/button.js";
import { Failed } from "../kit/failed.js";
import { readAnswer, confirmed, usePress, type Outcome } from "../kit/press.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { ACCESS_READ, GRANTED_PATH, SHELL_READ, WORK_READ, type AccessData, type AccessRow } from "../routes.js";
import { Header, useTitle } from "./health.js";

/**
 * Health › Access (#7600): what agents could not reach and went on without, one row per missing thing however many
 * accounts hit it, with where it is put right and Granted for whoever may grant it. What stopped an agent is on Work's
 * Needs you instead. No badge counts these rows. Every word comes from the server.
 */
export function AccessPage() {
  useTitle("Access");
  const client = useQueryClient();
  const { hash } = useLocation();
  const { data, isError } = useQuery(queryOf<AccessData>(ACCESS_READ));
  // Each Granted is a press of its own (kit/press.tsx, #7647): only its own button waits, and its toast says how it ended.
  const press = usePress();
  const ready = data !== undefined;

  // A link to one missing thing (`/health/access#gaps-connector-sentry`, from Starting agents) lands on its row.
  useEffect(() => {
    if (!ready || !hash) return;
    const found = document.getElementById(hash.slice(1));
    // jsdom has no layout, so a spec has nothing to scroll.
    if (found && typeof found.scrollIntoView === "function") found.scrollIntoView({ block: "center" });
  }, [hash, ready]);

  /** Granted: the missing thing was put right. The page and Work are read again in the background. */
  const grant = (row: AccessRow) => {
    if (!row.grant.length) return;
    void press.run(`grant-${row.key}`, `Granted: ${row.title}`, async (signal): Promise<Outcome> => {
      let outcome: Outcome;
      try {
        outcome = (await readAnswer(await postForm(GRANTED_PATH, { ids: row.grant.join(",") }, signal))).outcome;
      } catch {
        outcome = await confirmed(signal);
      }
      for (const read of [ACCESS_READ, WORK_READ, SHELL_READ]) void client.invalidateQueries({ queryKey: read.key });
      return outcome;
    });
  };

  return (
    <>
      <Header />
      <div className="col hp">
        <Failed failed={isError} />
        {data && !data.rows.length ? <p className="note">{data.empty}</p> : null}
        {data ? (
          <Section title="Went on without it">
            {data.rows.map((row) => (
              <Row
                key={row.key}
                id={row.key}
                mark={<StatusMark symbol="wt" word="Went on without it" />}
                title={row.href ? <Link to={row.href}>{row.title}</Link> : row.title}
                detail={`${row.detail} · ${row.place}`}
                end={
                  row.grant.length ? (
                    <Button quiet label={`Granted: ${row.title}`} onPress={() => grant(row)} pending={press.pending(`grant-${row.key}`)}>
                      Granted
                    </Button>
                  ) : null
                }
              />
            ))}
          </Section>
        ) : null}
      </div>
    </>
  );
}
