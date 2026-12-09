# Maszynka rezerwacji YEM – jak to jest połączone

Sklep `g3cq0w-rk.myshopify.com` (Z pieca YEM, zpiecayem.pl). Ten plik: co to jest, z czego się składa, co od czego zależy i co zrobić przy zmianach. Czytaj przed każdą zmianą produktów, wariantów, ilości, godzin albo skryptów. To jedyny punkt wejścia; dawny `Serce.md` został w archiwum.

Linki: [repo automatu](https://github.com/777Wojtek777/yem-terminy) · [przebiegi](https://github.com/777Wojtek777/yem-terminy/actions/workflows/terminy.yml) · [panel Shopify](https://admin.shopify.com/store/g3cq0w-rk) · zasady dla koordynatora: `Dokumenty\YEM\YEM sklep\SERCE-YEM-zasady-koordynatora.md`. Apple Pay i Google Pay są włączone; widoczność Apple Pay w kasie trzeba sprawdzić w Safari z Wallet.

## 1. Co to jest

Na stronie głównej klient wybiera dzień odbioru, a potem wypieki dostępne na ten dzień. Motyw wylicza, od kiedy można je odebrać. Każdy **dzień lub partia to wariant produktu** (opcja „Odbiór”) z własnym stanem magazynowym, którego pilnuje Shopify. Terminy co godzinę dokłada i usuwa automat w GitHubie.

## 2. Filary (co z czym gada)

| Filar | Gdzie | Co robi | Czyta | Zmienia |
|---|---|---|---|---|
| **1. Shopify – produkty** | admin: produkt → Metapola, Warianty, Stany | źródło prawdy: nazwa, cena wersji, pola `yem.*`, warianty-terminy, stany | – | pani / AI (`ilosci.js`) |
| **2. Automat w GitHubie** | repo `777Wojtek777/yem-terminy` (publiczne), workflow `.github/workflows/terminy.yml` | co godzinę: `terminy.js` (dokłada/usuwa terminy), potem `kontrola.js` (spójność; błąd = czerwony przebieg = mail z GitHuba), potem `sprzedane.js` (licznik sprzedanych, §7) | pola produktu, warianty (także szkiców) | pełna lista niżej |
| **3. Skrypty lokalne** | `C:\Users\rudyw\OneDrive\Dokumenty\YEM\YEM\` (repo = ten folder; `git push` = nowa wersja w chmurze; dostęp: `Dokumenty\YEM\.env.shopify-nowy`, poza repo) | `ilosci.js` – zmiany ilości, porcji, godzin, cen; `terminy.js --proba`; `kontrola.js` | jak wyżej | stany, pola produktu, ceny |
| **4. Motyw** | lokalnie `C:\Users\rudyw\OneDrive\Dokumenty\YEM\motyw-yem-cukiernia\`. Stara kopia w `magazyn eko nie ruszać\YEM mniej ważne\` to archiwum: przed pracą pobierz świeży motyw (Shopify CLI `shopify theme pull` albo `node theme-sync.js pull <plik>`, który porównuje plik z wersją na żywo). `push <plik>` wgrywa; ZAWSZE z nazwą pliku, bo `push` bez pliku wgrywa cały motyw na żywo; token z `.env.shopify-nowy` | lista „Co odkładamy?”, odbiory według dni, karty oferty, koszyk | warianty (SKU, stan, cena, opcje), pola `yem.*` | koszyk (warianty + właściwości) |
| **5. Kasa i zamówienie** | Shopify (standard) | płatność, zdjęcie stanu, maile, zamówienie dla pani | koszyk | stany (sprzedane sztuki) |

Zmiana w Shopify (produkt, pole, cena) **nie wymaga** zmiany w repo – automat czyta produkty przy każdym przebiegu. Repo zmienia się tylko, gdy zmienia się **logika** (kod `terminy.js` / `kontrola.js` / workflow).

**Co zmienia automat (`terminy.js`) w Shopify:**
- produkt bez opcji „Odbiór”: dodaje ją na pierwszym miejscu, każdej wersji daje termin, SKU, śledzony stan, „nie sprzedawaj bez stanu” i `yem.pula`;
- wersja dodana ręcznie (bez SKU `ODB-` i bez `yem.pula`): poprawia SKU i ustawia pulę terminu;
- stare nazwy terminów (np. „od 11:00”): zmienia tylko nazwę wartości opcji;
- terminy bez śledzenia: włącza śledzenie i ustawia stan; brak `yem.pula`: uzupełnia obecnym stanem;
- tworzy brakujące warianty terminów z ceną wersji, pulą (`yem.pule_terminow` albo pola produktu), stanem w lokalizacji odbioru `112445653372` oraz kopią `yem.alergeny` i `yem.sklad` wersji;
- wspólna pula połówek: łączy wariant cały z dwiema połówkami (`productVariantRelationshipBulkUpdate`, `requiresComponents`);
- usuwa warianty spoza okna; z każdej wersji zostawia jeden ze stanem 0 (dopisuje mu skład wersji);
- ustawia typ fizyczny (`requiresShipping`) na wszystkich terminach, bez zmiany stanów;
- kasuje wartości opcji „Odbiór” bez wariantów;
- oferta rozdzielona (tag `yem-swieta-podzielona-pula` albo kolekcja wysyłkowa): niczego nie zmienia, a po dniu z `yem.zamowienia_do` przestawia aktywny produkt na szkic.

Stanów istniejących, śledzonych terminów nie zmienia. Obejmuje też **szkice** w kolekcjach (np. „Sernik świąteczny” i „Piernik świąteczny” z pulą 99), a `kontrola.js` szkice pomija. **Błąd jednego produktu** trafia tylko do logu (`<produkt>: BŁĄD …`), a przebieg zostaje zielony. Wyłapuje go dopiero `kontrola.js` jako niezgodność terminów albo pól.

## 3. Pola produktu (`yem.*`, admin → produkt → Metapola)

| Pole | Przykład | Znaczenie |
|---|---|---|
| `godziny_odbioru` | `pn 15-18; wt-pt 9-18; sb 10-12` | dni i pełne godziny odbioru; puste = godziny sklepu; dnia brak = produktu tego dnia nie ma |
| `porcje` | `9=12; 11=12; 13=12` albo `pt 9=24; sb 10=24` | ile sztuk **gotowych od** której godziny (porcje się sumują); puste = cała pula od otwarcia |
| `sztuk_na_dzien` | `21` | pula na dzień, gdy nie ma porcji. Puste pole oznacza domyślną pulę **49 sztuk na wariant**. |
| `pule_terminow` | `{"ODB-20261218-P11":20}` | wyjątki dla przyszłych terminów tworzonych przez automat. Pole zapisuje `ilosci.js planuj`. Zły JSON = błąd tego produktu w automacie i błąd w kontroli. |
| `pula_polowek` | `6` | wspólna dzienna pula w połówkach dla produktu z rozmiarami cały i pół (pierniki). Zastępuje `sztuk_na_dzien`. Wymaga dziennych terminów bez porcji i bez `daty_odbioru`. Wariant cały = 2 połówki. Zmiana: `ilosci.js … na-stale sztuk N`. |
| `daty_odbioru` | `2026-12-23` (lista dat) | oferta na konkretne dni (święta): wariant na dzień, bez godzin |
| `zamowienia_do` | `2026-12-12` | ostatni dzień zamawiania oferty na dni (do 23:59) |
| `wysylka` | zaznaczone | Aktywna kopia w `swieta-wysylka-slodkie` lub `swieta-wysylka-slone` trafia do technicznej kolekcji `yem-wysylka`. Pole wyznacza zakres polskich stawek InPost. Oryginały odbiorowe i oferta główna mają pole wyłączone. |
| `sklad`, `alergeny`, `cena_za_kg` | | tylko wyświetlanie (rezerwacja, karty) |
| `sztuk_na_godzine` | | stare, nieużywane |
| `sprzedane` | `12` | tylko oferta świąteczna, zapisuje `sprzedane.js`: prawdziwa sprzedaż S z 7 dni (para odbiór+wysyłka razem, ta sama liczba w obu kopiach); nie jest pokazywana |
| `sprzedane_pokaz` | `9` | zapisuje `sprzedane.js`: X = min(R, S) do napisu „ponad X szt.”; motyw podglądu pokazuje od 5 |

`definicje.js` zakłada opisy pól w adminie, ale nie definiuje `pule_terminow`, `pula_polowek` ani `cena_za_kg`.

Audyt z 7 grudnia 2026 r. potwierdził sześć aktywnych produktów w `wypieki`, 37 w świątecznym odbiorze (`swieta` i `swieta-slone`) oraz 29 w świątecznej wysyłce. Wśród kopii wysyłkowych jest 26 słonych i trzy słodkie. To finansjerka pomarańczowa, piernik malinowy i piernik staropolski. Tryby mają rozłączne identyfikatory produktów i wariantów. Każda kopia do wysyłki ma ten sam zestaw wersji i te same ceny co odpowiednik w odbiorze oraz własny stan wyłącznie w lokalizacji wysyłkowej.

Wariant ma pole `yem.pula` = ile sztuk ustawiono na ten termin (kupione = pula − zostało).

## 4. Ilości i godziny – zasada

- **Limit (ile)** i **godziny (od kiedy)** to dwie osobne rzeczy.
- Przy braku limitu od pani obowiązuje **49 sztuk na wariant terminu**. Stan 0 oznacza wyprzedanie wariantu.
- Bez porcji: **cała pula dnia dostępna od otwarcia** (od pierwszej godziny odbioru).
- Z porcjami: o godzinie każdej partii jej sztuki dochodzą do dostępnej puli. Pula dnia to suma partii. Motyw przydziela sztuki od najwcześniejszej dostępnej partii. Jeśli do złożenia rezerwacji potrzeba też kolejnej partii, odbiór zaczyna się, gdy ta partia jest gotowa.
- Jeśli wszystkie porcje zaplanowane na dzień wypadają po ostatniej godzinie odbioru, ten dzień jest niedostępny. Automat szuka najbliższego dostępnego dnia, jeśli w całym oknie nie ma terminu.
- Główna pokazuje kalendarz tygodniowy na komputerze oraz dwa przyciski „Jutro” i „Pojutrze” z datami na telefonie. Domyślnie zaznacza jutro i wyświetla dostępne wypieki. Jeśli jutro jest niedostępne, zaznacza pojutrze, o ile są wtedy wypieki. Pod datami widać godziny odbioru i licznik do 22:00. Motyw podaje jeden wspólny odbiór od najwcześniejszej godziny, kiedy wszystkie wybrane sztuki są gotowe. Zmiana dnia czyści bieżący wybór. Rezerwacja główna kieruje do kasy. Dla kolejnego dnia wróć do rezerwacji i wybierz nowy termin.
- Główna oferta liczy sumę dostępnych partii na wybrany dzień (limit przycisku „+”), ale klientowi jej nie pokazuje (§7). W święta podany limit ma pierwszeństwo. Przy braku liczby każdy wariant ma pulę 49. Odbiór i wysyłka mają osobne zapasy. Słodkie i słone wybranego trybu trafiają do jednej kasy. W odbiorze pokazujemy datę odbioru, a na telefonie przy jednym możliwym dniu motyw pokazuje sam termin. W tej edycji to 23 grudnia.
- Na 23 grudnia odbiór i wysyłka mają takie same, niezależne limity. Malinowy ma po 36, a staropolski po 21 na wariant cały i pół w każdym trybie. Świąteczne słone mają po 49 sztuk na wariant w każdym trybie. Główna ma odrębne ustawienia pierników: malinowy 4 na dzień, staropolski 6 połówek na dzień (obecnie szkic).
- Automat utrzymuje warianty w oknie 3 dni od dziś bez niedziel. Przy jednym lub dwóch dniach odbioru w tygodniu dokłada najbliższy termin na każdy z tych dni. Strona główna pokazuje dwa najbliższe dni kalendarzowe. Jeden licznik odlicza dla wybranej daty: na jutro do dzisiaj o 22:00, na pojutrze do jutra o 22:00 czasu Warszawy. Po zamknięciu zamówień na jutro motyw zaznacza pojutrze, jeśli są dostępne wypieki.
- Świąteczne liczniki odliczają do końca ostatniego dnia z pola `yem.zamowienia_do` osobno dla słonych i słodkich produktów widocznych w danym widoku. W tej edycji są to 10 i 12 grudnia. Zamówienia przyjmujemy przez całą minutę 23:59 czasu Warszawy. Koszyk sprawdza termin każdego wybranego produktu także po pozostawieniu strony otwartej przez północ.

Próba 3 grudnia 2026 r. Dwa warianty zestawu korzystały z jednego nieopublikowanego składnika. Shopify przyjęło 24 + 25 sztuk i obcięło 25 + 25 do 49 z ostrzeżeniem o zapasie. Osobne dodanie składnika do koszyka zostało odrzucone. Po zmniejszeniu zapasu składnika do 47 Liquid zwrócił 47 dla obu wersji. Playwright potwierdził dotychczasowe ceny i warianty oraz dodatkowy wiersz „Sztuki z rezerwacji” w kasie. Przy samym zestawie odbiór przy Naramowickiej pojawił się po nadaniu fizyczności składnikowi. Samo ustawienie fizyczności na wariantach nadrzędnych nie wystarczyło. W Storefront API oba składniki miały ten sam identyfikator i puste atrybuty pozycji. Datę i miejsce odbioru zawierała pozycja nadrzędna. W zamówieniu Shopify zapisuje składniki jako pozycje, a wariant i jego SKU w grupie pozycji. Z powodu tej zmiany realizacji próbę zakończono przed płatnością i pozostawiono sześć produktów na dotychczasowej konfiguracji. [Pozycje zestawów w Shopify](https://shopify.dev/docs/apps/build/product-merchandising/bundles/start-building) · [Dane grupy pozycji](https://shopify.dev/docs/api/admin-graphql/latest/objects/lineitemgroup)

## 5. Warianty – SKU i wersje

| SKU | Znaczy |
|---|---|
| `ODB-20261202` | cały dzień 02.12 (pula dnia albo 49) |
| `ODB-20261202-P11` | porcja 02.12 gotowa od 11:00 |
| `ODB-20261223` (produkt z `daty_odbioru`) | dzień oferty świątecznej |
| `…/pol`, `…/caly-bez-glutenu` | to samo dla **wersji** produktu |

**Wersje** = inne opcje niż „Odbiór” (np. `Rozmiar`: cały / pół, `Wersja`: z glutenem / bez glutenu) – ten sam smak, inny rozmiar lub wariant. Różne smaki to **osobne produkty**, nie wersje. Limit Shopify: 3 opcje (Odbiór + 2 wersyjne).
- Każdy termin × każda istniejąca wersja = wariant; **każda wersja ma własną pulę** (tę samą liczbę z pól produktu).
- Cena wersji: nowe terminy biorą cenę z istniejącego wariantu tej wersji. Zmiana ceny = **we wszystkich terminach wersji**: `node ilosci.js "<nazwa>" na-stale cena <wersja> 129,00 --tak`. Różne ceny jednej wersji wyłapie `kontrola.js`.
- Metapola wersji: nowe terminy kopiują `yem.alergeny` i `yem.sklad` z istniejących wariantów tej samej wersji (np. „pół / bez glutenu”). `kontrola.js` zgłasza różne alergeny w jednej wersji, także brak pola w części terminów.
- Produkt bez „Odbioru” (świeżo dodany: jeden wariant albo same wersje) – automat dokłada „Odbiór” na pierwszym miejscu, każdej wersji daje termin, SKU, pulę i stan (sprawdzone na żywo 2.12 na produkcie testowym z Rozmiar × Wersja).
- Wersja dodana ręcznie w adminie (np. nowy rozmiar, bez SKU, stan 0) dostaje z automatu SKU, pulę, stan i typ fizyczny. Typ fizyczny ma każdy produkt aktywny, każdy produkt z `wypieki` i każdy z `yem.wysylka`; szkic świąteczny bez `wysylka` jest niefizyczny. Automat dodaje ją na wszystkie terminy.
- Wersja bez żadnego terminu w oknie zostaje jako jeden wariant ze stanem 0 i zachowuje cenę oraz metapola wersji.

## 6. Co się dzieje przy zmianach

| Zmiana | Kto / jak | Co zrobi maszynka |
|---|---|---|
| nowy wypiek | admin: produkt + kolekcja `wypieki` / `swieta` / `swieta-slone`, pola `yem.*` | najbliższy przebieg: opcja „Odbiór”, terminy, pule |
| nowy produkt świąteczny | bez tagu `yem-swieta-podzielona-pula`: pola `daty_odbioru` i `zamowienia_do`; z tagiem albo w kolekcji wysyłkowej: warianty i stany ręcznie (§9d) | bez tagu: automat tworzy warianty na dni z `daty_odbioru`; z tagiem: automat nic nie zmienia, tylko po terminie robi szkic |
| nowa wersja (rozmiar, gluten) | admin: dodać opcję / wartość z ceną | jak wyżej; inne pola wersji (alergeny, opis) – patrz punkt 8 |
| wysyłka produktu świątecznego | przygotuj osobną kopię z `yem.wysylka`, zgodnie z §7 i §9d | stawki InPost stosują się do kopii, a rodzaj odbioru zależy od lokalizacji stanu |
| pula na stałe w ofercie prowadzonej przez automat | `ilosci.js "<nazwa>" na-stale sztuk N --tak` (`brak` = 49) | działa od nowych dni; istniejące dni zostają |
| pula jednego dnia / porcji | `ilosci.js "<nazwa>" DD.MM [od GG] [wersja] = N --tak` | od razu; kupione zostają |
| porcje / godziny | `ilosci.js "<nazwa>" na-stale porcje "…" [--godziny] --tak`, `… godziny "…" --godziny --tak` | od nowych dni; STOP, jeśli znikłby termin z rezerwacjami |
| cena | `ilosci.js "<nazwa>" na-stale cena [wersja] 129,00 --tak` | wszystkie terminy wersji |
| koniec zamawiania świąt | pole `zamowienia_do` | po tym dniu terminy znikają (strona też je ukrywa od 00:00) |
| zmiana logiki | edycja `terminy.js` w `Dokumenty\YEM\YEM` → `node terminy.js --proba` → `node kontrola.js` → `git commit` + `git push` | chmura bierze nowy kod od następnego przebiegu |

Po każdej zmianie sprawdź stany i terminy zgodnie z sekcją 9c.

## 7. Motyw – co czyta

- Strona główna korzysta z `templates/index.json` i `sections/yem-rezerwacja-glowna.liquid`. Dane produktów w JSON (`data-rez-dane`) zawierają SKU, id, stan, wersję, cenę wariantu i pola `yem.*`. `dostepnosc()` sumuje partie w wybranym dniu. `terminyDnia()` sprawdza zapas i godziny, a `rozdziel()` przydziela sztuki od najwcześniejszej partii. Rezerwacja zapisuje prywatne `_Odbiór`, `_Miejsce odbioru` i `_Data odbioru` na pozycjach Shopify. Shopify pokazuje klientowi nazwę wariantu oraz zachowuje prywatne właściwości w szczegółach zamówienia.
- **Liczniki sztuk są ukryte (od 9 grudnia 2026 r.).** Na głównej i w świątecznym odbiorze oraz wysyłce klient nie widzi, ile sztuk zostało. Napis pojawia się tylko przy braku: „Brak” na głównej (`sections/yem-rezerwacja-glowna.liquid`, `podsumowanie()`, element `data-rez-stan`) i „Brak na ten dzień” w świątecznej (`sections/yem-rezerwacja.liquid`, `podsumowanie()`, zmienna `brakSztuk`; świąteczne słone karty nie mają tego elementu, jak wcześniej). Pule działają bez zmian: „+” blokuje się na wolnej liczbie sztuk (`limitDnia()` / `limitWersji()`), a kasa Shopify pilnuje stanu. Żeby znów pokazać liczby, przywróć tekst `'Dostępne: ' + … + ' szt.'` w tych dwóch miejscach.
- Do 480 px cena, komunikat o braku i wybór ilości są w dolnym wierszu karty głównego wypieku. Nazwa i warianty mogą się zawijać, a przyciski plus/minus mają 44 × 44 px.
- `sections/yem-wypieki.liquid` i `snippets/yem-karta-wypieku.liquid` wyświetlają karty oferty głównej i świątecznej. Klient dodaje pozycje w odpowiednim kalendarzu. W świątecznym kalendarzu na telefonie karty dopasowują wysokość do zawartości, a „Pokaż więcej” rozwija kolejne cztery produkty pod listą danej grupy.
- Główny i świąteczny odbiór otwierają własne kasy z bieżącym wyborem przez `assets/yem-kasa.js` i Storefront API `cartCreate`. Kliknięcie „Opłać zamówienie” sprawdza wybrane warianty i ilości w Shopify.
- Rezerwacja zapisuje wybór we wpisie historii strony. Po cofnięciu z kasy odtwarza ilości, warianty, termin i metodę odbioru, jeśli nadal są dostępne. Wybór pozostaje w tej karcie przeglądarki.
- Menu nagłówka (`sections/yem-naglowek.liquid`) zaczyna się od „Strona główna” (link do `/`, na komputerze przed „Galeria”, w menu telefonu na samej górze), na końcu jest „Oferta świąteczna”. Zwykły koszyk Shopify jest dostępny pod technicznym adresem `/cart`. Odczytuje termin z `_Odbiór`, starszego `Odbiór` albo nazwy wariantu. Kasy rezerwacji działają niezależnie od zapisanych tam pozycji.
- Mobilny dolny pasek `sections/yem-dolny-pasek.liquid` zawiera przycisk „Zadzwoń”.
- Na komputerze świąteczny „Twój koszyk” znajduje się pod kalendarzem w prawej kolumnie. Nad dwiema opcjami jest komunikat „Brak możliwości połączenia wysyłki i odbioru osobistego w jednym zamówieniu”. Po najechaniu na ⓘ albo dotknięciu przycisku pojawia się wskazówka o złożeniu dwóch zamówień.
- Świąteczna sekcja `sections/yem-rezerwacja.liquid` w `templates/index.swieta.json` korzysta z ustawienia `osobne_produkty_wysylki`. Przełączenie trybu czyści wybór. Parametr `realizacja=wysylka` wyświetla kopie wysyłkowe. Stary adres `/?view=wysylka` przekierowuje do tego trybu. Żaden identyfikator wariantu nie jest współdzielony przez tryby.
- Polski rynek Shopify ma stawki „Kurier InPost” i „Paczkomaty InPost” po 19 zł, z darmową wysyłką od 289 zł (od 9 grudnia 2026 r.). Stawki dotyczą kolekcji `yem-wysylka` i obu lokalizacji. Główna i świąteczny tryb „Odbiór osobisty” otwierają osobną kasę z bezpłatnym natywnym odbiorem.
- Wysyłka jest zarządzana w sekcji Rynki: Ustawienia → Wysyłka i dostawa → „Polska” (albo Rynki → Polska → Dostosowania → Wysyłka) → „⋯” przy stawce → Edytuj → „Oferuj darmową wysyłkę”, „Minimalna kwota zamówienia”; potem „Gotowe” i „Zapisz”. Nie zmieniaj nazw stawek, bo Progus mapuje „Paczkomaty InPost”. Admin API profili wysyłki (`deliveryProfileUpdate`) nie zmienia stawek w kasie tego sklepu. Klucz API nie ma też uprawnień do zniżek.
- Świąteczny koszyk wysyłkowy ma jedną małą ramkę `rez__wysylka-info`: ikony Paczkomatu i kuriera w jednym wierszu oraz drobny dopisek „Metodę wybierzesz w kasie po wpisaniu adresu.”. Ceny pojawiają się w kasie: 19 zł poniżej 289 zł, „DARMOWA” od 289 zł. Napis darmowej stawki ustawiają w `locales/pl.default.json` klucze `shopify.checkout.shipping.free_rate_label`, `shopify.checkout.delivery_options.free_total_label` i `shopify.checkout.order_summary.free_shipping_total_label` = „Darmowa” (domyślnie Shopify: „Gratis”; kasa wyświetla wersalikami). Próba z 9 grudnia 2026 r. w kasie wysyłkowej: 36,99 zł dało 19 zł przy obu metodach InPost, a 295,92 zł dało „DARMOWA” przy obu metodach i w podsumowaniu; bez zamówienia i płatności. Kasa w przeglądarce z podglądem innego motywu (`preview_theme_id`) bierze napisy z tego motywu. „Przejdź do kasy” otwiera kasę Shopify przez Storefront API. `yem_realizacja` ma wartość `wysylka` lub `odbior`, a metodę InPost klient wskazuje w kasie po wpisaniu adresu.
- Komunikat przed wpisaniem adresu używa `shopify.checkout.shipping_errors.empty_state` z polskiego pliku językowego. Progus mapuje stawkę „Paczkomaty InPost” i dodaje „Wybór punktu po złożeniu zamówienia”. W aktywnej konfiguracji Shopify oba bloki Progus są zapisane na Podziękowaniu i Statusie zamówienia. Sprawdzenie Playwright na 390 i 1440 px potwierdziło ikony, bezpośrednią kasę, komunikat i dwie stawki 19 zł. Próba zakończyła się przed zamówieniem i płatnością.
- Próba po rozdzieleniu 7 grudnia 2026 r. W czterech osobnych sesjach Playwright kasa główna i świąteczny odbiór pokazały tylko bezpłatny odbiór. W obu sesjach wysyłkowych kasa nie pokazała odbioru. Kurier InPost był zaznaczony za 19 zł i można było przełączyć na Paczkomat za 19 zł z wyborem punktu po zamówieniu. Zapis „Wybrano przed kasą” zachował wtedy Kuriera. Przy punkcie WAW201M wybranym przed kasą Shopify pokazało jedyną stawkę „Paczkomaty InPost · WAW201M” za 19 zł. Próby zakończono przed zamówieniem i płatnością.
- Próba z 3 grudnia 2026 r. na Shopify Basic. Atrybuty wybranego punktu WAW201M przekazano jako `CartInput.attributes` w `cartCreate` w odizolowanej sesji z pustym zwykłym koszykiem. Po wpisaniu adresu kasa sama ustawiła „Paczkomaty InPost · WAW201M” za 19 zł. Próba zakończyła się przed płatnością. W tej próbie kalendarz używał wyszukiwarki zasilanej API InPost i linków Google Maps. Widżet mapy Progus sprawdzony podczas próby wymagał pozycji w zwykłym koszyku. [API widżetu Progus](https://inpost.help.progus.com/pl/articles/39-how-to-open-the-pickup-point-picker-from-your-own-storefront-button)
- Próba z 4 grudnia 2026 r. na dwóch niepublicznych produktach. Wariant odbiorowy dał tylko darmowy odbiór przy Naramowickiej. Wariant wysyłkowy ze stanem wyłącznie w drugiej lokalizacji zaczął trafiać do osobnej kasy po przypisaniu do lokalizacji obu stawek InPost i zapisaniu zmian. W tej kasie nie było odbioru. Wybrany Paczkomat WAW79M był jedyną stawką za 19 zł. Gdy wybrano kuriera, kasa zaznaczyła kuriera za 19 zł i nadal pokazała alternatywną stawkę Paczkomatu za 19 zł. Próby zakończono przed płatnością. Rozdzielenie kopii produktu między lokalizacje wymaga osobnych stanów, dlatego produkcja dalej korzysta z istniejących produktów. [Stany w wielu lokalizacjach](https://help.shopify.com/en/manual/inventory-and-locations/setup/multi-managed-inventory)
- Natywny odbiór jest przypisany do `112445653372`. Wyłącznie wysyłka korzysta z `112617324924`, bez odbioru i bez transferu do Naramowickiej. Po ustawieniu stawek w panelu użyj „Gotowe”, a potem „Zapisz”. Sprawdź obie stawki po odświeżeniu. `terminy.js` używa stałego identyfikatora odbioru do automatycznych stanów. Produkty świąteczne oznaczone `yem-swieta-podzielona-pula` zachowują ręczne stany i warianty. Po terminie automat przełącza je na szkic z zachowaniem stanów. `kontrola.js` sprawdza członkostwo i lokalizacje stanów.
- W kasie i obu koszykach odbioru tytuł to „Wejście od ul. Jasna Rola (obok poczty)”. Poniżej jest fizyczny adres „ul. Naramowicka 203 b lok. 3, Poznań”. Kasa pokazuje też „Odbiór w wybranym terminie”. Wskazówka jest ustawiona w powiadomieniu „Gotowe do odbioru”. Edycja tytułu w kasie wymaga zmiany samej nazwy lokalizacji w Shopify Admin.
- Na górze głównej, nad hero, jest baner z odliczaniem do końca oferty świątecznej i przyciskiem „Przejdź do oferty świątecznej”. Odpowiada za niego `sections/yem-baner-swieta.liquid`, pierwsza sekcja `baner_swieta` w `templates/index.json`. Termin to najwcześniejsza trwająca data `yem.zamowienia_do` wśród aktywnych produktów kolekcji `swieta`, `swieta-slone` i `yem-wysylka`, liczona do 23:59:59 czasu Warszawy. Skrypt po jednym terminie sam przechodzi do następnego, a po ostatnim ukrywa baner. Baner ma własny styl w tym pliku: kremowe kafelki z czerwonymi cyframi i złotą obwódką, zielony przycisk z białym połyskiem, bez gwiazdki w lewym górnym rogu i bez przerywanej ramki. Dni, godziny, minuty i sekundy stoją ciasno jako jedna grupa (odstęp 2 px), wokół całego licznika co 2,8 s rozchodzi się subtelna fala (`.baner-swieta__licznik::after`, animacja `baner-swieta-fala`, wyłączana przez `prefers-reduced-motion`) (poprawki 9 grudnia 2026 r.). Wspólny `snippets/yem-odliczanie-styl.liquid` zostaje w motywie, ale ani baner, ani liczniki strony świątecznej go już nie używają. Pasek „Oferta świąteczna” i przycisk w hero zostają. Wdrożone 9 grudnia 2026 r., sprawdzone na 1440 i 390 px.
- Hero, pasek zaufania i sekcja „Opinie” czytają `settings.yem_ocena` i `settings.yem_opinie`. Obecnie 4,6 i 59 opinii. Sekcja „Opinie” zawiera dziewięć wbudowanych kart.
- Polski nagłówek wspólnej sekcji odbioru i wysyłki to „Sposób realizacji”. Ustawia go `shopify.checkout.shipping.delivery_title` w `locales/pl.default.json`. Dla koszyka z samym produktem bez wysyłki w tej sekcji może być widoczny wyłącznie darmowy odbiór.
- Strona `/?view=swieta` (od 9 grudnia 2026 r., wieczór): sekcja `yem-swieta` nie ma już zielonego banera (zostaje tylko jej styl). Nagłówek strony robi `sections/yem-rezerwacja.liquid`, gdy `template.suffix == 'swieta'`: niska belka (`.rez-belka`: żywy gradient zieleń → czerwień, delikatnie padający śnieg z kropek w `::before`/`::after`, mały bałwanek SVG `.rez-belka__balwan` w prawym dolnym rogu na komputerze i w prawym górnym poniżej 1000 px; ruch wyłącza `prefers-reduced-motion`; ustawienia sekcji `belka_dopisek` „Święta w YEM”, `belka_tytul` „Oferta świąteczna”, `belka_podpis` „na 23 grudnia”), w niej oba liczniki. Pod belką 5 równych zdjęć słodkich wypieków w jednym rzędzie (`.rez-zdjecia`, ustawienie `zdjecia_swieta` = do 5 uchwytów, pierwsze zdjęcie każdego; teraz miodownik, torcik makowy, sernik waniliowy z brownie, piernik malinowy, sernik bergamotka; kadr na środek ciasta przez `object-position` każdego zdjęcia). Poniżej 600 px widać 4 pierwsze. Potem rezerwacja: przełącznik Odbiór osobisty / Wysyłka (`.rez__tryb--kompakt`, nad „Co odkładamy?”, krótkie zdanie i „Więcej” z wyjaśnieniem), bez „Zakres oferty”, „Termin realizacji” i bez kalendarza (dzień 23.12 wybiera się sam, blok kalendarza jest ukryty). Na komputerze koszyk stoi po prawej obok produktów. W koszyku: „Data odbioru” z godziną drobnym drukiem albo „Data dostawy” bez godziny (oba szablony świąteczne). Główna rezerwacja wygląda po staremu.
- Liczniki „Zamówienia słone” i „Zamówienia słodkie” (`snippets/yem-termin-swieta.liquid`, styl w `sections/yem-rezerwacja.liquid`): oba identyczne, białe kafelki z ciemnymi cyframi na półprzezroczystym tle, białe dwukropki, bez złota, bez kropki przy tytule i bez drgania cyfr; jedyny ruch to subtelna fala wokół licznika (`::after`, animacja `rez-fala-cicha` co 3 s, drugi licznik przesunięty o 1,5 s). Dni bez zera, „dzień”/„dni” (`data-rez-dni`). `prefers-reduced-motion` wyłącza ruch. Nie używają już `yem-odliczanie-styl` (jest jeszcze wczytywany w starym nagłówku sekcji poza `/?view=swieta`, bez skutku).
- Licznik „Kupiono w ostatnich 24 h X szt.” na żywo (tylko `/?view=swieta`, atrybut sekcji `data-rez-sprzedano`): mały wiersz z migającą kropką w każdej pozycji koszyka (`.rez__poz-sprzedaz` w `.rez__poz-info`), w odbiorze i w wysyłce. **Liczby są przykładowe, wpisane w kodzie motywu, nie z zamówień** (funkcje `sprzedanoSeria`, `sprzedanoSeriaSlodkie` i `sprzedanoTeraz` w `sections/yem-rezerwacja.liquid`). Liczby wylicza się z identyfikatora produktu odbiorowego; kopia `yem-swieta-wysylka-<id>` ma te same. Cena produktu odbiorowego powyżej 100 zł: liczby 5–10, reszta 5–35. Słone: 3 rosnące liczby (najwyższa najwyżej o 3 większa od najniższej), zmiany 9.12 20:00 i 10.12 08:00. Słodkie: 4 losowe liczby, nie rosną, kolejne są różne, żadne dwie nie różnią się o więcej niż 10; zmiany 10.12 12:00, 11.12 12:00 i 12.12 18:00. Godziny czasu Warszawy w `SPRZEDANO_ZMIANY`. Po ostatniej zmianie zostaje ostatnia liczba. Nowa oferta = nowe daty w `SPRZEDANO_ZMIANY`. To nie ma związku z polami `yem.sprzedane*` z `sprzedane.js` (niżej), które dalej nie są pokazywane na żywo.
- Licznik sprzedanych (oferta świąteczna). `sprzedane.js` (w workflow po `kontrola.js`, lokalnie `node sprzedane.js [--proba]`) liczy z zamówień z ostatnich 7 dni bez anulowanych (`currentQuantity`, więc zwroty i usunięte pozycje odpadają) sztuki każdego realnego produktu: kopia `yem-swieta-wysylka-<id odbiorowej>` liczona razem z odbiorową, wszystkie warianty razem. Zapisuje `yem.sprzedane` = S i `yem.sprzedane_pokaz` = min(R, S) w obu kopiach (wzór Wojtka). R: trzy stałe liczby 5–35 z uchwytu produktu odbiorowego (FNV-1a; druga i trzecia najwyżej ±10 od pierwszej), rotacja codziennie o północy czasu Warszawy. **Wyświetlanie jest tylko w nieopublikowanym motywie „YEM – podgląd sprzedane” (#192056230268), nie na żywo.** Tam `sections/yem-rezerwacja.liquid` (tylko szablony świąteczne): przy produkcie `.rez__sprzedane` „Sprzedane w ostatnich 7 dniach: ponad X szt.” od X ≥ 5; pod przyciskiem kasy w obu koszykach `.rez__sprzedane-oferta` „Z oferty świątecznej w ostatnich 7 dniach: ponad X szt.” = suma `sprzedane_pokaz` (para liczona raz), od 5. Bez pól nic się nie pokazuje. **Stan 9 grudnia 2026 r.: aplikacja Shopify nie ma uprawnienia `read_orders`, więc skrypt tylko loguje „brak uprawnienia read_orders” i nic nie zapisuje; napisy w podglądzie się nie pokazują.** Po dodaniu zakresu `read_orders` w ustawieniach aplikacji Shopify i jej ponownej instalacji działa bez zmian w kodzie.
- Koszyki (główny `sections/yem-rezerwacja-glowna.liquid`, świąteczny odbiór i wysyłka `sections/yem-rezerwacja.liquid`) mają ten sam wygląd pozycji: `.rez__pozycje` to siatka dwóch kolumn (też na telefonie), każda pozycja `.rez__poz` to mała karta z ramką, zdjęciem 60 px (telefon 54 px), nazwą w kroju nagłówków 12,5 px (telefon 11,5 px, najwyżej dwie linie) i wierszem `.rez__poz-dol` z liczbą sztuk i kwotą. Na telefonie nazwa jest pod zdjęciem na całą szerokość karty. Kolejny drobny wiersz (np. licznik sprzedaży) dopisuje się w `.rez__poz-info`. Drobne teksty koszyka: „Wolisz inaczej? Zadzwoń … / napisz na Instagramie” (`.rez__inaczej`) 11 px, wyśrodkowany i przygaszony; instrukcja wysyłki 12 px; podpowiedź 13 px. Pozycje rysuje skrypt sekcji (`pozycje.push(...)`), ten sam kod w obu plikach. Wdrożone 9 grudnia 2026 r., sprawdzone na 1440 i 390 px.
- Licznik darmowej wysyłki jest w świątecznym koszyku w trybie „Wysyłka”, pod ikonami InPost, nad „Przejdź do kasy” (`sections/yem-rezerwacja.liquid`, blok `data-rez-darmowa`). Ma lekki wygląd: tekst 13 px, pasek 4 px. Poniżej progu pokazuje „Brakuje X zł do darmowej wysyłki” i pasek postępu, a od progu „Masz darmową wysyłkę”. Liczy z sumy koszyka wysyłkowego i nie podaje ceny wysyłki. W odbiorze osobistym i przy pustym koszyku jest ukryty. Próg 289 zł zmienia ustawienie sekcji „Darmowa wysyłka od (zł)” (`prog_darmowej_wysylki`, 0 ukrywa licznik) w edytorze motywu na szablonie `index.swieta`. Trzymaj go równo z progiem darmowych stawek InPost w Shopify. Sprawdzone 9 grudnia 2026 r. na 1440 i 390 px, bez zamówienia.

## 8. Uwagi i pułapki

- Aktualny sklep to `g3cq0w-rk`. Lokalny profil połączenia ustawia `_nowy-env.js` na podstawie `C:\Users\rudyw\OneDrive\Dokumenty\YEM\.env.shopify-nowy` (folder nad repo). Przebieg próbny: w `Dokumenty\YEM\YEM` uruchom `node terminy.js --proba` (skrypt sam ładuje `_nowy-env.js`).
- **Ryzyko starego sklepu:** gdy `.env.shopify-nowy` nie da się wczytać, `polacz.js` czyta `..\.env.shopify`, czyli dane starego sklepu. Nie kładź `.env.shopify` obok repo. Przed zapisem sprawdź linię „Sklep: g3cq0w-rk.myshopify.com” albo podgląd bez `--tak`.
- Alergeny i skład można podać na wariancie. Przy braku pola na wariancie motyw korzysta z danych produktu. Uzupełnij pola na wariantach danej wersji, gdy jej alergeny lub skład różnią się od danych produktu.
- Domyślnie każda wersja ma osobną pulę. Dla produktów z dzienną wspólną pulą `yem.pula_polowek` liczba jest podana w połówkach. Shopify liczy całe pierniki jako zestawy dwóch połówek z tego samego dnia, więc oba rozmiary korzystają z jednego stanu.
- Łańcuch w chmurze: każdy przebieg czeka do pełnej godziny (+5 min) i uruchamia kolejny; cron (:07, :37) tylko wznawia przerwany łańcuch, a GitHub uruchamia go rzadko. Drugi zapas: zadanie Windows „YEM terminy (zapas)” co godzinę o :25 uruchamia niewidocznie `conhost.exe --headless gh.exe workflow run terminy.yml -R 777Wojtek777/yem-terminy`. Taki przebieg robi `terminy.js` i `kontrola.js`, a widząc aktywny łańcuch, nie zakłada nowego. Sekrety: `SHOPIFY_STORE`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` w ustawieniach repo.
- Zamówienie dla pani zawiera produkt, wariant (np. „03.12 (cz) gotowe od 11:00 / pół”), ilość, cenę i dane terminu zapisane przy pozycjach. Sposób realizacji zamówienia z oferty „Z wysyłką” sprawdzaj w Shopify.
- Pliki pomocnicze: `definicje.js` (opisy pól w adminie). Komendy: sekcja 9 „Obsługa krok po kroku”.

## 9. Obsługa krok po kroku

Komendy `ilosci.js` i `kontrola.js` uruchamiaj w folderze `C:\Users\rudyw\OneDrive\Dokumenty\YEM\YEM`. Wybierz ofertę przez `--oferta glowna`, `--oferta odbior` lub `--oferta wysylka`. Bez nazwy skrypt pokazuje produkty z wybranej oferty. Fragment nazwy w cudzysłowie pomaga odnaleźć produkt. Przy zapisie podaj wybraną ofertę i dokładny `--handle` z podglądu, np. `node ilosci.js --oferta wysylka --handle "<handle>" 23.12 = 36`.

**a) Pula jednego dnia, porcji albo wersji**

