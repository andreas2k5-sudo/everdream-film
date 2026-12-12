# Draconia — developer and operator guide

This guide describes the application and its configuration. Account identifiers, credentials, private deployment details and customer data must be kept outside the repository. Use existing free plans; do not activate paid services without the owner's approval.

## Build and hosting

Run `npm ci`, `npm test` and `npm run build`. Source templates live in `scripts/`, browser source in `src/`, server handlers in `functions/` and `server/`. The build emits HTML in the repository root and browser bundles in `js/`. Update source templates rather than generated HTML alone.

Cloudflare Pages can use the prebuilt root as its output directory. Alternatively use `npm run build` as its build command. Preserve the existing `CONTACT_MAILER` service binding when deploying. Preview and production configurations are separate; changing preview must not silently change production.

## Database installation

Use one Supabase database for the forum, member portal and support ledger. Apply these migrations in order, exactly once. Check the project's migration state before running them; never rerun installation scripts against an existing installation.

1. `supabase/migrations/202612020001_forum.sql`
2. `supabase/migrations/202612020002_support.sql`
3. `supabase/migrations/202612030003_members.sql`
4. `supabase/migrations/202612030004_supporter_rewards.sql`

The funding installation creates a live USD goal starting at $0 with a $350 target, plus a separate test goal. It does not create payments. Database row-level security and narrow RPCs enforce access. Never expose a service-role key to the browser.

## Server configuration

Configure each hosting environment independently. Store all private credentials as encrypted server **Secrets**, never in source control, JSON served to visitors or chat. Redeploy after changing variables.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | The database project's HTTPS URL. |
| `SUPABASE_PUBLISHABLE_KEY` | Public publishable/anon key, safe for the browser when RLS is configured. Never put a server secret here. |
| `SUPABASE_SERVICE_ROLE_KEY` | Encrypted server-only key for funding RPCs and verified film catalogue imports. |
| `FORUM_ENABLED` | `true` after the forum database and sign-in are ready. |
| `MEMBERS_ENABLED` | `true` after the member migration and sign-in are ready. |
| `FUNDRAISER_ENABLED` | `true` after the funding database is ready. |
| `SUPPORTER_PERKS_ENABLED` | `true` after the reward migration, owner access and live Ko-fi workflow are ready. |
| `YOUTUBE_API_KEY` | Encrypted server-only YouTube Data API v3 key. |

See `KOFI_SETUP.md` for the distinct live/test webhook variables. Disabled integrations show honest unavailable states, not fabricated activity or payment totals.

## Authentication and owner access

Enable Supabase Email authentication and configure an SMTP sender. Configure the Auth Site URL for the environment being tested, with exact redirects for `community.html`, `members.html` and `studio.html`. Restore production origins when launching production.

Ordinary sign-in uses PKCE email links. Dashboard invitations use `supabase/templates/invite.html` with a one-use token hash in the URL fragment. `src/invitations.js` removes the fragment from history before server verification. Do not copy invitation URLs or tokens into source, logs or chat.

A verified owner account needs a row in `fund_admins` to administer funding and the creator studio. This is a separate permission from forum moderation. Grant only the explicitly approved account; members cannot grant themselves access. A forum moderator role is set separately in `forum_members`. Do not automatically promote all registered users or all moderators to owner.

When using an SMTP integration, check what its revocation action does before removing it: some provider integrations also clear the connected SMTP configuration. Keep login messages private and verify delivery without exposing their authentication links.

## YouTube subscriber counter

The fixed header shows YouTube on every page, including mobile. Public channel configuration lives in `data/site.json`. The server retrieves subscriber statistics, and the same API key imports the channel's film catalogue.

