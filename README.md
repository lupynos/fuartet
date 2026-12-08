# fuARTet — web kapely

Zdrojové soubory oficiálního webu **[fuartet.cz](https://fuartet.cz/)**. fuARTet je instrumentální kvartet propojující funk, rock a jazz.

Web představuje kapelu, koncerty, hudbu a videa. Pořadatelé zde najdou kontakt, krátké bio a fotografie ke stažení.

## Co je v repozitáři

Jednostránkový web v HTML a CSS, publikovaný přes GitHub Pages s Jekyllem. Verze 3 používá vlastní responzivní CSS; drobný JavaScript načítá YouTube a Spotify až po kliknutí. Bez JavaScriptu zůstává obsah dostupný a hudbu lze otevřít přímo u poskytovatelů.

| Co chci upravit | Kde to najdu |
| --- | --- |
| Koncerty, texty, odkazy a videa | `index.html` |
| Vzhled a rozložení | `files/css/site.css` |
| Načítání přehrávačů a interakce Najdi rytmus | `files/js/site.js` |
| Fotografie a grafika | `files/pic/` |
| Bio ke stažení | `files/press/fuartet-bio.txt` |
| Historie vydání | [CHANGELOG.md](CHANGELOG.md) |

Koncerty jsou řazené od nejbližšího; při změně programu aktualizujte i upoutávku v úvodu. Fotogalerie používá původní fotografie, videa se načítají na vyžádání a medailonky i materiály pro pořadatele se rozbalují.

Při úpravě bia aktualizujte text na stránce i soubor ke stažení. Proběhlé koncerty patří do sbalitelného archivu. Archiv je rozdělený podle roků a uvnitř každého roku řazený od nejnovějšího koncertu. U záznamu udržujte datum v atributu `datetime` i jeho viditelný text, město, podnik a případnou poznámku. Rozbalování funguje bez JavaScriptu.

V patičce je drobná interakce **Najdi rytmus**: po čtyřech klepnutích ukáže přibližné tempo v BPM. Funguje myší, dotykem i klávesnicí a nepřehrává zvuk. Fotografické pozadí a jeho tmavý překryv se upravují v `files/css/site.css` v pravidle `body::before`.

## Náhled a údržba

Aplikace na `/playlist/` má jeden společný koncertní playlist a repertoár, uložené v JSON souboru v samostatném GitHub repozitáři. Rozhraní publikuje GitHub Pages; přístup a ukládání zajišťuje přímo GitHub API s tokenem omezeným na datový repozitář. Pro hráče stačí prohlížeč, bez npm a Pythonu. První nastavení i ruční zrušení původního Cloudflare popisuje [návod pro GitHub ukládání](docs/PLAYLIST-GITHUB.md).

Místní vývoj playlistu se spouští přes `python scripts/playlist-server.py` (Python 3.8+, bez dalších balíčků). Přihlášení, ukládání a test na telefonu popisuje [návod k playlistu](docs/PLAYLIST.md). Původní Node.js server zůstává dostupný jako alternativa; obě místní varianty používají stejná data a heslo a spouštějí se jednotlivě.

Pro lokální náhled spusťte v PowerShellu z kořene projektu `.\preview.ps1` (vyžaduje Python 3.7+, bez npm a Node.js). Odkazy na obě varianty vypíše terminál. Web se čte přímo ze zdrojů: po uložení úprav stačí obnovit prohlížeč, bez buildu či restartu serveru. Ukončení: Ctrl+C. Vlastní port lze zadat pomocí `.\preview.ps1 -Port 8090`. Další možnosti a řešení problémů s přehrávači jsou v [návodu pro správu webu](docs/DEVELOPMENT.md).

Na začátku `index.html` ponechte prázdný YAML front matter (dva řádky `---`). Jekyll díky němu při sestavení doplní datum do patičky. Náhledový skript front matter skryje a doplní dnešní datum i výchozí variantu z konfigurace; zdrojové soubory nemění.

## Verze webu

Web má dva přepínatelné vzhledy se společným obsahem a rozložením: **Electric** (původní tmavý) a **Acoustic** (krémová, ořechové dřevo a měď). Přepínač je v hlavičce. Přímé odkazy jsou `/?theme=electric` a `/?theme=acoustic`; explicitní odkaz má přednost před výchozí verzí. Přepnutí neobnovuje stránku a zachovává spuštěný přehrávač i aktuální sekci. Volba se neukládá do prohlížeče, takže návštěva bez parametru vždy odpovídá nastavení webu.

Výchozí verzi pro GitHub Pages nastavte v `_config.yml`: `band_theme: electric` nebo `band_theme: acoustic`. Pro samostatný statický build lze použít `npm run build`, případně v PowerShellu `$env:BAND_THEME='acoustic'` a poté `npm run build`. Výstup je ve složce `dist/`; lokální proměnnou následně zrušte pomocí `Remove-Item Env:BAND_THEME`. Git tag může označit vydání s daným nastavením, samotný název tagu vzhled nepřepíná.

Akustické styly jsou v `files/css/acoustic.css`, vlastní vektorová ilustrace v `files/pic/acoustic-session.svg` a ovládání ve `files/js/theme-init.js` a `files/js/theme.js`. Vlastní texty obou variant jsou v jednom `index.html`, bio ke stažení má akustickou variantu `files/press/fuartet-acoustic-bio.txt`. Koncerty, fotografie a nahrávky zůstávají společné.

Výchozí varianta je nyní **Acoustic**; Electric je dostupná přepínačem nebo odkazem `/?theme=electric`.

Favicon s monogramem „fu“ má vlastní barevnou variantu pro každý vzhled (`files/pic/favicon-electric.*` a `files/pic/favicon-acoustic.*`, SVG a ICO). Mění se spolu s přepínačem i historií prohlížeče. Bez JavaScriptu odpovídá výchozí variantě z konfigurace. Kořenový `favicon.ico` slouží jako záložní akustická ikona.

Významnější úpravy označujeme Git tagem, nyní **v3.2.2**. Číslo označuje podobu webu, nikoli hudební vydání kapely. Běžné aktualizace koncertů stačí ukládat jako commity.

- Opravy: zvýšit poslední číslo, například `2.1.1`.
- Nové funkce nebo sekce: zvýšit prostřední číslo, například `2.2.0`.
- Zásadní přestavba webu: zvýšit první číslo, například `3.0.0`.

Ke každému vydání patří záznam v changelogu, odpovídající verze v `package.json` a tag `vX.Y.Z`. Úspěšné nasazení na GitHub Pages je samostatný krok; samotný tag je nepotvrzuje.

Po pushi do `main` zkontrolujte v [GitHub Actions](https://github.com/lupynos/fuartet/actions) běh **pages build and deployment**. U úspěšného běhu ověřte, že odpovídá právě odeslanému commitu; samotné vytvoření GitHub Release publikaci webu nepotvrzuje.

## Kontakt

Koncerty a spolupráce: [borovicka.t@gmail.com](mailto:borovicka.t@gmail.com). Chyby webu lze hlásit přes [GitHub Issues](https://github.com/lupynos/fuartet/issues).

## Záloha předchozího vzhledu

Původní vydání v2.1.1 je dostupné v `legacy-v2.html` s oddělenými soubory `legacy-v2.css`, `legacy-v2-tailwind.css` a `legacy-v2.js`. Hlavní verze je `index.html`. Záloha má noindex; není nutné ji dále synchronizovat.
