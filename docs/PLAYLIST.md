# Playlist – první lokální verze

Produkční varianta používá GitHub Pages pro rozhraní a Cloudflare Worker + D1 pro přihlášení a ukládání. Na telefonu ani počítači hráčů nepotřebuje npm, Python ani běžící místní server. Postup nasazení popisuje [Cloudflare návod](../cloudflare/playlist/README.md). Následující postup slouží k místnímu vývoji.

Samostatná aplikace pro jeden společný playlist, repertoár a koncertní zobrazení na telefonu nebo tabletu. Stačí **Python 3.8+**, bez instalace dalších balíčků a bez Node.js.

## Spuštění

V cmd spusťte:

```cmd
cd /d C:\dev\fuartet
python scripts\playlist-server.py
```

Pokud používáte Windows Python Launcher, místo `python` lze použít `py -3`. Při prvním spuštění bez existujícího nastavení zadáte společné heslo (alespoň 8 znaků); při psaní se nezobrazuje. Další spuštění použijí již nastavené heslo. Připravená místní testovací instalace používá heslo `fuartet-test`.

Otevřete adresu vypsanou serverem, obvykle **http://127.0.0.1:8090/playlist/**. Je-li port obsazený nebo zakázaný Windows (WinError 10013), server zkusí okolní porty a případně nechá dostupný port vybrat systém. Server ukončíte Ctrl+C. Alternativně lze před prvním spuštěním nastavit proměnnou prostředí `FUARTET_PLAYLIST_PASSWORD`. Existující heslo tato proměnná nepřepisuje.

Port lze změnit příkazem `python scripts\playlist-server.py --port 8091`. Běžný `preview.ps1` obsluhuje pouze statický web; pro přihlášení a ukládání playlistu je nutný tento samostatný server.

Alternativou zůstává původní `node scripts/playlist-server.mjs` (Node.js 20+). Oba servery používají stejné soubory dat a stejný otisk hesla. Spouštějte vždy jen jeden z nich, i pokud by používaly různé porty.

## Test na mobilu nebo tabletu

1. Připojte zařízení ke stejné důvěryhodné Wi-Fi jako počítač.
2. V cmd spusťte `python scripts\playlist-server.py --host 0.0.0.0`.
3. Pomocí `ipconfig` najděte místní IPv4 adresu počítače a v telefonu otevřete například `http://192.168.1.10:8090/playlist/`.
4. Pokud je to potřeba, povolte Python v bráně firewall pouze pro privátní síť.

Hodnota 0.0.0.0 je naslouchací adresa, nikoli adresa k otevření na telefonu. Místní server používá HTTP: slouží k testování na důvěryhodné síti. Před veřejným provozem je nutné doplnit HTTPS a vybrat hosting serverové části; samotné GitHub Pages ji spouštět neumí. Na HTTP mimo localhost prohlížeče obvykle nepovolují udržování rozsvíceného displeje, aplikace nabídne pokyn k nastavení zařízení.

## Práce s aplikací

- **Koncert:** souvislý seznam skladeb, BPM, poznámky. Písmo a světlý/tmavý režim se ukládají pouze v daném prohlížeči.
- **Na pódium:** skryje ovládání a nechá prostor seznamu. Tlačítko „Ovládání“ nebo Escape jej opět zobrazí.
- **Tisk:** nejprve otevře náhled jedné A4 přímo v aplikaci, vždy s bílým pozadím a černým písmem i při tmavém režimu. Před tiskem lze zapnout nebo vypnout poznámky, BPM a číslování a zvolit okraje, mezery mezi skladbami a maximální velikost názvů. Písmo a rozestupy se automaticky zmenší tak, aby se celý playlist včetně pauz a přídavku vešel na jednu A4 na výšku. Náhled ukáže skutečnou velikost názvů a upozorní na drobné písmo; pomůže vypnout poznámky nebo zmenšit okraje. Tlačítko **Vytisknout / uložit PDF** následně otevře tiskový dialog prohlížeče. V něm ponechte A4, měřítko 100 % a vypnutá záhlaví a zápatí. Tisk zahrnuje aktuální neuložené úpravy a nemění sdílená data. Funguje ze všech karet i přes Ctrl+P (na Macu Cmd+P); náhled zavřete tlačítkem Zavřít nebo Escape. Při extrémním množství textu, které se nevejde ani při nejmenším písmu, aplikace místo oříznutého výstupu požádá o zkrácení obsahu či skrytí poznámek.
- **Repertoár:** vytvoření, úprava a smazání výchozích skladeb; tlačítko „Do playlistu“ vloží jejich kopii.
- **Upravit:** název koncertu, výběr skladeb, změna pořadí tlačítky a úprava názvu, BPM i poznámky pro aktuální koncert. Stejná skladba může být v playlistu vícekrát.
- **Pauza:** tlačítko „Pauza za skladbou“ ji vloží přímo za danou skladbu; „Přidat pauzu“ na konec vybrané části. Pauzu lze přesouvat šipkami, doplnit poznámkou (např. „15 minut“) a odebrat.
- **Přídavek:** „Přidat přídavek“ vloží oddělovač na konec programu. V nabídce „Část playlistu“ pak zvolte, zda nové skladby z výběru i repertoáru patří do hlavního programu, nebo přídavku. Šipkami lze přesouvat i stávající skladby přes oddělovač. Přídavek může být jeden; odebrání oddělovače zachová jeho skladby. Pauzy a oddělovač se nepočítají ani nečíslují jako skladby a zobrazí se také na pódiu a v tisku. Celý playlist má limit 300 položek včetně pauz a oddělovače.
- **Uložit:** uloží zároveň repertoár i playlist pro všechny. Úpravy provedené během ukládání zůstanou označené jako neuložené.
- **Načíst změny:** ručně načte společnou verzi. Neuložené úpravy lze zahodit až po potvrzení. Obsah během koncertu sám nepřeskakuje.

