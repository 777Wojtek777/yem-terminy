# Maszynka rezerwacji YEM – jak to jest połączone

Sklep `g3cq0w-rk.myshopify.com` (Z pieca YEM). Ten plik: co to jest, z czego się składa, co od czego zależy i co zrobić przy zmianach. Czytaj przed każdą zmianą produktów, wariantów, ilości, godzin albo skryptów.

## 1. Co to jest

Na stronie głównej klient wybiera dzień odbioru, a potem wypieki dostępne na ten dzień. Motyw wylicza, od kiedy można je odebrać. Każdy **dzień lub partia to wariant produktu** (opcja „Odbiór”) z własnym stanem magazynowym, którego pilnuje Shopify. Terminy co godzinę dokłada i usuwa automat w GitHubie.

## 2. Filary (co z czym gada)

| Filar | Gdzie | Co robi | Czyta | Zmienia |
|---|---|---|---|---|
| **1. Shopify – produkty** | admin: produkt → Metapola, Warianty, Stany | źródło prawdy: nazwa, cena wersji, pola `yem.*`, warianty-terminy, stany | – | pani / AI (`ilosci.js`) |
| **2. Automat w GitHubie** | repo `777Wojtek777/yem-terminy` (publiczne), workflow `.github/workflows/terminy.yml` | co godzinę: `terminy.js` (dokłada/usuwa terminy), potem `kontrola.js` (spójność; błąd = czerwony przebieg = mail z GitHuba) | pola produktu, warianty | warianty, stany nowych terminów, `yem.pula` |
| **3. Skrypty lokalne** | `eko mag\YEM\` (repo = sam folder `YEM\`; `git push` = nowa wersja w chmurze) | `ilosci.js` – zmiany ilości, porcji, godzin, cen; `terminy.js --proba`; `kontrola.js` | jak wyżej | stany, pola produktu, ceny |
| **4. Motyw** | `eko mag\motyw-yem-cukiernia\` (`node YEM\theme-sync.js pull <plik>` tylko porównuje plik z wersją na żywo, `push <plik>` wgrywa; ZAWSZE z nazwą pliku, bo `push` bez pliku wgrywa cały motyw na żywo; token w `.env.shopify-nowy`) | lista „Co odkładamy?”, odbiory według dni, karty oferty, koszyk | warianty (SKU, stan, cena, opcje), pola `yem.*` | koszyk (warianty + właściwości) |
| **5. Kasa i zamówienie** | Shopify (standard) | płatność, zdjęcie stanu, maile, zamówienie dla pani | koszyk | stany (sprzedane sztuki) |

Zmiana w Shopify (produkt, pole, cena) **nie wymaga** zmiany w repo – automat czyta produkty przy każdym przebiegu. Repo zmienia się tylko, gdy zmienia się **logika** (kod `terminy.js` / `kontrola.js` / workflow).

## 3. Pola produktu (`yem.*`, admin → produkt → Metapola)

| Pole | Przykład | Znaczenie |
|---|---|---|
| `godziny_odbioru` | `pn 15-18; wt-pt 9-18; sb 10-12` | dni i pełne godziny odbioru; puste = godziny sklepu; dnia brak = produktu tego dnia nie ma |
| `porcje` | `9=12; 11=12; 13=12` albo `pt 9=24; sb 10=24` | ile sztuk **gotowych od** której godziny (porcje się sumują); puste = cała pula od otwarcia |
| `sztuk_na_dzien` | `21` | pula na dzień, gdy nie ma porcji; **puste = bez limitu = 999** |
| `daty_odbioru` | `2026-12-23` (lista dat) | oferta na konkretne dni (święta): wariant na dzień, bez godzin |
| `zamowienia_do` | `2026-12-12` | ostatni dzień zamawiania oferty na dni (do 23:59) |
| `wysylka` | zaznaczone | produkt z `swieta` lub `swieta-slone` trafia do osobnej oferty „Z wysyłką”. Automat ustawia „wymaga wysyłki” na wszystkich wariantach terminów, a `kontrola.js` sprawdza zgodność z polem. Dostępne metody i stawki pokazuje kasa Shopify. |
| `sklad`, `alergeny`, `cena_za_kg` | | tylko wyświetlanie (rezerwacja, karty) |
| `sztuk_na_godzine` | | stare, nieużywane |

W ofercie „Z wysyłką” (3.12) są wszystkie produkty z `swieta-slone` oraz finansjerka pomarańczowa, piernik malinowy i piernik staropolski z `swieta`. Finansjerki klasyczna i różana są w ofercie głównej do odbioru osobistego. Kolekcje nadal służą automatowi do wystawiania wariantów. Zakres widoczny klientowi wynika z kolekcji oraz pola `yem.wysylka`.

Wariant ma pole `yem.pula` = ile sztuk ustawiono na ten termin (kupione = pula − zostało).

## 4. Ilości i godziny – zasada

- **Limit (ile)** i **godziny (od kiedy)** to dwie osobne rzeczy.
- Bez limitu = **999** na termin (śledzone, pani widzi liczbę i może ją zmniejszyć). Nigdy 0 – 0 = wyprzedane.
- Bez porcji: **cała pula dnia dostępna od otwarcia** (od pierwszej godziny odbioru).
- Z porcjami: o godzinie każdej partii jej sztuki dochodzą do dostępnej puli. Pula dnia to suma partii. Motyw przydziela sztuki od najwcześniejszej dostępnej partii. Jeśli do złożenia rezerwacji potrzeba też kolejnej partii, odbiór zaczyna się, gdy ta partia jest gotowa.
- Jeśli wszystkie porcje zaplanowane na dzień wypadają po ostatniej godzinie odbioru, ten dzień jest niedostępny. Automat szuka najbliższego dostępnego dnia, jeśli w całym oknie nie ma terminu.
- Tygodniowy kalendarz na głównej domyślnie zaznacza jutro i wyświetla dostępne wypieki. Jeśli jutro jest niedostępne, zaznacza pojutrze, o ile są wtedy wypieki. Pod datami widać godziny odbioru i licznik do 22:00. Motyw podaje jeden wspólny odbiór od najwcześniejszej godziny, kiedy wszystkie wybrane sztuki są gotowe. Zmiana dnia czyści bieżący wybór. Rezerwacja główna kieruje do kasy. Dla kolejnego dnia wróć do rezerwacji i wybierz nowy termin.
- W ofercie „Z wysyłką” data oznacza termin przygotowania, a sposób dostawy wybiera klient w kasie Shopify. Wypieki do odbioru z głównej lub oferty świątecznej oraz wypieki do wysłania zamawia się oddzielnie. Produkty na różne terminy przygotowania w widoku „Z wysyłką” zamawia się osobno.
- Automat utrzymuje warianty w oknie 3 dni od dziś bez niedziel. Przy jednym lub dwóch dniach odbioru w tygodniu dokłada najbliższy termin na każdy z tych dni. Strona główna pokazuje dwa najbliższe dni kalendarzowe. Motyw blokuje dodanie rezerwacji na jutro o 22:00 czasu Warszawy. Rezerwacje na pojutrze są dostępne, jeśli jest zapas, i przechodzą na tę samą granicę czasu po północy.

## 5. Warianty – SKU i wersje

| SKU | Znaczy |
|---|---|
| `ODB-20261202` | cały dzień 02.12 (pula dnia albo 999) |
| `ODB-20261202-P11` | porcja 02.12 gotowa od 11:00 |
| `ODB-20261223` (produkt z `daty_odbioru`) | dzień oferty świątecznej |
| `…/pol`, `…/caly-bez-glutenu` | to samo dla **wersji** produktu |

**Wersje** = inne opcje niż „Odbiór” (np. `Rozmiar`: cały / pół, `Wersja`: z glutenem / bez glutenu) – ten sam smak, inny rozmiar lub wariant. Różne smaki to **osobne produkty**, nie wersje. Limit Shopify: 3 opcje (Odbiór + 2 wersyjne).
- Każdy termin × każda istniejąca wersja = wariant; **każda wersja ma własną pulę** (tę samą liczbę z pól produktu).
- Cena wersji: nowe terminy biorą cenę z istniejącego wariantu tej wersji. Zmiana ceny = **we wszystkich terminach wersji**: `node YEM\ilosci.js "<nazwa>" na-stale cena <wersja> 129,00 --tak`. Różne ceny jednej wersji wyłapie `kontrola.js`.
- Metapola wersji: nowe terminy kopiują `yem.alergeny` i `yem.sklad` z istniejących wariantów tej samej wersji (np. „pół / bez glutenu”). `kontrola.js` zgłasza różne alergeny w jednej wersji, także brak pola w części terminów.
- Produkt bez „Odbioru” (świeżo dodany: jeden wariant albo same wersje) – automat dokłada „Odbiór” na pierwszym miejscu, każdej wersji daje termin, SKU, pulę i stan (sprawdzone na żywo 2.12 na produkcie testowym z Rozmiar × Wersja).
- Wersja dodana ręcznie w adminie (np. nowy rozmiar, bez SKU, stan 0) – automat nadaje SKU, pulę z pól produktu i stan, wysyłkę wg pola `wysylka`, i dokłada ją we wszystkich terminach.
- Wersja bez żadnego terminu w oknie zostaje jako jeden wariant ze stanem 0 i zachowuje cenę oraz metapola wersji.

## 6. Co się dzieje przy zmianach

| Zmiana | Kto / jak | Co zrobi maszynka |
|---|---|---|
| nowy wypiek | admin: produkt + kolekcja `wypieki` / `swieta` / `swieta-slone`, pola `yem.*` | najbliższy przebieg: opcja „Odbiór”, terminy, pule |
| nowa wersja (rozmiar, gluten) | admin: dodać opcję / wartość z ceną | jak wyżej; inne pola wersji (alergeny, opis) – patrz punkt 8 |
| wysyłka produktu | admin: pole „Wysyłka (też paczką)” zaznaczyć / odznaczyć | najbliższy przebieg: wszystkie terminy „wymaga wysyłki” tak / nie |
| pula na stałe | `ilosci.js "<nazwa>" na-stale sztuk N --tak` (`brak` = 999) | działa od nowych dni; istniejące dni zostają |
| pula jednego dnia / porcji | `ilosci.js "<nazwa>" DD.MM [od GG] [wersja] = N --tak` | od razu; kupione zostają |
| porcje / godziny | `ilosci.js "<nazwa>" na-stale porcje "…" [--godziny] --tak`, `… godziny "…" --godziny --tak` | od nowych dni; STOP, jeśli znikłby termin z rezerwacjami |
| cena | `ilosci.js "<nazwa>" na-stale cena [wersja] 129,00 --tak` | wszystkie terminy wersji |
| koniec zamawiania świąt | pole `zamowienia_do` | po tym dniu terminy znikają (strona też je ukrywa od 00:00) |
| zmiana logiki | edycja `YEM\terminy.js` → `node -r ./_nowy-env.js terminy.js --proba` (w `YEM\`) → `node kontrola.js` → `git commit` + `git push` | chmura bierze nowy kod od następnego przebiegu |

Po każdej zmianie: `node YEM\kontrola.js` (0 błędów).

## 7. Motyw – co czyta

- Strona główna korzysta z `templates/index.json` i `sections/yem-rezerwacja-glowna.liquid`. Dane produktów w JSON (`data-rez-dane`) zawierają SKU, id, stan, wersję, cenę wariantu i pola `yem.*`. `dostepnosc()` sumuje dostępne porcje po odjęciu sztuk w koszyku. `terminyDnia()` sprawdza zapas i godziny dla wybranego dnia, a `rozdziel()` przydziela sztuki od najwcześniejszej partii. Rezerwacja zapisuje prywatne `_Odbiór`, `_Miejsce odbioru` i `_Data odbioru` na pozycjach Shopify.
- `sections/yem-wypieki.liquid` + `snippets/yem-karta-wypieku.liquid` – karty oferty zwykłej i świątecznej. Na głównej karty pokazują ofertę. W ofercie świątecznej „Dodaj do rezerwacji” wysyła zdarzenie `yem:dodaj-wypiek`.
- Główna i świąteczna rezerwacja do odbioru dodają pozycje do zwykłego koszyka Shopify i otwierają kasę. Jeśli zwykły koszyk zawiera starszą pozycję wymagającą wysyłki, sklep otwiera najpierw koszyk.
- `sections/yem-koszyk.liquid` pokazuje wariant, termin i możliwości realizacji. Termin czyta z `_Odbiór`, a w starszych koszykach z `Odbiór`; w razie braku właściwości pokazuje nazwę wariantu. W mieszanym koszyku przypomina o oddzielnym zamówieniu na wysyłkę.
- `templates/index.swieta.json` (`/?view=swieta`) i `templates/index.wysylka.json` (`/?view=wysylka`) korzystają z `sections/yem-rezerwacja.liquid`. Pierwszy widok pokazuje produkty świąteczne tylko do odbioru. Drugi pokazuje oznaczone produkty z `swieta` i `swieta-slone` i uruchamia osobną kasę przez Storefront API `cartCreate`, przekazując warianty, ilości i termin na pozycjach.
- Na Shopify Basic odbiór i wysyłka części pozycji wymagają dwóch zamówień. Odbiór osobisty i stawki wysyłki zależą od ustawień Shopify. Dostępność Kuriera InPost i Paczkomatu potwierdzaj w kasie dla wybranego adresu i zamówienia.

## 8. Uwagi i pułapki

- Aktualny sklep to `g3cq0w-rk`. Lokalny profil połączenia ustawia `_nowy-env.js` na podstawie `.env.shopify-nowy`. Przebieg próbny w folderze `YEM` można jawnie uruchomić przez `node -r ./_nowy-env.js terminy.js --proba`.
- Alergeny i skład można podać na wariancie. Przy braku pola na wariancie motyw korzysta z danych produktu. Uzupełnij pola na wariantach danej wersji, gdy jej alergeny lub skład różnią się od danych produktu.
- Domyślnie każda wersja ma osobną pulę. Dla produktów z dzienną wspólną pulą `yem.pula_polowek` liczba jest podana w połówkach. Shopify liczy całe pierniki jako zestawy dwóch połówek z tego samego dnia, więc oba rozmiary korzystają z jednego stanu.
- Łańcuch w chmurze: każdy przebieg czeka do pełnej godziny (+5 min) i uruchamia kolejny; cron (:07, :37) tylko wznawia przerwany łańcuch. Sekrety: `SHOPIFY_STORE`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` w ustawieniach repo.
- Zamówienie dla pani zawiera produkt, wariant (np. „03.12 (cz) gotowe od 11:00 / pół”), ilość, cenę i dane terminu zapisane przy pozycjach. Sposób realizacji zamówienia z oferty „Z wysyłką” sprawdzaj w Shopify.
- Pliki pomocnicze: `definicje.js` (opisy pól w adminie). Komendy: sekcja 9 „Obsługa krok po kroku”.

