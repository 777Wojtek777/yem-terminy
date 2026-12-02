# Maszynka rezerwacji YEM – jak to jest połączone

Sklep `g3cq0w-rk.myshopify.com` (Z pieca YEM). Ten plik: co to jest, z czego się składa, co od czego zależy i co zrobić przy zmianach. Czytaj przed każdą zmianą produktów, wariantów, ilości, godzin albo skryptów.

## 1. Co to jest

Klient wybiera wypieki, dzień i godzinę odbioru, płaci online i odbiera w cukierni. Każdy **termin odbioru to wariant produktu** (opcja „Odbiór”) z własnym stanem magazynowym, więc Shopify sam pilnuje, żeby nie sprzedać więcej, niż jest. Terminy co godzinę dokłada i usuwa automat w GitHubie.

## 2. Filary (co z czym gada)

| Filar | Gdzie | Co robi | Czyta | Zmienia |
|---|---|---|---|---|
| **1. Shopify – produkty** | admin: produkt → Metapola, Warianty, Stany | źródło prawdy: nazwa, cena wersji, pola `yem.*`, warianty-terminy, stany | – | pani / AI (`ilosci.js`) |
| **2. Automat w GitHubie** | repo `777Wojtek777/yem-terminy` (publiczne), workflow `.github/workflows/terminy.yml` | co godzinę: `terminy.js` (dokłada/usuwa terminy), potem `kontrola.js` (spójność; błąd = czerwony przebieg = mail z GitHuba) | pola produktu, warianty | warianty, stany nowych terminów, `yem.pula` |
| **3. Skrypty lokalne** | `eko mag\YEM\` (to samo repo – `git push` = nowa wersja w chmurze) | `ilosci.js` – zmiany ilości, porcji, godzin, cen; `terminy.js --proba`; `kontrola.js` | jak wyżej | stany, pola produktu, ceny |
| **4. Motyw** | `eko mag\motyw-yem-cukiernia\` (wgrywanie: `node YEM\theme-sync.js push <plik>`) | lista „Co odkładamy?”, kalendarz, godziny, karty oferty, koszyk | warianty (SKU, stan, cena, opcje), pola `yem.*` | koszyk (warianty + właściwości) |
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
| `sklad`, `alergeny`, `cena_za_kg` | | tylko wyświetlanie (rezerwacja, karty) |
| `sztuk_na_godzine` | | stare, nieużywane |

Wariant ma pole `yem.pula` = ile sztuk ustawiono na ten termin (kupione = pula − zostało).

## 4. Ilości i godziny – zasada

- **Limit (ile)** i **godziny (od kiedy)** to dwie osobne rzeczy.
- Bez limitu = **999** na termin (śledzone, pani widzi liczbę i może ją zmniejszyć). Nigdy 0 – 0 = wyprzedane.
- Bez porcji: **cała pula dnia dostępna od otwarcia** (od pierwszej godziny odbioru).
- Z porcjami: od każdej godziny dochodzi kolejna porcja; klient odbierający o 13:00 bierze ze wszystkich porcji gotowych do 13:00, o 9:00 – tylko z porcji od 9. Pula dnia = suma porcji. Przy płatności sztuki schodzą najpierw z najpóźniejszej porcji, która pasuje (wczesne zostają dla wczesnych odbiorów).
- Jeśli wszystkie porcje zaplanowane na dzień wypadają po ostatniej godzinie odbioru, ten dzień jest niedostępny. Automat szuka najbliższego dostępnego dnia, jeśli w całym oknie nie ma terminu.
- Kilka wypieków w jednej rezerwacji: kalendarz pokazuje tylko dni i godziny **wspólne** dla wszystkich i tylko tam, gdzie każdego wystarcza („najsłabsze ogniwo”). Oferta na konkretne dni (święta) pasuje do każdej godziny tego dnia.
- Okno: 3 dni od dziś bez niedziel; dziś tylko godziny, które jeszcze nie minęły; bez godziny granicznej. Wypiek bez żadnego dnia w oknie (np. finansjerki tylko pt/sb) dostaje swój najbliższy dzień.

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
- Wersja dodana ręcznie w adminie (np. nowy rozmiar, bez SKU, stan 0) – automat nadaje SKU, pulę z pól produktu i stan, bez wysyłki, i dokłada ją we wszystkich terminach.
- Wersja bez żadnego terminu w oknie zostaje jako jeden wariant ze stanem 0 i zachowuje cenę oraz metapola wersji.

## 6. Co się dzieje przy zmianach

| Zmiana | Kto / jak | Co zrobi maszynka |
|---|---|---|
| nowy wypiek | admin: produkt + kolekcja `wypieki` / `swieta` / `swieta-slone`, pola `yem.*` | najbliższy przebieg: opcja „Odbiór”, terminy, pule |
| nowa wersja (rozmiar, gluten) | admin: dodać opcję / wartość z ceną | jak wyżej; inne pola wersji (alergeny, opis) – patrz punkt 8 |
| pula na stałe | `ilosci.js "<nazwa>" na-stale sztuk N --tak` (`brak` = 999) | działa od nowych dni; istniejące dni zostają |
| pula jednego dnia / porcji | `ilosci.js "<nazwa>" DD.MM [od GG] [wersja] = N --tak` | od razu; kupione zostają |
| porcje / godziny | `ilosci.js "<nazwa>" na-stale porcje "…" [--godziny] --tak`, `… godziny "…" --godziny --tak` | od nowych dni; STOP, jeśli znikłby termin z rezerwacjami |
| cena | `ilosci.js "<nazwa>" na-stale cena [wersja] 129,00 --tak` | wszystkie terminy wersji |
| koniec zamawiania świąt | pole `zamowienia_do` | po tym dniu terminy znikają (strona też je ukrywa od 00:00) |
| zmiana logiki | edycja `YEM\terminy.js` → `node -r ./_nowy-env.js terminy.js --proba` (w `YEM\`) → `node kontrola.js` → `git commit` + `git push` | chmura bierze nowy kod od następnego przebiegu |

Po każdej zmianie: `node YEM\kontrola.js` (0 błędów).

## 7. Motyw – co czyta

- `sections/yem-rezerwacja.liquid` – dane produktów w JSON (`data-rez-dane`): SKU, id, stan, wersja, cena każdego wariantu, pola `yem.*`. JS: parsowanie SKU (`/^ODB-(\d{8})(?:-(P?)(\d{2}))?(?:\/…)?$/`), `dostepnosc()` (porcje sumowane do godziny), `terminyDnia()` (najsłabsze ogniwo), `rozdziel()` (najpierw najpóźniejsza porcja), dodanie do koszyka z właściwościami `Odbiór`, `Miejsce odbioru`, ukryte `_Data odbioru`.
- `sections/yem-wypieki.liquid` + `snippets/yem-karta-wypieku.liquid` – karty oferty (zwykła i świąteczna); „Dodaj do rezerwacji” wysyła zdarzenie `yem:dodaj-wypiek`.
- `sections/yem-koszyk.liquid` – koszyk: wariant, opcje wersji, właściwość „Odbiór”.
- Strona świąteczna: `templates/index.swieta.json` (`/?view=swieta`), ustawienie „Odbiór bez godziny” w sekcji rezerwacji.

## 8. Uwagi i pułapki

- `node YEM\terminy.js` bez `-r ./_nowy-env.js` łączy się ze **starym** sklepem (`.env.shopify`). `ilosci.js` i `kontrola.js` same biorą nowy.
- Alergeny i skład można podać na wariancie. Przy braku pola na wariancie motyw korzysta z danych produktu. Uzupełnij pola na wariantach danej wersji, gdy jej alergeny lub skład różnią się od danych produktu.
- Pula jest na wersję, nie wspólna dla wersji (np. 21 cały i 21 pół). Wspólna pula dla wersji wymagałaby zmiany logiki.
- Łańcuch w chmurze: każdy przebieg czeka do pełnej godziny (+5 min) i uruchamia kolejny; cron (:07, :37) tylko wznawia przerwany łańcuch. Sekrety: `SHOPIFY_STORE`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` w ustawieniach repo.
- Zamówienie dla pani: pozycja = produkt, wariant („03.12 (cz) gotowe od 11:00 / pół”), ilość, cena, właściwości „Odbiór” i „Miejsce odbioru”.
- Pliki pomocnicze: `skrypty-yem.md` (komendy na odpowiedzi pani), `definicje.js` (opisy pól w adminie).