Pokud dva hráči upravují stejnou výchozí verzi, druhé uložení je odmítnuto a jeho místní úpravy zůstanou na obrazovce. Aplikace je automaticky neslučuje; hráč si je může poznamenat, načíst novou verzi a znovu provést. Při opuštění stránky s neuloženými změnami aplikace požádá prohlížeč o potvrzení (mobilní prohlížeče toto upozornění nemusí vždy zobrazit).

Internetové ani síťové odpojení neumožňuje nové přihlášení nebo ukládání. Již zobrazený seznam zůstává viditelný do obnovení či zavření stránky. Plný offline režim není v první verzi zahrnutý.

## Data a heslo

Výchozí repertoár je verzovaný v `playlist/default-repertoire.json`. Obsahuje 11 skladeb alba **FuArteT** v pořadí [YouTube release](https://www.youtube.com/playlist?list=OLAK5uy_k9ctkGWbWeY_JekeSJ2i5MTxXuu-Xik9I), včetně „Who's Waiting“, která nebyla mezi deseti skladbami na dodaném Spotify snímku. Názvy odpovídají vydání, pouze u Nobody a Robocop's Dance vynecháváme název interpreta a emoji z názvu videoklipu. Poznámky a BPM jsou prázdné, doplní je kapela.

Při spuštění obou variant serveru se skladby doplní do nového i existujícího repertoáru. Místní skladby a rozepsaný koncertní seznam se zachovají. Existující skladba se stejným ID nebo názvem se neduplikuje. Již importované skladby se znovu nepřepisují ani neobnovují po smazání; server si pamatuje jejich ID v `defaultRepertoireIds`. U pozdějších přírůstků přidejte záznamy s novými stabilními ID do verzovaného souboru a restartujte server. ID stávajících skladeb neměňte. Změna názvu či tempa v tomto souboru ovlivní nové instalace; v existujících instalacích zachová uživatelské úpravy.

Data se ukládají na počítači, kde běží server, do ignorované složky `.playlist-local/`. Soubor `playlist.json` obsahuje celý repertoár i aktuální playlist; zálohujte jej. `credentials.json` obsahuje sůl a scrypt otisk hesla, nikoli čitelné heslo. Přihlášení platí 12 hodin nebo do restartu serveru. Přihlašovací cookie není přístupná JavaScriptu. Aplikace má limit chybných přihlášení a kontroluje verzi při ukládání.

Pro změnu zapomenutého hesla zastavte server, odstraňte pouze `.playlist-local/credentials.json` a spusťte jej znovu s novým heslem. Playlist tím nezmizí.

Místní server zveřejňuje pouze soubory rozhraní a chráněné API. Soukromou složku, serverové skripty ani repozitář neservíruje. Na místních adresách `playlist/config.js` volí místní API, na veřejném webu Cloudflare API.

## Ověření

`python -m unittest discover -s scripts -p test_playlist_server.py` ověřuje přihlášení včetně hesel z původního Node.js serveru, odmítnutí neoprávněného přístupu, sdílení mezi relacemi, validační chyby, souběžné ukládání, chybu zápisu, odhlášení, omezení pokusů a zachování dat po restartu.

Původní Node.js server lze ověřit přes `node --test scripts/playlist-server.test.mjs`. `node scripts/build.mjs` sestavuje veřejný statický web; k lokálnímu provozu playlistu není potřeba.

`npm run test:playlist` spouští testy Node.js serveru i ovládání pauz a přídavku (vložení, přesuny, výběr části programu, tiskový obsah a uložení). `npm run test:playlist-cloud` ověřuje Cloudflare API včetně zachování typů položek při ukládání. Při nasazení této funkcionality aktualizujte také Cloudflare Worker: starší verze při ukládání typy položek odstraňuje.

## TXT editor

Playlist a Repertoár přijímají i holý seznam bez hlaviček. Text nahrazuje celý obsah zvoleného seznamu. Režim Vše vyžaduje obě hlavičky seznamů. Název koncertu lze vynechat spolu s jeho hlavičkou, pak se zachová původní.

```text
# KONCERT
Jazz Club
# PLAYLIST
Hoax
- 15 minut
Nobody | 95 | potichu
+
Hoax | sólo
# REPERTOÁR
Hoax | 130
Nobody | 90 | intro
```

- V playlistu stačí název. Chybějící údaje se převezmou z repertoáru. Znak ~ výslovně vymaže údaj. Pro poznámku začínající číslem použij dva oddělovače, třeba Hoax || 2 takty.
- Samostatné + znamená přídavek. Zápis + Název přidá novou skladbu i do repertoáru, = Název jen do koncertu. Pauzu lze zapsat samotnou pomlčkou.
- Prázdné řádky a komentáře od // se neukládají. Pole obsahující svislítko nebo zalomení řádku lze zapsat jako řetězec JSON.
- Kontrola porovná celý výsledek s poslední uloženou verzí včetně rozpracovaných grafických úprav. Přejmenování lze propojit v náhledu. Smazání z repertoáru se potvrzuje samostatně.
- Stáhnout TXT uloží rozepsaný text. Pro přenos obou seznamů zvol Vše. Před potvrzeným zápisem se poslední známá uložená verze zálohuje v místním úložišti prohlížeče. Záloha se při dalším pokusu o zápis přepíše. Pro obnovu ji stáhni a načti v režimu Vše. TXT přenáší obsah bez interních ID a historie revizí.