Wystawiony termin (zmiana od razu, kupione sztuki zostają):
- `node ilosci.js "cynamonki" 03.12 od 11 = 20 --tak` – porcja od 11:00 ma pulę 20 (zostało = 20 − kupione)
- `node ilosci.js "cynamonki" 03.12 od 11 +5 --tak` – dodaj 5 (albo `-3`)
- `node ilosci.js "sernik waniliowy" 23.12 pół bez glutenu = 21 --tak` – pula wersji
- Dzień musi mieć wariant w Shopify. Samą listę wariantów pokaże `node ilosci.js "<nazwa>"`. Zasady wystawiania dni są w sekcji 4.
- Gdy dzień ma porcje, trzeba podać `od GG`. Gdy produkt ma wersje, trzeba podać wersję. Kupiono więcej niż nowa pula = błąd.
- Przy wspólnej puli podaj liczbę połówek, bez wyboru wersji: `node ilosci.js --handle piernik-staropolski 05.12 = 6 --tak`.
- W rozdzielonej ofercie świątecznej terminy są utrzymywane ręcznie. Zmień pulę przez datę wystawionego wariantu, np. `23.12`, oraz wersję, jeśli produkt ma ich kilka. Podaj ofertę i handle, żeby zapisać stan we właściwej lokalizacji.

