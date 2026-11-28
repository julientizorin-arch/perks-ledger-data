# Catalog update agent

Instructions for the scheduled agent that keeps `cards.json` current.
Runs weekly. It **proposes** changes; a human approves before anything ships.

## Each run

1. Read `cards.json`. Note `dataVersion`.
2. For every card, prioritising (a) cards with `verified: null`, (b) cards with an annual fee, (c) the oldest `verified` dates:
   - Check the issuer's own benefits page first, then one reputable secondary source
     (The Points Guy, One Mile at a Time, Doctor of Credit, Upgraded Points, Frequent Miler).
   - Compare annual fee, earn rates, caps, and every credit: amount, cadence, calendar vs card-member year, enrollment, end dates.
   - Look for brand-new cards in the US top-50 and cards that closed to new applicants (`open: false`).
3. Never change a value on a single secondary source alone. If the issuer page and the secondary source disagree,
   do not edit; list it under "Needs a human look".
4. Write proposed edits to a copy of the catalog, bump `dataVersion` (`YYYY.MM.DD-n`) and `updatedAt`,
   set `verified` to today's date on every card you confirmed.
5. Run `npm run validate` (or `npm run validate -- <path>` for a copy). It must pass. It runs the same checks as the app,
   and fails if a card on `main` is missing.
6. Open a pull request titled `Catalog update YYYY-MM-DD` containing:
   - the proposed `cards.json`
   - a changelog: one line per change, `card · field · old → new · source URL`
   - "Needs a human look": conflicts and anything ambiguous
   - "No change": cards checked and confirmed

If nothing changed, do not open a PR; report "checked N cards, no changes".

## Benefits (Perks tab)

Each card has a `benefits` list of non-cash perks: `{ "cat": lounge|status|travel|shopping|service|other, "tag"?: ..., "text": "..." }`.
`service` is for services and access: concierge, luxury hotel booking programs, dining reservations, event presales.
Allowed tags are in `scripts/types.ts` (`BENEFIT_TAGS`). Besides the original ones (`lounge`, `trip-delay`, `trip-cancel`,
`rental-primary`, `rental-secondary`, `baggage`, `evacuation`, `free-bag`, `global-entry`, `no-fx`, `fx-fee`, `cell-phone`,
`purchase-protection`, `extended-warranty`), these exist:
- `return-protection` (Return protection), `baggage-delay` (Delayed bags), `travel-accident` (Travel accident insurance),
  `roadside` (Roadside assistance), `travel-assist` (Emergency travel assistance hotline), `concierge` (Concierge),
  `hotel-collection` (Luxury hotel booking perks), `event-access` (Event presales and tickets), `id-theft` (Identity theft protection).

Keep texts short and factual, with limits where the issuer states them
(e.g. "Trip delay insurance: 6+ hour delay (or overnight), up to $500 per trip").
- Each run, also verify the `benefits` of the cards you check, against the issuer's Guide to Benefits or benefits page.
- When you rewrite a card's benefits, keep every perk that still applies, with its tag. The app shows the most recently
  verified list as a whole, so a perk left out of a verified list disappears from the app.
- Set `benefitsVerified` to today's date on cards whose benefits you confirmed. Prioritise cards with `benefitsVerified: null`.
- List benefit changes in the PR changelog like any other change.

## Rules

- Do not delete a card users may hold; set `open: false` instead.
- Do not reuse an existing credit `id` for a different benefit (users' redemption history is keyed on it).
  A credit that is removed should be deleted; a new one gets a new id.
- Keep `ease` values unless there is a clear reason; they are product judgments, not issuer facts.
- Text the app displays (card and credit names, notes, perks, benefit text) must contain no web addresses, phone numbers
  or email addresses, and be 300 characters or fewer (names are shorter: card and credit names 80, issuers 40,
  programs, airlines and hotels 60). Sources go in the PR changelog, never in `cards.json`. The app ignores the whole
  downloaded catalog if any text breaks this, and `npm run validate` fails.
- Merging the PR to `main` publishes it: the app reads https://raw.githubusercontent.com/julientizorin-arch/perks-ledger-data/main/cards.json on launch.
