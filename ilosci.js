/*
  Ilości wypieków – zmiana na prośbę pani (dla AI / Wojtka). Sklep: .env.shopify-nowy. Zaczątek apki „Ilości YEM”.

  Jak to działa w sklepie (terminy liczy terminy.js, ten skrypt tylko czyta i zmienia ilości):
  - Każdy termin odbioru to osobny wariant produktu ze swoim stanem magazynowym:
      ODB-20261202          – cały dzień (pula dnia z pola „sztuk_na_dzien”; pole puste = domyślnie 49),
      ODB-20261202-P11      – porcja gotowa od 11:00 (z pola „porcje”, np. „9=12; 11=12; 13=12”),
      …/caly, …/pol         – terminy poszczególnych wersji (cały / pół).
  - Pole „pula_polowek” włącza wspólną pulę na dzień: /pol ma stan w połówkach, a Shopify liczy dostępność /caly z dwóch połówek.
  - Klient odbierający o 13:00 może brać z porcji od 9, 11 i 13 (sumują się), wcześniejsza godzina widzi tylko wcześniejsze porcje.
    Na dziś klient kupuje do ostatniej godziny odbioru (godzina, która minęła, znika z kalendarza).
  - Przy każdym terminie: pula = ile ustawiono (pole wariantu yem.pula), kupione = pula − zostało,
    zostało = ile jeszcze można kupić (stan „available”), nieodebrane = kupione, jeszcze niewydane (stan „committed”).
    Zamówienie zdejmuje „zostało” samo (Shopify). Domyślna pula bez ustawienia wynosi 49.
  - terminy.js (co godzinę) dokłada nowe dni z pól produktu i NIE zmienia pul dni, które już są.
    Dlatego: zmiana na jeden dzień = pula tego terminu; zmiana na stałe = pole produktu (działa na kolejne dni).
  - Pani zmienia tylko liczby. Godziny porcji są takie, jakie podała; nowe godziny (gdy pani je poda) wpisuje AI z --godziny.

  Użycie (bez --tak tylko pokazuje, co zrobi):
    node ilosci.js                                    lista wszystkich wypieków i terminów (pula, kupione, zostało)
    node ilosci.js cynamon                            jeden wypiek (fragment nazwy; „świąteczny” = wersja z oferty świątecznej, np. pierniki)
    node ilosci.js --oferta wysylka "piernik malinowy"  wybierz kopię z oferty wysyłkowej (glowna, odbior, wysylka)
    node ilosci.js --oferta glowna cynamonki planuj 2026-12-18 od 11 = 20  zaplanuj pulę przed wystawieniem dnia
    node ilosci.js cynamon 02.12 od 11 = 20 --tak     porcja od 11:00 dnia 02.12: pula = 20 (zostało = 20 − kupione)
    node ilosci.js cynamon 02.12 od 11 +5 --tak       pula +5 (albo -3)
    node ilosci.js --handle piernik-staropolski              dokładny uchwyt produktu, także gdy tytuły się powtarzają
    node ilosci.js --handle piernik-staropolski 03.12 = 6 --tak  wspólna pula na ten dzień: 6 połówek
    node ilosci.js --handle piernik-staropolski na-stale sztuk 6 --tak  wspólna pula na kolejne dni: 6 połówek dziennie
    node ilosci.js sernik waniliowy 23.12 pół bez glutenu = 3 --tak   wersja z kilku opcji (Rozmiar + Wersja)
    node ilosci.js miodownik na-stale cena pół 159,00 --tak    cena wersji we wszystkich jej terminach (bez wersji: cena produktu)
    node ilosci.js sernik waniliowy na-stale alergeny pół bez glutenu "jaja, mleko" --tak   alergeny wersji we wszystkich jej terminach (bez wersji: też pole produktu; "brak" = usuń)
    node ilosci.js sernik waniliowy na-stale sklad pół bez glutenu "twaróg, jaja…" --tak    skład wersji (tak samo)
    node ilosci.js cynamon na-stale porcje "9=24; 11=12" --tak  liczby porcji na kolejne dni (godziny bez zmian)
    node ilosci.js cynamon na-stale porcje "pn 15=12; wt-pt 9=12, 11=12" --godziny --tak   nowe godziny (gdy pani je poda)
    node ilosci.js drożdżówka z malinami na-stale sztuk 30 --tak  pole „sztuk_na_dzien” (albo: sztuk brak = domyślnie 49)
    node ilosci.js cynamonki na-stale godziny "pn 15-18; wt-pt 9-18; sb 10-12" --godziny --tak   pole „godziny_odbioru” (gdy pani poda)
*/
try { require('./_nowy-env.js'); } catch (e) { /* w GitHub Actions dane sklepu są w zmiennych środowiska */ }
const { porcjeZTekstu, godzinyZTekstu, terminyProduktu, oknoRezerwacji, zaplanowanePule, DOMYSLNE_GODZINY, KOLEKCJE, KOLEKCJE_WYSYLKI, REZERWACJE_RECZNE, LOKALIZACJA_ODBIORU, LOKALIZACJA_WYSYLKI, slug, SKU_TERMINU } = require('./terminy.js');

