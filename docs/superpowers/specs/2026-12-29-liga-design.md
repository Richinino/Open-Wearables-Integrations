# Liga – rodinná súťaž v Zdraví

Dátum: 2026-12-29. Stav: schválené 2026-12-29 s dvomi zmenami (skóre spánku bez handicapu, koruny sa hýbu každý deň). Súvisí: [`2026-10-18-viac-pouzivatelov-design.md`](2026-10-18-viac-pouzivatelov-design.md), [`docs/skore.md`](../../skore.md).

## Prečo

Traja členovia rodiny chcú spať viac, pravidelnejšie a kvalitnejšie. Liga im má dať každý deň na oči, kto ako spal, a zmeniť to na hru, ktorá motivuje. Popri spánku porovnáva aj pohyb. Spánok je hlavný, preto má dvojnásobnú váhu.

## Ciele

1. Denné poradie poslednej noci a týždenné poradie v šiestich disciplínach.
2. Férovosť medzi ľuďmi rôzneho veku, kondície a s rôznymi hodinkami.
3. Koruny a trvalé achievementy viditeľné pri mene.
4. Upozornenie, keď ťa niekto predbehne alebo keď ty predbehneš niekoho.
5. Dobrovoľnosť: kto sa nezapojí, nikoho nevidí a nikto nevidí jeho.

## Mimo rozsahu

- Liga v Androidovej appke: druhý krok, po webe.
- Viac skupín, verejné rebríčky, pozvánky pre kamarátov. Zatiaľ existuje jedna skupina.
- Porovnávanie kalórií, tepu, HRV, váhy, VO2max, veku tela, fáz spánku a skóre priamo od Samsungu či Applu: závisia od veku, tela alebo značky hodiniek.

## Čo by bolo zlyhanie, aj keby to technicky fungovalo

- Vyhráva stále ten istý a ostatných to prestane baviť.
- Upozornenia rušia večer alebo ich je toľko, že si ich ľudia vypnú.
- Niekto uvidí údaj človeka, ktorý na to nedal súhlas, alebo údaj navyše (čas zaspania, tep, váhu).
- Hra odmeňuje nezdravé správanie: nenosenie hodiniek, prespávanie cez mieru, tréning bez dňa voľna.

## Pravidlá

**Týždeň** je pondelok až nedeľa v pásme `Europe/Bratislava`. Noc patrí dňu, v ktorom sa človek zobudil. Dĺžka a skóre rátajú hlavný spánok; index pravidelnosti aj zdriemnutia, rovnako ako inde na webe. **Deň s hodinkami** je deň, keď prišiel tep alebo spánok.

| Disciplína | Hodnota | Váha |
|---|---|---|
| Dĺžka spánku | priemer z `min(100 %, spánok / cieľ)`, 5 najlepších nocí; cieľ 450 min, do 18 rokov 480 min | 2 |
| Pravidelnosť | Sleep Regularity Index za posledných 8 dní (7 dvojíc), aspoň 4 platné dvojice | 2 |
| Skóre spánku | priemer Sleep Performance z 5 najlepších nocí, bez handicapu | 2 |
| Kroky | priemer 5 najlepších dní s hodinkami / vlastný medián | 1 |
| Aktívne minúty | priemer `active_minutes_est` z 5 najlepších dní s hodinkami / vlastný medián | 1 |
| Šport | počet dní s tréningom aspoň 20 min, najviac 5 | 1 |

