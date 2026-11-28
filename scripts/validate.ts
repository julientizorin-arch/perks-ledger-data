// Validates cards.json (or a path passed as argv[2]) with the same checks the app runs on a downloaded
// catalog (scripts/catalog-problems.ts), and checks that no card on main was removed.
// The app silently ignores a catalog that fails either check and keeps its bundled copy, so nothing that
// fails here may be merged. The update agent must run this before proposing any catalog change.
//
//   npm run validate                          checks cards.json against main
//   npm run validate -- <path>                checks another file against main
//   npm run validate -- <path> --base <file>  compares with <file> instead of main
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { catalogProblems } from './catalog-problems';
import type { Catalog } from './types';

const args = process.argv.slice(2);
const baseAt = args.indexOf('--base');
const baseFile = baseAt >= 0 ? args.splice(baseAt, 2)[1] : undefined;
const repo = new URL('..', import.meta.url).pathname;
const path = args[0] ?? new URL('../cards.json', import.meta.url).pathname;

let raw: unknown;
try {
  raw = JSON.parse(readFileSync(path, 'utf8'));
} catch (e) {
  console.error(`✗ ${path} is not valid JSON: ${(e as Error).message}`);
  process.exit(1);
}
const errors = catalogProblems(raw);

/** Card ids in the catalog this one replaces: main's cards.json, or --base. */
function baseIds(): { from: string; ids: string[] } | undefined {
  const idsOf = (json: string) => {
    const cards = (JSON.parse(json) as { cards?: unknown }).cards;
    return Array.isArray(cards) ? cards.map((c) => (c as { id?: unknown })?.id).filter((id): id is string => typeof id === 'string') : [];
  };
  if (baseFile) return { from: baseFile, ids: idsOf(readFileSync(baseFile, 'utf8')) };
  for (const ref of ['origin/main', 'main']) {
    try {
      const json = execFileSync('git', ['show', `${ref}:cards.json`], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
      return { from: `${ref}:cards.json`, ids: idsOf(json) };
    } catch {
      // try the next ref
    }
  }
  return undefined;
}

const base = baseIds();
if (!base) {
  errors.push('could not read cards.json on main to check for removed cards: run this in a git clone with main fetched, or pass --base <file>');
} else if (Array.isArray((raw as { cards?: unknown })?.cards)) {
  const ids = new Set((raw as Catalog).cards.map((c) => c?.id));
  for (const id of base.ids) if (!ids.has(id)) errors.push(`card ${id}: missing, but ${base.from} has it (cards are never removed; set open: false)`);
}

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s):\n` + errors.map((e) => ' - ' + e).join('\n'));
  process.exit(1);
}
const cat = raw as Catalog;
console.log(
  `✓ catalog ${cat.dataVersion}: ${cat.cards.length} cards, ${cat.cards.reduce((n, c) => n + c.credits.length, 0)} credits, all valid; no card removed since ${base!.from}`,
);
