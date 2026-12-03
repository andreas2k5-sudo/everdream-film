# Draconia – anslutningar och publicering

Status 3 december 2026: ombyggnaden finns i preview på grenen `codex/draconia-redesign`. Supabase-databasen är installerad och insamlingsmätaren är ansluten. Medlemsregistrering och forum är aktiverade i preview inför integrationstest. Betalningar är ännu inte aktiverade. Inga nya betalda tjänster har aktiverats. Produktionshemsidan är oförändrad.

## Aktiveringsläge — fortsätt här

- **Preview:** https://codex-draconia-redesign.everdream-film.pages.dev/
- **Supabase:** organisation och projekt `Draconia`, projektref `reqweuzgakncileiosky`, Free, EU West (Ireland).
- **Databasen är redan installerad:** alla tre migrationer nedan är körda och verifierade. 22 tabeller, samtliga med RLS. **Kör inte om installationsmigrationerna.** Ett av användaren valt ägarkonto har nu bjudits in. Inga betalningar har registrerats.
- **Cloudflare Preview:** Supabase URL och publik publishable-nyckel är sparade. Servernyckeln finns endast som krypterad Secret. `FUNDRAISER_ENABLED`, `MEMBERS_ENABLED` och `FORUM_ENABLED` är `true`; `KOFI_LIVE_ENABLED` och `KOFI_TEST_ENABLED` är `false`. Preview återanvänder nu också `CONTACT_MAILER` → `everdream-contact-mailer`. Production har inte ändrats.
- **Verifierat mot den driftsatta servern:** `/api/support` returnerar `status: connected`, USD, `raisedMinor: 0`, `targetMinor: 35000`, `supportUrl: null`. Ko-fi/PayPal är inte anslutna och inga riktiga betalningar har testats.
- **Auth redirects:** Site URL är nu `https://codex-draconia-redesign.everdream-film.pages.dev`; återställ till `https://everdreamfilm.com` vid produktionslansering. `community.html`, `members.html` och `studio.html` är tillåtna för båda domänerna.
- **Resend:** `auth.everdreamfilm.com` är verifierad. Tre DNS-poster har lagts till för underdomänen; befintlig e-post har behållits. Avsedd avsändare är `Draconia <accounts@auth.everdreamfilm.com>`.
- **SMTP och leverans verifierade:** Resends officiella integration visar `Ready to send`. Supabase har efter omladdning SMTP aktiverat med `smtp.resend.com`, port 465, avsändarnamn Draconia och dold sparad hemlighet. Integrationen skapar en nyckel med Sending access begränsad till `auth.everdreamfilm.com`. Resend Billing visar 3 000 transaktionsmejl och $0/månad, utan registrerat betalkort. Inbjudan med ämnet `Your invitation to Draconia` skickades till användarens valda adress den 3 december och Resend bekräftade `delivered`. Det bekräftar mottagande e-postserver, inte att användaren öppnat mejlet eller loggat in.
- **Behåll den officiella integrationen:** användaren har godkänt Auth/Projects Read + Write till endast organisationen Draconia. **Resends `Revoke access` tar också bort Supabases SMTP-inställningar.** Detta observerades och kopplingen återställdes därefter. Använd inte den åtgärden som rutinmässig städning. Äldre oanvända nycklar från installationen finns kvar och kan rensas vid ett separat säkert nyckelbyte.
- **Konto-inbjudningar:** den vanliga inloggningen behåller PKCE. Dashboard-inbjudningar använder i stället `supabase/templates/invite.html` och serververifiering av engångshashen i `src/invitations.js`. Hashen ligger i fragmentet och tas bort ur adressfältets historik före nätverksanrop. Mallen är installerad under Auth → Emails → Invite user. Under preview ska Auth Site URL vara preview-origin utan avslutande snedstreck; återställ till produktionsorigin vid lansering. Detta behövs eftersom standardmallen annars öppnar gamla produktionssidan med ett inkompatibelt implicit callback-format.
- **Kvar före lansering:** acceptera inbjudan och prova medlemskonto/forum i preview, verifiera ägarkontot och tilldela ägar-/moderatorrättigheter, anslut Ko-fi och testa separat testendpoint, lägg in riktiga sociala adresser/API-behörigheter och publicera först efter kontrollerna.

Samtliga 16 automatiska testgrupper, inklusive PostgreSQL-, webhook- och inbjudningstester, passerade lokalt den 3 december. Bygget av 14 sidor lyckades. Mejlleveransen är separat verifierad i Resend. Användarens faktiska medlemsinloggning och Ko-fi mot den nya installationen återstår.

## Forumrättning 3 december 2026

Forumets trådfråga gav PostgREST `PGRST201` efter medlemsmigrationen: både författarens foreign key och `portal_follows` kopplar trådar till profiler. `src/forum-data.js` väljer nu uttryckligen `forum_topics_author_id_fkey` och `forum_replies_author_id_fkey`. Ingen databasändring eller ny behörighet behövs.