- **Handicap** majú len kroky a aktívne minúty. Vlastný medián je z 28 dní pred pondelkom daného týždňa. Treba aspoň 7 dní s hodnotou. Pri krokoch a aktívnych minútach sa rátajú len dni s hodinkami, aby si človek s novými hodinkami nepolepšil samotným prechodom z telefónu. Zdroj krokov sa na to použiť nedá, lebo pri Apple nerozlišuje telefón a hodinky.
- **Rozbeh:** kto ešte nemá 7 dní na medián, dostane v tej disciplíne 2 body bez poradia, ak má v týždni aspoň 5 dní dát. Platí najviac prvé 4 týždne po zapojení. Pri mene vidí „zbierame tvoj priemer“ a koruna v nej sa ho netýka.
- **Body:** 1. miesto 3, 2. miesto 2, 3. miesto 1, ďalšie 0, krát váha. Hodnoty sa pred porovnaním zaokrúhlia na celé percentá (index na celé číslo). Rovnosť dáva obom lepšie miesto a ďalšie sa preskočí (1., 1., 3.).
- **Zlato pre všetkých:** v dĺžke spánku má 3 body každý, kto má 100 %.
- **Nula v športe** je 0 bodov.
- **Málo dát:** pri uzávierke treba aspoň 5 nocí (dĺžka, skóre), 5 dní s hodinkami (kroky, aktívne minúty) alebo 4 platné dvojice (pravidelnosť), inak 0 bodov. Počas týždňa sa ráta z toho, čo je, s poznámkou „3 z 5 nocí“. Nenosiť hodinky sa tak nikdy neoplatí.
- **Pohyb** sa ráta z ukončených dní, tréning hneď po zápise.
- **Uzávierka** je v pondelok o 12:00, aby stihli prísť oneskorené dáta. Výsledok sa uloží a neskorší prepočet ho nemení.
- **Víťaz týždňa** má najviac bodov. Pri rovnosti je víťazov viac.

## Koruny a achievementy

- **Šesť putovných korún**, jedna za disciplínu. Koruna prejde na nového vedúceho v okamihu predbehnutia; pri rovnosti ostáva držiteľovi. Ak ju nikto z vedúcich nedrží, majú ju všetci na čele spoločne a ráta sa každému. Hýbu sa každý deň od prvej noci týždňa, aj keď je začiatok týždňa náhodný.
- **Koruna týždňa** 👑 patrí víťazovi posledného uzavretého týždňa.
- **Najviac krokov** je samostatná koruna za surový počet, bez bodov.
- Achievementy sú trvalé, s dátumom a počtom získaní: prvá noc v cieli; 3, 5 a 7 nocí v cieli za týždeň; Železný budík (index pravidelnosti aspoň 87 pri uzávierke); Skokan (skóre spánku aspoň o 10 % nad vlastným mediánom z 28 dní); Comeback (z posledného miesta na prvé v susedných týždňoch); Trojkoruna (tri disciplíny v jednom týždni); víťaz týždňa 1×, 5× a 10×; 100 000 krokov za týždeň; rodinná séria 3, 5 a 10 týždňov.
- Pri mene sú vždy držané koruny a najviac tri achievementy, ktoré si človek vyberie; kým si nevyberie, posledné tri.

## Rodinný cieľ

Spoločný počet nocí v cieli za týždeň, kde noc „v cieli“ znamená aspoň 90 % cieľa spánku. Začína na 8 nociach pre troch ľudí (zaokrúhlene 2,7 na človeka). Splnený cieľ sa zvýši o 1, nesplnený zníži o 1, najmenej na 5. Pri zmene počtu ľudí sa od ďalšieho pondelka prepočíta na 2,7 noci na človeka. **Rodinná reťaz** je počet splnených týždňov za sebou.

Achievementy za noci v cieli používajú plných 100 %.

## Upozornenia

Cez web push, rovnako pre Android aj iPhone. Na iPhone treba web najprv pridať na plochu; stránka Liga to krátko ukáže.

