#!/usr/bin/env node
// Converts API files from Nest's HTTP exceptions to the domain errors in
// `apps/api/src/domain/errors/domain-error.ts` (#7760, plan 353;
// `spec/engineering.md` § 3).
//
//   node scripts/codemods/domain-errors.mjs <file|dir>...   rewrite in place
//   node scripts/codemods/domain-errors.mjs --dry <file|dir>...
//   node scripts/codemods/domain-errors.mjs --stdin <name>  text in, text out
//
// It is re-runnable: a converted file has nothing left to rewrite, so an open
// API PR converts itself with one run after `npm run merge:main`. Give it a
// service and its spec together, so the spec's `toThrow(NotFoundException)`
// becomes `toThrow(NotFoundError)` in the same pass.
//
// It rewrites only what it can prove from the syntax:
//   - the exception classes imported from '@nestjs/common', at every use:
//     `new X(…)`, `instanceof X`, `toThrow(X)`, a type `: X`;
//   - `new HttpException(body, HttpStatus.<NAME>[, options])` and the same
//     with a numeric status, when the status has a domain error;
//   - `.getResponse()` on a value it can see is one of those, to `.response`.
// Anything else that names a Nest exception (an `HttpException` built with a
// status it can't read, `instanceof HttpException`, `getStatus()`) is listed
// for a hand fix, with its line, and left alone. Guards, pipes, middleware and
// the filter keep Nest's exceptions: don't run it on them.

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const DOMAIN_MODULE = "#domain/errors/domain-error";

/** Nest class → the domain error that replaces it. */
export const CLASS_MAP = {
  BadRequestException: "InvalidInputError",
  UnauthorizedException: "UnauthenticatedError",
  ForbiddenException: "NotAllowedError",
  NotFoundException: "NotFoundError",
  ConflictException: "ConflictError",
  GoneException: "GoneError",
  InternalServerErrorException: "InternalFaultError",
  BadGatewayException: "UpstreamError",
  ServiceUnavailableException: "UnavailableError",
};

/** `HttpStatus` member, or its number, → the domain error for that status. */
const STATUS_MAP = {
  BAD_REQUEST: "InvalidInputError",
  UNAUTHORIZED: "UnauthenticatedError",
  FORBIDDEN: "NotAllowedError",
  NOT_FOUND: "NotFoundError",
  CONFLICT: "ConflictError",
  GONE: "GoneError",
  TOO_MANY_REQUESTS: "RateLimitedError",
  INTERNAL_SERVER_ERROR: "InternalFaultError",
  BAD_GATEWAY: "UpstreamError",
  SERVICE_UNAVAILABLE: "UnavailableError",
};
const STATUS_NUMBER = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  410: "GONE",
  429: "TOO_MANY_REQUESTS",
  500: "INTERNAL_SERVER_ERROR",
  502: "BAD_GATEWAY",
  503: "SERVICE_UNAVAILABLE",
};

/**
 * Rewrite one file's text. Returns the new text, and the uses it left for a
 * hand fix as `{ line, text, why }`.
 */
