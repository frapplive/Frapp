#!/usr/bin/env node

// The list of schools and their .edu addresses (#8915):
// supabase/seed/school_email_domains.json, a domain and the
// `chapter_directory.university` names that use it. Printed as the body of
// the migration that applies it:
//
//   npm run migration:new -- school_email_domains
//   node scripts/school-email-domains.mjs >> supabase/migrations/<file>.sql
//
// The names were matched to two open lists and then read through by hand:
// JetBrains/swot (https://github.com/JetBrains/swot, MIT) and
// Hipo/university-domains-list
// (https://github.com/Hipo/university-domains-list, MIT). A few addresses that
// neither list has were added in that reading. A school left out still works:
// its people get their code, and approving its council adds the domain.

import { readFileSync } from "node:fs";
import { loadSeed } from "./lib/chapter-directory-seed.mjs";
import { isInvokedDirectly } from "./ci/lib/invoked-directly.mjs";

export const LIST_PATH = "supabase/seed/school_email_domains.json";
const LIST_URL = new URL(
  "../supabase/seed/school_email_domains.json",
  import.meta.url,
);

export function readList() {
  return JSON.parse(readFileSync(LIST_URL, "utf8"));
}

/** What is wrong with a list, given the directory's school names. */
export function listProblems(list, universities) {
  const problems = [];
  const domains = Object.keys(list);
  domains.forEach((domain, at) => {
    if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+edu$/.test(domain)) {
      problems.push(`${domain}: not a lower-case .edu domain`);
    }
    if (/(^|\.)(alum|alums|alumni|alumnae|alumnus)\./.test(domain)) {
      problems.push(`${domain}: a graduate's address doesn't prove a school`);
    }
    if (at > 0 && domains[at - 1] > domain) {
      problems.push(
        `${domain}: out of order, it goes before ${domains[at - 1]}`,
      );
    }
    const names = list[domain];
    if (!names.length) problems.push(`${domain}: no school`);
    if (new Set(names).size !== names.length) {
      problems.push(`${domain}: a school named twice`);
    }
    for (const name of names) {
      if (!universities.has(name)) {
        problems.push(`${domain}: "${name}" isn't in the chapter directory`);
      }
    }
  });
  return problems;
}

/** The migration's last statement. */
export function applySql(list) {
  const lines = Object.entries(list).map(
    ([domain, names]) =>
      `  ${JSON.stringify(domain)}: ${JSON.stringify(names)}`,
  );
  return `select public.apply_school_email_domains($list${"$"}{\n${lines.join(",\n")}\n}$list$::jsonb);\n`;
}

if (isInvokedDirectly(import.meta.url)) {
  const list = readList();
  const universities = new Set(
    loadSeed(process.cwd()).rows.map((row) => row.university),
  );
  const problems = listProblems(list, universities);
  if (problems.length) {
    console.error(`${LIST_PATH}:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  process.stdout.write(applySql(list));
}