Przyszły termin tworzony przez automat:

- `node ilosci.js --oferta glowna "cynamonki" planuj 2026-12-18 od 11 = 20` pokazuje podgląd puli. Do zapisu użyj dokładnego `--handle` i dodaj `--tak`. Użyj daty `RRRR-MM-DD` i dnia oraz porcji zgodnych z harmonogramem.
- Przy wspólnej puli podaj liczbę połówek bez wersji. Przed wystawieniem terminu `= brak` usuwa plan. Automat odczytuje `yem.pule_terminow` przy tworzeniu wariantu. Po wystawieniu użyj komendy z datą `DD.MM`.

**b) Na stałe** (pole produktu; działa od nowych dni, istniejące dni zachowują pule):
- `node ilosci.js "drożdżówka z malinami" na-stale sztuk 30 --tak` – pula dnia; `sztuk brak` = 49 (przy porcjach pole sztuk jest ignorowane)
- `node ilosci.js "cynamonki" na-stale porcje "9=24; 11=12" --tak` – tylko liczby, dni i godziny porcji bez zmian (podaj pełny aktualny harmonogram)
- `node ilosci.js "cynamonki" na-stale porcje "pn 15=12; wt-pt 9=12, 11=12" --godziny --tak` – nowe dni lub godziny porcji
- `node ilosci.js "cynamonki" na-stale godziny "pn 15-18; wt-pt 9-18; sb 10-12" --godziny --tak` – dni i godziny odbioru (`--godziny` obowiązkowe)
- `node ilosci.js "sernik waniliowy" na-stale cena pół bez glutenu 159,00 --tak` – cena wersji we wszystkich jej terminach (bez wersji: cena produktu)
- `na-stale sklad [wersja] "…"` i `na-stale alergeny [wersja] "…"` ustawiają treść na wszystkich terminach wskazanej wersji. Jeśli produkt ma jedną wersję, skrypt aktualizuje również pole produktu. Wartość `brak` usuwa pole.
- W rozdzielonej ofercie świątecznej `na-stale` działa dla ceny, składu i alergenów. Skrypt blokuje w tym trybie pulę, godziny i porcje. Pula przypisana do konkretnego terminu zmienia się zgodnie z sekcją 9a.
- Czyszczenie pola: `sztuk brak` (pole puste oznacza domyślną pulę 49), `godziny ""` (puste = godziny sklepu), `porcje brak` (cała pula od otwarcia).
- `porcje` / `godziny` zmieniają tylko pole produktu. Warianty (terminy, porcje) dokłada i usuwa **automat** przy najbliższym przebiegu (do pełnej godziny); od razu: `gh workflow run terminy.yml -R 777Wojtek777/yem-terminy`. Do tego czasu `kontrola.js` zgłasza niezgodność terminów z polami – to oczekiwane; po przebiegu ma być 0 błędów.
- STOP: gdyby miał zniknąć termin z rezerwacjami, skrypt nic nie zmieni. Zgłoś to, zanim cokolwiek zrobisz. Przed zapisem zestaw godziny porcji z godzinami odbioru: porcje po zamknięciu = dzień niedostępny.

