// Checks a card catalog the way the Perks Ledger app does before it uses a downloaded catalog.
// Copied from the app repo's src/data/validate.ts; keep the two in step (copy that file over this one and
// keep this header). The app silently ignores a catalog that fails these checks, so scripts/validate.ts runs them.
// Written for untrusted JSON: it never throws, whatever the input looks like.
import { BENEFIT_CATS, BENEFIT_TAGS, CATEGORIES, type Catalog } from './types';

const CADENCES = ['monthly', 'quarterly', 'semiannual', 'annual', 'quadrennial'];
const PERIOD_ENTRIES: Record<string, number> = { monthly: 12, quarterly: 4, semiannual: 2, annual: 1, quadrennial: 1 };
const NETWORKS = ['Visa', 'Mastercard', 'Amex', 'Discover'];
const ID = /^[a-z0-9-]{1,60}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 300;

/**
 * Card terms never need contact details. In a tampered catalog they would be a phishing lure aimed at
 * card holders ("call this number to activate, have your card ready"), so any text carrying one is rejected.
 */
const CONTACT: [RegExp, string][] = [
  [/https?:|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|app|ly|info|biz|xyz|link|site|online|top)\b/i, 'a web address'],
  [/\b(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b|\+\d[\d\s().-]{7,}\d/, 'a phone number'],
  [/[^\s@]+@[^\s@]+\.[a-z]{2,}/i, 'an email address'],
];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isList = (v: unknown): v is unknown[] => Array.isArray(v);
const has = (list: readonly string[], v: unknown) => typeof v === 'string' && list.includes(v);

