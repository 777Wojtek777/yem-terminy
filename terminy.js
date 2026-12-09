/*
  Terminy odbioru jako warianty – Z pieca YEM (wersja 1.12: pula dzienna z porcjami od godziny).

  Każdy wypiek z kolekcji „wypieki” / „swieta” ma opcję „Odbiór”. Rodzaje wariantów (SKU):
  - „ODB-20261202-P11” – PORCJA dnia gotowa od 11:00 (np. 12 szt.). Klient odbierający o 11:00 lub później
    może brać z każdej porcji gotowej do tej godziny; wcześniejsze godziny widzą tylko wcześniejsze porcje.
    Porcja zaplanowana przed otwarciem = dostępna od otwarcia (np. pn od 15:00).
  - „ODB-20261202” – CAŁY DZIEŃ: pula na dzień (stan = sztuki); domyślnie pula 49.
  - „ODB-20261202-11” – stary format (sztuki na jedną godzinę) – już nie tworzony, usuwany przy synchronizacji.

  Co robi jedno uruchomienie (co godzinę, nic nie zdubluje):
  - okno rezerwacji: 3 dni od dziś (czas Warszawy) z pominięciem niedzieli, np. w piątek: pt, sb, pn.
    Nie ma godziny granicznej – zamawiać można o każdej porze, także na dziś (dopóki są godziny odbioru i sztuki),
  - dokłada brakujące warianty, usuwa warianty spoza okna, usuwa nieużywane wartości opcji.
  Stanów istniejących wariantów nie zmienia, więc sprzedane sztuki i ręczne poprawki pani zostają.
  Każdy wariant terminu ma śledzony stan i pole wariantu yem.pula = ile sztuk ustawiono na ten termin
  (kupione = pula − dostępne). Przy braku limitu od pani obowiązuje domyślna pula 49.

  Ustawienia w produkcie (metapola yem.*, pani zmienia je w adminie). Brak/błąd danych NIGDY nie blokuje:
  - godziny_odbioru: np. „pn 15-18; wt-pt 9-18; sb 10-12” (pełne godziny odbioru, od-do włącznie);
    puste = godziny sklepu (DOMYSLNE_GODZINY). Dni bez godzin = tego dnia produktu nie ma.
  - porcje: np. „9=12; 11=12; 13=12” (od 9:00 12 szt., od 11:00 kolejne 12…), można osobno na dni:
    „pt 9=24; sb 10=24”. Puste/błędne = cały dzień bez porcji (pula albo bez limitu).
  - sztuk_na_dzien: pula na cały dzień, gdy nie ma porcji; puste = domyślnie 49.
  Oferta na konkretne dni (np. święta):
  - daty_odbioru: lista dat; wtedy wariant na każdy dzień („23.12 (śr)”), bez godzin, limit = sztuk_na_dzien
    (puste = domyślnie 49),
  - zamowienia_do: ostatni dzień zamawiania (np. 2026-12-12); później terminy znikają.
  Pole sztuk_na_godzine jest już nieużywane.

  Obejmuje także szkice w kolekcjach. Produkty z tagiem yem-swieta-podzielona-pula i kopie wysyłkowe zostawia bez zmian,
  a po dniu z yem.zamowienia_do przestawia je na szkic. Błąd jednego produktu trafia do logu i nie przerywa przebiegu
  (wyłapuje go kontrola.js). Pełny opis: MASZYNKA-YEM.md.

  Lokalnie (w Dokumenty\YEM\YEM): node terminy.js          (zmienia sklep z ..\.env.shopify-nowy przez _nowy-env.js)
                                  node terminy.js --proba  (tylko pokazuje, co by zrobił)
*/

const OPCJA = 'Odbiór';
const DOMYSLNE_GODZINY = 'pn 15-18; wt-pt 9-18; sb 10-12';
const DOMYSLNE_SZTUK = 99; // zostawione dla zgodności (definicje.js)
const DOMYSLNA_PULA = 49;
const DNI_NAPRZOD = 3;
const DNI = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const ALIASY = { sr: 3, 'śr': 3, czw: 4, sob: 6, so: 6, niedz: 0 };
const DNI_RE = '[a-ząćęłńóśźż.,\\s-]+?';

function numerDnia(t) {
  t = t.trim().toLowerCase().replace(/\.$/, '');
  if (t in ALIASY) return ALIASY[t];
  const i = DNI.indexOf(t);
  if (i < 0) throw new Error('Nieznany dzień: ' + t);
  return i;
}

// „pn-sb” / „pt, sb” -> [1..6]
function dniZTekstu(t) {
  const wynik = [];
  for (const grupa of t.split(',')) {
    if (!grupa.trim()) continue;
    const [a, b] = grupa.split('-').map(numerDnia);
    const koniec = b === undefined ? a : b;
    for (let d = a; ; d = (d + 1) % 7) { wynik.push(d); if (d === koniec) break; }
  }
  return wynik;
}

