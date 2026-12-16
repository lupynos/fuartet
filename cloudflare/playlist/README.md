# Produkční playlist: GitHub Pages + Cloudflare

Rozhraní je na `https://fuartet.cz/playlist/` (GitHub Pages), API na `https://fuartet-playlist.lukas-macur.workers.dev` (Cloudflare Worker), společný stav v databázi D1. Pro používání stačí prohlížeč; žádný místní Node.js, npm ani Python neběží.

## První nasazení v dashboardu Cloudflare

1. V **Storage & databases → D1** použijte původní nebo vytvořte novou databázi `fuartet-playlist`.
2. V **Workers & Pages** otevřete původní nebo vytvořte nový Worker `fuartet-playlist`. Nenahrazujte jiné existující Workery.
3. Nahrajte připravený modul `dist-cloudflare/worker.js`. Zdrojový `worker.mjs` má import výchozího repertoáru, proto jej nenahrávejte samostatně.
4. Ve Workeru přidejte **D1 binding** s názvem **`DB`**, připojený k databázi `fuartet-playlist`.
5. Ve **Variables and Secrets** přidejte hodnotu typu **Secret** s názvem **`PLAYLIST_PASSWORD`**, alespoň 12 znaků. Heslo zadejte přímo v Cloudflare, nikoli do Gitu. Nastavení uložte/nasaďte.
6. Ověřte, že skutečná URL Workeru odpovídá `playlist/config.js`. Adresa je veřejná konfigurace, heslo nikdy.
7. Otevřete na adrese Workeru /api/session. Výsledek {"authenticated":false} potvrzuje dostupnost D1 před přihlášením. Zkontrolujte data podle postupu níže.
8. Publikujte zdrojové soubory na `main` v GitHubu a ověřte úspěšné nasazení Pages pro tento konkrétní commit.

Tabulky se vytvoří automaticky při prvním API požadavku. Bez bindingu nebo dostatečně dlouhého hesla API vrací stav 503 a nedovolí přihlášení. Výchozí repertoár se importuje při prvním načtení playlistu, nový koncertní seznam je prázdný.

Modul pro dashboard připraví `node scripts/build-playlist-worker.mjs`, bez npm a instalace balíčků. Výstup obsahuje pouze serverový kód a vydaný repertoár, žádné heslo ani místní koncertní data. Při změně výchozího repertoáru znovu sestavte a nasaďte Worker i soubory webu.

## Přihlášení a data

- `PLAYLIST_PASSWORD` se uchovává jako šifrovaný Cloudflare Secret. Není součástí stránky ani repozitáře. Testovací místní heslo nepoužívejte pro veřejný provoz.
- Worker vydá náhodný přihlašovací token s platností 12 hodin. V databázi je pouze jeho SHA-256 otisk, datum expirace a vazba na aktuální heslo. Změna hesla zneplatní dosavadní přihlášení.
- Prohlížeč drží token v `sessionStorage` dané karty, nikoli v URL. Komunikace jde přes HTTPS a hlavičku Authorization; nepotřebuje cookies třetích stran.
- CORS povoluje pouze `https://fuartet.cz`, `https://www.fuartet.cz` a vlastní původ Workeru. Přihlášení má limit deseti pokusů za deset minut na IP adresu, sdílený přes D1.
- Playlist i repertoár jsou v jednom záznamu D1. Zápis používá podmínku na aktuální revizi, takže souběžné uložení vrátí 409 a nepřepíše novější práci.
- Uživatelé mění obsah tlačítkem **Uložit**. Obsah se během hraní samovolně neobnovuje.
- Vydané skladby se importují podle stabilních ID. Ručně upravené a smazané skladby se při dalším nasazení neobnovují ani nepřepisují.

## Přechod z GitHub JSON

GitHub token pro Worker nepotřebujete. Ukládá se pouze aktuální stav. Původní tabulky D1 zůstávají kompatibilní. Pokud je aktuální playlist už v D1 nebo chcete začít s prázdným koncertem v nové D1, import vynechte.

1. Před přechodem pozastavte úpravy. Stáhněte aktuální playlist.json ze soukromého repozitáře mimo veřejný web, například do Stažených souborů. Ponechte si zálohu. Import nahrazuje celý koncert i repertoár, nic neslučuje.
2. Po otevření /api/session spusťte v konzoli vybrané D1 dotaz níže. Zkontrolujte obsah a číslo revision. Pokud chcete dosavadní data zachovat odděleně, připojte novou D1 a inicializujte ji přes /api/session.

~~~sql
SELECT revision, data FROM playlist_state WHERE id = 1;
~~~

3. V PowerShellu v kořeni projektu spusťte následující příkaz. Číslo 0 nahraďte zjištěnou revizí cílové D1. Příkaz jen zkontroluje JSON a připraví SQL do schránky.

~~~powershell
node scripts/playlist-import.mjs "$HOME/Downloads/playlist.json" 0 | Set-Clipboard
~~~

4. Prohlédněte si příkaz, vložte jej do konzole D1 a spusťte jednou. Při shodě revize vrátí novou revizi. Pokud nevrátí žádný řádek, data se změnila. Znovu je zkontrolujte. Po přenosu ověřte název, pořadí a repertoár. Další ukládání probíhá jen v D1.

## Aktualizace a ověření

Cloud Worker: `node --test cloudflare/playlist/worker.test.mjs` (testy využívají vestavěné SQLite v Node.js 24+). Testy spouštějí skutečné SQL dotazy v SQLite a ověřují oprávnění, CORS, výchozí repertoár, ukládání, konflikty, odhlášení, expiraci, změnu hesla a limit pokusů.

Veřejné soubory webu publikuje Jekyll v GitHub Pages. Pro alternativní hotový statický výstup použijte `node scripts/build.mjs`; zahrnuje také adresář `playlist/`. Cloudflare zdroje, testy, sestavený Worker a místní data jsou z publikování Jekyllem vyřazené.
