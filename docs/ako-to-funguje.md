# Ako to funguje

Pôvodný prehľad Samsung dát k 2026-10-17. Od 20. 10. pribudli používateľské účty a prednosť meraných hodnôt z Apple Health, Suunto a ďalších zdrojov. Aktuálne vzorce vrátane voliteľného HRV sú v [`skore.md`](skore.md), rozloženie dát a prechod v [`ucty-prevadzka.md`](ucty-prevadzka.md). Nasledujúce pozorovania o tom, čo Samsung posiela, sa týkajú pôvodného pripojenia; neobmedzujú ostatných poskytovateľov.

Konkrétne počty záznamov a dátumy pre tvoj účet sú len lokálne v `data/prehlad-dat.md` (mimo gitu).

## Cesta dát

```
hodinky a telefón Samsung
   │  Samsung Health zapisuje do Health Connect
   ▼
appka Open Wearables v telefóne ──► Tailscale Funnel (HTTPS) ──► Open Wearables v Dockeri (notebook, neskôr PC)
                                                                      │  surové dáta v Postgrese
                                                                      ▼
                                       owi (každých 10 min prepočíta posledných 14 dní a doladí odhady)
                                                                      │  denné výsledky v data/owi.db
                                                                      ▼
            owi serve (čítanie jedným tokenom, zápisy druhým) ◄──► Funnel /owi ◄──► web (Vercel) ◄──► prehliadač
                  │  zápisy zo Samsung Health v data/zapisy/zapisy.db
                  ▼
            owi ich pri ďalšom behu použije na doladenie
```

- **Open Wearables** prijíma dáta z telefónu, ukladá ich a ponúka ich cez API aj MCP (pre Claude).
- **owi** z nich ráta denné hodnoty podľa slovenského času a dolaďuje odhady podľa zápisov zo Samsung Health.
- **Web** zobrazuje výsledky `owi` a prijíma zápisy; heslo a oba tokeny má len server, prehliadač nie.

## Zdroje

| Zdroj | Čo to je | Čo z neho máme |
|---|---|---|
| **Samsung Health cez Health Connect** (`com.sec.android.app.shealth`) | Samsung Health zapisuje dáta z hodiniek do Health Connect, appka OW ich odtiaľ číta | tep (hustý), spánok s fázami, tréningy, denný súčet krokov, vzdialenosť tréningov, SpO2, VO2max, váha, výška, telesný tuk, bazálny výdaj |
| **Krokomer telefónu cez Health Connect** (`com.android.healthconnect.phone…`) | Health Connect sám počíta kroky telefónu | kroky v intervaloch, vzdialenosť, kalórie |
| **Samsung Health priamo** (provider `samsung`) | priame napojenie appky OW na Samsung Health | dlhá história spánku a riedkeho tepu z hodiniek, hodinové kroky a aktívne kalórie, Sleep Score (cez `health-scores` od OW 0.10.0), váha, výška; tréningy neposlal |
| **Iné appky cez Health Connect** | napr. appka na stravu | občas váha a telesný tuk |

**Poradie zdrojov v Open Wearables:** Health Connect = 1, Samsung priamo = 2. Pri prekryve vyhráva Health Connect, lebo má hustejší tep.

**Odporúčanie:** v appke nechať zapnutý hlavne Health Connect. Priame napojenie na Samsung pri prvej synchronizácii uložilo vzdialenosť ako kalórie (opravené ručne v databáze), čo by sa mohlo zopakovať.

