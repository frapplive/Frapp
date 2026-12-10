import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";

import { postForm } from "../api.js";
import { Button } from "../kit/button.js";
import { Failed } from "../kit/failed.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { ACCESS_READ, GRANTED_PATH, SHELL_READ, WORK_READ, type AccessData, type AccessRow, type CardReply } from "../routes.js";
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
  const [granting, setGranting] = useState<string | null>(null);
  const [said, setSaid] = useState<{ bad: boolean; words: string } | null>(null);
  const ready = data !== undefined;

  // A link to one missing thing (`/health/access#gaps-connector-sentry`, from Starting agents) lands on its row.
  useEffect(() => {
    if (!ready || !hash) return;
    const found = document.getElementById(hash.slice(1));
    // jsdom has no layout, so a spec has nothing to scroll.
    if (found && typeof found.scrollIntoView === "function") found.scrollIntoView({ block: "center" });
  }, [hash, ready]);

  const grant = async (row: AccessRow) => {
    if (granting !== null || !row.grant.length) return;
    setGranting(row.key);
    setSaid(null);
    try {
      const response = await postForm(GRANTED_PATH, { ids: row.grant.join(",") });
      const body = (await response.json().catch(() => null)) as CardReply | null;
      if (response.ok && body && "notice" in body) setSaid({ bad: false, words: body.notice ?? "" });
      else setSaid({ bad: true, words: `Not marked granted. ${body && "problem" in body ? body.problem : `The console answered ${response.status}.`}` });
    } catch {
      setSaid({ bad: true, words: "Not marked granted. The console did not answer." });
    }
    await Promise.all([client.invalidateQueries({ queryKey: ACCESS_READ.key }), client.invalidateQueries({ queryKey: WORK_READ.key }), client.invalidateQueries({ queryKey: SHELL_READ.key })]);
    setGranting(null);
  };

  return (
    <>
      <Header />
      <div className="col hp">
        <Failed failed={isError} />
        {said ? (
          <p className={`note${said.bad ? " bad" : ""}`} role={said.bad ? "alert" : "status"}>
            {said.words}
          </p>
        ) : null}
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
                    <Button quiet label={`Granted: ${row.title}`} onPress={() => void grant(row)} disabled={granting !== null}>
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