const OFERTY = { glowna: ['wypieki'], odbior: ['swieta', 'swieta-slone'], wysylka: KOLEKCJE_WYSYLKI };
const ofertaProduktu = p => Object.keys(OFERTY).filter(oferta => p.kol.some(k => OFERTY[oferta].includes(k)));
const etykietaProduktu = p => `${p.title} [${ofertaProduktu(p).join(', ')}] · ${p.handle}`;

const bezPl = t => String(t).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '');

const Q = `query($k:String!, $po:String){ collectionByHandle(handle:$k){ products(first:50, after:$po){ pageInfo{hasNextPage endCursor} nodes{
  id title handle status tags
  options{ name }
  godziny: metafield(namespace:"yem", key:"godziny_odbioru"){ value }
  porcje: metafield(namespace:"yem", key:"porcje"){ value }
  daty: metafield(namespace:"yem", key:"daty_odbioru"){ value }
  sztukDzien: metafield(namespace:"yem", key:"sztuk_na_dzien"){ value }
  puleTerminow: metafield(namespace:"yem", key:"pule_terminow"){ value compareDigest }
  pulaPolowek: metafield(namespace:"yem", key:"pula_polowek"){ value }
  zamowieniaDo: metafield(namespace:"yem", key:"zamowienia_do"){ value }
  sklad: metafield(namespace:"yem", key:"sklad"){ value } alergeny: metafield(namespace:"yem", key:"alergeny"){ value }
  variants(first:250){ nodes{ id title sku price requiresComponents selectedOptions{ name value } pula: metafield(namespace:"yem", key:"pula"){ value }
    sklad: metafield(namespace:"yem", key:"sklad"){ value } alergeny: metafield(namespace:"yem", key:"alergeny"){ value }
    inventoryItem{ id tracked inventoryLevels(first:1){ pageInfo{hasNextPage} nodes{ location{ id } quantities(names:["available","committed"]){ name quantity } } } } } }
} } } }`;

async function produkty(gql) {
  const wynik = new Map();
  for (const k of [...KOLEKCJE, ...KOLEKCJE_WYSYLKI]) for (let po = null; ;) {
    const c = (await gql(Q, { k, po })).collectionByHandle;
    if (!c) break;
    for (const p of c.products.nodes) if (p.status === 'ACTIVE') { const x = wynik.get(p.id) || { ...p, kol: [] }; x.kol.push(k); wynik.set(p.id, x); }
    if (!c.products.pageInfo.hasNextPage) break;
    po = c.products.pageInfo.endCursor;
  }
  return [...wynik.values()];
}

function stan(v) {
  if (!v.inventoryItem || !v.inventoryItem.tracked) return null;
  const lv = v.inventoryItem.inventoryLevels.nodes[0];
  const q = n => (lv ? (lv.quantities.find(x => x.name === n) || {}).quantity : 0) || 0;
  const dostepne = q('available'), zarezerwowane = q('committed');
  const pm = v.pula && v.pula.value != null ? parseInt(v.pula.value, 10) : NaN;
  const pula = Number.isFinite(pm) ? pm : dostepne + zarezerwowane; // brak pola: terminy.js uzupełni przy najbliższym przebiegu
  return { dostepne, zarezerwowane, pula, kupione: Math.max(0, pula - dostepne), lok: lv && lv.location.id };
}
const opisStanu = (v, wspolnaPula = false) => {
  const s = stan(v);
  if (wspolnaPula) {
    if (!s?.lok) return 'brak śledzonego stanu połówek';
    const nieodebrane = s.zarezerwowane ? ` · nieodebrane ${s.zarezerwowane}` : '';
    return `pula ${s.pula} połówek · kupione ${s.kupione}${nieodebrane} · zostało ${s.dostepne} połówek (lub ${Math.floor(s.dostepne / 2)} całych)`;
  }
  if (!s) return 'stan nieśledzony – terminy.js ustawi pulę terminu';
  return `pula ${s.pula} · kupione ${s.kupione} · zostało ${s.dostepne}` + (s.zarezerwowane ? ` (nieodebrane ${s.zarezerwowane})` : '');
};
// Jak produkt jest sprzedawany (z pól produktu): pula dnia albo porcje od godziny; domyślnie 49 i wszystko od otwarcia.
const pola = p => {
  let pula = p.sztukDzien?.value ? p.sztukDzien.value + ' szt./dzień' : 'domyślnie 49';
  if (p.pulaPolowek) pula = p.pulaPolowek.value + ' połówek/dzień (wspólna pula)';
  if (p.daty && p.daty.value) return `konkretne dni: ${p.daty.value} | pula: ${pula} | zamówienia do: ${(p.zamowieniaDo && p.zamowieniaDo.value) || '–'}`;
  const godz = (p.godziny && p.godziny.value) ? p.godziny.value : `godziny sklepu (${DOMYSLNE_GODZINY})`;
  const ilosc = (p.porcje && p.porcje.value) ? `porcje od godziny: ${p.porcje.value} (pula dnia = suma porcji)` : `cała pula od otwarcia: ${pula}`;
  return `odbiór: ${godz} | ${ilosc}`;
};
const terminowe = p => p.variants.nodes.filter(v => SKU_TERMINU.test(v.sku || ''));