## 9. Obsługa krok po kroku

Komendy `ilosci.js` i `kontrola.js` uruchamiaj w folderze `eko mag`. Nazwa wypieku to fragment nazwy w cudzysłowie (`"cynamonki"`); „świąteczny” w nazwie = wersja z oferty świątecznej. Bez nazwy skrypt wypisuje wszystkie wypieki, z samą nazwą – jeden wypiek (pula, kupione, zostało).

**a) Pula jednego dnia, porcji albo wersji** (zmienia od razu, kupione zostają):
- `node YEM\ilosci.js "cynamonki" 03.12 od 11 = 20 --tak` – porcja od 11:00 ma pulę 20 (zostało = 20 − kupione)
- `node YEM\ilosci.js "cynamonki" 03.12 od 11 +5 --tak` – dodaj 5 (albo `-3`)
- `node YEM\ilosci.js "sernik waniliowy" 23.12 pół bez glutenu = 21 --tak` – pula wersji
- Dzień musi mieć wariant w Shopify. Samą listę wariantów pokaże `node YEM\ilosci.js "<nazwa>"`. Zasady wystawiania dni są w sekcji 4.
- Gdy dzień ma porcje, trzeba podać `od GG`. Gdy produkt ma wersje, trzeba podać wersję. Kupiono więcej niż nowa pula = błąd.
- Przy wspólnej puli podaj liczbę połówek, bez wyboru wersji: `node YEM\ilosci.js --handle piernik-staropolski 05.12 = 6 --tak`.