**c) Zmiana i kontrola oferty**

1. Sprawdź odpowiedź pani i wprowadź wyłącznie potwierdzone zmiany. Ustal, czy dotyczą reguły na stałe, przyszłego terminu, już wystawionej daty lub kilku z tych zakresów. Ustal tryb przez `--oferta glowna`, `--oferta odbior` lub `--oferta wysylka` i użyj dokładnego `--handle` produktu.
2. Uruchom podgląd komendy bez `--tak`. Sprawdź produkt, wariant, datę, pulę i już kupione sztuki. Przy `na-stale` sprawdź też, które terminy dojdą lub znikną. Gdy podgląd jest zgodny z dyspozycją, uruchom tę samą komendę z `--tak`.
3. Odczytaj zapisane stany i terminy. Uruchom `node kontrola.js` i potwierdź 0 błędów po przebiegu automatu, jeśli zmiana wymaga jego uruchomienia.
4. Sprawdź na żywo ścieżki objęte zmianą. Zależnie od zmiany przejdź od kalendarza i karty produktu do koszyka oraz kasy. Zakończ próbę przed złożeniem zamówienia.
5. Zaktualizuj odpowiednie miejsca tej instrukcji (ona zastępuje dawny `Serce.md` z archiwum). Gdy zmieniła się logika, zaktualizuj też właściwe skrypty i wersję workflow zgodnie z sekcją 9f.