function pokaz(p) {
  console.log(`\n# ${etykietaProduktu(p)}\n  ${pola(p)}`);
  const dzis = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date()).replaceAll('-', '');
  const plan = Object.entries(zaplanowanePule(p)).filter(([sku]) => sku.slice(4, 12) >= dzis && !terminowe(p).some(v => v.sku.split('/')[0] === sku.split('/')[0]));
  if (plan.length) console.log('  przyszłe pule: ' + plan.map(([sku, n]) => `${sku} = ${n}`).join(', '));
  const wspolnaPula = Boolean(p.pulaPolowek);
  const w = terminowe(p).filter(v => !wspolnaPula || v.sku.endsWith('/pol'));
  if (!w.length) console.log('  brak terminów w kalendarzu (np. ten dzień tygodnia nie jest w oknie 3 dni)');
  for (const v of w) console.log(`  ${v.title.padEnd(26)} ${opisStanu(v, wspolnaPula)}`);
  if (wspolnaPula) return;
  // Dzień z porcjami: suma dnia (osobno dla każdej wersji)
  const dni = new Map();
  for (const v of w) { const m = v.sku.match(/^ODB-(\d{8})-P\d\d(\/.*)?$/); const s = stan(v); if (!m || !s) continue;
    const k = m[1] + (m[2] || ''); const x = dni.get(k) || { pula: 0, kupione: 0, dostepne: 0 }; x.pula += s.pula; x.kupione += s.kupione; x.dostepne += s.dostepne; dni.set(k, x); }
  for (const [k, x] of dni) console.log(`  ${(k.slice(6, 8) + '.' + k.slice(4, 6) + ' razem' + (k.slice(8) ? ' ' + k.slice(9) : '')).padEnd(26)} pula ${x.pula} · kupione ${x.kupione} · zostało ${x.dostepne}`);
}

function znajdzProdukt(lista, fraza, poUchwycie, oferta) {
  if (poUchwycie) {
    const produkt = lista.find(p => p.handle === fraza);
    if (!produkt) throw new Error(`Nie ma aktywnego wypieku z uchwytem „${fraza}”.`);
    return produkt;
  }
  // „świąteczny” w nazwie = wersja z oferty świątecznej (te same nazwy są w głównej ofercie)
  const swieta = /(^|\s)swi(at|et)\S*/.test(bezPl(fraza));
  if (!oferta) {
    lista = lista.filter(p => !ofertaProduktu(p).includes('wysylka'));
    if (swieta) lista = lista.filter(p => ofertaProduktu(p).includes('odbior'));
  }
  const f = bezPl(fraza).replace(/(^|\s)swi(at|et)\S*/g, ' ').replace(/\s+/g, ' ').trim();
  const slowa = f.split(/\s+/).filter(Boolean);
  const pasuja = lista.filter(p => slowa.every(s => bezPl(p.title).includes(s)));
  const dokladny = pasuja.filter(p => bezPl(p.title) === f);
  if (dokladny.length === 1) return dokladny[0];
  if (pasuja.length === 1) return pasuja[0];
  const odPoczatku = pasuja.filter(p => bezPl(p.title).startsWith(f));
  if (odPoczatku.length === 1) return odPoczatku[0];
  throw new Error(pasuja.length ? `„${fraza}” pasuje do kilku wypieków – użyj --oferta albo --handle:\n  ` + pasuja.map(etykietaProduktu).join('\n  ')
    : `Nie ma aktywnego wypieku „${fraza}”.`);
}

