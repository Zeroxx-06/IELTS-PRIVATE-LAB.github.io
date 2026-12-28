#!/usr/bin/env node
/**
 * IELTS LAB — PRIVATE EDITION · Credential-value scanner (Stage 1 gate).
 *
 * Scans every file in the working tree (excluding dependency/build/vendor
 * folders) for REAL credential VALUES before anything is committed:
 *   1. An actual Supabase SECRET key value: `sb_secret_` followed by a
 *      substantial key body. The bare prefix alone (as used in validation
 *      code, tests and security documentation) is harmless and NOT flagged.
 *   2. A JWT-shaped credential value: legacy anon/service-role keys start
 *      with `eyJ` and have three base64url segments. Bare `eyJ` mentions
 *      in explanatory text are NOT flagged.
 *   3. A private key block (-----BEGIN ... PRIVATE KEY-----).
 *
 * The scan targets credential VALUES — it must never flag the literal
 * prefix checks in src/lib/config/env.ts, the explanatory fixtures in
 * tests, the "Key handling" paragraph in docs/SECURITY.md, or the clearly
 * marked placeholders in .env.example. No broad file exclusions are used:
 * every non-vendor file is read and scanned.
 *
 * Usage:  npm run scan:credentials      (exit code 1 = a real value found)
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();

// Vendor, build and system folders — never part of a committed app change.
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "dist-ssr",
  "coverage",
  ".vite",
  "skills",
]);

const PATTERNS = [
  {
    name: "Supabase secret key value (sb_secret_...)",
    regex: /sb_secret_[A-Za-z0-9_-]{20,}/g,
  },
  {
    name: "JWT-shaped credential value (eyJ...)",
    regex: /eyJ[A-Za-z0-9_-]{40,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/g,
  },
  {
    name: "Private key block",
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
  },
];

function collectFiles(dir, results) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      collectFiles(join(dir, entry.name), results);
    } else if (entry.isFile()) {
      results.push(join(dir, entry.name));
    }
  }
  return results;
}

function lineNumberForIndex(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

const files = collectFiles(ROOT, []);
const findings = [];

for (const file of files) {
  const buffer = readFileSync(file);
  // Skip binary files (they cannot carry a scannable credential string).
  if (buffer.includes(0)) continue;
  const text = buffer.toString("utf8");
  for (const { name, regex } of PATTERNS) {
    for (const match of text.matchAll(regex)) {
      findings.push({
        file: relative(ROOT, file),
        line: lineNumberForIndex(text, match.index),
        name,
        // Only the matched shape is reported, truncated — never surrounding content.
        snippet: `${match[0].slice(0, 24)}...`,
      });
    }
  }
}

if (findings.length > 0) {
  console.error("CREDENTIAL SCAN FAILED — real credential values found:\n");
  for (const finding of findings) {
    console.error(`  ${finding.file}:${finding.line} — ${finding.name} (${finding.snippet})`);
  }
  console.error(
    "\nTreat every listed credential as compromised: rotate it in the Supabase dashboard and remove it from the repository before committing.",
  );
  process.exit(1);
}

console.log(`Credential scan passed: no real credential values found across ${files.length} files.`);
