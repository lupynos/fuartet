# Historie verzí webu

Verze označují stav zdrojového kódu Git tagem. Datum vydání není potvrzením dokončeného nasazení na GitHub Pages.

## Nevydané změny

- Veřejný playlist používá JSON v datovém GitHub repozitáři a GitHub Contents API místo Cloudflare Workeru a D1. Přihlášení omezeným tokenem, ruční načítání a kontrola SHA chrání souběžné úpravy. Zachováno ovládání, repertoár, pauzy, přídavek a tisk; místní servery zůstávají dostupné.
- Doplněn počáteční JSON bez koncertních dat, návod na soukromý datový repozitář a token i ruční zrušení Cloudflare. Data z Cloudflare se nepřenášejí.
- Ověřeno: 9 testů Node.js (GitHub adaptér, UI s oběma úložišti, místní server a archivní Cloudflare API), syntaxe JavaScriptu, statický build a git diff --check. Ostrý GitHub repozitář ani nasazení touto kontrolou ověřeny nejsou; Python testy nebyly spuštěny, protože místní Python není dostupný.

- Nápověda přímo v playlistu doplněna o vkládání a přesouvání pauz, přídavek a výběr části programu, tiskový náhled, volby tisku a automatické přizpůsobení na jednu A4. Vysvětluje také tisk do PDF a zacházení s neuloženými úpravami.
- Ověřeno: statický build včetně rozšířené nápovědy a git diff --check.

## [3.3.0](https://github.com/lupynos/fuartet/compare/v3.2.2...v3.3.0) — 2026-12-06

- Playlist podporuje pauzy s poznámkami, vložení přímo za skladbu a přesouvání. Závěrečný přídavek odděluje vlastní část programu s výběrem cíle pro přidávané skladby. Pauzy a oddělovač jsou viditelné i na pódiu a v tisku, bez číslování a započítání mezi skladby. Ukládání podporují Cloudflare i oba lokální servery.
- Ověřeno: test ovládání pauz a přídavku včetně přesunů, výběru části, tiskového obsahu a limitu položek; integrační testy ukládání a validace Cloudflare, Node.js a Python serveru. Ve skutečném Chromu ověřeno přihlášení, vložení a přesun pauzy s poznámkou, přidání přídavku, uložení a opětovné načtení, režim Na pódium a mobilní zobrazení 375 px bez vodorovného přetékání.
- Tisk playlistu i Ctrl+P nejprve otevřou náhled v aplikaci. Náhled i tisk používají bílé pozadí a černý text bez ohledu na motiv. Volby zahrnují poznámky, BPM, číslování, okraje, mezery a maximální velikost názvů. Obsah se automaticky přizpůsobí na jednu A4 na výšku; výsledná velikost písma je uvedena v náhledu s upozorněním na drobný tisk. Tisk zahrnuje neuložené úpravy ze všech karet, zachovává pauzy i přídavek a nemění sdílená data. Následuje tisk nebo export do PDF v dialogu prohlížeče.
- Ověřeno: test ovládání náhledu, voleb a zachování dat; skutečný Chrome s tmavým motivem, černým textem a bílým náhledem, mobilní šířka 375 px bez přetékání a jednostránkový PDF výstup pro 28 skladeb s pauzou a přídavkem i 100 skladeb s poznámkami; syntaxe JavaScriptu, statický build a git diff --check. Fyzický tisk a jiné prohlížeče nebyly ověřeny.
- Místní Python server přeskočí obsazené nebo Windows zakázané porty (WinError 10013); při nedostupnosti okolních portů nechá dostupný port vybrat systém a vypíše skutečný odkaz. Při odmítnutí požadavku nejprve přečte omezené tělo, aby Windows nezrušil spojení před doručením chybové odpovědi.
- Ověřeno: všechny 4 testy Node.js / Cloudflare / ovládání playlistu a všech 7 Python testů včetně výběru portu; oba buildy a kontrola diffu. Nasazení rozhraní vyžaduje také aktualizaci Cloudflare Workeru pro ukládání typů pauza a přídavek.

## [3.2.2](https://github.com/lupynos/fuartet/compare/v3.2.1...v3.2.2) — 2026-11-28

- Do playlistu přidána rozbalovací nápověda pro členy kapely se dvěma větami o úpravách, společném ukládání a koncertním zobrazení. Je dostupná i před přihlášením a v režimu „Na pódium“ se skryje.
- Ověřeno: statický build včetně nápovědy a git diff --check.

## [3.2.1](https://github.com/lupynos/fuartet/compare/v3.2.0...v3.2.1) — 2026-11-28

- Při nedokončeném cloudovém nastavení aplikace rozlišuje chybějící úložiště, chybějící heslo a heslo kratší než 12 znaků. Správce tak vidí konkrétní příčinu místo obecné zprávy.
- Ověřeno integračním testem Cloudflare API včetně všech tří konfiguračních chyb.

## [3.2.0](https://github.com/lupynos/fuartet/compare/v3.1.3...v3.2.0) — 2026-11-28