- Najviac **dve za deň** na človeka, nikdy medzi 21:00 a 8:00. Čo vznikne v tichu, spojí sa do rannej správy.
- **Ranná správa:** keď dorazí noc všetkých zapojených, najneskôr o 10:00. Obsahuje poradie noci a predbehnutia. V pondelok namiesto nej po uzávierke výsledok týždňa.
- **Druhá správa dňa** je buď predbehnutie počas dňa, alebo večerný tip o 20:00, ak ide o korunu v spánkovej disciplíne: dostane ho držiteľ aj najbližší súper, keď ich delia najviac 3 body hodnoty. Chodí od pondelka do soboty, lebo nedeľná noc patrí do ďalšieho týždňa. Ak už druhá správa odišla, tip sa neposiela. Tip povie, dokedy zaspať: obvyklý čas vstávania (medián 14 nocí) mínus cieľ spánku mínus obvyklé bdenie v noci, zaokrúhlené na 5 minút.
- **Predbehnutie** je výmena poradia dvoch ľudí v jednej disciplíne, na ktoromkoľvek mieste. Platí od prvého dňa týždňa. Ak ich je naraz viac, správa povie najdôležitejšie (podľa váhy) a počet ďalších. Väčšina príde ráno, keď pribudne noc a ukončený deň; cez deň ho spôsobí len tréning alebo neskoré dáta.
- Predbehnutie dostanú obaja: „Super, si na 1. mieste v pravidelnosti!“ a „Ojoj, Mama ťa predbehla v pravidelnosti.“ Každá zlá správa povie, ako sa dostať späť. Tvar slovesa je podľa pohlavia v účte.
- Každý si môže vypnúť zvlášť ranné, predbehnutia a večerný tip.

## Súhlas a súkromie

- Predvolene vypnuté. Admin účtu povolí Ligu; zapojiť sa môže len majiteľ sám, admin to za neho neurobí ani pri prezeraní cudzieho účtu.
- Pri zapojení si človek zvolí prezývku (predvolene krstné meno) a disciplíny. V nezapojenej disciplíne nemá body a ani on v nej nevidí ostatných.
- **Ostatní vidia:** prezývku, dĺžku spánku a skóre za noc, index pravidelnosti, kroky, aktívne minúty, počet dní so športom, percentá, body, koruny a achievementy.
- **Ostatní nevidia:** časy zaspania a vstávania, fázy, tep, váhu, typ a trasu tréningu.
- Zapojenie platí od najbližšieho pondelka; staršie dni nikto neuvidí. Ako osobný medián sa použijú, ale vidno len výsledné percento.
- Vypnutie disciplíny alebo odchod platí hneď. V bežiacom týždni sa poradie prepočíta bez neho a koruny prejdú na ďalšieho. V uzavretých týždňoch ostanú body ostatných, na jeho mieste je „skrytý hráč“ bez hodnôt. Vrátiť sa dá od ďalšieho pondelka a história sa mu obnoví. Zmazanie účtu ju zmaže.
- Pri prezeraní cudzieho účtu adminom sa Liga nezobrazuje.
- Server posiela prehliadaču len povolené polia. Web nikdy nedostane celý dataset iného človeka.

## Obrazovka

Nová stránka **Liga** v hlavnom menu a dlaždica na Prehľade, kde je rána vidieť bez klikania.

```
LIGA · týždeň 4. – 10. 1.                     streda, 3. deň

DNES V NOCI
 1. Jana    7 h 42 min   ████████████ 100 %
 2. Peter   7 h 05 min   ███████████   94 %
 3. Ty      6 h 50 min   ██████████    85 %

TÝŽDEŇ                                              body
 1. Jana   👑 😴 ⭐                                   21
 2. Ty     🏋️ 👟                                     19
 3. Peter  🕙                                         17

DISCIPLÍNY   [Dĺžka] Pravidelnosť  Skóre  Kroky  Aktivita  Šport
 Jana 98 %  ·  Peter 93 %  ·  Ty 89 % (3 z 5 nocí)
 „Na Petra ti chýba 20 minút spánku za noc.“

RODINNÝ CIEĽ   ●●●●●○○○  5 z 8 nocí          reťaz: 2 týždne
```

Pod tým: výsledky minulých týždňov, zbierka achievementov, nastavenie Ligy. Štýl Nočného panela, svetlý aj tmavý režim, mobil aj desktop.

## Zvážené cesty