async function main() {
  const { gql } = await require('./polacz.js').polacz();
  let a = process.argv.slice(2);
  const tak = a.includes('--tak'), godziny = a.includes('--godziny');
  const poUchwycie = a.includes('--handle');
  const iOferty = a.indexOf('--oferta');
  const oferta = iOferty >= 0 ? a[iOferty + 1] : null;
  if (iOferty >= 0) {
    if (!Object.hasOwn(OFERTY, oferta)) throw new Error('Po --oferta wpisz glowna, odbior albo wysylka.');
    a.splice(iOferty, 2);
  }
  a = a.filter(x => !['--tak', '--godziny', '--handle'].includes(x));
  const lista = (await produkty(gql)).filter(p => !oferta || ofertaProduktu(p).includes(oferta));

  if (!a.length && !poUchwycie) { lista.forEach(pokaz); return; }

  // Podział: [nazwa…] [dzień DD.MM | na-stale] […]
  const iDzien = a.findIndex(x => /^\d{1,2}\.\d{1,2}$/.test(x));
  const iStale = a.indexOf('na-stale');
  const iPlan = a.indexOf('planuj');
  const koniecNazwy = [iDzien, iStale, iPlan].filter(i => i >= 0).sort((x, y) => x - y)[0];
  const p = znajdzProdukt(lista, a.slice(0, koniecNazwy).join(' '), poUchwycie, oferta);
  if (koniecNazwy === undefined) { pokaz(p); return; }

  if (iStale >= 0 && iStale === koniecNazwy) return naStale(gql, p, a.slice(iStale + 1), tak, godziny);
  if (iPlan >= 0 && iPlan === koniecNazwy) return planujPule(gql, p, a.slice(iPlan + 1), tak);
  return jedenDzien(gql, p, a.slice(iDzien), tak);
}

