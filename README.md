# IRON ATLAS

**Live preview:** https://diddyoss.github.io/Atlas/

A dark, black-and-white, industrial compendium for comparing strength equipment, built for gym goers and bodybuilders.

- **Over 2,500 machines from 28 brands, 99% with photos of the actual model.** About 80 are hand-reviewed; the rest come from manufacturer and dealer catalogues and have estimated profiles.
- **Active brands:** Panatta, Gymleco, gym80, Nautilus, Newtech, Atlantis, Arsenal Strength, Precor, Hammer Strength, Hoist, Prime Fitness, Technogym, Life Fitness, Watson, Matrix, Rogue and Eleiko.
- **Vintage vault.** Out-of-business brands (Flex, classic Cybex, classic MedX, Icarian, Bodymasters, Nebula, classic Universal, Strive, Paramount, King Fitness) and discontinued lines from active brands, such as the original Nautilus Pullover. Filter them in or out with the Era control, or open `/vintage`.
- **Search** by name, brand, series or alias ("hammer row", "blue monster").
- **Search by function:** tap muscles on the front/back body map (a label names each muscle on hover or tap), or filter by movement pattern, loading type, iso-lateral design or *hand-reviewed only*. Filters live in the URL, so any search can be shared.
- **Compare up to 4 machines**:
  - overlaid resistance curves and feel radars
  - accessibility (entry, adjustment, beginner-friendliness, starting load, wheelchair transfer)
  - community favorites and ratings
  - specs
  - best-in-row markers, an *only differences* toggle, and a share link
- **Build your gym** (`/build`): pick a fictional budget (S$40k garage to S$1M flagship, or custom) and fill a gym floor. The live score (0–100, graded S–D) is built from seven categories:
  - muscle coverage (30)
  - balance (15)
  - variety (15)
  - build & feel (15)
  - resistance profiles (10)
  - budget use (10)
  - accessibility (5)

  Piling up one movement pattern costs points. Barbells only count once there are plates to load them, and benches and racks once there are weights to use on them. The score card gives tips and suggests best-value additions. Builds are saved in your browser and shareable by link.
- **Singapore prices** on every machine (`lib/pricing.ts`):
  - Listed and used-dealer prices are converted to SGD at approximate rates, with foreign sales tax removed.
  - Landed cost adds freight by origin, an 18% distributor margin on new machines and 9% GST.
  - Specialist North American imports (Prime, Atlantis, Arsenal, Nautilus) carry a 20–25% premium.
  - Machines without a published price get an estimate from their type and brand tier; discontinued ones use a used-market estimate.
  - Every price is labelled listed, used or estimated, and machine pages show the breakdown.