// „pn 15-18; wt-pt 9-18; sb 10-12” -> { 1: [15,16,17,18], 2: [9..18], ... }
function godzinyZTekstu(tekst) {
  const wynik = {};
  for (const kawalek of String(tekst || '').split(/[;\n]+/)) {
    const m = kawalek.trim().match(new RegExp('^(' + DNI_RE + ')\\s+(\\d{1,2})(?::00)?\\s*[-–]\\s*(\\d{1,2})(?::00)?$', 'i'));
    if (!m) { if (kawalek.trim()) throw new Error('Nie rozumiem godzin: „' + kawalek.trim() + '”'); continue; }
    for (const d of dniZTekstu(m[1])) {
      wynik[d] = [];
      for (let h = +m[2]; h <= +m[3]; h++) wynik[d].push(h);
    }
  }
  return wynik;
}

// „9=12; 11=12; 13=12” albo „pn 15=36; wt-pt 9=12, 11=12, 13=12; sb 10=24”
// -> { wszystkie: [[9,12],[11,12],[13,12]] | null, dni: { 1: [[15,36]], ... } }
function porcjeZTekstu(tekst) {
  const wynik = { wszystkie: null, dni: {} };
  for (const kawalek of String(tekst || '').split(/[;\n]+/)) {
    const k = kawalek.trim();
    if (!k) continue;
    const m = k.match(new RegExp('^(?:(' + DNI_RE + ')\\s+)?((?:\\d{1,2}(?::\\d{2})?\\s*=\\s*\\d+[\\s,]*)+)$', 'i'));
    if (!m) throw new Error('Nie rozumiem porcji: „' + k + '”');
    const lista = [...m[2].matchAll(/(\d{1,2})(?::\d{2})?\s*=\s*(\d+)/g)].map(x => [+x[1], +x[2]]).sort((a, b) => a[0] - b[0]);
    // Porcje bez dnia się sumują („9=12; 11=12”); z dniem – nadpisują ten dzień (porcje dnia po przecinku).
    if (m[1]) for (const d of dniZTekstu(m[1])) wynik.dni[d] = lista;
    else wynik.wszystkie = (wynik.wszystkie || []).concat(lista).sort((a, b) => a[0] - b[0]);
  }
  return wynik;
}
const porcjeDnia = (porcje, dt) => porcje ? (porcje.dni[dt] || porcje.wszystkie || null) : null;

function terazWarszawa(data) {
  const c = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(data || new Date()).forEach(p => { c[p.type] = p.value; });
  return { rok: +c.year, mies: +c.month, dzien: +c.day, godz: +c.hour };
}

const dwa = n => String(n).padStart(2, '0');
// „pół” -> „pol” (do SKU wersji, np. ODB-20261223/pol)
const slug = t => String(t).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Dni okna rezerwacji jako obiekty {rok, mies, dzien, dt (0=nd), odGodz}.
// 3 dni od dziś bez niedziel; dziś tylko godziny późniejsze niż bieżąca (odGodz).
function oknoRezerwacji(teraz) {
  const t = terazWarszawa(teraz);
  const dni = [];
  for (let k = 0; dni.length < DNI_NAPRZOD && k < 14; k++) {
    const d = new Date(Date.UTC(t.rok, t.mies - 1, t.dzien + k));
    if (d.getUTCDay() === 0) continue; // niedziela się nie liczy
    dni.push({ rok: d.getUTCFullYear(), mies: d.getUTCMonth() + 1, dzien: d.getUTCDate(), dt: d.getUTCDay(), odGodz: k === 0 ? t.godz + 1 : 0 });
  }
  return dni;
}

const skuPorcji = (d, h) => `ODB-${d.rok}${dwa(d.mies)}${dwa(d.dzien)}-P${dwa(h)}`;
// „gotowe od”, nie „od” – godzina porcji to nie godzina odbioru (ta jest w polu „Odbiór” pozycji zamówienia).
const nazwaPorcji = (d, h) => `${dwa(d.dzien)}.${dwa(d.mies)} (${DNI[d.dt]}) gotowe od ${dwa(h)}:00`;
const skuDnia = d => `ODB-${d.rok}${dwa(d.mies)}${dwa(d.dzien)}`;
const nazwaDnia = d => `${dwa(d.dzien)}.${dwa(d.mies)} (${DNI[d.dt]})`;
const KOLEKCJE = ['wypieki', 'swieta', 'swieta-slone'];
const KOLEKCJE_WYSYLKI = ['swieta-wysylka-slodkie', 'swieta-wysylka-slone'];
const REZERWACJE_RECZNE = 'yem-swieta-podzielona-pula';
const LOKALIZACJA_ODBIORU = 'gid://shopify/Location/112445653372';
const LOKALIZACJA_WYSYLKI = 'gid://shopify/Location/112617324924';
// Natywny odbiór wymaga fizycznych wariantów aktywnej oferty. O wysyłce decydują stawki rynku.
const WYMAGA_WYSYLKI = (produkt, kolekcja) => produkt.status === 'ACTIVE' || kolekcja === 'wypieki' || produkt.wysylka?.value === 'true';
// Wariant-termin (SKU ODB-RRRRMMDD…) – wspólne dla kontrola.js i ilosci.js.
const SKU_TERMINU = /^ODB-\d{8}/;