**b) Na stałe** (pole produktu; działa od nowych dni, istniejące dni zachowują pule):
- `node YEM\ilosci.js "drożdżówka z malinami" na-stale sztuk 30 --tak` – pula dnia; `sztuk brak` = 999 (przy porcjach pole sztuk jest ignorowane)
- `node YEM\ilosci.js "cynamonki" na-stale porcje "9=24; 11=12" --tak` – tylko liczby, dni i godziny porcji bez zmian (podaj pełny aktualny harmonogram)
- `node YEM\ilosci.js "cynamonki" na-stale porcje "pn 15=12; wt-pt 9=12, 11=12" --godziny --tak` – nowe dni lub godziny porcji
- `node YEM\ilosci.js "cynamonki" na-stale godziny "pn 15-18; wt-pt 9-18; sb 10-12" --godziny --tak` – dni i godziny odbioru (`--godziny` obowiązkowe)
- `node YEM\ilosci.js "sernik waniliowy" na-stale cena pół bez glutenu 159,00 --tak` – cena wersji we wszystkich jej terminach (bez wersji: cena produktu)
- Czyszczenie pola: `sztuk brak` (pole puste = bez limitu, terminy dostają 999), `godziny ""` (puste = godziny sklepu), `porcje brak` (cała pula od otwarcia).
- `porcje` / `godziny` zmieniają tylko pole produktu. Warianty (terminy, porcje) dokłada i usuwa **automat** przy najbliższym przebiegu (do pełnej godziny); od razu: `gh workflow run terminy.yml -R 777Wojtek777/yem-terminy`. Do tego czasu `kontrola.js` zgłasza niezgodność terminów z polami – to oczekiwane; po przebiegu ma być 0 błędów.
- STOP: gdyby miał zniknąć termin z rezerwacjami, skrypt nic nie zmieni. Zgłoś to, zanim cokolwiek zrobisz. Przed zapisem zestaw godziny porcji z godzinami odbioru: porcje po zamknięciu = dzień niedostępny.