**Výpočet:** (A) v `owi` po každej synchronizácii, web len zobrazuje – vybrané: dáta ostanú doma a upozornenia fungujú, aj keď web nikto neotvorí. (B) vo webe na Verceli pri otvorení – cudzie dáta by museli chodiť na Vercel a nemal by kto poslať upozornenie.

**Porovnanie:** (A) surové čísla – vyhráva stále ten istý. (B) splnenie cieľa pre všetko – pre pohyb neexistuje jeden správny cieľ. (C) spánok proti zdravému cieľu a v čistých číslach, pohyb proti sebe – vybrané používateľom ako „handicap“.

**Upozornenia:** (A) web push – vybrané, jediná cesta spoločná pre Android aj iPhone. (B) vlastná Android appka – nepokryje iPhone. (C) ntfy – ďalšia appka a ďalšia verejná adresa.

## Čo rozhodol používateľ

Handicap len na pohyb, nie na spánok; koruny sa hýbu každý deň; samostatná koruna za najviac krokov; putovné koruny; 5 najlepších nocí zo 7; zlato pre všetkých; rodinná reťaz; ticho po 21:00; najviac dve upozornenia denne; web push; dobrovoľné zapojenie po disciplínach; dvojnásobná váha spánku.

## Rozhodnutia Claude na kontrolu

Medián namiesto priemeru; rodinný cieľ namiesto „všetci traja každú noc“; rozbeh za 2 body; 5 najlepších dní aj pri pohybe; zapojenie od pondelka; spoločné koruny pri rovnosti; „skrytý hráč“ po odchode; Liga skrytá pri prezeraní cudzieho účtu; šport najviac 5 dní; uzávierka v pondelok o 12:00; čo presne ostatní vidia.

## Technické hranice

- Výpočet je čistá funkcia nad uloženými dňami všetkých zapojených, samostatný modul v `src/owi/`. Existujúce skóre a ich význam sa nemenia; index pravidelnosti použije existujúcu funkciu s iným oknom a minimom dvojíc.
- Stav Ligy (zapojenie, uzavreté týždne, držitelia korún, achievementy, odbery upozornení, odoslané správy) je v samostatnej SQLite databáze v `data/`, zahrnutej do zálohy. Pád alebo chyba Ligy nesmie zastaviť synchronizáciu.
- Endpointy idú rovnakou cestou ako účty: volá ich len server webu so zapisovacím tokenom, prehliadač s owi nehovorí.
- Opakovaný beh nesmie poslať to isté upozornenie dvakrát ani dať achievement dvakrát.
- Kľúče na web push sú tajomstvo v `.env`, mimo gitu.
- Testy len na syntetických dátach. Repo je verejné: žiadne skutočné mená, hodnoty ani ID.
- Súbežná práca na vetve `richi/apple-sparse-rhr` mení výpočet tepu; Liga na ňu nečaká: mediány sa počítajú vždy z aktuálne uložených dní, takže neskoršia oprava tepu sa premietne do oboch strán pomeru.

## Spustenie

Prvý súťažný týždeň sa začína v najbližší pondelok, keď sú zapojení aspoň dvaja. Cieľ je 4. januára 2027 s poradím, bodmi, korunami a súhlasom; upozornenia a achievementy smú prísť počas prvého týždňa. Ak sa to nestihne, začne sa o týždeň neskôr, nie spätne. 

**Skúšobná fáza do 4. januára 2027:** Ligu vidí len admin (Richard) na svojom účte, na skutočných dátach všetkých spárovaných účtov. Ostatní nevidia stránku, dlaždicu ani ponuku zapojiť sa, a nič im nechodí. Server to vynucuje sám (režim `off` | `preview` | `on`), nielen skrytím v menu. Skúšobné koruny, achievementy a týždne sa pri ostrom štarte zmažú. Prepnutie na `on` pre všetkých až na výslovný pokyn používateľa; aj potom sa každý zapája sám.

## Na staviteľa

Rozloženie detailov, názvy polí a endpointov, knižnica na web push, presné texty upozornení v duchu príkladov, ikony, poradie práce a testy.