function zaplanowanePule(p) {
  if (!p.puleTerminow?.value) return {};
  const pule = JSON.parse(p.puleTerminow.value);
  if (pule === null || typeof pule !== 'object' || Array.isArray(pule) ||
      !Object.entries(pule).every(([sku, ile]) => SKU_TERMINU.test(sku) && Number.isSafeInteger(ile) && ile >= 0)) {
    throw new Error('Nieprawidłowe zaplanowane pule terminów.');
  }
  return pule;
}

const Q_PRODUKTY = `query($k:String!, $po:String){ collectionByHandle(handle:$k){ products(first:50, after:$po){ pageInfo{hasNextPage endCursor} nodes{
  id handle title status tags
  options{ id name optionValues{ id name hasVariants } }
  godziny: metafield(namespace:"yem", key:"godziny_odbioru"){ value }
  porcje: metafield(namespace:"yem", key:"porcje"){ value }
  daty: metafield(namespace:"yem", key:"daty_odbioru"){ value }
  sztukDzien: metafield(namespace:"yem", key:"sztuk_na_dzien"){ value }
  puleTerminow: metafield(namespace:"yem", key:"pule_terminow"){ value }
  pulaPolowek: metafield(namespace:"yem", key:"pula_polowek"){ value }
  zamowieniaDo: metafield(namespace:"yem", key:"zamowienia_do"){ value }
  wysylka: metafield(namespace:"yem", key:"wysylka"){ value }
  variants(first:250){ nodes{ id title sku price inventoryQuantity selectedOptions{ name value } inventoryItem{ id tracked requiresShipping }
    pula: metafield(namespace:"yem", key:"pula"){ value }
    alergeny: metafield(namespace:"yem", key:"alergeny"){ namespace key type value }
    sklad: metafield(namespace:"yem", key:"sklad"){ namespace key type value } } }
} } } }`;

const liczba = mf => {
  if (!mf || mf.value == null || String(mf.value).trim() === '') return null;
  const n = parseInt(mf.value, 10);
  return Number.isFinite(n) ? Math.max(0, n) : null;
};

