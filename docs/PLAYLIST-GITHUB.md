# Playlist: GitHub Pages + JSON přes GitHub API

Rozhraní zůstává na `https://fuartet.cz/playlist/`. Společný repertoár i koncertní playlist jsou v jediném JSON souboru v GitHub repozitáři. Prohlížeč jej čte a ukládá přímo přes GitHub Contents API, bez Cloudflare, databáze nebo vlastního serveru. Každé uložení vytvoří commit. Data se načítají přes API, proto není třeba čekat na nové nasazení Pages.

## První nastavení

1. Na GitHubu vytvořte **soukromý** repozitář `lupynos/fuartet-playlist` a při vytvoření zaškrtněte přidání README, aby existovala větev `main`. GitHub Pages v něm nezapínejte. Web zůstává v původním repozitáři `lupynos/fuartet`.
2. Do kořene nového repozitáře nahrajte [počáteční JSON](playlist-state.example.json) pod názvem **`playlist.json`**. Obsahuje vydaný repertoár a prázdný koncertní playlist. Uložte do větve `main`. Přenos dat z Cloudflare se neprovádí.
3. V GitHub účtu otevřete **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Vyberte vlastníka datového repozitáře, nastavte expiraci a **Only select repositories → fuartet-playlist**. V **Repository permissions** nastavte **Contents: Read and write**. Další oprávnění nepřidávejte. Vygenerovaný token si bezpečně uschovejte; nevkládejte jej do zdrojových souborů ani commitů.
4. Členům kapely dejte přístup k datovému repozitáři se zápisem; každý může používat vlastní omezený token. Samotné GitHub jméno a heslo v aplikaci nestačí. Token s oprávněním jen ke čtení otevře playlist, ale uložení GitHub odmítne.
5. Publikujte změny webu do `main` v původním repozitáři a v GitHub Actions ověřte úspěšné nasazení Pages pro daný commit.
6. Na `/playlist/` zadejte repozitář `lupynos/fuartet-playlist`, větev `main`, soubor `playlist.json` a token. Otevřete playlist, proveďte malou úpravu, uložte a ověřte ji v nové kartě po přihlášení. V datovém repozitáři se objeví nový commit.

Jiný repozitář, větev či cesta se mohou zadat na přihlašovací obrazovce. Výchozí hodnoty pro kapelu jsou v `playlist/config.js`; jsou veřejné. Ve veřejném repozitáři je obsah JSON i jeho historie veřejný bez ohledu na přihlášení v aplikaci. Proto doporučujeme samostatný soukromý repozitář; omezení tokenu na tento repozitář také oddělí právo měnit playlist od práva měnit web. Větev musí umožňovat přímé commity uživatelům tokenů.

Token i nastavení relace jsou jen v `sessionStorage` dané karty, nikoli v URL nebo `localStorage`. Odhlášení je odstraní. Zavření karty relaci běžně ukončí; obnova relace prohlížečem může obnovit také její úložiště, proto na sdíleném zařízení použijte **Odhlásit**. Token se odesílá pouze na `https://api.github.com` v hlavičce Authorization. Expirace a odvolání tokenu se řídí GitHubem, původní dvanáctihodinové přihlášení společným heslem se nepoužívá.

## Používání a konflikty

Koncertní režim, editace repertoáru, pořadí skladeb, BPM, poznámky, pauzy, přídavek, písmo, motiv a tisk na A4 se ovládají stejně jako dříve. **Uložit** uloží společný stav; **Načíst změny** jej ručně obnoví. Během hraní se obsah automaticky nemění. Plný offline režim není součástí aplikace.

Uložení posílá SHA souboru z posledního úspěšného načtení nebo uložení. Pokud mezitím uloží někdo jiný, GitHub zápis odmítne a místní úpravy zůstanou na obrazovce. Poznamenejte si je, načtěte novější verzi a proveďte je znovu. Při chybě sítě během ukládání mohl commit vzniknout i bez doručení odpovědi; před opakováním ověřte obsah přes **Načíst změny**, po poznamenání vlastních úprav. Chybějící či nepřístupný JSON se nikdy automaticky nenahradí prázdným playlistem.

Nově vydané skladby se doplní při načtení a do JSON se zapíšou při příštím uložení. Již importované skladby se neobnovují po smazání ani nepřepisují po úpravě. JSON obsahuje `defaultRepertoireIds`, revizi a čas posledního uložení. Neodstraňujte je při ručních změnách. Historie commitů slouží jako historie uložených verzí.

## Ruční zrušení Cloudflare

Tyto kroky proveďte až po nasazení nové verze a ověření uložení i načtení přes GitHub. Zrušení provádí správce ručně; aplikace ani sestavení žádné Cloudflare zdroje nemažou.

1. V [Cloudflare dashboardu](https://dash.cloudflare.com/) otevřete **Workers & Pages → fuartet-playlist → Settings**. Dole zvolte **Delete** a potvrďte zadáním názvu `fuartet-playlist`.
2. Otevřete **Storage & databases → D1 SQL database → fuartet-playlist → Settings → Delete** a potvrďte názvem databáze. Pokud byla databáze pojmenovaná jinak, použijte databázi, která byla ve Workeru připojená jako `DB`.
3. Pokud jste vytvořili Cloudflare API token výhradně pro tento playlist, odvolejte jej v **My Profile → API Tokens**. Pro nové ukládání se používá samostatný GitHub token.

Worker a D1 jsou samostatné prostředky, odstraňte oba. Rušíte pouze prostředky playlistu; doménu `fuartet.cz`, její DNS a případné další služby ponechte. Cloudflare účet není nutné rušit. Postup odstranění Workeru a D1 popisuje také [oficiální dokumentace](https://developers.cloudflare.com/d1/get-started/#7-optional-delete-your-database).

Staré Cloudflare zdroje v repozitáři slouží jako archiv předchozího řešení a nejsou součástí publikovaného webu. Produkční konfigurace je nepoužívá.

## Vývoj a ověření

Na místních adresách zůstává dostupný původní Python nebo Node.js server s místním heslem a souborovým úložištěm. Je oddělený od GitHub dat.

`npm run test:playlist` ověřuje místní server, skutečné UI s oběma úložišti a GitHub adaptér s modelovanými odpověďmi API: konflikty dvou hráčů, Unicode, oprávnění, chyby sítě, obnovu přihlášení, validaci a zachování smazaných skladeb. `npm run build` sestaví veřejný web včetně adaptéru. Testy API nevytvářejí skutečné commity; ostrý přístup je potřeba ověřit bodem 6 prvního nastavení.

GitHub API vyžaduje pro zápis oprávnění Contents: write a při aktualizaci SHA nahrazovaného souboru: [dokumentace Contents API](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents).