**Neúplné kroky (zistené 15. 10.):** Samsung Health má v Health Connect za každý deň jeden záznam krokov, ktorý cez deň prepisuje. Appka OW s Android SDK starším ako 0.13.0 číta Health Connect podľa času začiatku záznamu, takže pošle len prvú, rannú hodnotu a neskoršie prepisy vynechá; dni od 13. 10. tak majú v databáze len rannú časť krokov. SDK 0.13.0 prešlo na zmeny z Health Connect (`getChanges`), ktoré prepis zachytia, a 0.13.1 opravilo aj ukladanie vzdialenosti ako kalórií pri priamom Samsungu ([CHANGELOG SDK](https://github.com/the-momentum/open_wearables_android_sdk/blob/main/CHANGELOG.md)). Riešenie: novšia verzia appky; po prihlásení SDK vymaže kurzory a pošle všetko znova, backend staré hodnoty prepíše a `owi` prepočíta posledných 14 dní (staršie dni `owi sync --from D`).

## Aké dáta máme

| Údaj | Odkiaľ | Hustota | Na čo ho používame |
|---|---|---|---|
| Tep | Health Connect | cca raz za minútu, v tréningu po sekundách | pokojový tep, zóny, aktívny čas, kalórie, tep tréningov, záťaž a regenerácia |
| Kroky | Samsung Health (denný súčet), Samsung priamo (po hodinách), telefón | denne / po hodinách | kroky dňa, vzdialenosť |
| Spánok | Health Connect (od začiatku používania OW), Samsung priamo (staršia história) | každá noc, s fázami | dĺžka, fázy, časy, zdriemnutia, pravidelnosť |
| Tréningy | Health Connect | každý tréning | typ, čas, tep, zóny, vzdialenosť |
| Vzdialenosť | Samsung Health (pri tréningu), telefón | pri tréningoch / v intervaloch | vzdialenosť tréningov |
| VO2max | Samsung Health | občas | odhad kalórií, kondícia |
| Váha, výška, telesný tuk | Samsung Health, iné appky | zriedka (pri meraní) | kalórie, bazálny výdaj, neskôr zloženie tela |
| SpO2 | Samsung Health | občas | zatiaľ nepoužívame |

**Nemáme:** HRV (variabilitu tepu), dýchaciu frekvenciu, teplotu kože, svalovú hmotu. Open Wearables by ich vedel prijať (pozná napr. `HEART_RATE_VARIABILITY`, `RESPIRATORY_RATE`, `SKELETAL_MUSCLE_MASS`, `BODY_TEMPERATURE`), ale Samsung Health ich do Health Connect neposiela. Či by ich priniesol Samsung Health SDK, treba overiť.

## Čo počítame presne

Pre každý deň podľa slovenského času (polnoc–polnoc, `Europe/Bratislava`):

| Údaj | Ako |
|---|---|
| **Kroky** | Najvyššia z troch hodnôt: denný súčet zo Samsung Health (záznam o lokálnej polnoci), súčet hodinových krokov zo Samsungu, súčet krokomera telefónu. Pri čísle je uvedený zdroj. |
| **Tep** | Priemer za každú minútu. Pokojový tep = najnižší 30-minútový kĺzavý priemer dňa (bez súvislej polhodiny 5. percentil, pod hodinu dát nič; pri Apple Watch, ktoré v pokoji merajú raz za pár minút, najnižšia polhodina podľa hodín s aspoň 4 meraniami). K tomu minimum, priemer, maximum. |
| **Zóny** | Minúty podľa % maximálneho tepu: ľahká 50–70 %, stredná 70–85 %, vysoká ≥ 85 %. Maximálny tep = nastavený, inak z kalibrácie, inak najvyšší pozorovaný (strop 210). |
| **Spánok** | Prekrývajúce sa záznamy z dvoch zdrojov sa zlúčia (vyhráva Health Connect, potom dlhší). Hlavný spánok dňa + zdriemnutia. Minúty v hlbokom, REM, ľahkom spánku a bdení. |
| **Tréningy** | Rovnaký typ so začiatkom do 2 min = jeden tréning (vyhráva Health Connect). Tep a zóny z minútového tepu počas tréningu. Vzdialenosť zo záznamu Samsung Health v čase začiatku. |

### Priebeh tréningu

Ku každému tréningu si sync stiahne z Open Wearables rýchlosť, kadenciu, nadmorskú výšku, polohu a výkon za čas tréningu a s tepom dňa z toho zostaví **stopu** (`workout_tracks` v `owi.db`, modul `tracks.py`):

- **Grafy:** tep, rýchlosť, kadencia, výška a výkon v priemeroch po 5 s, pri dlhom tréningu po dlhších úsekoch, najviac 720 bodov na sériu. Každý typ ide z jedného zdroja (toho s najviac hodnotami), takže sa nemiešajú kópie Samsungu a Health Connectu.
- **Vzdialenosť a medzičasy:** z rýchlosti (hodnota platí do ďalšej, dlhšie ticho je pauza; pri automaticky rozpoznanej chôdzi chodí rýchlosť raz za minútu), bez rýchlosti z trasy. Natiahne sa na vzdialenosť z hodiniek, keď sa líšia najviac o tretinu. Medzičasy po 1 km, pri bicykli po 5 km. Stúpanie počíta zmeny výšky aspoň o 1 m.
- **Trasa:** len tvar, ako metre od juhozápadného rohu, nie GPS súradnice. Open Wearables ukladá polohu na 3 desatinné miesta (asi 100 m), takže surová trasa je „schodovitá“. owi ju zrekonštruuje z momentov, keď sa zaokrúhlená hodnota zmení.
- Stopa sa sťahuje znova, kým nie je spočítaná aspoň 6 h po konci tréningu; potom je hotová a sync ju už nesťahuje. Staršie tréningy dostanú stopu pri prepočte ich dňa (`owi sync --from …`).

`owi serve` ju vracia na `GET /v1/workouts/<id>?account=…` (tréning so strainom + `track`, alebo `track: null`), web na `GET /api/workouts/<id>` s rovnakou kontrolou relácie ako `/api/data`. Detail je na webe `/treningy/<id>` a v appke v detaile tréningu na karte Aktivita.

## Čo odhadujeme

Samsung Health tieto hodnoty počíta sám a nikam ich neposiela, takže ich len približujeme. V databáze majú stĺpce s príponou `_est`, na webe znak ≈.

| Údaj | Ako |
|---|---|
| **Vzdialenosť** | kroky × dĺžka kroku |
| **Aktívny čas** | minúty v tréningu + minúty s tepom aspoň o *prah* nad pokojovým |
| **Kalórie z aktivity** | za každú aktívnu minútu: podiel rezervy tepu × (VO2max − 3,5) × váha × 5 kcal na liter O₂, vynásobené *koeficientom* |
| **Kalórie spolu** | bazálny výdaj + kalórie z aktivity (bazál zo Samsung Health, inak z nastavenia, inak doladený) |
| **Kalórie tréningu** | to isté len za minúty tréningu |

**Dolaďovanie:** dĺžka kroku, prah tepu, koeficient kalórií a náhradný bazál sa dolaďujú podľa čísel, ktoré používateľ občas zapíše zo Samsung Health na webe (stránka Zápis). Zápisy sú v `data/zapisy/zapisy.db`; priečinok vytvorí `owi sync` aj `owi serve`, ak chýba. Kroky, aktívne kalórie a Sleep Score posiela Samsung pri priamom napojení sám; owi ich uloží pri dni (`samsung_*` v `day_features`) a použije ako **automatické zápisy** tam, kde ručný zápis číslo nemá (kroky a kalórie len za ukončené dni), takže na webe sa tieto polia už nevypĺňajú. `owi sync` každých 10 minút skontroluje, či pribudol alebo sa zmenil zápis či automatické číslo, a vtedy (inak raz denne) parametre doladí: novšie dni vážia viac, pri málo dňoch ostávajú hodnoty blízko predvolených a nová hodnota sa prijme, len ak na najnovších dňoch netrafí horšie. Pri zmene parametrov prepočíta všetky uložené dni, najviac raz za 24 h. Dĺžku kroku sa učí aj sama z chôdze a behu, ktoré majú vzdialenosť aj kroky telefónu. Parametre sú v `data/params.json`, váhy odhadov Samsung skóre v `data/score_weights.json`, história v tabuľke `params_history` v `owi.db`. Postup a čísla v [`skore.md`](skore.md) §7.

## Skóre

Vzorce v [`skore.md`](skore.md), návrh v [`superpowers/specs/2026-10-14-skore-design.md`](superpowers/specs/2026-10-14-skore-design.md). Počítajú sa v dvoch krokoch: `owi sync` z každého dňa uloží **znaky dňa** (tabuľka `day_features`) a z nich prepočíta **skóre** (tabuľka `day_scores`) od prvého zmeneného dňa dopredu, lebo skóre na seba nadväzujú. `owi rescore` prepočíta skóre zo znakov bez sťahovania.

| Kedy | Čo | Podľa |
|---|---|---|
| ráno | **Readiness** (regenerácia) | Oura Readiness bez HRV a teploty, ako odhad; po 14 nociach a len po zaznamenanej noci |
| ráno | **Sleep Performance** (hlavné číslo), **Sleep Score** (prepínač) | WHOOP, Apple |
| ráno | **Samsung Sleep Score** a **Energy Score** (odhady) | časti podľa popisu Samsungu, váhy naučené zo zápisov (Sleep Score hlavne z tých, ktoré Samsung pošle sám); od 10 zápisov daného skóre |
| ráno | **Pravidelnosť spánku** | Sleep Regularity Index za 14 dní |
| ráno | **Activity** (včerajšok a týždeň) | Oura Activity |
| večer | **Strain dňa** aj tréningov (0–21) | WHOOP |
| večer | **Potreba spánku na nasledujúcu noc** | WHOOP |
| týždeň | **Stav záťaže** | Polar Cardio Load; po 28 dňoch |
| kedykoľvek | **Varovanie pred chorobou alebo preťažením** | NightSignal (nočný tep o ≥ 4 bpm nad normálom dve noci po sebe) |
| denne | **Skóre dňa** | priemer Readiness, Sleep Performance a Activity (aspoň dvoch z nich); pri červenom varovaní najviac 50 |
| dlhodobo | **VO2max** (hodinky a Uth–Sørensen), **WHOOP Age** | Samsung, WHOOP white paper |

Web ich dostane cez `owi serve` ako `scores` pri každom dni, k tomu `sleep_timeline` (fázy spánku), `samsung` (zápis dňa alebo `null`), `samsung_auto` (čísla, ktoré Samsung poslal sám, alebo `null`), `strain` pri tréningoch a na najvyššej úrovni `calibration` (parametre, počet dní so zápisom alebo automatickým číslom, odchýlka od Samsungu).

**Vek 17 rokov:** odporúčania pre spánok sú pre tínedžerov iné ako pre dospelých, 8–10 h (National Sleep Foundation pre 14–17 rokov, AASM pre 13–18 rokov). Výrobcovia pracujú s dospelými hodnotami okolo 7–9 h, preto je spodná hranica potreby spánku 8 h.

**Dni bez dát:** deň s menej ako 1 000 minútami tepu (hodinky neboli nosené alebo sa tep neprenášal) sa nerátá do základov ani do stavu záťaže a ukončený taký deň nemá strain ani Activity. Chýbajúca hodnota je vždy `null` s poznámkou, nikdy nula.

## Liga

Rodinná týždenná súťaž; pravidlá a dôvody sú v [`superpowers/specs/2026-12-29-liga-design.md`](superpowers/specs/2026-12-29-liga-design.md). Po každom behu `owi sync` prejde modul `league.py` uložené dni všetkých hráčov, v pondelok o 12:00 uzavrie minulý týždeň (neskorší prepočet ho už nezmení), posunie koruny a uloží hotovú tabuľku do `data/league/league.db`. Samotné pravidlá sú čisté funkcie v `league_rules.py`. Chyba Ligy sa len vypíše (`chyba: liga: …`), synchronizáciu nezastaví.

- **Režim** `owi league mode off|preview|on`, predvolene `off`. V `preview` hrajú všetci spárovaní aktívni ľudia, Ligu vidí len aktívny admin a prvý beh dopočíta štyri uzavreté týždne dozadu. V `on` zatiaľ nikto nehrá ani nič nevidí, lebo zapojenie zo strany ľudí ešte neexistuje.
- `owi league reset --yes` zmaže týždne, koruny, rodinný cieľ a hráčov, režim ostane. `owi league show --account <id účtu>` vypíše presne to, čo dostane web.
- `owi serve` ju vracia na `GET /v1/league/<id účtu>` so zapisovacím tokenom; komu nepatrí, dostane 404 `league_off`. V odpovedi sú len krátke id hráčov (`p1`), krstné mená a hodnoty, ktoré ostatní smú vidieť.
- Priečinok `data/league` musí pred prvým štartom `api` existovať a patriť používateľovi kontajnera (10001). Ak chýba, vytvorí ho Docker ako root a `owi` doň nezapíše.

## Kde čo beží

| Čo | Kde |
|---|---|
| Open Wearables (API, databáza, admin portál) | Docker na notebooku, `localhost:8000` a `:3000` |
| owi (prepočet a dolaďovanie) a owi serve (API pre web) | Docker, kontajnery `owi-owi-1` a `owi-api-1`, API na `127.0.0.1:8787`; `api` má `data/` len na čítanie a navyše `data/accounts/`, `data/zapisy/` a `data/league/` na zápis |
| Verejná adresa | Tailscale Funnel: `/` pre telefón, `/owi` pre web |
| Web | priečinok `web/`, nasadený na Vercel (projekt `zdravie`, root `web`, nasadí sa po každom pushi do vetvy); lokálne `npm run dev -- -p 3100` |

Po reštarte notebooku treba spustiť Docker Desktop a appku Tailscale (ideálne s Tailscale nastaveným na „Run unattended“); kontajnery potom nabehnú samy. Open Wearables potrebuje pre to vlastný `docker-compose.override.yml` s `restart: unless-stopped` pre všetky služby, inak celery worker po reštarte Dockeru nenabehne a dáta z telefónu ostanú nespracované vo fronte.

**Funnel a VPN:** VPN na notebooku (NordVPN), ktorá sa pripojí alebo zmení server, nechá Tailscale bežať, ale Funnel prestane odpovedať, kým sa Tailscale znova nepripojí. Naplánovaná úloha Windows „owi Funnel watchdog“ spúšťa každých 5 minút [`scripts/funnel-watchdog.ps1`](../scripts/funnel-watchdog.ps1): skúsi Funnel zvonku (verejné adresy cez DNS over HTTPS) a keď dvakrát po sebe neodpovie, spraví `tailscale down` a `tailscale up` (najviac raz za 10 minút). Záznam je v `data/funnel-watchdog.log`.