1. In Google Cloud Console, choose or create a project for the site. Enable **YouTube Data API v3** in the API Library. Do not activate billing or a paid service for this task.
2. Under APIs & Services → Credentials, create an API key. Restrict its allowed APIs to **YouTube Data API v3**. It is a server key: browser HTTP-referrer restrictions do not fit server-side Cloudflare requests. This implementation has no fixed outgoing IP for an IP restriction.
3. Save the key as encrypted `YOUTUBE_API_KEY` in the relevant Cloudflare environment, then redeploy. Never paste the key into chat or public code.
4. Check `/api/social`: YouTube should return `status: connected` and a numeric count. Check that the fixed header and `/follow.html` agree. A missing key or upstream error must not appear as zero subscribers.

Statistics are cached for up to one hour per Cloudflare cache location. Visible tabs check the site endpoint every ten minutes. YouTube rounds the public subscriber count to three significant figures, so the header is not an exact real-time counter. `channels.list` costs one quota unit per request. Use the API's available free quota and configure a quota ceiling if needed; no paid plan is required by this implementation.

Official documentation:
- https://developers.google.com/youtube/data/getting-started
- https://developers.google.com/youtube/data/reference/rest/v3/channels/list
- https://developers.google.com/youtube/data/reference/rest/v3/channels

Public subscriber counts are separate from paid channel memberships. This implementation does not read private memberships or claim to verify whether an individual visitor subscribed.

## Other socials and films

The owner can edit the YouTube profile link in `studio.html`; the static fallback lives in `data/site.json`. The automatic subscriber count uses the server-configured channel ID and encrypted API key.

Only verified channel uploads are imported to the server's member film catalogue. Existing films remain available if the API is disconnected. Members cannot invent film IDs to earn achievements.

## Achievements and supporter greetings

Seven generated emerald-and-silver badge assets live in `assets/draconia/achievements/` as WebP files. The six community achievements are earned through participation. **Patron of the Story** is a separate optional supporter reward.

The reward is a personal video greeting in the next Draconia episode, plus the badge. It requires one verified live one-time USD payment of at least $100 before fees, after recorded refunds. Separate payments and currencies are not combined. Test payments never qualify.

1. The member creates a profile, then privately submits a Ko-fi reference, chosen name, pronunciation note and explicit permission for a public video greeting. A member can choose the badge alone. Payment names, email addresses and Ko-fi messages are not automatically used or published.
2. The owner checks the receipt and payment ownership in Ko-fi. A typed reference alone is not proof of ownership. In `admin.html`, enter the verified transaction ID and approve the request. The database validates the amount, currency, live status and that the payment has not been used for another reward request.
3. Approval awards the badge. The creator manually produces the greeting and includes it in the next episode associated with the support. No automatic video or email is generated.
4. When the episode is released, enter its 11-character YouTube ID and mark the greeting as included. The member can see the status and episode link on their private member page.
5. The member can withdraw permission before delivery without losing eligibility for the badge. Changes to an already released video require contacting the creator.
6. Record refunds in the ledger after refunding through the payment provider. Falling below $100 removes eligibility and revokes the badge unless another qualifying support request remains. History and any already released episode link remain preserved. Starting a new funding goal never clears the greeting queue.

The public funding API remains statistics-only. Reward requests are visible to their member and the owner; badge visibility follows the member's public-profile preference.

## Validation and release checks

`npm test` covers database permissions, forum author queries, invitation handling, private member data, server-awarded achievements, webhook verification, deduplication, currency isolation, refunds, persisted totals, goal rollover and supporter eligibility/consent. Local browser fixtures must be clearly labelled test-only and excluded from deployments.

Before enabling real support, verify the connected sign-in flow, owner access, Ko-fi's separate test endpoint, then reconcile the first real payment with the provider and public meter. Never send a provider's test notification to the live endpoint. A database outage must cause retries instead of displaying invented zero totals.

The support page and badge cabinet were independently reviewed at desktop and 390 px mobile with a 9/10 design score. Local meter checks covered 0/50/400 USD and an outage, with no live payments created. Reduced-motion styling disables decorative meter and badge animations. The counter shows a platform-rounded public count only after its API key is connected.

