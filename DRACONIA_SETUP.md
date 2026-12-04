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

The owner can edit social profile links in `studio.html`; static fallback links live in `data/site.json`. Unsupported or missing links remain placeholders. Optional counters use their providers' documented access: Instagram requires token, account ID and API version; TikTok requires an access token supporting follower counts; X requires suitable API access. Do not activate a paid X plan without approval.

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

The follow page uses unmodified Font Awesome brand glyphs (see `BRAND_ASSETS.md`), exact displayed counts, a YouTube milestone derived from its real count, and responsive channel cards. Missing or failed sources display a dash, never invented zero followers. The browser clears previous values on a failed refresh. The preview's share action shares its current origin.

- **Instagram:** use an Instagram professional (Creator or Business) account with Instagram Login. Configure encrypted `INSTAGRAM_ACCESS_TOKEN`, plus `INSTAGRAM_USER_ID` and the supported `INSTAGRAM_API_VERSION`. Request only the basic permission needed for the profile count, and set the matching public profile link. The existing adapter reads `followers_count`. Token renewal and any required Meta app review still need the account owner; a profile link alone does not grant API access.
- **TikTok:** authorize an approved developer application for `user.info.stats` (and the required basic identity scope). Store `TIKTOK_ACCESS_TOKEN` encrypted and set the matching public profile URL. The adapter reads the documented `/v2/user/info/` response. Access-token expiry/refresh must be handled during account setup; this is not presented as an indefinite working integration before authorization.
- **X:** API reads are paid under the current provider pricing. `X_PAID_API_ENABLED` defaults off; even a stored bearer token cannot trigger paid reads without this explicit gate. Keep it off for this deployment. A free profile link and dated manual count are supported instead.

For an optional manual count, the owner can set `SOCIAL_SNAPSHOTS_JSON` as a Cloudflare environment variable (Text is sufficient: the content is public statistics) and redeploy. It is an object keyed by `instagram`, `tiktok`, or `x`; each entry requires `count` (a nonnegative integer), `checkedAt` (an ISO timestamp when the owner actually checked), and `profileUrl` (the actual matching HTTPS profile). Optionally set `approximate: true` when only a rounded count was available. Start with `{}` until real counts are verified. No sample numbers are deployed. Snapshots are labelled with their date and expire after 30 days; future dates and invalid values are rejected. Automatic results take priority; a valid snapshot may remain during a provider outage. YouTube always uses its API rather than a manual snapshot.

Official references checked during implementation:
- https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login
- https://developers.tiktok.com/docs/en/tiktok-api-v2-get-user-info
- https://docs.x.com/x-api/getting-started/pricing

The follow page additionally offers TikTok's official Creator Profile Embed. This shows follower/like statistics inside TikTok's own widget without a developer API token; it does not populate the custom server counter. Visitors first open a modal and explicitly load the third-party profile. The official embed runs in a sandboxed frame without same-origin access to the member session. Its dedicated `/api/tiktok-profile` document has a narrowly scoped policy for the provider script; the main page retains `script-src 'self'`. The parent only permits its own frame endpoint alongside the existing YouTube player. Closing the modal removes the frame. A direct profile link stays available if the provider refuses an embed, the account is ineligible, or a browser blocks it. Documentation: https://developers.tiktok.com/docs/en/embed-creator-profiles