Forumvyn har kategorier med verkliga trådantal och senaste aktivitet, trådlista, sökning, sortering, egna trådar, författarpaneler, svar, spoilerhantering och trådföljning. Samma användares upprepade inloggningshändelser och ankarlänkar bygger inte längre om ett påbörjat svar. Nya medlemmar leds genom visningsnamn och tillbaka till den valda kategorins trådformulär.

Verifiering: 18 automatiska tester godkända. `scripts/check-forum-api.mjs` gjorde åtta skrivskyddade kontroller mot den riktiga Supabase-installationen (kategorier, författarkopplingar och nekad anonym åtkomst till medlemsroller). Isolerad lokal webbläsar-QA täckte profil → tråd → svar → följ samt bevarad text vid upprepad SIGNED_IN. QA-inlägg och konton finns bara i den lokala testadaptern och publiceras aldrig. Det återstår att bekräfta ett faktiskt inlägg från användarens egen inloggade webbläsare; vi använder inte hans session eller hittar på aktivitet.

## 1. Behåll befintlig hosting

Cloudflare Pages-projektet heter `everdream-film`. Behåll domänen och service-bindningen `CONTACT_MAILER`. HTML och webbläsarkod är färdigbyggda i repots rot, så den befintliga publiceringen behöver inte byta plattform. Om en build command används: `npm ci && npm run build`, output directory `.`. Aktivera preview deployments för grenen `codex/draconia-redesign` om de inte redan finns.

Kör `npm run build` efter ändringar i mallar eller JavaScript. Ändra inte bara genererade HTML-filer, eftersom nästa build skriver över dem.

## 2. Gemensam Supabase-databas

Välj ett projekt på **Free**, utan Pro, tillägg eller betalplan. Ett befintligt tomt projekt går bra. Forum och insamling använder samma databas och samma kontosystem.

I Supabase SQL Editor körs dessa filer, i ordning och en gång:

1. `supabase/migrations/202612020001_forum.sql`
2. `supabase/migrations/202612020002_support.sql`
3. `supabase/migrations/202612030003_members.sql`

De skapar separata tabeller för forum och insamling med databasstyrda behörigheter. Det andra skriptet skapar ett riktigt tomt mål på 350 USD och ett separat tomt testmål. Inga testbetalningar läggs in. Skripten är första installationen; kör inte om dem på en redan installerad databas.

## 3. Cloudflare-inställningar

I **Workers & Pages → everdream-film → Settings → Variables and Secrets** läggs värden in för rätt miljö. Supabase visar projektets URL och API-nycklar i projektinställningarna. Preview och Production ska hanteras separat. Publicera om efter att variablerna har ändrats.

| Variabel | Värde / användning |
| --- | --- |
| `SUPABASE_URL` | Projektets exakta `https://…supabase.co`-adress, utan avslutande snedstreck. |
| `SUPABASE_PUBLISHABLE_KEY` | Publik `sb_publishable_…` eller äldre `anon`-nyckel. Aldrig en service-role-/secret-nyckel här. |
| `MEMBERS_ENABLED` | `true` när den tredje migrationen och medlemsinloggningen är redo. |
| `FORUM_ENABLED` | `true` när forumets databas och inloggning är redo. Annars utelämnad. |
| `SUPABASE_SERVICE_ROLE_KEY` | Krypterad serverhemlighet för insamlingens serverfunktioner och import av verifierade YouTube-filmer till medlemskatalogen. Äldre service-role-JWT eller ny Supabase secret key. |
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

Profiladresser kan ändras i redaktörssidan `studio.html` när medlemsdatabasen är ansluten. Utan databas ändras de i `data/site.json`, följt av `npm run build`. Instagram, TikTok och X står som placeholders tills de riktiga adresserna finns. YouTube är ansluten som publik länk till den verifierade Beyond Hogwarts-kanalen.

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

## 8. Medlemskap, quiz och redaktörssida — 3 december 2026

Kör även `supabase/migrations/202612030003_members.sql` **en gång, efter de två tidigare migrationerna**. Den skapar privata samlingar, profiler, märken, trådföljning, omröstningar, nyheter och quizresultat. Endast quizfrågorna läggs in som innehåll. Inga påhittade medlemmar, röster, märken eller betalningar skapas.

Lägg till `MEMBERS_ENABLED=true` i Cloudflare först när migrationen är installerad. Kontosystemet återanvänder `SUPABASE_URL` och `SUPABASE_PUBLISHABLE_KEY`. Lägg till följande Auth Redirect URLs i Supabase för **varje miljö du faktiskt använder**:

- `https://everdreamfilm.com/members.html`
- `https://everdreamfilm.com/studio.html`
- `https://codex-draconia-redesign.everdream-film.pages.dev/members.html`
- `https://codex-draconia-redesign.everdream-film.pages.dev/studio.html`
- Behåll tidigare `/community.html`-adresser.

