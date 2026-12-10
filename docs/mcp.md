# MCP server pre Claude (len na čítanie)

`owi mcp` sprístupní Claudovi (vlastný konektor v claude.ai) hodnoty, ktoré ukazuje web owi: spánok a jeho skóre, Samsung Energy Score, pripravenosť, kroky, tréningy a trendy. Nie sú to surové dáta z Open Wearables, ale vypočítané dni z `data/`, rovnaké ako vracia `GET /v1/days`. Nič nezapisuje.

**Nástroje**

| Nástroj | Čo vráti |
| --- | --- |
| `get_today()` | všetko za dnešok (deň ešte beží, súčty sú čiastočné) |
| `get_day(date)` | všetko, čo web ukazuje za deň RRRR-MM-DD |
| `get_days(start, end, metrics?)` | kompaktné riadky po dňoch, najviac 120 dní |
| `get_sleep(date?)` | noc, ktorá skončila v daný deň: zaspatie, vstanie, fázy, skóre, potreba, HRV, časová os |
| `get_energy(start, end)` | Samsung Energy Score vedľa Readiness a súhrn (priemerný rozdiel, MAE, Pearson) |
| `get_workouts(start, end)` | tréningy so súčtami podľa typu |
| `get_trends(metric, days, end?)` | priemer, minimum, maximum a trend oproti predošlému obdobiu |
| `list_metrics()` | zoznam metrík a ich význam |

Dátumy sú v čase používateľa (`OWI_TIMEZONE`). Spánok patrí ku dňu, v ktorý noc skončila. Odhady owi nesú `approx: true` (na webe ≈); číslo, ktoré poslal sám Samsung, má `source: "samsung"`. Skóre spánku sa vyberá podľa nastavenia účtu (Sleep Performance, Apple alebo Samsung); `get_day` a `get_sleep` ukazujú aj ostatné dve.

**Odkiaľ berie dáta**

Kontajner `mcp` volá `owi.serve.respond` priamo v procese, teda ten istý kód ako API a web, vrátane účtov (`?account=`), čísel od Samsungu a zápisov. Netreba preto token API ani sieť k Open Wearables. Dátový priečinok je pripojený len na čítanie (`../data:/data:ro`). Číta sa účet z `OWI_MCP_ACCOUNT`, inak prvý aktívny spárovaný admin; bez účtov v obvyklom jednopoužívateľskom rozložení.

**Bezpečnosť**

Adresa MCP je `/mcp/<OWI_MCP_PATH_TOKEN>`; každá iná cesta odpovie 404 (výnimka je `/health` pre healthcheck, ktorý nič neprezrádza a nezverejňuje sa). Token má aspoň 32 znakov (`A-Z a-z 0-9 _ -`); bez neho `owi mcp` nenaštartuje. Token sa nelogguje a prístupový log je vypnutý, lebo adresa ho obsahuje. Port je publikovaný len na `127.0.0.1:8788`.

**Spustenie**

~~~sh
python -c "import secrets; print(secrets.token_urlsafe(48))"   # hodnotu daj do .env ako OWI_MCP_PATH_TOKEN
docker compose --env-file .env -f docker/compose.yml up -d --build mcp
~~~

**Zverejnenie a pripojenie v claude.ai**

Cez Tailscale Funnel zverejni len cestu MCP, napríklad `tailscale funnel --bg --set-path /owi-mcp http://127.0.0.1:8788/mcp`; Funnel odstráni prefix `/owi-mcp` a pripojí zvyšok cesty. Výsledná adresa konektora je

~~~
https://<host>/owi-mcp/<OWI_MCP_PATH_TOKEN>
~~~

V claude.ai: Nastavenia, Konektory, Pridať vlastný konektor, vlož túto adresu (bez prihlasovania). Kto adresu pozná, číta tvoje zdravotné údaje: nezdieľaj ju a pri úniku zmeň `OWI_MCP_PATH_TOKEN` a reštartuj `mcp`.

**Neskôr:** nástroje na zápis (napríklad zápis dňa zo Samsung Health) tu zámerne nie sú; potrebovali by vlastný token a pripojenie na zápis.