async function jedenDzien(gql, p, a, tak) {
  // a: ["02.12", ("od","11")?, ("cały"|"pół")?, ("=" N | "+N" | "-N")]
  const [dd, mm] = a[0].split('.').map(Number);
  let i = 1, od = null, zmiana = null; const slowaWersji = [];
  for (; i < a.length; i++) {
    const x = a[i];
    if (x === 'od') od = +a[++i];
    else if (x === '=') zmiana = { typ: '=', n: +a[++i] };
    else if (/^=\d+$/.test(x)) zmiana = { typ: '=', n: +x.slice(1) };
    else if (/^[+-]\d+$/.test(x)) zmiana = { typ: '±', n: +x };
    else slowaWersji.push(x);
  }
  const wersja = slowaWersji.length ? slug(slowaWersji.join(' ')) : null;
  const wspolnaPula = Boolean(p.pulaPolowek);
  if (wspolnaPula && wersja !== null && wersja !== 'pol') {
    throw new Error('Wspólną pulę podaj w połówkach, pomijając wersję albo wpisując „pół”.');
  }
  const dzien = `${String(mm).padStart(2, '0')}${String(dd).padStart(2, '0')}`;
  let w = terminowe(p).filter(v => v.sku.slice(8, 12) === dzien);
  if (!w.length) throw new Error(`${p.title}: dnia ${a[0]} nie ma w kalendarzu. Terminy: ${terminowe(p).map(v => v.title).join(', ') || 'brak'}`);

  const porcjeDnia = [...new Set(w.map(v => (v.sku.match(/-P(\d\d)/) || [])[1]).filter(Boolean))];
  if (porcjeDnia.length) {
    if (od === null) throw new Error(`${p.title} ${a[0]} ma porcje – podaj „od GG”: ${porcjeDnia.map(h => 'od ' + +h).join(', ')}`);
    w = w.filter(v => v.sku.includes(`-P${String(od).padStart(2, '0')}`));
    if (!w.length) throw new Error(`Nie ma porcji od ${od}:00 dnia ${a[0]}. Są: ${porcjeDnia.map(h => 'od ' + +h).join(', ')}`);
  } else if (od !== null) throw new Error(`${p.title} nie ma porcji godzinowych – pomiń „od ${od}”.`);

  const wersje = [...new Set(w.map(v => (v.sku.split('/')[1] || '')))].filter(Boolean);
  let caly;
  if (wspolnaPula) {
    w = w.filter(v => v.sku.endsWith('/pol'));
    if (w.length !== 1) throw new Error(`Brak jednoznacznego terminu połówek na ${a[0]}.`);
    caly = terminowe(p).find(v => v.sku === w[0].sku.replace(/\/pol$/, '/caly'));
    if (!caly) throw new Error(`Brak terminu całego wypieku na ${a[0]}.`);
  } else if (wersje.length) {
    if (!wersja) throw new Error(`${p.title} ma wersje – podaj jedną: ${wersje.join(', ')}`);
    // Wersja dokładnie („caly-bez-glutenu”) albo po słowach („pół” pasuje do „pol-z-glutenem”, jeśli tylko jedna taka jest).
    const dokladna = w.filter(v => v.sku.split('/')[1] === wersja);
    const slowa = wersja.split('-');
    w = dokladna.length ? dokladna : w.filter(v => { const cz = (v.sku.split('/')[1] || '').split('-'); return slowa.every(x => cz.includes(x)); });
    if (!w.length) throw new Error(`Nie ma wersji „${wersja}”. Są: ${wersje.join(', ')}`);
    if (w.length > 1) throw new Error(`„${slowaWersji.join(' ')}” pasuje do kilku wersji – doprecyzuj: ${[...new Set(w.map(v => v.sku.split('/')[1]))].join(', ')}`);
  }
  if (w.length !== 1) throw new Error('Wybór nie jest jednoznaczny: ' + w.map(v => v.title).join(', '));
  const v = w[0], s = stan(v);

  console.log(`${etykietaProduktu(p)} – ${v.title}: ${opisStanu(v, wspolnaPula)}`);
  if (!zmiana) return;
  if (!s) throw new Error('Ten termin nie ma jeszcze śledzonego stanu – uruchom najpierw automat: gh workflow run terminy.yml -R 777Wojtek777/yem-terminy (lokalnie w YEM: node -r ./_nowy-env.js terminy.js)');
  const oferty = ofertaProduktu(p);
  const lokalizacja = oferty.includes('wysylka') ? LOKALIZACJA_WYSYLKI : LOKALIZACJA_ODBIORU;
  if (oferty.length !== 1 || s.lok !== lokalizacja || v.inventoryItem.inventoryLevels.pageInfo.hasNextPage) {
    throw new Error('Produkt lub wariant nie należy jednoznacznie do lokalizacji tej oferty. Nic nie zmieniono.');
  }
  if (wspolnaPula && (!s.lok || !v.pula || !caly.pula || v.requiresComponents || !caly.requiresComponents)) {
    throw new Error('Wspólna pula terminu nie jest jeszcze skonfigurowana.');
  }
  if (!Number.isInteger(zmiana.n)) throw new Error('Zła liczba.');
  const nowaPula = zmiana.typ === '=' ? zmiana.n : s.pula + zmiana.n;
  const nowe = nowaPula - s.kupione;
  if (nowe < 0) throw new Error(`Kupiono już ${s.kupione} – pula nie może być mniejsza.`);
  console.log(`Zmiana${wspolnaPula ? ' w połówkach' : ''}: pula ${s.pula} → ${nowaPula}, zostało ${s.dostepne} → ${nowe} (kupione ${s.kupione} zostają).`);
  if (!tak) { console.log('PODGLĄD – nic nie zmieniono. Żeby zapisać, dodaj --tak.'); return; }

  // compareQuantity: jeśli w tej samej chwili ktoś kupił, Shopify odrzuci zapis i nic się nie rozjedzie – wtedy uruchom jeszcze raz.
  const r = (await gql(`mutation($i:InventorySetQuantitiesInput!){ inventorySetQuantities(input:$i){ userErrors{ code message } } }`,
    { i: { name: 'available', reason: 'correction', quantities: [{ inventoryItemId: v.inventoryItem.id, locationId: s.lok, quantity: nowe, compareQuantity: s.dostepne }] } })).inventorySetQuantities;
  if (r.userErrors.length) throw new Error('Shopify odrzucił zmianę (ktoś właśnie kupił – uruchom jeszcze raz): ' + JSON.stringify(r.userErrors));
  const polaPuli = [{ ownerId: v.id, namespace: 'yem', key: 'pula', type: 'number_integer', value: String(nowaPula) }];
  if (caly) polaPuli.push({ ...polaPuli[0], ownerId: caly.id, value: String(Math.floor(nowaPula / 2)) });
  const m = (await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{message} } }`,
    { m: polaPuli })).metafieldsSet;
  if (m.userErrors.length) throw new Error(JSON.stringify(m.userErrors));
  const po = (await produkty(gql)).find(x => x.id === p.id).variants.nodes.find(x => x.id === v.id);
  console.log(`ZAPISANE. Teraz: ${opisStanu(po, wspolnaPula)}`);
}

// Wersja produktu (opcje poza „Odbiór”) ze słów; zwraca nazwę wersji i wszystkie jej warianty-terminy.
const wersjaV = v => v.selectedOptions.filter(o => o.name !== 'Odbiór' && o.name !== 'Title').map(o => o.value).join(' / ');
function wybierzWersje(p, slowa) {
  const wersje = [...new Set(p.variants.nodes.map(wersjaV))];
  let w = wersje;
  if (wersje.length > 1) {
    if (!slowa.length) throw new Error(`${p.title} ma wersje – podaj którą: ${wersje.join(', ')}`);
    const sz = slug(slowa.join(' ')).split('-');
    w = wersje.filter(x => slug(x) === sz.join('-'));
    if (!w.length) w = wersje.filter(x => { const cz = slug(x).split('-'); return sz.every(y => cz.includes(y)); });
    if (w.length !== 1) throw new Error(`„${slowa.join(' ')}” – ${w.length ? 'pasuje do kilku wersji' : 'brak takiej wersji'}: ${wersje.join(', ')}`);
  }
  return { wersja: w[0], jedyna: wersje.length === 1, warianty: p.variants.nodes.filter(v => wersjaV(v) === w[0]) };
}

async function planujPule(gql, p, a, tak) {
  if (p.tags.includes(REZERWACJE_RECZNE) || ofertaProduktu(p).includes('wysylka')) {
    throw new Error('Dla ręcznej oferty świątecznej podaj datę już wystawionego wariantu, np. 23.12.');
  }
  const [data, ...reszta] = a;
  const [znak, wartosc] = reszta.splice(-2);
  const dzien = new Date(data + 'T00:00:00Z');
  const dzis = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '') || !Number.isFinite(+dzien) || dzien.toISOString().slice(0, 10) !== data || data <= dzis || znak !== '=' || !/^(?:brak|\d+)$/.test(wartosc || '') || (wartosc !== 'brak' && !Number.isSafeInteger(Number(wartosc)))) {
    throw new Error('Wpisz „planuj RRRR-MM-DD [od GG] [wersja] = N” albo „= brak”. Data musi być w przyszłości.');
  }
  let porcja = '';
  if (reszta[0] === 'od') {
    const [, h] = reszta.splice(0, 2);
    if (!/^(?:[01]?\d|2[0-3])$/.test(h || '')) throw new Error('Podaj pełną godzinę po „od”.');
    porcja = '-P' + h.padStart(2, '0');
  }
  const baza = 'ODB-' + data.replaceAll('-', '') + porcja;
  const wspolna = Boolean(p.pulaPolowek);
  if (wspolna && reszta.length) throw new Error('Wspólną pulę zaplanuj w połówkach, bez podawania wersji.');
  const wersja = wspolna ? '' : wybierzWersje(p, reszta).wersja;
  if (reszta.length && !slug(reszta.join(' ')).split('-').every(slowo => slug(wersja).split('-').includes(slowo))) {
    throw new Error('Podana wersja nie pasuje do wariantu produktu.');
  }
  const sku = wersja ? baza + '/' + slug(wersja) : baza;
  const wystawiony = terminowe(p).some(v => wspolna ? v.sku.startsWith(baza + '/') : v.sku === sku);
  if (wystawiony) throw new Error('Ten wariant już jest w kalendarzu. Zmień jego pulę zwykłą komendą z datą DD.MM.');
  const [rok, mies, dd] = data.split('-').map(Number);
  const modelDnia = { rok, mies, dzien: dd, dt: dzien.getUTCDay(), odGodz: 0 };
  const dzisNr = Number(dzis.replaceAll('-', ''));
  const termin = terminyProduktu(p, [modelDnia], dzisNr, () => {}).chce.get(baza);
  if (!termin && wartosc !== 'brak') throw new Error('Ten dzień lub porcja nie występuje w aktualnych ustawieniach produktu.');
  if (wartosc !== 'brak' && terminyProduktu(p, oknoRezerwacji(), dzisNr, () => {}).chce.has(baza)) {
    throw new Error('Termin jest już w oknie automatu. Zmień pulę po jego wystawieniu zwykłą komendą z datą DD.MM.');
  }
  const pule = zaplanowanePule(p);
  if (wartosc === 'brak') delete pule[sku];
  else pule[sku] = Number(wartosc);
  console.log(`${etykietaProduktu(p)}: ${sku}, zaplanowana pula ${wartosc === 'brak' ? 'usunięta' : wartosc}.`);
  if (!tak) { console.log('PODGLĄD – nic nie zmieniono. Żeby zapisać, dodaj --tak.'); return; }
  const { metafieldsSet } = await gql('mutation($m:[MetafieldsSetInput!]!){metafieldsSet(metafields:$m){userErrors{message}}}', {
    m: [{ ownerId: p.id, namespace: 'yem', key: 'pule_terminow', type: 'json', value: JSON.stringify(pule), compareDigest: p.puleTerminow?.compareDigest ?? null }]
  });
  if (metafieldsSet.userErrors.length) throw new Error(JSON.stringify(metafieldsSet.userErrors));
  console.log('ZAPISANE. Automat użyje puli podczas tworzenia wariantu.');
}

// Cena wersji we WSZYSTKICH jej terminach (nowe terminy biorą cenę z istniejących, więc zmiana w jednym wariancie nie wystarczy).
async function cena(gql, p, a, tak) {
  const kwota = (a[a.length - 1] || '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(kwota)) throw new Error('Na końcu podaj cenę, np. 129,00');
  const { wersja, warianty: doZmiany } = wybierzWersje(p, a.slice(0, -1));
  const w = [wersja];
  console.log(`${p.title}${w[0] ? ' – ' + w[0] : ''}: cena ${[...new Set(doZmiany.map(v => v.price))].join(' / ')} → ${kwota} (${doZmiany.length} terminów)`);
  if (!tak) { console.log('PODGLĄD – nic nie zmieniono. Żeby zapisać, dodaj --tak.'); return; }
  const r = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$p, variants:$v){ userErrors{message} } }`,
    { p: p.id, v: doZmiany.map(v => ({ id: v.id, price: kwota })) })).productVariantsBulkUpdate;
  if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
  console.log('ZAPISANE.');
}

