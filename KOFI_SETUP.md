# Aktivera Draconias avsnittsmål med Ko-fi

Status 4 december 2026: implementationen är byggd och automatiskt testad. **Supabase är ansluten i preview** och den driftsatta `/api/support` returnerar det beständigt sparade målet **0 av 350 USD**. Ko-fi-kontot är skapat som Beyond Hogwarts med den verifierade profiladressen https://ko-fi.com/beyondhogwarts. PayPal visar Connected, Sverige är bekräftat och engångsstöd i USD är standard. Ko-fi Standard är avstängt: Ko-fis avgift på engångsstöd är 0 procent, medan PayPals avgifter och eventuell valutaväxling är separata. Ägarbehörighet är tilldelad det uttryckligen godkända, bekräftade kontot. Ko-fis verifieringstoken är sparad som krypterade serverhemligheter i Cloudflare Preview.

**Ett verkligt leveranstest från Ko-fis testverktyg är genomfört:** två testaviseringar gav exakt en betalningspost på 3 USD i TEST-historiken. Den publika live-mätaren förblev 0 av 350 USD. Testläget är därefter avstängt. Ko-fis webhook-adress är `https://codex-draconia-redesign.everdream-film.pages.dev/api/kofi`. `KOFI_LIVE_ENABLED=true` och `SUPPORTER_PERKS_ENABLED=true` aktiverar riktiga aviseringar och supporterbelöningen på den publika Draconia-previewen. Inställningarna gäller från nästa deployment. Ingen riktig betalning har utförts som test; den första verkliga betalningen återstår att stämma av. Produktionshemsidan på huvuddomänen är oförändrad; peka inte webhooken dit innan den nya backendversionen är driftsatt där.

## Vad som redan finns

- Filmisk stödsektion på startsidan och `support.html`, med belopp, mål, procent och progressbar.
- Automatisk hämtning vid öppning, när fliken blir aktiv och varje minut medan den är synlig. Servercache är 15 sekunder. En redan öppen sida visar normalt ett nytt mottaget stöd inom cirka 75 sekunder.
- `POST /api/kofi` för riktiga betalningar och separat `POST /api/kofi-test` för testaviseringar.
- Kontroll av verifieringstoken på servern, transaktionssäker lagring, skydd mot dubbla betalnings- och meddelande-ID:n.
- Bara engångsstöd av typen `Donation` eller `Tip` räknas (Ko-fis olika benämningar). Prenumerationer, medlemskap och köp räknas inte.
- Bara USD räknas i USD-mätaren. Andra valutor sparas separat för granskning utan automatisk omräkning.
- Privat adminsida `admin.html`: ändra titel/mål, starta nästa mål, se historik, registrera manuellt stöd och korrigera fulla eller partiella återbetalningar.
- Vid 100 procent visas **“Fully funded — thank you!”**. Överstöd ligger kvar i samma mål tills du själv startar nästa. Inget överförs automatiskt.

## 1. Koppla PayPal till Ko-fi

