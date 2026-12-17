# Draconia · Beyond Hogwarts

The Draconia redesign of [everdreamfilm.com](https://everdreamfilm.com), in the existing Everdream Film / Cloudflare Pages repository.

## Develop

```sh
npm ci
npm run build
npm test
npm run dev -- --port 5173
```

Edit `scripts/build.mjs` and `scripts/funding-templates.mjs` for page content, `scripts/portal-templates.mjs` for member pages, `css/draconia.css`, `css/chronicles.css` and `css/portal.css` for design, and `src/` for interactions. Run the build before committing: generated HTML and browser bundles are checked in so the existing root-directory Cloudflare Pages deployment can keep working. `functions/` contains Pages Functions and is bundled by Cloudflare. Do not publish `node_modules/` or local environment files.

## Pages

- `index.html`: cinematic home, latest films, story, community, channels and episode fund.
- `films.html`: 24 verified channel videos, search, categories, browser or private account saved list, YouTube player and discussion links.
- `story.html`: Draconia backstory and viewing order.
- `community.html`: own forum with Supabase accounts, threads, replies, spoilers, reports and moderation.
- `follow.html`: social profiles and optional server-fetched platform counts.
- `support.html`: Ko-fi episode fund, initially **$0 / $350 USD**.
- `admin.html`: protected owner desk for goals, history, manual support and refunds.
- `members.html`, `profile.html`: private member hub, optional public profile and six server-awarded achievements.
- `lore.html`: story atlas, chapter timeline and server-graded practice/member quiz.
- `journal.html`: published creator updates and one-vote-per-member polls.
- `studio.html`: owner-only news, polls, social links, founding window and artist awards.
- `contact.html`, `privacy.html`: contact and community/privacy information.

Old film, trailer, about, projects and roadmap URLs redirect to their replacements. Existing contact delivery through the `CONTACT_MAILER` service binding is preserved. The older Black Reef assets remain in the repository but are not used in the redesign.

## Connections and activation

See **[DRACONIA_SETUP.md](DRACONIA_SETUP.md)** for website/forum/social setup and **[KOFI_SETUP.md](KOFI_SETUP.md)** for exact Ko-fi, PayPal and funding activation steps. Secrets belong in encrypted Cloudflare environment variables, never in source files or browser code.

The site works as a visual preview without credentials. Forum/member sign-in, persistent posts, account collections/achievements, platform counts and live payments remain disabled until their connections are configured. Missing social counts are shown as unavailable. The fund begins at the genuine empty starting balance and never contains example payments.

## Tests

`npm test` executes the real PostgreSQL migrations using PGlite, tests database permissions and RPCs, and drives the webhook handler through the database to the public funding API. Funding and member tests close and reopen temporary on-disk databases to verify persistence. Member tests cover private rows, public-profile opt-in, server awards, poll deduplication/closure, hidden-notification privacy and quiz answer validation. Test payments never reach an external provider or production database.

The browser review covers desktop/mobile layout, navigation, film filters/search/saves, player opening, unconnected forum/admin states and the funding section. Cloudflare Functions compile with `wrangler pages functions build`. Live Ko-fi delivery, PayPal receipt, Supabase sign-in/email and the contact mail service require their deployed connections for the final live check.

## Artwork and content

Four new images were generated for this redesign: a Draconia/castle hero, moonlit castle, emerald common room and transparent silver/emerald serpent crest. Draconia's supplied portrait references appear in the story section. The 24 local film thumbnails come from the verified Beyond Hogwarts channel videos in `data/films.json`. Images are optimized to WebP.

Social links can be changed in `data/site.json`. The creator's real Ko-fi URL is configured with server environment variable `KOFI_URL`; no example payment address is published. With a YouTube API key, `/api/films` refreshes the channel's uploads automatically; the checked-in catalogue remains the fallback.

### Site visit counter

Apply `supabase/migrations/202612050011_site_visits.sql` before deploying the counter. It uses the existing server-only Supabase configuration. `/api/visits` returns the aggregate total and start date; same-origin POSTs deduplicate visits per UTC day using a keyed digest of Cloudflare’s connecting IP and browser user-agent. No counter cookies, raw IP addresses, account identifiers or page history are retained. The next counted visit after midnight removes previous days’ digests. Known crawler agents are not counted. This is an approximate daily visit total, not unique people or live online users. Historical traffic is not backfilled. Run `node --test tests/visits.test.mjs tests/visits-ui.test.mjs` to verify counting and the header display.