## Follow-page connections (free-only deployment)

YouTube is the only connected social platform. The site uses its official API, public rounded subscriber count, hourly cache, and a milestone derived from that count. Missing or failed responses show a dash, never invented zero subscribers.

Instagram, TikTok and X were removed at the owner's request on 4 December 2026. Cards, links, logos, studio fields, manual snapshots, provider adapters and the TikTok embed route are removed. Stale stored profile data and old provider environment variables cannot restore them. Both the API cache namespace and browser request version were advanced to v7. External accounts are unchanged.

Official references checked before removal:
- https://developers.tiktok.com/docs/en/tiktok-api-v2-get-user-info — follower counts require authorized user.info.stats access.
- https://docs.x.com/x-api/getting-started/pricing — user reads require payment.

## Forum images

Migration `202612040007_forum_images.sql` adds the private `forum-images` Storage bucket. It accepts JPEG only, 2 MiB maximum. The client accepts JPG/PNG/WebP source files up to 10 MiB, re-encodes to JPEG (max 1600 px, no original metadata), and lets members attach up to three images to new threads and replies. Each image can have a 160-character description.

Reservations are created only on Publish. Storage RLS allows upload only into the authenticated, unrestricted author's reserved path, with no overwrite. Publishing checks that every stored object's size and MIME type match its reservation and attaches the images in the same transaction as the post. Failed publication preserves the draft. Removing a draft image deletes the object through Storage before deleting its reservation. Interrupted abandoned uploads count toward quotas; inspect and remove stale unlinked objects through Storage before deleting their rows. Never delete storage.objects metadata directly.

Public read access follows the parent topic/reply's visibility. Moderators can review hidden images. Download links expire after five minutes; cached or already opened images cannot be recalled immediately. Existing report/hide actions also cover images. Limits: 30 image reservations per member per day, 6 unfinished uploads, 90 MiB/member, 800 MiB total reserved storage. These limits prevent uncontrolled upload growth and do not activate any paid plan.

Auth audit 2026-12-04: public signup enabled, Email enabled, email confirmation required, Resend SMTP enabled, preview and production redirects configured. This configuration audit does not replace checking delivery to a new visitor's inbox. Browser fixture verified two-image selection, previews, descriptions, removal, publication and enlargement; database tests cover ownership, visibility, quotas, hidden/locked posts, banned members and rollback.

## Achievement chronicle

Migration `202612040008_achievements.sql` was applied on 4 December 2026. The dedicated `achievements.html` page has 28 community achievements (four secret), six score levels, progress/search/category filters, and opt-in all-time/monthly leaderboards. The separate Patron badge awards zero ranking points. Existing awards remain intact.

Every signed-in page visit with a profile calls `portal_check_in`; the server awards 5 points per UTC date, uniquely constrained by member and date, serialized with an advisory transaction lock. No client-supplied date or score is accepted. A skipped day resets the current streak, not total points or earned streak milestones. Daily visits start from rollout; no historical logins are invented. The site does not observe YouTube playback: collection milestones use the member's own watched markers.

All score writes and award logic remain behind narrow RPCs. The catalog masks secret names/requirements before earning. Monthly points use the original award date, retained in a private history table even after moderation removes an award. Hidden/deleted contributions are reevaluated by triggers. Leaderboards exclude banned members, contain only explicitly opted-in names/emblems/scores/counts, give tied scores equal ranks, show the top 50 and return the caller's own rank separately. Profile visibility and leaderboard visibility are independent. Changing a profile never changes leaderboard consent.

Validation: full repository tests pass; database tests exercise repeat check-ins, private data isolation, rejected score forgery, streaks and gaps, opt-in and withdrawal, ties, secret discovery/privacy, moderation, self-replies, monthly totals and zero-point patron rewards. Desktop search/category interactions and 390px mobile layout were checked in browser. No fictitious accounts or leaderboard entries are seeded.