- Přidána aplikace `/playlist/` pro jeden společný koncertní playlist, repertoár, poznámky a BPM. Ruční ukládání a kontrola revizí chrání před přepsáním souběžných úprav.
- Koncertní seznam má velké názvy skladeb, vlastní velikost písma, světlý/tmavý režim a režim „Na pódium“ se skrytým ovládáním. Repertoár a úpravy používají oddělené karty a zalamování dlouhých názvů.
- Výchozí repertoár obsahuje 11 skladeb alba FuArteT, verzovaných se zdrojovým kódem. Nové skladby se doplňují bez přepsání místních úprav.
- Přihlášení společným heslem a sdílené ukládání zajišťuje Cloudflare Worker s databází D1; rozhraní zůstává na GitHub Pages. Pro používání stačí prohlížeč. Heslo se nastavuje jako Cloudflare Secret.
- Zachované lokální servery v Pythonu a Node.js, doplněný návod k místnímu testování i cloudovému nasazení. Soukromá data a hesla se nepublikují.
- Ověření nasazení je samostatný krok; vydání a Git tag samy nepotvrzují funkční provoz na GitHub Pages ani Cloudflare.
- Ověřeno: integrační testy lokálních serverů a Cloudflare API, skutečné SQL dotazy v SQLite, statický build, syntaxe skriptů a mobilní zobrazení ve světlém/tmavém režimu.

## [3.1.3](https://github.com/lupynos/fuartet/compare/v3.1.2...v3.1.3) — 2026-11-06

- Acoustic používá stejné fotografické pozadí jako Electric, s krémovým překryvem a stejnou mírou průhlednosti pozadí, hlavičky, patičky a obsahových sekcí.
- Favicon nově používá monogram „fu“ ve dvou barevných variantách: Electric (tyrkysová na tmavém podkladu) a Acoustic (měděná na krémovém podkladu). Přepíná se spolu s tématem i při navigaci historií prohlížeče; výchozí ikonu určuje konfigurace webu.

- Ověřeno: statický build a git diff --check.

## [3.1.2](https://github.com/lupynos/fuartet/compare/v3.1.1...v3.1.2) — 2026-11-02

- Přidán favicon s tyrkysovým „f“ na tmavém podkladu ve formátech SVG a ICO (16, 32 a 48 px).
- Ikony propojeny z hlavní stránky a zahrnuty do samostatného statického buildu.
- Ověřeno: statický build, odkazy a shoda zkopírovaných ikon, tři velikosti ICO a git diff --check.

## [3.1.1](https://github.com/lupynos/fuartet/compare/v3.1.0...v3.1.1) — 2026-10-28

- Acoustic nastavena jako výchozí varianta pro GitHub Pages, lokální Python náhled i statický build. Electric zůstává dostupná přepínačem a přímým odkazem.
- Ověřeno: konfigurace a výchozí atribut tématu v lokálním náhledu i statickém buildu, syntaxe skriptů a git diff --check.

## [3.1.0](https://github.com/lupynos/fuartet/compare/v3.0.2...v3.1.0) — 2026-10-28

- Náhled přeskakuje i porty zakázané Windows (WinError 10013); při nedostupnosti celého okolního rozsahu vybere volný port operační systém. Vypisuje skutečnou adresu serveru.

- Lokální testování přes `preview.ps1` a Python HTTP server přímo nad zdroji, bez npm, Node.js a buildu. Průběžné načítání změn, vypnutá cache a automatický výběr volného portu. Node preview server odstraněn; Node zůstává jen pro volitelný statický build k publikaci.

- První návrh varianty Acoustic: krémový podklad, ořechové dřevo, měděné akcenty, patkové nadpisy a vlastní SVG ilustrace strun a kláves. Rozložení i společné koncerty, fotografie a přehrávače zachovány.
- Přepínač Electric / Acoustic, přímé odkazy s parametrem theme a podpora historie bez opětovného načítání stránky. Samostatný akustický úvod, popis nástrojů a bio ke stažení.
- Výchozí varianta přes band_theme v konfiguraci Jekyllu nebo BAND_THEME v samostatném Node.js buildu do dist/. Bez nových závislostí.
- Ověřeno v prohlížeči: obě varianty v šířkách 320–1440 px bez horizontálního přetékání, přepnutí a historie, zachování kotvy, archiv, místní obrázky bez chyb a statické buildy s oběma výchozími variantami. Produkční Jekyll build ani přehrávání externích médií nebyly ověřeny.

## [3.0.2](https://github.com/lupynos/fuartet/compare/v3.0.1...v3.0.2) — 2026-10-21

- Odstraněn nepoužívaný historický build Tailwindu a jeho závislosti se zranitelnostmi v braces, source-map-js a postcss-selector-parser. Hlavní web používá vlastní CSS; archivní stránka zachovává hotové legacy-v2-tailwind.css.
- Ověřeno: přegenerování lockfilu pomocí pnpm, bezpečnostní audit bez nálezů, existence lokálních souborů odkazovaných z hlavní a archivní stránky a git diff --check.