1. Skapa eller logga in på ditt konto på [Ko-fi](https://ko-fi.com/).
2. Öppna [Settings → Payment](https://ko-fi.com/settings?tab=payment).
3. Anslut ditt PayPal-konto och slutför PayPals egna steg. Ko-fi stöder både privata PayPal-konton och företagskonton; välj kontotyp efter verklig användning och PayPals villkor. Ägaren har själv skapat och anslutit sitt konto. Denna webbplats behöver aldrig ditt PayPal-lösenord.
4. Välj **USD** som Ko-fi-valuta. Målet och mätaren är i USD.
5. Välj gratisläget. Stäng av **Get all of Ko-fi / Standard / Contributor** om det är aktiverat och du vill ha 0 procent Ko-fi-avgift på engångsstöd. Ko-fis benämning kan skilja sig mellan vyer. Välj inte Gold eller något betalabonnemang.
6. Aktivera engångsstöd. Kopiera din **verkliga publika Ko-fi-profiladress**. Den används som `KOFI_URL` nedan.

Ko-fi skickar pengar direkt till ditt PayPal-konto. PayPals avgifter är separata. PayPal kan visa kontouppgifter för betalaren enligt sina egna inställningar; hemsidan publicerar inga givaruppgifter.

Ko-fis gratisläge erbjuder fortfarande ett val för månatligt stöd. Den publika sidan har kontrollerats visuellt med **One time** valt och inställningen **Default to monthly tips** avstängd. Att dölja månadsvalet kräver Ko-fi Standard enligt den observerade kontovyn; det har inte aktiverats. Mätaren och $100-belöningen räknar enbart engångsstöd. Ko-fis avgift på månatligt stöd är fortfarande 5 procent.

## 2. Skapa databas och ägarkonto

Databasen i projektet Draconia är redan installerad med alla fyra migrationer. **Kör inte om dem.** Steg 2–3 i [DRACONIA_SETUP.md](DRACONIA_SETUP.md) beskriver installationen för ett nytt projekt. Ett bekräftat ägarkonto finns redan och den godkända ägarbehörigheten i `fund_admins` är aktiverad. SQL-exemplet nedan är endast en instruktion för en ny installation; upprepa inte behörighetsändringen för det befintliga kontot.

Använd det befintliga bekräftade kontot; skapa inte ett dubblettkonto. För en helt ny installation skapar och bekräftar ägaren först sitt konto via den ordinarie inloggningsprocessen. Lösenord ska endast anges i tjänstens egna inloggningsfält.

Kör sedan följande i Supabase SQL Editor, med **din faktiska inloggningsadress**:

```sql
insert into public.fund_admins(user_id)
select id from auth.users
where email = 'DIN_INLOGGNINGSADRESS'
on conflict do nothing;
```

Kontrollera att exakt ditt konto finns i `fund_admins`. En vanlig forummedlem eller moderator får ingen tillgång till pengahanteringen. Användaren kan inte själv lägga till sig i den tabellen.

## 3. Lägg in serverinställningarna i Cloudflare

Öppna **Workers & Pages → everdream-film → Settings → Variables and Secrets**. Välj rätt miljö. Spara privata nycklar som **Secret / Encrypt**. Lägg aldrig nycklar i GitHub eller i `data/site.json`.

| Namn | Sätt till |
| --- | --- |
| `SUPABASE_URL` | Ditt projekts URL, utan avslutande `/`. |
| `SUPABASE_PUBLISHABLE_KEY` | Projektets publika publishable-/anon-nyckel. |
| `SUPABASE_SERVICE_ROLE_KEY` | Projektets serverhemlighet, som krypterad secret. |
| `FUNDRAISER_ENABLED` | `true` |
| `KOFI_URL` | Din riktiga `https://ko-fi.com/…`-profiladress. |
| `KOFI_TEST_ENABLED` | `true` under testningen. |
| `KOFI_TEST_VERIFICATION_TOKEN` | Verifieringstoken från Ko-fis webhook-sida, som krypterad secret. |
| `KOFI_LIVE_ENABLED` | `false` tills testerna är klara. |
| `KOFI_VERIFICATION_TOKEN` | Samma verifieringstoken från Ko-fi, separat krypterad secret för den riktiga endpointen. |

Ingen betalfunktion syns som aktiv innan en riktig profiladress och live-flaggan finns. Bygg/publicera om efter att variablerna sparats. Nuvarande Draconia-preview har `KOFI_LIVE_ENABLED=true`, `SUPPORTER_PERKS_ENABLED=true` och `KOFI_TEST_ENABLED=false` efter avslutat leveranstest och verifierad PayPal-anslutning. Den miljön behandlar därför riktiga betalningar, trots Cloudflares benämning Preview. Håll framtida testning i separat testmiljö och använd aldrig Ko-fis testknapp mot live-adressen.

## 4. Testa utan att ändra riktiga belopp

1. Öppna den driftsatta sidans `/admin.html` och logga in med ägarkontot.
2. Välj **TEST — sandbox only**. Bekräfta att det står TEST.
3. Öppna [Ko-fi → Webhooks](https://ko-fi.com/manage/webhooks).
4. Ange webhook-URL **`https://everdreamfilm.com/api/kofi-test`**, men först när denna nya version faktiskt är driftsatt på domänen. Vid test av en preview används preview-sidans verkliga domän följd av `/api/kofi-test` i stället.
5. Använd Ko-fis **Send test payment** för ett engångsstöd. Det ska returnera HTTP 200 och synas i TEST-ledgern. Kontrollera samtidigt att den publika mätaren fortfarande visar $0.
6. Skicka om exakt samma meddelande/transaktion om testverktyget tillåter det. Totalen får bara öka en gång. Ett nytt testmeddelande med ett nytt transaktions-ID är däremot en separat testbetalning.
7. Prova att ändra testmålets titel, registrera teststöd och en partiell återbetalning. Starta ett nytt TEST-mål. Det ska börja på $0 medan det gamla finns kvar i historiken.

**Ko-fis exempelpayload har ingen tillförlitlig testmarkör.** Därför avgör den separata URL:en var testdata sparas. Använd aldrig Ko-fis testknapp mot `/api/kofi`. Test- och live-tabellrader skiljs även i databasen och publiceringsfunktionen läser enbart live-målet. En token är en gemensam hemlighet, inte en signatur från PayPal; håll den privat.

## 5. Aktivera riktiga aviseringar

När testerna ovan är klara:

1. Kontrollera att PayPal är anslutet. Ko-fis webhook ska använda `/api/kofi` på den miljö som faktiskt kör Draconias backend. Preview-adressen är redan förberedd. Byt till **`https://everdreamfilm.com/api/kofi`** först när den nya produktionsversionen är driftsatt på huvuddomänen.
2. I rätt Cloudflare-miljö: sätt `KOFI_LIVE_ENABLED=true`. Behåll `KOFI_TEST_ENABLED=false` efter avslutad testning. Preview och Production har separata inställningar och hemligheter.
3. Publicera om och öppna `/support.html`. Den riktiga stödknappen ska nu öppna din egen Ko-fi-sida.
4. När den första verkliga betalningen kommer, stäm av tre saker: mottaget belopp i Ko-fi/PayPal, betalningsreferensen på adminsidan och den publika mätaren. Ingen verklig betalning har gjorts som del av utvecklingstesterna.

Mätaren räknar mottaget engångsstöd **före betalningsavgifter**, inte beloppet som återstår på PayPal efter avgifter. Den diskreta texten på sidan säger det uttryckligen.

## 6. Daglig administration

Öppna **`/admin.html`** på den driftsatta domänen. Sidan är inte länkad i besökarnas meny. Skyddet ligger i kontot och databasen, inte i att adressen är dold.

| Åtgärd | Så gör du |
| --- | --- |
| Ändra rubrik eller målsumma | Välj målet i **Goals & history**, fyll i titel/Goal amount och tryck **Save goal**. |
| Starta nästa avsnitt | Tryck **Start a new goal**, ange titel och belopp och markera att det gamla målet ska arkiveras. Det nya börjar på $0. |
| Lägg in ett startbelopp eller externt stöd | Välj rätt mål. Ange ett positivt USD-belopp och en privat förklaring under **Manual support & corrections**. |
| Rätta ett felaktigt totalbelopp | Lägg in en positiv eller negativ korrigering med orsak. Gamla poster skrivs inte över. Totalen kan inte bli negativ. |
| Återbetalning | Gör själva återbetalningen i PayPal först. Välj sedan rätt betalning i **Record a refund** och ange belopp. Fulla och partiella återbetalningar stöds; du kan inte registrera mer än betalningens återstående belopp. |
| Visa tidigare avsnitt | Välj ett arkiverat mål. Dess betalningar och korrigeringar finns kvar. |
| Stöd i annan valuta | Posten står som **currency mismatch** och räknas inte i USD. Om du vill räkna den, lägg in ett manuellt verifierat USD-belopp och ange originalbelopp, valutakurs och betalningsreferens i den privata orsaken. |
| Betalning från före första målets start | Posten står som **unassigned**. Den syns för granskning, men räknas först om du lägger in en manuell korrigering på rätt mål. |

Försenade aviseringar kopplas till målet som gällde när betalningen **gjordes**, inte till målet som råkar vara aktivt när aviseringen tas emot. Om en besökare betalar först efter att du startat ett nytt mål hör betalningen till det nya målet. Samma generella Ko-fi-profil används för stödet; det finns ingen automatisk uppdelning mellan andra Ko-fi-projekt.

Ko-fis dokumenterade webhook skickas vid betalning och ger ingen återbetalningssynk i denna implementation. Återbetalningar måste därför registreras enligt ovan. **Record refund skickar inga pengar.**

## 7. Vad som är testat

De automatiserade testerna nedan använder tydligt märkta testhändelser i en tillfällig lokal databas. De ligger inte i den riktiga mätaren.

- Giltig webhook → databas → publik totalsumma.
- Fel verifieringstoken, ogiltiga belopp, fel metod, för stor payload och orimliga tidsstämplar.
- Samma meddelande/transaktion räknas bara en gång; motstridigt återanvänt ID godtas inte.
- Prenumerationer/köp ignoreras; EUR påverkar inte USD-mätaren.
- TEST-belopp når aldrig den publika live-totalen.
- Databasen stängs och öppnas igen från disk; mål, belopp och historik finns kvar.
- Obehöriga konton kan varken läsa privata betalningsrader eller ändra mål/behörigheter.
- Manuella belopp, dubblettskydd för korrigeringar, delåterbetalning och spärr mot för stor återbetalning.
- Måländring, fullfinansiering utan automatiskt målbyte, nytt mål med nollsaldo och försenad betalning till föregående mål.
- Databasfel ger HTTP 503 så att Ko-fi kan försöka igen. Publik totalsumma ersätts inte med ett påhittat nollbelopp vid driftfel.

Utöver de automatiserade testerna har Ko-fis eget testverktyg levererat till Cloudflare och Supabase: två aviseringar med samma transaktionsreferens gav en beständigt sparad TEST-post på 3 USD. Databasfråga och publik supportsida bekräftade att live-totalen var oförändrad på 0 USD. Ägarrollen har verifierats i databasen.

Återstående kontroller: ägarens inloggade administrationsvy och avstämning av den första riktiga betalningen mot Ko-fi/PayPal och den publika mätaren. PayPal-anslutning och Ko-fis 0 procent för engångsstöd har verifierats i kontots inställningar. PayPals eventuella bank- eller kortverifiering hanteras av ägaren; en ansluten Ko-fi-betalmetod bevisar inte att varje framtida betalning eller banköverföring lyckas. Inget betalabonnemang har aktiverats.

## Kostnad och källor

Målet är **0 kr extra löpande drift** för själva mätaren inom Cloudflare Pages Functions och Supabase Free. Inga betaltjänster är aktiverade. Kvoter och eventuell inaktivitetspaus behöver följas; se huvudguiden. PayPal-/Ko-fi-avgifter är separata och beror på kontots inställningar.

Kontrollerat 2 december 2026: [Ko-fi webhook](https://help.ko-fi.com/hc/en-us/articles/360004162298-Does-Ko-fi-have-an-API-or-webhook), [privat PayPal](https://help.ko-fi.com/hc/en-us/articles/29745501815709-Beginner-FAQs), [Ko-fi avgifter](https://help.ko-fi.com/hc/en-us/articles/360002506494-Does-Ko-fi-take-a-fee), [Supabase Free](https://supabase.com/pricing), [Cloudflare Functions-priser](https://developers.cloudflare.com/pages/functions/pricing/).

## Personlig videohälsning för $100+

Den nya valfria belöningen är en personlig videohälsning i nästa Draconia-avsnitt och märket **Patron of the Story**. Den gäller en enskild registrerad engångsbetalning i USD på minst $100, före avgifter och efter registrerade återbetalningar. Belopp i andra valutor och separata betalningar slås inte ihop för belöningen.

Databasmigration004 är installerad och `SUPPORTER_PERKS_ENABLED=true` är satt i samma miljö som live-kopplingen. Kö och godkännande finns i `/admin.html`, medan medlemmen skickar sitt privata önskemål i `/members.html#supporter-rewards`. Ägaren måste kontrollera betalningsägarskap i Ko-fi; inga märken delas ut automatiskt bara för att någon skriver en referens. Videohälsningen produceras och läggs in av skaparen, och medlemmen samtycker själv till vilket namn som får visas. Se den fullständiga rutinen i DRACONIA_SETUP.md.
# YouTube-medlemsintäkter i avsnittsmålet

Migration `202612040006_youtube_funding.sql` lägger till en separat, ägarskyddad YouTube-summa per mål. `/admin.html` har formuläret **YouTube memberships**. Ange det sammanlagda medlemsintäktsbelopp som avsätts till det valda avsnittet, i USD, datum för avläsningen och en privat anteckning om rapportperiod, originalvaluta och eventuell omräkning. Markera uppskattade intäkter eller ungefärlig valutaomräkning som **estimated**.

En uppdatering **ersätter** målets tidigare YouTube-summa. Den adderar inte samma rapport igen. Begäranden är idempotenta och versionskontroller förhindrar att gamla formulär skriver över nyare belopp. Tidigare belopp och källanteckningar sparas i den privata ändringshistoriken. Ett nytt mål börjar med noll YouTube-intäkter; tidigare mål bevaras. Fördela inte samma intäkt till flera avsnitt eller både till YouTube-fältet och en manuell korrigering.

Publikt visas endast belopp, om beloppet är preliminärt och datum för rapporten. Inga medlemsnamn eller privata anteckningar exponeras. Ko-fi-belopp är före betalningsavgifter; YouTube-belopp ska vara kanalägarens rapporterade medlemsintäkt efter YouTubes avdrag. Uppskattade intäkter och valutaomräkningar kan korrigeras senare, även till noll.

Detta är manuell rapportering. Den befintliga YouTube Data API-nyckeln hämtar offentligt abonnentantal, inte medlemsintäkter. Automatisk ekonomidata kräver separat OAuth-behörighet och en rapport som faktiskt kan skilja medlemsintäkter från annonsintäkter och YouTube Premium. Ingen sådan automatisk anslutning aktiveras av denna migration och inga återkommande avgifter tillkommer.