export function transform(text, fileName = "file.ts") {
  const sf = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const edits = [];
  const handFix = [];
  const used = new Set();
  const lineOf = (node) =>
    sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const note = (node, why) =>
    handFix.push({
      line: lineOf(node),
      text: node.getText(sf).split("\n")[0],
      why,
    });

  // The Nest import and which of its names this file uses.
  const nestImports = sf.statements.filter(
    (s) =>
      ts.isImportDeclaration(s) &&
      ts.isStringLiteral(s.moduleSpecifier) &&
      s.moduleSpecifier.text === "@nestjs/common" &&
      s.importClause?.namedBindings &&
      ts.isNamedImports(s.importClause.namedBindings) &&
      !s.importClause.isTypeOnly,
  );
  const local = new Map(); // local name → imported name
  for (const decl of nestImports) {
    for (const el of decl.importClause.namedBindings.elements) {
      const imported = (el.propertyName ?? el.name).text;
      if (imported in CLASS_MAP || imported === "HttpException") {
        local.set(el.name.text, imported);
      }
    }
  }
  if (local.size === 0) return { text, handFix, changed: false };

  const isDeclarationName = (node) =>
    ts.isImportSpecifier(node.parent) ||
    (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) ||
    (ts.isPropertyAssignment(node.parent) && node.parent.name === node) ||
    (ts.isQualifiedName(node.parent) && node.parent.right === node);

  /** The class a `new HttpException(…)` stands for, or undefined. */
  function httpExceptionTarget(call) {
    const status = call.arguments?.[1];
    if (!status) return undefined;
    if (
      ts.isPropertyAccessExpression(status) &&
      ts.isIdentifier(status.expression) &&
      status.expression.text === "HttpStatus"
    ) {
      return STATUS_MAP[status.name.text];
    }
    if (ts.isNumericLiteral(status)) {
      return STATUS_MAP[STATUS_NUMBER[status.text]];
    }
    return undefined;
  }

  /** Identifiers that hold a converted exception, so `.getResponse()` on them is safe. */
  const knownVars = new Set();

  function visit(node) {
    if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      local.get(node.expression.text) === "HttpException"
    ) {
      const target = httpExceptionTarget(node);
      if (target) {
        // Two small edits, not one over the whole call, so a rewrite inside
        // the body still applies: the class name, and the status argument.
        const args = node.arguments;
        edits.push({
          start: node.expression.getStart(sf),
          end: node.expression.getEnd(),
          text: target,
        });
        edits.push({
          start: args[0].getEnd(),
          end: args[1].getEnd(),
          text: "",
        });
        used.add(target);
        for (const a of [args[0], ...args.slice(2)]) visit(a);
        return;
      }
      note(node, "HttpException with a status the codemod can't read");
      for (const a of node.arguments ?? []) visit(a);
      return;
    } else if (
      ts.isIdentifier(node) &&
      local.has(node.text) &&
      !isDeclarationName(node)
    ) {
      const imported = local.get(node.text);
      if (imported === "HttpException") {
        note(
          node.parent,
          "HttpException used other than `new HttpException(body, status)`",
        );
      } else {
        const target = CLASS_MAP[imported];
        edits.push({
          start: node.getStart(sf),
          end: node.getEnd(),
          text: target,
        });
        used.add(target);
        // `const e = new NotFoundException(…)` / `catch (e) { if (e instanceof …) }`
        const p = node.parent;
        if (
          ts.isNewExpression(p) &&
          ts.isVariableDeclaration(p.parent) &&
          ts.isIdentifier(p.parent.name)
        ) {
          knownVars.add(p.parent.name.text);
        }
        if (
          ts.isBinaryExpression(p) &&
          p.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword
        ) {
          note(
            p,
            "instanceof a converted class: check that the value can't still be a Nest exception from an unconverted caller",
          );
        }
      }
    } else if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      (node.expression.name.text === "getResponse" ||
        node.expression.name.text === "getStatus") &&
      node.arguments.length === 0
    ) {
      const receiver = node.expression.expression;
      const name = node.expression.name.text;
      // `(e as NotFoundException).getResponse()`: the cast names a converted class.
      let inner = receiver;
      while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
      const castToConverted =
        ts.isAsExpression(inner) &&
        ts.isTypeReferenceNode(inner.type) &&
        ts.isIdentifier(inner.type.typeName) &&
        local.get(inner.type.typeName.text) in CLASS_MAP;
      if (
        name === "getResponse" &&
        ((ts.isIdentifier(receiver) && knownVars.has(receiver.text)) ||
          castToConverted)
      ) {
        edits.push({
          start: node.expression.name.getStart(sf),
          end: node.getEnd(),
          text: "response",
        });
      } else {
        note(
          node,
          `${name}() on a value that may now be a domain error (read \`.response\`; the status is the filter's)`,
        );
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  // Drop the converted names from the Nest import; keep any import whose
  // name still has a use the codemod left alone.
  const stillUsed = new Set(
    handFix.filter((h) => h.why.startsWith("HttpException")).length
      ? ["HttpException"]
      : [],
  );
  const httpStatusLeft = () => {
    let count = 0;
    const walk = (n) => {
      if (
        ts.isIdentifier(n) &&
        n.text === "HttpStatus" &&
        !isDeclarationName(n)
      ) {
        const inEdit = edits.some(
          (e) => n.getStart(sf) >= e.start && n.getEnd() <= e.end,
        );
        if (!inEdit) count++;
      }
      ts.forEachChild(n, walk);
    };
    walk(sf);
    return count;
  };
  const dropHttpStatus =
    !stillUsed.has("HttpException") && httpStatusLeft() === 0;

  for (const decl of nestImports) {
    const elements = decl.importClause.namedBindings.elements;
    const keep = elements.filter((el) => {
      const imported = (el.propertyName ?? el.name).text;
      if (imported in CLASS_MAP) return false;
      if (imported === "HttpException") return stillUsed.has("HttpException");
      if (imported === "HttpStatus") return !dropHttpStatus;
      return true;
    });
    if (keep.length === elements.length) continue;
    const start = decl.getStart(sf);
    let end = decl.getEnd();
    if (keep.length === 0 && !decl.importClause.name) {
      if (text[end] === "\n") end++;
      edits.push({ start, end, text: "", removedImport: decl.getEnd() });
    } else {
      const names = keep.map((el) => el.getText(sf));
      const head = decl.importClause.name
        ? `${decl.importClause.name.text}, `
        : "";
      edits.push({
        start,
        end,
        text: `import ${head}{ ${names.join(", ")} } from '@nestjs/common';`,
      });
    }
  }

  if (used.size > 0) {
    // Merge into an existing import of the domain module, else add one after
    // the last import.
    const existing = sf.statements.find(
      (s) =>
        ts.isImportDeclaration(s) &&
        ts.isStringLiteral(s.moduleSpecifier) &&
        s.moduleSpecifier.text === DOMAIN_MODULE &&
        s.importClause?.namedBindings &&
        ts.isNamedImports(s.importClause.namedBindings) &&
        !s.importClause.isTypeOnly,
    );
    if (existing) {
      const have = existing.importClause.namedBindings.elements.map((el) =>
        el.getText(sf),
      );
      const all = [...new Set([...have, ...used])].sort();
      edits.push({
        start: existing.getStart(sf),
        end: existing.getEnd(),
        text: `import { ${all.join(", ")} } from '${DOMAIN_MODULE}';`,
      });
    } else {
      const imports = sf.statements.filter(ts.isImportDeclaration);
      const at = imports.length ? imports[imports.length - 1].getEnd() : 0;
      const line = `import { ${[...used].sort().join(", ")} } from '${DOMAIN_MODULE}';`;
      // The last import may be the Nest one being removed: take its place.
      const removed = edits.find((e) => e.removedImport === at);
      if (removed) removed.text = `${line}\n`;
      else {
        edits.push({
          start: at,
          end: at,
          text: at ? `\n${line}` : `${line}\n`,
        });
      }
    }
  }

  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let out = text;
  let floor = Infinity;
  for (const e of edits) {
    if (e.end > floor) continue; // nested in an edit already applied
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
    floor = e.start;
  }
  return { text: out, handFix, changed: out !== text };
}

function filesUnder(p) {
  if (statSync(p).isDirectory()) {
    return readdirSync(p).flatMap((name) =>
      name === "node_modules" ? [] : filesUnder(path.join(p, name)),
    );
  }
  return /\.ts$/.test(p) && !/\.d\.ts$/.test(p) ? [p] : [];
}

function main(argv) {
  if (argv[0] === "--stdin") {
    const { text, handFix } = transform(readFileSync(0, "utf8"), argv[1]);
    process.stdout.write(text);
    process.stderr.write(JSON.stringify(handFix));
    return 0;
  }
  const dry = argv.includes("--dry");
  const targets = argv.filter((a) => a !== "--dry");
  if (targets.length === 0) {
    console.error(
      "usage: domain-errors.mjs [--dry] <file|dir>...  |  --stdin <name>",
    );
    return 2;
  }
  let changed = 0;
  let left = 0;
  for (const file of targets.flatMap(filesUnder)) {
    const before = readFileSync(file, "utf8");
    const result = transform(before, file);
    if (result.changed) {
      changed++;
      if (!dry) writeFileSync(file, result.text);
    }
    for (const h of result.handFix) {
      left++;
      console.log(`${file}:${h.line}: ${h.why}\n    ${h.text}`);
    }
  }
  console.log(
    `${dry ? "would change" : "changed"} ${changed} file(s); ${left} use(s) left for a hand fix`,
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv.slice(2));
}