## [3.0.1](https://github.com/lupynos/fuartet/compare/v3.0.0...v3.0.1) — 2026-09-26

- Archiv koncertů graficky sjednocen s novým webem: rozbalovací karta, skupiny podle roku, samostatná data a místa; zachováno všech 11 záznamů.
- Pod banner přidána akce Domluvit koncert.
- Předchozí vydání v2.1.1 zachováno jako legacy-v2.html s vlastními historickými CSS a JS a noindex.
- Vráceno původní fotografické pozadí F4s.webp s jemnějším tmavým překryvem pro čitelnost a lepší viditelnost fotografie.
- V patičce přidána tichá interakce Najdi rytmus: po čtyřech klepnutích zobrazí přibližné tempo v BPM, funguje také klávesnicí.

## [3.0.0](https://github.com/lupynos/fuartet/compare/v2.1.1...v3.0.0) — 2026-09-26

- Schválený mobilní redesign nasazen jako hlavní index.html; zachován tmavý vzhled, AI banner a tyrkysové akcenty.
- Výraznější úvod s hlavními akcemi a upoutávkou na nejbližší koncert; koncerty seřazeny chronologicky.
- Hlavní video, rozbalitelná galerie a Spotify načítané až po kliknutí. Externí odkazy fungují i bez JavaScriptu.
- Rozbalitelné medailonky členů a materiály pro pořadatele; schválené delší bio sjednoceno se souborem ke stažení.
- Galerie tří původních fotografií s odkazy na plná JPG a responzivním rozložením.
- Aktivní CSS a JS přesunuty z preview do site.css/site.js. Stránka nevyžaduje build Tailwindu; historické soubory zachovány.
- Zachován Jekyll front matter a datum sestavení v patičce, odstraněno noindex a testovací označení. test.html přesměrovává na hlavní web.
- Zachovány starší sekční kotvy; aktualizováno README a dokumentace údržby.
- Ověřeny lokální soubory, kotvy, bio a syntaxe JS; mobilní rozložení a načítání iframe byly ověřeny na schváleném návrhu. Přehrávání externích médií a produkční Jekyll build dosud nejsou potvrzené.

## [2.1.1](https://github.com/lupynos/fuartet/compare/v2.1.0...v2.1.1) — 2026-09-24

- Zjednodušen úvod pod bannerem: odstraněn opakovaný název a odkaz na vlastní stránku. Dosavadní popis hudby slouží jako hlavní nadpis h1.

## [2.1.0](https://github.com/lupynos/fuartet/compare/v2.0.0...v2.1.0) — 2026-09-24

### Přidáno

- Sekce členů kapely a materiály pro pořadatele: bio a fotografie ke stažení.
- Úvodní akce Poslechnout a Objednat koncert, AI banner a přepínač jeho šířky na desktopu.
- Sbalitelný archiv koncertů a aktualizovaný program včetně přesunutého Kyjova a říjnových koncertů.
- Čtyři YouTube videa včetně aTNTXdjkc1E, odkaz na kanál a přímé odkazy na jednotlivá videa.

### Změněno a opraveno

- Sekce Vydání přejmenována na Hudba; videa přesunuta hned za ni a přidána do navigace.
- Responzivní galerie videí 2 × 2, na mobilu jeden sloupec; odložené načítání přehrávačů.
- Rozložení navigace, členů, fotografií, přehrávačů a sociálních ikon pro menší displeje.
- Přístupnost: hlavní nadpis, navigační popisky, přeskočení na obsah, focus a názvy iframe.
- Fotografie ve WebP, explicitní rozměry a lazy loading; původní fotografie zachovány.
- Vlastní styly odděleny od generovaného CSS, Tailwind 3.4.17 připnutý pomocí pnpm lockfilu.
- Zachováno zpracování data sestavení Jekyllem pomocí front matter a site.time.
- README zkráceno na rozcestník; návody přesunuty do docs/DEVELOPMENT.md. Verze package.json sjednocena s tagem webu.

### Ověření a známá omezení

- Kontrola struktury HTML, lokálních souborů, kotev, obrázků a JavaScriptu; build CSS a kontrola diffu před označením verze.
- Skutečné přehrávání externích médií, vizuální kontrola celé stránky a produkční Jekyll build nebyly v tomto vydání automaticky ověřeny.
- Videa zatím mají neutrální popisky; technický rider čeká na dodání kapelou.

## Starší verze

V repozitáři existují tagy v1.0.0, v1.0.1, v1.0.2, v1.0.3 a v2.0.0. Podrobný changelog k nim nebyl veden; historii změn zachovává Git. Pracovní poznámky ze září 2026 jsou v [archivu](docs/CHANGELOG-DETAILS.md).

## Postup vydání

Zapište změny pod Nevydané změny. Před vydáním je přesuňte pod nové číslo a datum, aktualizujte package.json, ověřte build a web a vytvořte commit a anotovaný tag vX.Y.Z. Pushněte větev i konkrétní tag; potom ověřte výsledek GitHub Pages. Starší tagy nepřepisujte.
