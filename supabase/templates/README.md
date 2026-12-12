# Draconia account emails

These templates use the existing Supabase Site URL and a one-time TokenHash in the URL fragment. The login page clears the fragment before fetching account configuration and verifies the token only when the visitor clicks Continue. This avoids requiring the original browser’s PKCE verifier for new emails. Confirmation remains enabled; user IDs, roles and database access policies are unchanged.

Apply the matching files under Authentication → Emails. Subjects: “Confirm your Draconia account”, “Set your Draconia password”, “Your Draconia sign-in link”. Keep the existing invitation template compatible with `src/invitations.js`.

The URL allowlist needs the current Draconia origin plus `/login` and `/login.html`. Do not add a wildcard. Default site origin remains the existing Cloudflare branch until the project owner chooses a main-domain migration.

Existing members can request a password email using their existing address. Passwords are sent directly to Supabase Auth; the application does not store them or put them in logs. Display names remain editable and no administrator permissions come from user metadata.
