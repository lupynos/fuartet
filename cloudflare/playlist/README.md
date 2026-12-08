# Archiv předchozího řešení

Aktuální verze ukládá JSON přes GitHub API. Použijte [nový návod](../../docs/PLAYLIST-GITHUB.md), včetně ručního zrušení Workeru a databáze D1. Následující dokumentace popisuje původní nasazení.

# Produkční playlist: GitHub Pages + Cloudflare

Rozhraní je na `https://fuartet.cz/playlist/` (GitHub Pages), API na `https://fuartet-playlist.lukas-macur.workers.dev` (Cloudflare Worker), společný stav v databázi D1. Pro používání stačí prohlížeč; žádný místní Node.js, npm ani Python neběží.

## První nasazení v dashboardu Cloudflare

1. V **Storage & databases → D1** vytvořte databázi `fuartet-playlist`.
2. V **Workers & Pages** vytvořte nový Worker `fuartet-playlist`. Nenahrazujte jiné existující Workery.
3. Nahrajte připravený modul `dist-cloudflare/worker.js`. Zdrojový `worker.mjs` má import výchozího repertoáru, proto jej nenahrávejte samostatně.
4. Ve Workeru přidejte **D1 binding** s názvem **`DB`**, připojený k databázi `fuartet-playlist`.
5. Ve **Variables and Secrets** přidejte hodnotu typu **Secret** s názvem **`PLAYLIST_PASSWORD`**, alespoň 12 znaků. Heslo zadejte přímo v Cloudflare, nikoli do Gitu. Nastavení uložte/nasaďte.
6. Ověřte, že skutečná URL Workeru odpovídá `playlist/config.js`. Adresa je veřejná konfigurace, heslo nikdy.
7. Publikujte zdrojové soubory na `main` v GitHubu a ověřte úspěšné nasazení Pages pro tento konkrétní commit.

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

## Přenos místních dat

Místní `.playlist-local/playlist.json` se nikdy nepublikuje do GitHub Pages ani Gitu. Chcete-li přenést také rozepsaný koncert a vlastní skladby, načtěte aktuální cloudovou revizi po přihlášení a odešlete místní obsah do `PUT /api/playlist` s touto revizí. Přenos je potřeba provést před běžným používáním cloudového playlistu; nedělejte jej jako automatickou součást každého nasazení. Zálohujte místní data i D1.

## Aktualizace a ověření

Cloud Worker: `node --test cloudflare/playlist/worker.test.mjs` (testy využívají vestavěné SQLite v Node.js 24+). Testy spouštějí skutečné SQL dotazy v SQLite a ověřují oprávnění, CORS, výchozí repertoár, ukládání, konflikty, odhlášení, expiraci, změnu hesla a limit pokusů.

Veřejné soubory webu publikuje Jekyll v GitHub Pages. Pro alternativní hotový statický výstup použijte `node scripts/build.mjs`; zahrnuje také adresář `playlist/`. Cloudflare zdroje, testy, sestavený Worker a místní data jsou z publikování Jekyllem vyřazené.