Använd separata Supabase-projekt för test/preview och produktion om testkonton och testinnehåll ska hållas helt åtskilda. Inloggningslänken använder PKCE och ska öppnas i samma webbläsare som begärde länken.

### Det medlemmen får

- **My chapter** (`members.html`): privat filmsamling, självmarkerad sett-status, bio, sex valbara emblem, sex achievements och valfri offentlig profil. E-post, filmer, quizresultat och notifieringar publiceras aldrig på profilen.
- **The story atlas** (`lore.html`): karaktärsporträtt, tittordning och ett femfrågors quiz. Gäster kan spela direkt utan konto. Övningsresultat ger inga märken och sparas inte. Medlemsquiz rättas av databasen och bästa resultatet sparas.
- **The noticeboard** (`journal.html`): endast publicerade produktionsnyheter och omröstningar. En röst per konto, ändringsbar tills omröstningen stängs. En omröstning med röster får inte byta fråga eller alternativ.
- **Forum**: följ en tråd för privata notifieringar om nya svar. Notifieringarna innehåller inte svarstext, författarnamn eller spoilertitlar. Dolda trådar och svar ger inga notifieringar. Notiser uppdateras när medlemssidan laddas; inga e-postutskick eller pushnotiser skickas.

Gästsamlingen stannar i webbläsaren. När en medlem väljer import kopieras den uttryckligen till kontot. På en delad dator är gästsamlingen gemensam för webbläsaren; kontosamlingar är privata. Funktionen följer inte upp om en film faktiskt spelats klart på YouTube.

### Din redaktörssida

`https://codex-draconia-redesign.everdream-film.pages.dev/studio.html` använder samma ägarlista (`fund_admins`) som insamlingsadministrationen. Kör ägarsteget i KOFI_SETUP.md även om du bara vill administrera innehållet; det aktiverar inga betalningar. Forumets moderatorer får inte automatiskt dessa rättigheter.

Här kan du:

1. Skriva, spara utkast, publicera och avpublicera produktionsnyheter. Lägg valfritt till ett riktigt YouTube-video-ID.
2. Skapa omröstningar, välja sluttid, ändra innan röster inkommit och stänga/avpublicera dem.
3. Lägga in riktiga sociala profiladresser. Detta ansluter länkarna; följarantal kräver fortfarande plattformens API enligt steg 5. Räknarnas konton ändras inte automatiskt när en profillänk ändras.
4. Ange sista datum för **Founding Member**. Tomt datum innebär att märket inte är öppet. Profilens skapandedatum styr behörigheten. Märket tilldelas när medlemmen besöker sin medlemssida eller gör en aktivitet; redan tilldelade märken bevaras om datumet ändras.
5. Ge eller återkalla **Artist’s Mark** för ett valt medlems-ID, till exempel från `profile.html?member=…`. Offentliga profiler kräver medlemmens medgivande; visningsnamn och ID finns också i Supabases `forum_profiles`.
6. Se en administrationshistorik och gå vidare till den befintliga insamlingsadministrationen.

Övriga märken räknas av servern: profil, fem sparade filmer, första synliga inlägget/svaret och minst 80 procent i ett medlemsquiz. Märken är kosmetiska och kräver ingen betalning. Quizet är avsett för underhållning, inte en tävling med priser; dess frågor och implementation finns i projektets källkod.

### Kontroller efter anslutning

Skapa två separata testmedlemmar och kontrollera att A inte kan läsa B:s samling eller notifieringar. Prova e-postlänk, utloggning, profil med offentlighet av/på, sparad film, import, sett-status, quiz, följd tråd och ett svar från det andra kontot. Testa ägaråtkomst, ett utkast, en publicerad nyhet och en omröstning med båda kontona. Kontrollera mobilens profilformulär och ägarformulär efter anslutning. Den här versionens automatiska tester kör riktiga PostgreSQL-regler lokalt; full e-postinloggning och de anslutna formulären behöver fortfarande detta integrationstest mot Supabase.

Inga nya abonnemang eller betalda API:er har aktiverats. Uppdatera serverhemligheter och anslutningar i respektive leverantörs inställningar, aldrig på en publik sida eller i GitHub.

### Nya filmer i medlemskatalogen

Samlingar och Archivist-märket godtar bara film-ID:n i serverns katalog. De 24 befintliga filmerna ingår i migrationen. Med `YOUTUBE_API_KEY`, `MEMBERS_ENABLED=true`, `SUPABASE_URL` och den krypterade `SUPABASE_SERVICE_ROLE_KEY` importerar `/api/films` nya verifierade uppladdningar från den konfigurerade kanalen till katalogen vid uppdatering (cache upp till en timme). Om anslutningen saknas eller importen misslyckas fungerar de befintliga filmerna; nya filmer kan då visas men inte sparas till kontot förrän katalogen synkroniserats. En publik klient kan inte lägga in påhittade film-ID:n för att tjäna märket.
