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
      expect(url.searchParams.get("per_page")).toBe("5");
      return json(
        env === "staging"
          ? [
              { id: 1, sha: SHA("a"), created_at: "2026-12-08T05:55:25Z" },
              { id: 2, sha: SHA("b"), created_at: "2026-12-08T04:00:00Z" },
              { id: 3, sha: SHA("c"), created_at: "2026-12-08T03:00:00Z" },
              { id: 4, sha: SHA("d"), created_at: "2026-12-08T02:00:00Z" },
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
      4: "fail",
    });
    const github = createGithub({ fetchImpl, now: () => clock });
    const read = (await github.health()).data;
    expect(read?.stagingRecent.map((deploy) => [deploy.id, deploy.state, deploy.href])).toEqual([
      [1, "deploying", RUN],
      [2, "failed", "https://vercel.com/frapp/web/abc"],
      // Only an https link is followed; anything else is the commit.
      [3, "deployed", commitUrl(SHA("c"))],
      // A status that could not be read still lists the deploy, with its commit.
      [4, "unknown", commitUrl(SHA("d"))],
    ]);
    expect(read?.staging?.id).toBe(1);
    expect(read?.production).toBeNull();
    expect(read?.productionRecent).toEqual([]);

    // Read again past the fifteen minutes: a settled deploy's status is not asked for twice.
    clock = new Date("2026-12-08T06:20:00Z");
    const before = asked.length;
    // The answer kept is shown at once, and the new one is read behind it.
    await github.health();
    const statusesAgain = () => asked.slice(before).filter((path) => path.includes("/statuses")).map((path) => /deployments\/(\d+)/.exec(path)?.[1]);
    await vi.waitFor(() => expect(statusesAgain()).toEqual(["1", "4"]));
  });
});