/* Czego produkt chce: Map sku -> { nazwa, ile (null = bez limitu) }. Nigdy nie rzuca – złe dane = log i bezpieczny domyślny. */
function terminyProduktu(p, okno, dzisNr, log) {
  const chce = new Map();
  const pulaPola = liczba(p.pulaPolowek ?? p.sztukDzien);
  const pula = pulaPola === null ? DOMYSLNA_PULA : pulaPola;

  let daty = [];
  try { daty = p.daty && p.daty.value ? JSON.parse(p.daty.value) : []; } catch (e) { daty = []; }
  if (!Array.isArray(daty)) daty = [];
  daty = daty.filter(t => /^\d{4}-\d{2}-\d{2}$/.test(t));

  if (daty.length) {
    // Oferta na konkretne dni: wariant na dzień, bez godzin.
    const doKiedy = p.zamowieniaDo && /^\d{4}-\d{2}-\d{2}/.test(p.zamowieniaDo.value || '') ? +p.zamowieniaDo.value.slice(0, 10).replace(/-/g, '') : null;
    if (doKiedy !== null && dzisNr > doKiedy) return { chce, opis: 'zamawianie zakończone (' + p.zamowieniaDo.value + ')' };
    for (const t of daty.slice().sort()) {
      const [r, m, dd] = t.split('-').map(Number);
      if (r * 1e4 + m * 100 + dd < dzisNr) continue; // dzień już minął
      const d = { rok: r, mies: m, dzien: dd, dt: new Date(Date.UTC(r, m - 1, dd)).getUTCDay() };
      chce.set(skuDnia(d), { nazwa: nazwaDnia(d), ile: pula });
    }
    return { chce, opis: 'konkretne dni, ' + (pulaPola === null ? 'domyślnie 49' : pula + ' szt./dzień') };
  }

  let godziny;
  try { godziny = godzinyZTekstu((p.godziny && p.godziny.value) || DOMYSLNE_GODZINY); }
  catch (e) { log(`${p.title}: ${e.message} – biorę godziny sklepu`); godziny = godzinyZTekstu(DOMYSLNE_GODZINY); }
  let porcje = null;
  try { porcje = p.porcje && p.porcje.value ? porcjeZTekstu(p.porcje.value) : null; }
  catch (e) { log(`${p.title}: ${e.message} – bez porcji (${pulaPola === null ? 'domyślnie 49' : 'pula ' + pula})`); porcje = null; }

  const opisy = new Set();
  const dzien = d => {
    const gd = godziny[d.dt] || [];
    if (!gd.length || Math.max(...gd) < d.odGodz) return false; // tego dnia nie odbieramy albo dziś już po godzinach
    const ost = Math.max(...gd);
    const zaplanowane = porcjeDnia(porcje, d.dt);
    const lista = (zaplanowane || []).filter(([h]) => {
      if (h > ost) { log(`${p.title}: porcja od ${h}:00 w ${DNI[d.dt]} jest po ostatniej godzinie odbioru (${ost}:00) – pomijam`); return false; }
      return true;
    });
    if (zaplanowane?.length) {
      if (!lista.length) return false;
      for (const [h, n] of lista) chce.set(skuPorcji(d, h), { nazwa: nazwaPorcji(d, h), ile: n });
      opisy.add('porcje');
    } else {
      chce.set(skuDnia(d), { nazwa: nazwaDnia(d), ile: pula });
      opisy.add(pulaPola === null ? 'domyślnie 49' : 'pula ' + pula);
    }
    return true;
  };
  const dniOdbioru = Object.keys(godziny).map(Number).filter(dt => dt !== 0 && godziny[dt].length);
  const krotkiTydzien = dniOdbioru.length <= 2;
  const brakujace = new Set(dniOdbioru);
  for (const d of okno) {
    if (dzien(d)) brakujace.delete(d.dt);
  }
  // Przy jednym lub dwóch dniach odbioru w tygodniu pokaż najbliższy termin na każdy z nich.
  if (okno.length && (krotkiTydzien ? brakujace.size : !chce.size)) {
    const o = okno[okno.length - 1];
    for (let k = 1; k <= 14; k++) {
      const x = new Date(Date.UTC(o.rok, o.mies - 1, o.dzien + k));
      const dt = x.getUTCDay();
      if (dt === 0 || (krotkiTydzien && !brakujace.has(dt))) continue;
      if (dzien({ rok: x.getUTCFullYear(), mies: x.getUTCMonth() + 1, dzien: x.getUTCDate(), dt, odGodz: 0 })) {
        opisy.add('najbliższy dzień po oknie');
        brakujace.delete(dt);
        if (!krotkiTydzien || !brakujace.size) break;
      }
    }
  }
  return { chce, opis: [...opisy].join(', ') || 'brak dni w oknie' };
}