export function catalogProblems(raw: unknown): string[] {
  const errors: string[] = [];
  const err = (m: string) => {
    errors.push(m);
  };
  /** Required display text: non-empty, bounded, no contact details. */
  const text = (at: string, v: unknown, max = MAX_TEXT) => {
    if (typeof v !== 'string' || !v.trim()) return err(`${at}: text required`);
    optionalText(at, v, max);
  };
  const optionalText = (at: string, v: unknown, max = MAX_TEXT) => {
    if (v === undefined) return;
    if (typeof v !== 'string') return err(`${at}: must be text`);
    if (v.length > max) err(`${at}: longer than ${max} characters`);
    for (const [re, what] of CONTACT) if (re.test(v)) err(`${at}: contains ${what}`);
  };

  if (!isObj(raw)) return ['catalog must be an object'];
  const cat = raw;
  if (cat.schemaVersion !== 1) err('schemaVersion must be 1');
  if (typeof cat.dataVersion !== 'string' || !/^\d{4}\.\d{2}\.\d{2}-\d+$/.test(cat.dataVersion)) err('dataVersion must look like 2026.10.22-1');
  if (typeof cat.updatedAt !== 'string') err('updatedAt must be a date');
  if (!isList(cat.programs) || !isList(cat.airlines) || !isList(cat.hotels) || !isList(cat.cards) || !cat.cards.length) {
    err('programs, airlines, hotels and cards must be lists, with at least one card');
    return errors;
  }

  const programIds = new Set<string>();
  cat.programs.forEach((p, i) => {
    if (!isObj(p) || typeof p.id !== 'string' || !ID.test(p.id) || !isNum(p.cpp) || p.cpp < 0) return err(`program ${i}: needs an id and a cpp of 0 or more`);
    programIds.add(p.id);
    text(`program ${p.id} name`, p.name, 60);
  });
  const airlines = cat.airlines.filter((a): a is string => typeof a === 'string');
  const hotels = cat.hotels.filter((h): h is string => typeof h === 'string');
  cat.airlines.forEach((a, i) => text(`airlines[${i}]`, a, 60));
  cat.hotels.forEach((h, i) => text(`hotels[${i}]`, h, 60));

  const ids = new Set<string>();
  cat.cards.forEach((c, i) => {
    if (!isObj(c) || typeof c.id !== 'string' || !ID.test(c.id)) return err(`card ${i}: needs an id of lowercase letters, digits and dashes`);
    const at = `card ${c.id}`;
    if (ids.has(c.id)) err(`${at}: duplicate id`);
    ids.add(c.id);
    text(`${at} name`, c.name, 80);
    text(`${at} issuer`, c.issuer, 40);
    optionalText(`${at} notes`, c.notes);
    if (!has(NETWORKS, c.network)) err(`${at}: unknown network`);
    if (typeof c.business !== 'boolean' || typeof c.open !== 'boolean') err(`${at}: business and open must be true or false`);
    if (!isNum(c.annualFee) || c.annualFee < 0) err(`${at}: bad annualFee`);
    if (!programIds.has(c.program as string)) err(`${at}: unknown program ${String(c.program)}`);

    if (!isObj(c.earn) || !isNum(c.earn.other)) err(`${at}: earn.other required`);
    else for (const [k, v] of Object.entries(c.earn)) if (!has(CATEGORIES, k) || !isNum(v) || v < 0) err(`${at}: bad earn ${k}`);
    if (c.caps !== undefined) {
      if (!isObj(c.caps)) err(`${at}: caps must be an object`);
      else for (const [k, v] of Object.entries(c.caps)) if (!has(CATEGORIES, k) || !isNum(v) || v <= 0) err(`${at}: bad cap ${k}`);
    }
    if (c.choice !== undefined) {
      const ch = c.choice;
      if (!isObj(ch) || !isList(ch.categories) || !isNum(ch.picks) || !isNum(ch.mult) || (ch.cap !== undefined && !isNum(ch.cap))) err(`${at}: bad choice`);
      else for (const k of ch.categories) if (!has(CATEGORIES, k)) err(`${at}: unknown choice category ${String(k)}`);
    }
    if (c.brand !== undefined) {
      const b = c.brand;
      if (!isObj(b)) err(`${at}: brand must be an object`);
      else {
        if (b.airline !== undefined && !airlines.includes(b.airline as string)) err(`${at}: airline ${String(b.airline)} not in airlines list`);
        if (b.hotel !== undefined && !hotels.includes(b.hotel as string)) err(`${at}: hotel ${String(b.hotel)} not in hotels list`);
        if ((b.flightsMult !== undefined && !isNum(b.flightsMult)) || (b.hotelsMult !== undefined && !isNum(b.hotelsMult))) err(`${at}: bad brand multiplier`);
      }
    }
    if (c.verified !== null && !(typeof c.verified === 'string' && ISO_DATE.test(c.verified))) err(`${at}: verified must be ISO date or null`);
    if (c.benefitsVerified != null && !(typeof c.benefitsVerified === 'string' && ISO_DATE.test(c.benefitsVerified))) err(`${at}: benefitsVerified must be ISO date or null`);

    if (!isList(c.perks)) err(`${at}: perks must be a list`);
    else c.perks.forEach((p, j) => text(`${at} perk ${j}`, p));
    if (c.benefits !== undefined) {
      if (!isList(c.benefits)) err(`${at}: benefits must be a list`);
      else
        c.benefits.forEach((b, j) => {
          if (!isObj(b)) return err(`${at} benefit ${j}: must be an object`);
          if (!has(BENEFIT_CATS, b.cat)) err(`${at} benefit ${j}: unknown cat ${String(b.cat)}`);
          if (b.tag !== undefined && !(typeof b.tag === 'string' && b.tag in BENEFIT_TAGS)) err(`${at} benefit ${j}: unknown tag ${String(b.tag)}`);
          text(`${at} benefit ${j}`, b.text);
        });
    }

    if (!isList(c.credits)) return err(`${at}: credits must be a list`);
    const cids = new Set<string>();
    c.credits.forEach((cr, j) => {
      if (!isObj(cr) || typeof cr.id !== 'string' || !ID.test(cr.id)) return err(`${at} credit ${j}: needs an id`);
      const ct = `${at} credit ${cr.id}`;
      if (cids.has(cr.id)) err(`${ct}: duplicate credit id`);
      cids.add(cr.id);
      text(`${ct} name`, cr.name, 80);
      optionalText(`${ct} notes`, cr.notes);
      if (!has(CADENCES, cr.cadence)) err(`${ct}: bad cadence`);
      if (!has(['calendar', 'cardmember'], cr.basis)) err(`${ct}: bad basis`);
      if (!has(['credit', 'certificate', 'points'], cr.kind)) err(`${ct}: bad kind`);
      if (!isNum(cr.amount) || cr.amount <= 0) err(`${ct}: amount must be > 0`);
      if (!isNum(cr.ease) || cr.ease < 0 || cr.ease > 1) err(`${ct}: ease must be 0..1`);
      if (cr.enroll !== undefined && typeof cr.enroll !== 'boolean') err(`${ct}: enroll must be true or false`);
      if (cr.periodAmounts !== undefined) {
        const n = PERIOD_ENTRIES[cr.cadence as string];
        if (!isList(cr.periodAmounts) || !cr.periodAmounts.every((v) => isNum(v) && v >= 0)) err(`${ct}: periodAmounts must be a list of amounts`);
        else if (n && cr.periodAmounts.length !== n) err(`${ct}: periodAmounts must have ${n} entries`);
      }
    });
  });
  return errors;
}

/**
 * Problems that stop a downloaded (or cached) catalog from replacing the bundled one: anything
 * catalogProblems finds, plus cards that vanished. Users may hold them, and the update rules say a
 * card is marked open: false, never deleted.
 */
export function replacementProblems(next: unknown, bundled: Catalog): string[] {
  const problems = catalogProblems(next);
  if (problems.length) return problems;
  const ids = new Set((next as Catalog).cards.map((c) => c.id));
  return bundled.cards.filter((c) => !ids.has(c.id)).map((c) => `card ${c.id}: missing (cards are never removed)`);
}