// Skład / alergeny wersji we WSZYSTKICH jej terminach (motyw bierze pole wariantu, a gdy puste – pole produktu).
// Produkt bez wersji: także pole produktu. „brak” = usuń pole (wtedy motyw pokaże pole produktu).
async function opisWersji(gql, p, klucz, a, tak) {
  const tekst = (a[a.length - 1] || '').trim();
  if (!tekst) throw new Error(`Na końcu podaj tekst w cudzysłowie, np. ${klucz} pół "gluten, jaja, mleko" (albo „brak”).`);
  const { wersja, jedyna, warianty } = wybierzWersje(p, a.slice(0, -1));
  const wlasciciele = [...(jedyna ? [p] : []), ...warianty];
  const stare = [...new Set(wlasciciele.map(x => (x[klucz] && x[klucz].value) || ''))];
  const nowa = tekst === 'brak' ? '' : tekst;
  console.log(`${p.title}${wersja ? ' – ' + wersja : ''}: ${klucz} (${warianty.length} terminów${jedyna ? ' + pole produktu' : ''})\n  było: ${stare.map(s => `„${s}”`).join(' / ')}\n  będzie: „${nowa}”`);
  if (!tak) { console.log('PODGLĄD – nic nie zmieniono. Żeby zapisać, dodaj --tak.'); return; }
  for (let i = 0; i < wlasciciele.length; i += 25) {
    const czesc = wlasciciele.slice(i, i + 25);
    const m = nowa
      ? (await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{message} } }`,
        { m: czesc.map(x => ({ ownerId: x.id, namespace: 'yem', key: klucz, type: 'multi_line_text_field', value: nowa })) })).metafieldsSet
      : (await gql(`mutation($m:[MetafieldIdentifierInput!]!){ metafieldsDelete(metafields:$m){ userErrors{message} } }`,
        { m: czesc.map(x => ({ ownerId: x.id, namespace: 'yem', key: klucz })) })).metafieldsDelete;
    if (m.userErrors.length) throw new Error(JSON.stringify(m.userErrors));
  }
  console.log('ZAPISANE. Nowe terminy tej wersji kopiują pole z istniejących (terminy.js).');
}

async function naStale(gql, p, a, tak, godziny) {
  const [pole, ...reszta] = a;
  if (pole === 'cena') return cena(gql, p, reszta, tak);
  if (pole === 'sklad' || pole === 'skład') return opisWersji(gql, p, 'sklad', reszta, tak);
  if (pole === 'alergeny') return opisWersji(gql, p, 'alergeny', reszta, tak);
  if (p.tags.includes(REZERWACJE_RECZNE) || ofertaProduktu(p).includes('wysylka')) {
    throw new Error('Automat zachowuje terminy tej oferty świątecznej. Użyj daty wariantu, np. 23.12, żeby zmienić jego pulę.');
  }
  const wartosc = reszta.join(' ').trim();
  const wspolnaPula = Boolean(p.pulaPolowek);
  let klucz, typ, nowa;
  if (pole === 'porcje') {
    if (wspolnaPula) throw new Error('Wspólna pula w połówkach obowiązuje na cały dzień. Użyj „sztuk N”.');
    klucz = 'porcje'; typ = 'single_line_text_field';
    if (wartosc && wartosc !== 'brak') porcjeZTekstu(wartosc); // rzuca, jeśli zapis jest zły
    nowa = wartosc === 'brak' ? '' : wartosc;
    // Bez --godziny zmieniają się tylko liczby: dni i godziny porcji muszą zostać takie same.
    const klucze = t => { if (!t) return '[]'; const x = porcjeZTekstu(t); return JSON.stringify([(x.wszystkie || []).map(([h]) => h), Object.keys(x.dni).sort().map(d => [d, x.dni[d].map(([h]) => h)])]); };
    if (!godziny && klucze((p.porcje && p.porcje.value) || '') !== klucze(nowa))
      throw new Error('Zmieniają się godziny porcji (albo dni). Pani zmienia tylko liczby; nowe godziny od pani wpisz z --godziny.');
  } else if (pole === 'sztuk') {
    klucz = wspolnaPula ? 'pula_polowek' : 'sztuk_na_dzien'; typ = 'number_integer';
    if (wspolnaPula && !/^\d+$/.test(wartosc)) throw new Error('Podaj liczbę połówek na dzień.');
    if (wartosc !== 'brak' && !/^\d+$/.test(wartosc)) throw new Error('Podaj liczbę albo „brak” (domyślnie 49).');
    nowa = wartosc === 'brak' ? '' : wartosc;
  } else if (pole === 'godziny') {
    klucz = 'godziny_odbioru'; typ = 'single_line_text_field';
    if (!godziny) throw new Error('Godziny odbioru zmienia tylko AI, gdy pani je poda – dodaj --godziny.');
    if (wartosc && wartosc !== 'brak') godzinyZTekstu(wartosc); // rzuca, jeśli zapis jest zły
    nowa = wartosc === 'brak' ? '' : wartosc;
  } else throw new Error('Na stałe: „porcje …”, „sztuk N|brak”, „cena [wersja] 129,00”, „sklad|alergeny [wersja] "tekst"” albo „godziny … --godziny”.');
  if (p.daty && p.daty.value && klucz === 'porcje') throw new Error(`${p.title} to oferta na konkretne dni – porcji nie ma, użyj „sztuk”.`);

  const pk = { porcje: 'porcje', sztuk_na_dzien: 'sztukDzien', pula_polowek: 'pulaPolowek', godziny_odbioru: 'godziny' }[klucz];
  const stara = p[pk];
  console.log(`${p.title}\n  ${klucz}: „${(stara && stara.value) || ''}” → „${nowa}”`);

  // Co automat terminów zrobi z dniami, które już są w kalendarzu:
  const kopia = { ...p, [pk]: nowa ? { value: nowa } : null };
  const okno = oknoRezerwacji();
  const t = new Date(); const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(t).replace(/-/g, '');
  const { chce } = terminyProduktu(kopia, okno, +d, () => {});
  const wersje = [...new Set(terminowe(p).map(v => v.sku.split('/')[1] || ''))];
  const chceSku = new Set([...chce.keys()].flatMap(s => wersje.map(w => w ? s + '/' + w : s)));
  const znikna = terminowe(p).filter(v => !chceSku.has(v.sku));
  const dojda = [...chceSku].filter(s => !terminowe(p).some(v => v.sku === s));
  if (dojda.length) console.log('  Dojdą terminy: ' + dojda.join(', '));
  const sledzone = wspolnaPula ? znikna.filter(v => v.sku.endsWith('/pol')) : znikna;
  if (znikna.length) console.log('  Znikną terminy: ' + znikna.map(v => sledzone.includes(v) ? `${v.title} (${opisStanu(v, wspolnaPula)})` : v.title).join(', '));
  console.log('  Istniejące dni zachowują swoje pule (zmiana jednego dnia: node ilosci.js "<nazwa>" DD.MM = N); nowa wartość działa od kolejnych dni.');
  const zRezerwacja = sledzone.filter(v => stan(v) && stan(v).kupione > 0);
  if (zRezerwacja.length) throw new Error('STOP: znikłyby terminy z rezerwacjami: ' + zRezerwacja.map(v => v.title).join(', ') + '. Nic nie zmieniono.');
  if (!tak) { console.log('PODGLĄD – nic nie zmieniono. Żeby zapisać, dodaj --tak.'); return; }

  const m = nowa
    ? (await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{message} } }`,
      { m: [{ ownerId: p.id, namespace: 'yem', key: klucz, type: typ, value: nowa }] })).metafieldsSet
    : (await gql(`mutation($m:[MetafieldIdentifierInput!]!){ metafieldsDelete(metafields:$m){ userErrors{message} } }`,
      { m: [{ ownerId: p.id, namespace: 'yem', key: klucz }] })).metafieldsDelete;
  if (m.userErrors.length) throw new Error(JSON.stringify(m.userErrors));
  console.log('ZAPISANE w produkcie. Automat terminów zastosuje to przy najbliższym przebiegu (albo od razu: gh workflow run terminy.yml -R 777Wojtek777/yem-terminy; lokalnie w YEM: node -r ./_nowy-env.js terminy.js).');
}

main().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