**d) Nowy produkt:** główna oferta korzysta z osobnego produktu w `wypieki`. Ustaw ceny i pola `yem.*` (godziny, porcje albo sztuki), a automat utworzy terminy. Świąteczny odbiór korzysta z `swieta` lub `swieta-slone`, wysyłka z oddzielnej kopii w `swieta-wysylka-slodkie` lub `swieta-wysylka-slone`. Przygotuj w szkicach warianty, terminy i stany w odpowiedniej lokalizacji oraz pole `yem.wysylka` według §7, sprawdź je i opublikuj. Dla produktów w rozdzielonej ofercie świątecznej (tag `yem-swieta-podzielona-pula` albo kolekcja wysyłkowa) automat zachowuje ręcznie przygotowane warianty. Świąteczny produkt odbiorowy bez tego tagu prowadzi automat: warianty na dni z `daty_odbioru`, pula z `sztuk_na_dzien` albo 49. Kopie wysyłkowe przygotowuje `rozdziel-swieta.js` (poza repo; bez parametru tylko plan, `--szkice`, `--wysylka`, `--odbior` zapisują). `kontrola.js` wymaga, żeby kopia wysyłkowa miała tag i stan tylko w lokalizacji wysyłki.

**e) Nowa wersja:** w adminie dodaj opcję lub wartość z ceną (max 3 opcje: Odbiór + 2). Alergeny i skład wersji wpisz na wariancie (`yem.alergeny`, `yem.sklad`); nowe terminy kopiują je z istniejącego wariantu tej wersji.