async function synchronizuj({ gql, teraz, proba = false, log = console.log }) {
  const lok = LOKALIZACJA_ODBIORU;
  const okno = oknoRezerwacji(teraz);
  const dzis = terazWarszawa(teraz);
  const dzisNr = dzis.rok * 1e4 + dzis.mies * 100 + dzis.dzien;
  log('Okno rezerwacji: ' + okno.map(nazwaDnia).join(', ') + (proba ? '  [PRÓBA]' : ''));

  const produkty = [], byly = new Set();
  for (const kolekcja of [...KOLEKCJE, ...KOLEKCJE_WYSYLKI]) {
    for (let po = null; ;) {
      const c = (await gql(Q_PRODUKTY, { k: kolekcja, po })).collectionByHandle;
      if (!c) { log(`Brak kolekcji „${kolekcja}”, pomijam`); break; }
      for (const p of c.products.nodes) if (!byly.has(p.id)) { byly.add(p.id); produkty.push({ ...p, kolekcja }); }
      if (!c.products.pageInfo.hasNextPage) break;
      po = c.products.pageInfo.endCursor;
    }
  }

  const raport = [];
  for (const p of produkty) {
    try {
      raport.push(await jedenProdukt(p));
    } catch (e) {
      // Błąd jednego produktu nie zatrzymuje reszty.
      log(`${p.title}: BŁĄD ${e.message}`);
      raport.push(`${p.title}: BŁĄD`);
    }
  }
  raport.forEach(r => log(r));
  return raport;

  async function jedenProdukt(p) {
    if (p.tags.includes(REZERWACJE_RECZNE) || KOLEKCJE_WYSYLKI.includes(p.kolekcja)) {
      const deadline = p.zamowieniaDo?.value;
      const zamkniete = /^\d{4}-\d{2}-\d{2}$/.test(deadline || '') && dzisNr > Number(deadline.replaceAll('-', ''));
      if (p.status !== 'ACTIVE' || !zamkniete) return `${p.title}: podzielona pula świąteczna, zachowuję warianty i stany`;
      if (!proba) {
        const { productUpdate } = await gql(`mutation($product:ProductUpdateInput!){productUpdate(product:$product){userErrors{message}}}`, {
          product: { id: p.id, status: 'DRAFT' }
        });
        if (productUpdate.userErrors.length) throw new Error(productUpdate.userErrors.map(e => e.message).join(', '));
      }
      return `${p.title}: zamykam zamówienia z zachowaniem stanów${proba ? ' [PRÓBA]' : ''}`;
    }
    const cena = p.variants.nodes[0].price;
    const wys = WYMAGA_WYSYLKI(p, p.kolekcja);
    let { chce, opis } = terminyProduktu(p, okno, dzisNr, log);
    const pulePlanowane = zaplanowanePule(p);
    let warianty = p.variants.nodes;
    const opcja = p.options.find(o => o.name === OPCJA);
    const wspolnaPula = p.pulaPolowek?.value != null;
    if (wspolnaPula && (!opcja || p.porcje?.value || p.daty?.value || !/^\d+$/.test(p.pulaPolowek.value))) {
      throw new Error('Wspólna pula połówek wymaga dziennych terminów odbioru bez porcji.');
    }
    const zm = { dodane: 0, usuniete: 0, sledzenie: 0 };

    // Produkt bez opcji „Odbiór” (świeżo dodany: jeden wariant albo same wersje, np. Rozmiar × Wersja):
    // dokładamy opcję „Odbiór” (pierwsza pozycja) z pierwszym terminem – każdy istniejący wariant (wersja) dostaje ten termin,
    // SKU terminu, śledzony stan = pula terminu i pole yem.pula. Kolejne terminy × wersje dokłada dalsza część.
    if (!opcja) {
      const pierwszy = [...chce.entries()][0];
      if (!pierwszy) return `${p.title}: brak terminów (${opis}), pomijam`;
      const [s, t] = pierwszy;
      const wersjaV = v => (v.selectedOptions || []).filter(o => o.name !== OPCJA && o.name !== 'Title');
      const skuV = v => { const k = wersjaV(v).map(o => o.value).join(' / '); return k ? s + '/' + slug(k) : s; };
      const pulaV = v => pulePlanowane[skuV(v)] ?? t.ile;
      if (!proba) {
        const r = (await gql(`mutation($id:ID!,$o:[OptionCreateInput!]!){ productOptionsCreate(productId:$id, options:$o, variantStrategy:LEAVE_AS_IS){ userErrors{message} } }`,
          { id: p.id, o: [{ name: OPCJA, position: 1, values: [{ name: t.nazwa }] }] })).productOptionsCreate;
        if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
        const u = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$p, variants:$v){ userErrors{message} } }`,
          { p: p.id, v: warianty.map(v => ({ id: v.id, inventoryPolicy: 'DENY', inventoryItem: { sku: skuV(v), tracked: true, requiresShipping: wys }, metafields: [{ namespace: 'yem', key: 'pula', type: 'number_integer', value: String(pulaV(v)) }] })) })).productVariantsBulkUpdate;
        if (u.userErrors.length) throw new Error(JSON.stringify(u.userErrors));
        for (const v of warianty) await ustawStan(gql, v.inventoryItem.id, lok, pulaV(v));
      }
      warianty = warianty.map(v => ({ ...v, sku: skuV(v), title: [t.nazwa, ...wersjaV(v).map(o => o.value)].join(' / '),
        selectedOptions: [{ name: OPCJA, value: t.nazwa }, ...wersjaV(v)], inventoryQuantity: pulaV(v),
        inventoryItem: { ...v.inventoryItem, tracked: true, requiresShipping: wys }, pula: { value: String(pulaV(v)) } }));
      zm.dodane += warianty.length;
    }

    // Inne opcje (np. „Rozmiar”: cały / pół): każdy termin × każda wersja; cena wersji z jej istniejącego wariantu.
    const wersje = new Map();
    for (const v of warianty) {
      const opts = (v.selectedOptions || []).filter(o => o.name !== OPCJA && o.name !== 'Title');
      const k = opts.map(o => o.value).join(' / ');
      if (!wersje.has(k)) wersje.set(k, { opts, cena: v.price, alergeny: null });
      const wersja = wersje.get(k);
      wersja.alergeny ??= v.alergeny;
      wersja.sklad ??= v.sklad;
    }
    if (!wersje.size) wersje.set('', { opts: [], cena });
    if (wspolnaPula && (wersje.size !== 2 || ![...wersje.values()].every(w =>
      w.opts.length === 1 && slug(w.opts[0].name) === 'rozmiar' && ['caly', 'pol'].includes(slug(w.opts[0].value))))) {
      throw new Error('Wspólna pula wymaga dokładnie dwóch rozmiarów: cały i pół.');
    }
    const chceTermin = chce;
    chce = new Map(); // sku -> { nazwa, ile, opts, cena, wersja }
    for (const [s, t] of chceTermin) for (const [k, w] of wersje) {
      const rozmiar = slug(k);
      const caly = wspolnaPula && rozmiar === 'caly';
      const sku = k ? s + '/' + rozmiar : s;
      const pula = pulePlanowane[wspolnaPula ? s : sku] ?? t.ile;
      chce.set(sku, { ...t, ...w, wersja: k, ile: caly ? Math.floor(pula / 2) : pula, caly });
    }
    const kombinacja = (nazwa, opts) => [nazwa, ...opts.map(o => o.value)].join('|');
    const wersjaWariantu = v => (v.selectedOptions || []).filter(o => o.name !== OPCJA && o.name !== 'Title').map(o => o.value).join(' / ');

    // Wariant o tej samej kombinacji opcji, ale innym SKU (np. po dodaniu „Rozmiaru”): tylko poprawiamy SKU.
    const wgSku = new Set(warianty.map(v => v.sku));
    const poKombinacji = new Map([...chce].filter(([s]) => !wgSku.has(s)).map(([s, t]) => [kombinacja(t.nazwa, t.opts), s]));
    const poprawSku = [];
    for (const v of warianty) {
      if (chce.has(v.sku) || !v.selectedOptions) continue;
      const odb = v.selectedOptions.find(o => o.name === OPCJA);
      const s = odb && poKombinacji.get(kombinacja(odb.value, v.selectedOptions.filter(o => o.name !== OPCJA && o.name !== 'Title')));
      if (!s) continue;
      // Wariant dodany ręcznie w adminie (nowa wersja, bez SKU terminu i pola yem.pula): dostaje pulę terminu, a nie stan 0 z adminu.
      if (!/^ODB-/.test(v.sku || '') && (!v.pula || v.pula.value == null)) v.nowy = true;
      poprawSku.push(v.nowy ? { id: v.id, inventoryPolicy: 'DENY', inventoryItem: { sku: s, tracked: true, requiresShipping: wys } } : { id: v.id, inventoryItem: { sku: s } });
      v.sku = s; if (v.nowy) v.inventoryItem = { ...v.inventoryItem, tracked: true, requiresShipping: wys };
    }
    if (poprawSku.length && !proba) {
      const r = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$p, variants:$v){ userErrors{message} } }`,
        { p: p.id, v: poprawSku })).productVariantsBulkUpdate;
      if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
    }

    // Istniejące terminy ze starą nazwą (np. „03.12 (cz) od 11:00” → „03.12 (cz) gotowe od 11:00”): zmieniamy tylko nazwę wartości opcji.
    if (opcja) {
      const nazwy = new Map();
      for (const v of warianty) {
        const t = chce.get(v.sku), odb = (v.selectedOptions || []).find(o => o.name === OPCJA);
        if (t && odb && odb.value !== t.nazwa) nazwy.set(odb.value, t.nazwa);
      }
      const zajete = new Set(opcja.optionValues.map(x => x.name));
      const doZmiany = [...nazwy].filter(([, n]) => !zajete.has(n))
        .map(([s, n]) => ({ id: (opcja.optionValues.find(x => x.name === s) || {}).id, name: n })).filter(x => x.id);
      if (doZmiany.length && !proba) {
        const r = (await gql(`mutation($p:ID!,$o:OptionUpdateInput!,$u:[OptionValueUpdateInput!]){ productOptionUpdate(productId:$p, option:$o, optionValuesToUpdate:$u){ userErrors{message} } }`,
          { p: p.id, o: { id: opcja.id }, u: doZmiany })).productOptionUpdate;
        if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
      }
      if (doZmiany.length) zm.nazwy = doZmiany.length;
    }

    // Istniejące terminy: każdy ma śledzony stan (stare „bez limitu” bez śledzenia dostają pulę z pola produktu, domyślnie 49)
    // i pole yem.pula (brak = uzupełniamy obecnym stanem). Stanu śledzonych nie zmieniamy.
    const pulaWariantow = [];
    for (const v of warianty) {
      const t = chce.get(v.sku);
      if (!t || !v.inventoryItem) continue;
      if (v.nowy) {
        if (!proba && !t.caly) await ustawStan(gql, v.inventoryItem.id, lok, t.ile);
        pulaWariantow.push({ ownerId: v.id, namespace: 'yem', key: 'pula', type: 'number_integer', value: String(t.ile) });
        zm.sledzenie++;
      } else if (!v.inventoryItem.tracked) {
        if (!proba) { await sledz(gql, v.inventoryItem.id, true); if (!t.caly) await ustawStan(gql, v.inventoryItem.id, lok, t.ile); }
        pulaWariantow.push({ ownerId: v.id, namespace: 'yem', key: 'pula', type: 'number_integer', value: String(t.ile) });
        zm.sledzenie++;
      } else if (!v.pula || v.pula.value == null) {
        pulaWariantow.push({ ownerId: v.id, namespace: 'yem', key: 'pula', type: 'number_integer', value: String(Math.max(0, v.inventoryQuantity || 0)) });
      }
    }
    if (pulaWariantow.length && !proba) for (let i = 0; i < pulaWariantow.length; i += 25) {
      const r = (await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{message} } }`, { m: pulaWariantow.slice(i, i + 25) })).metafieldsSet;
      if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
    }

    const sa = new Set(warianty.map(v => v.sku));
    const nowe = [...chce.entries()].filter(([s]) => !sa.has(s)).map(([s, t]) => ({
      optionValues: [{ optionName: OPCJA, name: t.nazwa }, ...t.opts.map(o => ({ optionName: o.name, name: o.value }))],
      price: t.cena,
      inventoryPolicy: 'DENY',
      ...(t.caly ? { requiresComponents: true } : {}),
      inventoryItem: { sku: s, tracked: true, requiresShipping: wys },
      inventoryQuantities: [{ locationId: lok, availableQuantity: t.caly ? 0 : t.ile }],
      metafields: [
        { namespace: 'yem', key: 'pula', type: 'number_integer', value: String(t.ile) },
        ...(t.alergeny ? [t.alergeny] : []),
        ...(t.sklad ? [t.sklad] : []),
      ],
    }));
    if (nowe.length && !proba) {
      for (let i = 0; i < nowe.length; i += 100) {
        const r = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkCreate(productId:$p, variants:$v){ userErrors{field message} } }`,
          { p: p.id, v: nowe.slice(i, i + 100) })).productVariantsBulkCreate;
        if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
      }
    }
    zm.dodane += nowe.length;

    if (wspolnaPula && chceTermin.size && !proba) await powiazPolowki(gql, p.id, chceTermin.keys(), chce);

    // Usuń warianty spoza okna. Z każdej wersji (np. cały / pół) zostaw co najmniej jeden – śledzony ze stanem 0
    // (Shopify wymaga wariantu, a wersja zachowuje cenę i metapola na kolejne dni).
    let doUsuniecia = warianty.filter(v => !chce.has(v.sku));
    for (const [k, w] of wersje) {
      const zostaje = [...chce.values()].some(t => t.wersja === k);
      const zWersji = doUsuniecia.filter(v => wersjaWariantu(v) === k);
      if (zostaje || !zWersji.length) continue;
      const ostatni = zWersji.find(v => v.alergeny && v.sklad)
        ?? zWersji.find(v => v.alergeny)
        ?? zWersji.find(v => v.sklad)
        ?? zWersji[zWersji.length - 1];
      if (!proba && w.sklad && !ostatni.sklad) {
        const r = (await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{message} } }`,
          { m: [{ ...w.sklad, ownerId: ostatni.id }] })).metafieldsSet;
        if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
      }
      doUsuniecia = doUsuniecia.filter(v => v !== ostatni);
      if (!proba && ostatni.inventoryItem) {
        if (!ostatni.inventoryItem.tracked) await sledz(gql, ostatni.inventoryItem.id, true);
        if ((!wspolnaPula || slug(k) !== 'caly') && (ostatni.inventoryItem.tracked === false || ostatni.inventoryQuantity !== 0)) {
          await ustawStan(gql, ostatni.inventoryItem.id, lok, 0);
        }
      }
      log(`${p.title}: brak terminów (${opis}), zostawiam „${ostatni.title}” ze stanem 0`);
    }
    if (doUsuniecia.length && !proba) {
      const r = (await gql(`mutation($p:ID!,$v:[ID!]!){ productVariantsBulkDelete(productId:$p, variantsIds:$v){ userErrors{message} } }`,
        { p: p.id, v: doUsuniecia.map(v => v.id) })).productVariantsBulkDelete;
      if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
    }
    zm.usuniete = doUsuniecia.length;

    // Ustaw typ fizyczny również na istniejących terminach bez zmiany ich stanów.
    const wysylkaDo = warianty.filter(v => !doUsuniecia.includes(v) && v.inventoryItem && v.inventoryItem.requiresShipping !== undefined && v.inventoryItem.requiresShipping !== wys)
      .map(v => ({ id: v.id, inventoryItem: { requiresShipping: wys } }));
    if (wysylkaDo.length && !proba) {
      const r = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$p, variants:$v){ userErrors{message} } }`,
        { p: p.id, v: wysylkaDo })).productVariantsBulkUpdate;
      if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
    }
    if (wysylkaDo.length) zm.wysylka = wysylkaDo.length;

    // Sprzątanie: wartości opcji bez wariantów.
    if (!proba && (zm.usuniete || zm.dodane)) {
      const o = (await gql(`query($id:ID!){ product(id:$id){ options{ id name optionValues{ id hasVariants } } } }`, { id: p.id })).product.options.find(x => x.name === OPCJA);
      const puste = o ? o.optionValues.filter(x => !x.hasVariants).map(x => x.id) : [];
      if (puste.length) {
        const r = (await gql(`mutation($p:ID!,$o:OptionUpdateInput!,$d:[ID!]){ productOptionUpdate(productId:$p, option:$o, optionValuesToDelete:$d){ userErrors{message} } }`,
          { p: p.id, o: { id: o.id }, d: puste })).productOptionUpdate;
        if (r.userErrors.length) log(`${p.title}: nie usunięto pustych wartości opcji ${JSON.stringify(r.userErrors)}`);
      }
    }
    return `${p.title}: +${zm.dodane} / −${zm.usuniete}${zm.sledzenie ? ' / śledzenie ' + zm.sledzenie : ''}${zm.nazwy ? ' / nazwy ' + zm.nazwy : ''}${zm.wysylka ? ' / fizyczny ' + (wys ? 'tak ' : 'nie ') + zm.wysylka : ''} (${opis})`;
  }
}

