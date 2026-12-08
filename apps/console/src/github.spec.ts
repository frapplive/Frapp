import { describe, expect, it, vi } from "vitest";

import { commitUrl, createGithub } from "./github.js";

const SHA = (letter: string) => letter.repeat(40);
const RUN = "https://github.com/frapplive/Frapp/actions/runs/47207219371/job/144638490788";

/** GitHub as Health reads it: deployments by environment, and each one's statuses, newest first. */
function fakeGithub(statuses: Record<number, { state: string; log_url?: string | null; target_url?: string | null }[] | "fail">) {
  const asked: string[] = [];
  const fetchImpl = (async (input: string | URL) => {
    const url = new URL(String(input));
    asked.push(url.pathname + url.search);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.pathname.endsWith("/deployments")) {
      const env = url.searchParams.get("environment");
      expect(url.searchParams.get("per_page")).toBe("30");
      return json(
        env === "staging"
          ? [
              // A nightly backup at the commit already out, after the release's two jobs.
              { id: 11, sha: SHA("a"), created_at: "2026-12-08T07:00:00Z" },
              { id: 10, sha: SHA("a"), created_at: "2026-12-08T05:55:40Z" },
              { id: 1, sha: SHA("a"), created_at: "2026-12-08T05:55:25Z" },
              { id: 2, sha: SHA("b"), created_at: "2026-12-08T04:00:00Z" },
              { id: 3, sha: SHA("c"), created_at: "2026-12-08T03:00:00Z" },
            ]
          : env === "production"
            ? [
                // Waiting for approval: not what production runs.
                { id: 20, sha: SHA("e"), created_at: "2026-12-08T05:00:00Z" },
                { id: 21, sha: SHA("f"), created_at: "2026-12-07T05:00:00Z" },
              ]
            : [],
      );
    }
    const status = /\/deployments\/(\d+)\/statuses$/.exec(url.pathname);
    if (status) {
      expect(url.searchParams.get("per_page")).toBe("1");
      const answer = statuses[Number(status[1])] ?? [];
      return answer === "fail" ? json({}, 500) : json(answer);
    }
    if (url.pathname.endsWith("/runs")) return json({ workflow_runs: [] });
    if (url.pathname.includes("/compare/")) return json({ ahead_by: 3 });
    return json([]);
  }) as typeof fetch;
  return { asked, fetchImpl };
}

describe("Health's deploys from GitHub", () => {
  it("links each deploy to its run: the status's log, else its target, else the commit; and says how it went", async () => {
    let clock = new Date("2026-12-08T06:00:00Z");
    const { asked, fetchImpl } = fakeGithub({
      1: [{ state: "in_progress", log_url: RUN, target_url: RUN }],
      2: [{ state: "failure", log_url: null, target_url: "https://vercel.com/frapp/web/abc" }],
      3: [{ state: "success", log_url: "javascript:alert(1)" }],
      20: [{ state: "waiting", log_url: RUN }],
      21: [{ state: "inactive", log_url: RUN }],
    });
    const github = createGithub({ fetchImpl, now: () => clock });
    const read = (await github.health()).data;
    // One row a commit, from its first record: the backup and the release's second job are not rows.
    expect(read?.stagingRecent.map((deploy) => [deploy.id, deploy.state, deploy.href])).toEqual([
      [1, "deploying", RUN],
      [2, "failed", "https://vercel.com/frapp/web/abc"],
      // Only an https link is followed; anything else is the commit.
      [3, "deployed", commitUrl(SHA("c"))],
    ]);
    expect(read?.staging?.id).toBe(1);
    expect(read?.productionRecent.map((deploy) => deploy.state)).toEqual(["deploying", "deployed"]);
    // What waits is counted from the newest deploy that went out, not the one waiting for approval.
    expect(asked.filter((path) => path.includes("/compare/"))).toEqual([`/repos/frapplive/Frapp/compare/${SHA("f")}...main`]);

    // Read again past the fifteen minutes: a settled deploy's status is not asked for twice.
    clock = new Date("2026-12-08T06:20:00Z");
    const before = asked.length;
    // The answer kept is shown at once, and the new one is read behind it.
    await github.health();
    const statusesAgain = () => asked.slice(before).filter((path) => path.includes("/statuses")).map((path) => /deployments\/(\d+)/.exec(path)?.[1]);
    await vi.waitFor(() => expect(statusesAgain()).toEqual(["1", "20"]));
  });

  it("keeps the last answer and says why when GitHub refuses a deploy's status", async () => {
    const { fetchImpl } = fakeGithub({ 1: "fail" });
    const read = await createGithub({ fetchImpl }).health();
    expect([read.data, read.problem]).toEqual([null, "GitHub answered HTTP 500"]);
  });
});