W obu trybach świątecznych finansjerka pomarańczowa na 23.12 ma wariant orkiszowy z pulą 49 oraz wariant „bez glutenu” za 12,90 zł z pulą 0. W wariancie bez glutenu zapisano alergeny „laktoza, jaja, orzechy”. Do uruchomienia sprzedaży trzeba uzupełnić skład bezglutenowej wersji. Opis produktu dotyczy wersji orkiszowej.

Próba 4 grudnia 2026 r. Aktywny, fizyczny i nieopublikowany składnik z `yem.wysylka` trafił do kolekcji `yem-wysylka`. Storefront API zwróciło Kuriera i Paczkomaty InPost po 19 zł dla próbnego zestawu oraz odmówiło osobnego dodania składnika. Limit 49 obejmował obie próbne wersje za 12,90 zł. Przed włączeniem zestawów na żywo trzeba zweryfikować odczyt SKU wersji i danych odbioru z `lineItemGroup` w zestawieniu używanym do realizacji. Obecna aplikacja Drop nie ma `read_orders`. [Dane grupy pozycji](https://shopify.dev/docs/api/admin-graphql/latest/objects/lineitemgroup)

**f) Zmiana logiki** (kod `terminy.js` / `kontrola.js` / workflow): w `C:\Users\rudyw\OneDrive\Dokumenty\YEM\YEM` → edycja → `node terminy.js --proba` → `node kontrola.js` → `git add <konkretne pliki>` (NIGDY `git add .`: repo jest publiczne, a obok leżą prywatne notatki i maile) → `git commit` → `git push` → `gh run list -R 777Wojtek777/yem-terminy -L 3`.