**c) Podgląd:** bez `--tak` każda komenda tylko pokazuje, co zrobi (przy `na-stale` także terminy, które dojdą lub znikną). Najpierw podgląd, zgodny z odpowiedzią pani → ta sama komenda z `--tak` → `node YEM\kontrola.js` (0 błędów).

**d) Nowy produkt (checklista):** status Aktywny; kolekcja `wypieki` / `swieta` / `swieta-slone`; pola `yem.*` (godziny, porcje albo sztuk, ewentualnie `daty_odbioru` i `zamowienia_do`); cena. Resztę zrobi automat przy najbliższym przebiegu. Wymuszenie przebiegu: `gh workflow run terminy.yml -R 777Wojtek777/yem-terminy`.

**e) Nowa wersja:** w adminie dodaj opcję lub wartość z ceną (max 3 opcje: Odbiór + 2). Alergeny i skład wersji wpisz na wariancie (`yem.alergeny`, `yem.sklad`); nowe terminy kopiują je z istniejącego wariantu tej wersji.

**f) Zmiana logiki** (kod `terminy.js` / `kontrola.js` / workflow): w `YEM\` → edycja → `node -r ./_nowy-env.js terminy.js --proba` → `node kontrola.js` → `git add <konkretne pliki>` (NIGDY `git add .`: repo jest publiczne, a obok leżą prywatne notatki i maile) → `git commit` → `git push` → `gh run list -R 777Wojtek777/yem-terminy -L 3`.

**g) Profil połączenia:** `_nowy-env.js` ustawia dane aktualnego sklepu dla lokalnych poleceń. Sam moduł `polacz.js`, uruchomiony bez zmiennych Shopify, czyta starszy plik `.env.shopify`.

**h) Błąd `kontrola.js` albo czerwony przebieg w chmurze:** przeczytaj komunikat (`gh run view <id> --log-failed`), nie zmieniaj na ślepo. `node -r ./_nowy-env.js terminy.js --proba` (w `YEM\`) pokaże różnice. Popraw pole albo stan przez `ilosci.js`, potem znów `node YEM\kontrola.js`.

**Po odpowiedzi pani** (dla AI): wykonaj tylko to, co pani potwierdziła, według [[pytania-do-klientki-yem]]. Dla cynamonek skopiuj pełny harmonogram porcji i podmień tylko wskazany dzień. Daty i tekst odbioru świątecznego, skład i alergeny to osobne zmiany (Shopify albo motyw).