async function wariantyPolowek(gql, id) {
  const { product } = await gql(`query($id:ID!){ product(id:$id){ variants(first:50){ pageInfo{hasNextPage} nodes{
    id sku price inventoryQuantity requiresComponents
    pula: metafield(namespace:"yem",key:"pula"){ value }
    productVariantComponents(first:2){ nodes{ quantity productVariant{ id } } }
  } } } }`, { id });
  if (!product || product.variants.pageInfo.hasNextPage) throw new Error('Nie można sprawdzić wszystkich wariantów wspólnej puli.');
  return new Map(product.variants.nodes.map(v => [v.sku, v]));
}

function powiazaniePolowek(caly, pol) {
  const komponenty = caly.productVariantComponents.nodes;
  return komponenty.length === 1 && komponenty[0].quantity === 2 && komponenty[0].productVariant.id === pol.id;
}

async function powiazPolowki(gql, id, terminy, chce) {
  const warianty = await wariantyPolowek(gql, id);
  const powiazania = [], doWlaczenia = [];
  for (const termin of terminy) {
    const sku = termin + '/caly';
    const caly = warianty.get(sku), pol = warianty.get(termin + '/pol');
    const pula = liczba(pol?.pula);
    if (!caly || !pol || pula === null || liczba(caly.pula) !== Math.floor(pula / 2) || pol.inventoryQuantity > pula) {
      throw new Error(`Nieprawidłowa pula wariantów ${termin}.`);
    }
    if (!powiazaniePolowek(caly, pol)) {
      if (caly.productVariantComponents.nodes.length || caly.inventoryQuantity !== 0) {
        throw new Error(`Najpierw trzeba przygotować stan całego wariantu ${termin}.`);
      }
      powiazania.push({ parentProductVariantId: caly.id, priceInput: { calculation: 'FIXED', price: chce.get(sku).cena },
        productVariantRelationshipsToCreate: [{ id: pol.id, quantity: 2 }] });
    }
    if (!caly.requiresComponents) doWlaczenia.push({ id: caly.id, requiresComponents: true, price: chce.get(sku).cena });
  }
  if (powiazania.length) {
    const r = (await gql(`mutation($input:[ProductVariantRelationshipUpdateInput!]!){ productVariantRelationshipBulkUpdate(input:$input){ userErrors{message} } }`,
      { input: powiazania })).productVariantRelationshipBulkUpdate;
    if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
  }
  if (doWlaczenia.length) {
    const r = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$p,variants:$v){ userErrors{message} } }`,
      { p: id, v: doWlaczenia })).productVariantsBulkUpdate;
    if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
  }
}

async function sledz(gql, inventoryItemId, tracked) {
  const r = (await gql(`mutation($id:ID!,$i:InventoryItemInput!){ inventoryItemUpdate(id:$id, input:$i){ userErrors{message} } }`,
    { id: inventoryItemId, i: { tracked } })).inventoryItemUpdate;
  if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
}

async function ustawStan(gql, inventoryItemId, lok, ile) {
  const r = (await gql(`mutation($i:InventorySetQuantitiesInput!){ inventorySetQuantities(input:$i){ userErrors{message} } }`,
    { i: { name: 'available', reason: 'correction', ignoreCompareQuantity: true, quantities: [{ inventoryItemId, locationId: lok, quantity: ile }] } })).inventorySetQuantities;
  if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
}

module.exports = { KOLEKCJE, KOLEKCJE_WYSYLKI, REZERWACJE_RECZNE, LOKALIZACJA_ODBIORU, LOKALIZACJA_WYSYLKI, WYMAGA_WYSYLKI, slug, SKU_TERMINU, synchronizuj,godzinyZTekstu, porcjeZTekstu, terminyProduktu, oknoRezerwacji, zaplanowanePule, wariantyPolowek, powiazaniePolowek, DOMYSLNE_GODZINY, DOMYSLNE_SZTUK, DOMYSLNA_PULA };

// ---- uruchomienie lokalne ----
if (require.main === module) {
  try { require('./_nowy-env.js'); } catch (e) { /* GitHub Actions: zmienne środowiska */ }
  (async () => {
    const { gql, sklep } = await require('./polacz.js').polacz();
    console.log('Sklep: ' + sklep);
    await synchronizuj({ gql, proba: process.argv.includes('--proba') });
  })().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
}