**g) Profil połączenia:** `_nowy-env.js` ustawia dane aktualnego sklepu dla lokalnych poleceń. Sam moduł `polacz.js`, uruchomiony bez zmiennych Shopify, czyta `..\.env.shopify` ze starym sklepem (patrz ryzyko w §8). W GitHubie dane sklepu pochodzą z sekretów repo.

**h) Błąd `kontrola.js` albo czerwony przebieg w chmurze:** przeczytaj komunikat (`gh run view <id> --log-failed`), nie zmieniaj na ślepo. `node terminy.js --proba` (w `Dokumenty\YEM\YEM`) pokaże różnice. W logu przebiegu szukaj też linii `BŁĄD` z kroku `terminy.js`: błąd jednego produktu nie czerwieni przebiegu. Popraw pole albo stan przez `ilosci.js`, potem znów `node kontrola.js`.

**Po odpowiedzi pani** przejdź przez sekcję 9c. Pytania są w [notatce do pani](../YEM%20sklep/Opieka%20nad%20stroną/1%20Pytania%20do%20klientki.md) (`Dokumenty\YEM\YEM sklep\Opieka nad stroną Pytania do klientki.md`). Dla cynamonek skopiuj pełny harmonogram porcji i podmień tylko wskazany dzień. Daty i tekst odbioru świątecznego, skład i alergeny to osobne zmiany w Shopify albo motywie.
