# Draconia – anslutningar och publicering

Status: ombyggnaden är byggd i en separat gren i det befintliga GitHub-repot. Inga nya betalda tjänster har aktiverats. Databas- och kontoanslutningar behöver fortfarande konfigureras. Produktionshemsidan ändras först när grenen förs in i `main` och Cloudflare publicerar den.

## 1. Behåll befintlig hosting

Cloudflare Pages-projektet heter `everdream-film`. Behåll domänen och service-bindningen `CONTACT_MAILER`. HTML och webbläsarkod är färdigbyggda i repots rot, så den befintliga publiceringen behöver inte byta plattform. Om en build command används: `npm ci && npm run build`, output directory `.`. Aktivera preview deployments för grenen `codex/draconia-redesign` om de inte redan finns.

Kör `npm run build` efter ändringar i mallar eller JavaScript. Ändra inte bara genererade HTML-filer, eftersom nästa build skriver över dem.

## 2. Gemensam Supabase-databas

Välj ett projekt på **Free**, utan Pro, tillägg eller betalplan. Ett befintligt tomt projekt går bra. Forum och insamling använder samma databas och samma kontosystem.

I Supabase SQL Editor körs dessa filer, i ordning och en gång:

1. `supabase/migrations/202612020001_forum.sql`
2. `supabase/migrations/202612020002_support.sql`

De skapar separata tabeller för forum och insamling med databasstyrda behörigheter. Det andra skriptet skapar ett riktigt tomt mål på 350 USD och ett separat tomt testmål. Inga testbetalningar läggs in. Skripten är första installationen; kör inte om dem på en redan installerad databas.

## 3. Cloudflare-inställningar

I **Workers & Pages → everdream-film → Settings → Variables and Secrets** läggs värden in för rätt miljö. Supabase visar projektets URL och API-nycklar i projektinställningarna. Preview och Production ska hanteras separat. Publicera om efter att variablerna har ändrats.

| Variabel | Värde / användning |
| --- | --- |
| `SUPABASE_URL` | Projektets exakta `https://…supabase.co`-adress, utan avslutande snedstreck. |
| `SUPABASE_PUBLISHABLE_KEY` | Publik `sb_publishable_…` eller äldre `anon`-nyckel. Aldrig en service-role-/secret-nyckel här. |
| `FORUM_ENABLED` | `true` när forumets databas och inloggning är redo. Annars utelämnad. |
| `SUPABASE_SERVICE_ROLE_KEY` | Krypterad serverhemlighet för insamlingens serverfunktioner. Äldre service-role-JWT eller ny Supabase secret key. |
| `FUNDRAISER_ENABLED` | `true` när insamlingsdatabasen finns. |

Alla privata nycklar läggs in som **Secret / Encrypt**, inte i GitHub, sidans JSON-filer eller chatt. Den publika Supabase-nyckeln är avsedd för webbläsaren; databasen kontrollerar ändå användarnas rättigheter.

## 4. Medlemskonton och forum

Aktivera Email-inloggning i Supabase Auth. Sätt Site URL till `https://everdreamfilm.com` och lägg till `https://everdreamfilm.com/community.html` samt den exakta preview-adressen med `/community.html` som tillåten redirect.

Forumet använder inloggningslänkar via e-post. Supabases inbyggda testutskick räcker inte för ett öppet forum: anslut en egen SMTP-avsändare och verifiera avsändardomänen. Välj en leverantörs gratisnivå om den passar, eller befintlig e-posttjänst. Ingen betaltjänst ska aktiveras utan godkännande. Läs [Supabases SMTP-instruktion](https://supabase.com/docs/guides/auth/auth-smtp).

Logga in, välj visningsnamn och skapa ett inlägg i en testmiljö. För moderatorbehörighet, ersätt adressen nedan med ditt eget kontos e-post och kör i SQL Editor efter att du har valt visningsnamn:

```sql
update public.forum_members
set role = 'moderator'
where id = (select id from auth.users where email = 'DIN_INLOGGNINGSADRESS');
```

Moderatorn kan granska anmälningar, dölja/återställa inlägg, låsa trådar och begränsa konton. Forumets moderatorer får **inte** automatiskt tillgång till insamlingens adminfunktioner. Inlägg är vanlig text, med kontroller för längd och för tätt upprepade inlägg. Besökare kan läsa öppna trådar utan konto.

## 5. Sociala konton

Profiladresser ändras i `data/site.json`, följt av `npm run build`. Instagram, TikTok och X står som placeholders tills de riktiga adresserna finns. YouTube är ansluten som publik länk till den verifierade Beyond Hogwarts-kanalen.

Automatiska räknare är valfria och behöver respektive plattforms behörighet:

| Plattform | Servervariabler |
| --- | --- |
| YouTube | `YOUTUBE_API_KEY` med YouTube Data API v3. Kanalen ligger redan i `data/site.json`. Nyckeln används även för att hämta uppladdningar. |
| Instagram | `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_USER_ID`, `INSTAGRAM_API_VERSION` (den version ditt Meta-projekt använder). Kräver ett konto och åtkomst som API:t stöder. |
| TikTok | `TIKTOK_ACCESS_TOKEN` med tillstånd att läsa `follower_count`. |
| X | `X_BEARER_TOKEN`, `X_USERNAME` och tillgång till aktuellt API. Aktivera inte en betald API-plan. |

Lagra token som krypterade hemligheter. Uppdatera dem när leverantören kräver förnyelse; denna version gör inte automatisk OAuth-förnyelse. Om ett API är otillgängligt visas att siffran saknas. Ingen siffra uppskattas och olika publiker summeras inte till unika personer.

## 6. Insamling

Följ **[KOFI_SETUP.md](KOFI_SETUP.md)**. Insamlingsadmin använder e-post/lösenord och kan användas utan SMTP-utskick, när ägarkontot är skapat och godkänt i Supabase.

## 7. Kontroll före publicering

- Öppna preview på mobil och dator och granska text, grafik och filmer.
- Verifiera inloggning, en tråd, ett svar och moderering mot ansluten testdatabas.
- Kör Ko-fis testaviseringar endast mot testadressen enligt separat guide.
- Kontrollera att `CONTACT_MAILER` finns även i rätt Cloudflare-miljö. Lokal preview kan inte leverera meddelanden genom den bindingen.
- Kör `npm test` och `npm run build`. Publicera den granskade grenen via `main` när versionen är klar.

## Kostnadsram

Mätaren och kopplingen är byggda för befintlig Cloudflare Pages Functions och Supabase Free. Inga extra abonnemang behövs för själva lösningen inom gratisgränserna. Cloudflare Functions delar Workers-kvoten; Supabase Free har begränsningar för databas, trafik och konton och kan pausas efter låg aktivitet. Övervaka användning och eventuella pausmeddelanden. Om databasen är nere returnerar webhooken fel så att Ko-fi kan försöka igen; obehandlade betalningar måste stämmas av manuellt om omförsöken tar slut. Gratisnivå innebär ingen garanterad drift.

Kontrollerade källor 2 december 2026: [Cloudflare Pages Functions-priser](https://developers.cloudflare.com/pages/functions/pricing/), [Supabase Free](https://supabase.com/pricing), [projektpaus](https://supabase.com/docs/guides/platform/free-project-pausing). Betalningsavgifter är separata. Inga betalda uppgraderingar görs automatiskt av koden.