- **Machine pages**: the resistance profile (including Prime's adjustable SmartCam settings), muscles worked, feel and accessibility scores, pros/cons, sources, and voting.
- **Motion everywhere.** Shutter page transitions, stencil text reveals, self-drawing curves, spring-loaded compare tray, brand marquee, scroll reveals. All of it respects `prefers-reduced-motion`.

## Data honesty

- **Feel scores and resistance curves** are editorial estimates. They are written from published reviews, forum consensus and brand material, not lab measurements. The UI says so.
- **Specs** are filled in only where a source states them. Brand and dealer pages used are listed on each machine's page.
- **Community votes** are stored in SQLite (`data/community.db`) when the server runs. The static GitHub Pages preview has no server, so votes there are saved only in the visitor's browser.

## Running it

Requires Node 24 or newer (uses the built-in `node:sqlite`).

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # vitest unit tests
npm run validate     # schema-check the catalogue and report missing photos
npm run typecheck
npm run build && npm start
```

## Catalogue discovery and photos

`npm run discover` builds most of the catalogue. It reads public product feeds and catalogue pages, keeps the strength machines, and downloads a photo for each:

| Brand | Source |
| --- | --- |
| Prime, Hoist, Gymleco | the brands' own Shopify stores |
| Hammer Strength, Life Fitness | lifefitness.com catalogue |
| Atlantis | atlantisstrength.com |
| gym80 | gym80.de API |
| Nautilus | Core Health & Fitness store |
| Newtech | ntws.co.kr |
| Panatta | Primo Fitness (US dealer; panattasport.com blocks automated access) |
| Arsenal Strength | Performaxx (AU distributor) |
| Watson | Gym Equipment UK |
| Technogym | Wellness Point (IT), Refurbed (DE) and Global Fitness (US), all refurbished or used; technogym.com blocks automated access |
| Panatta and Matrix, refurbished | Wellness Point (IT) |
| Precor (current lines) | Eleiko, a Precor distributor |
| Rogue, Eleiko | roguefitness.com and eleiko.com |
| Vintage Cybex, Icarian and Nautilus; Precor; Technogym; Matrix | Fitness Superstore and Global Fitness (remanufactured listings; precor.com renders its catalogue client-side) |
| Vintage Cybex, Icarian, Nautilus, Bodymasters, Flex, Nebula, MedX, Universal, Strive, Paramount and King Fitness | Fitness Equipment Empire, CFF Strength Equipment and Fitness Dynamics (used listings) |

```bash
npm run discover                        # all sources
npm run discover -- --only panatta      # one source (others reuse their cached results)
npm run discover -- --from-cache        # re-process without fetching product lists again
npm run validate
```

`--only` is safe on a fresh checkout. When some of a brand's sources weren't fetched, its existing machines are kept and new listings are added; a listing for a machine already in the catalogue only fills in a missing price. Behind an HTTP proxy, set `NODE_USE_ENV_PROXY=1`.

How it works:

- **Classification.** Each product is classified into a movement pattern by name (`scripts/discover/classify.ts`). Accessories, cardio and parts are dropped.
- **Curated machines.** Products that match a hand-curated machine (same brand, movement and series) just give it a photo and source link.
- **Everything else** becomes an **estimated** entry. Its curve, muscles and scores come from the movement template (`data/templates.ts`) with small brand nudges. It is labelled "Estimated" in the UI and can be hidden with the *Hand-reviewed only* filter.
- **Resellers** (`scripts/discover/resellers.ts`). When a maker blocks automated access, its machines come from resellers that allow it, never by getting around the block. XMaster has no usable reseller yet: its gear is sold through its own sites, Amazon and Alibaba.
- **Vintage dealers** (`scripts/discover/vintage.ts`). Used listings are parsed down to brand, line, machine and model code, and repeat listings of one machine are merged. Plate-loaded and weight-stack versions stay separate. Dealers sell some current Prime machines as "Prime Strive"; those are left out. Sold listings still supply a photo but often no price; those machines use the used-market estimate.
- **Politeness.** Requests honour robots.txt and crawl delays, identify the bot, and are queued per host.

Machines without a photo of their own get an openly licensed Wikimedia Commons photo of the same kind of machine. About 30 curated machines still rely on one. Run `npm run stock` to pick these; they are tagged "Similar machine" and credited to their authors. `npm run scrape -- --brand <slug> --fallback-only` retries the dealer pages cited on curated machines.

Every photo is credited with a link to its source page. **Product photos belong to their owners.** They are included here for a personal, non-commercial comparison project.

## Deploying the preview (GitHub Pages)

`.github/workflows/pages.yml` runs validation and tests on every push to `main`, then builds a static export (`STATIC_EXPORT=1`) with the repository name as the base path. API routes are left out of the static build. To enable it:

1. Go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
2. Push to `main` (or run the workflow manually). The site appears at https://diddyoss.github.io/Atlas/.

For the full experience, including shared community votes and the leaderboard, run the server build (`npm run build && npm start`) on any Node host with a persistent disk.

## Project layout

```
app/                 routes: home, catalogue, equipment/[slug], brands, vintage, compare, api/*
components/          UI: BodyMap, CatalogueBrowser, CompareView, ResistanceCurve, FeelRadar, …
data/brands.json     brand records (status: active | defunct)
data/equipment/*.ts  curated machine data (type-checked, validated with Zod)
data/scraped/        scraper output, merged in at build time (curated fields always win)
lib/                 types, search, compare helpers, SQLite access, vote validation
scripts/             validate, scrape, flatten-export
tests/               vitest
```
