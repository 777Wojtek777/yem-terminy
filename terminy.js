/*
  Terminy odbioru jako warianty – Z pieca YEM.

  Każdy wypiek z kolekcji „wypieki” ma opcję „Odbiór” i osobny wariant na każdą godzinę
  (np. „24.11 (wt) 16:00”, SKU „ODB-20261124-16”). Stan magazynowy wariantu = ile sztuk
  zostało na tę godzinę. Shopify sam pilnuje, żeby nie sprzedać więcej.

  Co robi jedno uruchomienie (można puszczać co godzinę, nic nie zdubluje):
  - okno rezerwacji: 3 kolejne dni od jutra, a po 22:00 od pojutrza (czas Warszawy),
  - dokłada brakujące warianty w oknie (stan = „Sztuk na godzinę” z produktu),
  - usuwa warianty spoza okna (przeszłe i te, których czas zamawiania minął o 22:00),
  - usuwa nieużywane wartości opcji.
  Stanów istniejących wariantów nie zmienia, więc ręczne poprawki pani zostają.

  Ustawienia w produkcie (metapola, pani zmienia je w adminie):
  - yem.godziny_odbioru: np. „pn 15-18; wt-pt 9-18; sb 10-12” (pełne godziny odbioru, od-do włącznie),
  - yem.sztuk_na_godzine: liczba sztuk na każdą godzinę dla nowych dni.
  Oferta na konkretne dni (kolekcja „swieta”, albo każdy produkt z wypełnionymi datami):
  - yem.daty_odbioru: lista dat; wtedy jeden wariant na dzień (np. „23.12 (śr)”, SKU „ODB-20261223”),
  - yem.sztuk_na_dzien: limit na cały dzień; puste = produkt pominięty, dopóki pani nie wpisze.
    Godzinę odbioru klient wybiera z yem.godziny_odbioru (bez limitu na godzinę).

  Lokalnie: node terminy.js          (zmienia sklep z .env.shopify)
            node terminy.js --proba  (tylko pokazuje, co by zrobił)
  W n8n ta sama funkcja synchronizuj() siedzi w węźle Code.
*/

const OPCJA = 'Odbiór';
const DOMYSLNE_GODZINY = 'pn 15-18; wt-pt 9-18; sb 10-12';
const DOMYSLNE_SZTUK = 99;
const DNI_NAPRZOD = 3;
const ZAMAWIANIE_DO = 22; // dzień wcześniej, godzina w Warszawie
const DNI = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const ALIASY = { sr: 3, 'śr': 3, czw: 4, sob: 6, so: 6, niedz: 0 };

function numerDnia(t) {
  t = t.trim().toLowerCase().replace(/\.$/, '');
  if (t in ALIASY) return ALIASY[t];
  const i = DNI.indexOf(t);
  if (i < 0) throw new Error('Nieznany dzień: ' + t);
  return i;
}

// „pn 15-18; wt-pt 9-18; sb 10-12” -> { 1: [15,16,17,18], 2: [9..18], ... }
function godzinyZTekstu(tekst) {
  const wynik = {};
  for (const kawalek of String(tekst || '').split(/[;\n]+/)) {
    const m = kawalek.trim().match(/^([a-ząćęłńóśźż.,\s-]+?)\s+(\d{1,2})(?::00)?\s*[-–]\s*(\d{1,2})(?::00)?$/i);
    if (!m) { if (kawalek.trim()) throw new Error('Nie rozumiem godzin: „' + kawalek.trim() + '”'); continue; }
    const od = +m[2], doo = +m[3];
    for (const grupa of m[1].split(',')) {
      const [a, b] = grupa.split('-').map(numerDnia);
      const koniec = b === undefined ? a : b;
      for (let d = a; ; d = (d + 1) % 7) {
        wynik[d] = [];
        for (let h = od; h <= doo; h++) wynik[d].push(h);
        if (d === koniec) break;
      }
    }
  }
  return wynik;
}

function terazWarszawa(data) {
  const c = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(data || new Date()).forEach(p => { c[p.type] = p.value; });
  return { rok: +c.year, mies: +c.month, dzien: +c.day, godz: +c.hour };
}

const dwa = n => String(n).padStart(2, '0');

// Dni okna rezerwacji jako obiekty {rok, mies, dzien, dt (0=nd)}
function oknoRezerwacji(teraz) {
  const t = terazWarszawa(teraz);
  const start = t.godz >= ZAMAWIANIE_DO ? 2 : 1;
  const dni = [];
  for (let k = start; k < start + DNI_NAPRZOD; k++) {
    const d = new Date(Date.UTC(t.rok, t.mies - 1, t.dzien + k));
    dni.push({ rok: d.getUTCFullYear(), mies: d.getUTCMonth() + 1, dzien: d.getUTCDate(), dt: d.getUTCDay() });
  }
  return dni;
}

const sku = (d, h) => `ODB-${d.rok}${dwa(d.mies)}${dwa(d.dzien)}-${dwa(h)}`;
const nazwa = (d, h) => `${dwa(d.dzien)}.${dwa(d.mies)} (${DNI[d.dt]}) ${dwa(h)}:00`;
const skuDnia = d => `ODB-${d.rok}${dwa(d.mies)}${dwa(d.dzien)}`;
const nazwaDnia = d => `${dwa(d.dzien)}.${dwa(d.mies)} (${DNI[d.dt]})`;
const KOLEKCJE = ['wypieki', 'swieta'];

const Q_PRODUKTY = `query($k:String!, $po:String){ collectionByHandle(handle:$k){ products(first:50, after:$po){ pageInfo{hasNextPage endCursor} nodes{
  id handle title
  options{ id name optionValues{ id name hasVariants } }
  godziny: metafield(namespace:"yem", key:"godziny_odbioru"){ value }
  sztuk: metafield(namespace:"yem", key:"sztuk_na_godzine"){ value }
  daty: metafield(namespace:"yem", key:"daty_odbioru"){ value }
  sztukDzien: metafield(namespace:"yem", key:"sztuk_na_dzien"){ value }
  variants(first:250){ nodes{ id title sku price inventoryQuantity } }
} } } }`;

async function synchronizuj({ gql, teraz, proba = false, log = console.log }) {
  const lok = (await gql('{ locations(first:1){ nodes{ id } } }')).locations.nodes[0].id;
  const okno = oknoRezerwacji(teraz);
  log('Okno rezerwacji: ' + okno.map(d => nazwa(d, 0).slice(0, 11)).join(', ') + (proba ? '  [PRÓBA]' : ''));

  const produkty = [], byly = new Set();
  for (const kolekcja of KOLEKCJE) {
    for (let po = null; ;) {
      const c = (await gql(Q_PRODUKTY, { k: kolekcja, po })).collectionByHandle;
      if (!c) { log(`Brak kolekcji „${kolekcja}”, pomijam`); break; }
      for (const p of c.products.nodes) if (!byly.has(p.id)) { byly.add(p.id); produkty.push(p); }
      if (!c.products.pageInfo.hasNextPage) break;
      po = c.products.pageInfo.endCursor;
    }
  }
  const pierwszyDzien = okno[0].rok * 1e4 + okno[0].mies * 100 + okno[0].dzien;

  const raport = [];
  for (const p of produkty) {
    const cena = p.variants.nodes[0].price;
    const chce = new Map(); // sku -> nazwa
    let sztuk, opisLimitu;

    let daty = [];
    try { daty = p.daty && p.daty.value ? JSON.parse(p.daty.value) : []; } catch (e) { daty = []; }
    if (daty.length) {
      // Oferta na konkretne dni (np. święta): jeden wariant na dzień, limit na cały dzień.
      sztuk = p.sztukDzien && p.sztukDzien.value !== '' ? Math.max(0, parseInt(p.sztukDzien.value, 10) || 0) : null;
      if (sztuk === null) { log(`${p.title}: ma daty, ale brak „Sztuk na dzień” – uzupełnij, pomijam`); continue; }
      for (const t of daty.slice().sort()) {
        const [r, m, dd] = t.split('-').map(Number);
        if (r * 1e4 + m * 100 + dd < pierwszyDzien) continue; // minął czas zamawiania (do 22:00 dzień wcześniej)
        const d = { rok: r, mies: m, dzien: dd, dt: new Date(Date.UTC(r, m - 1, dd)).getUTCDay() };
        chce.set(skuDnia(d), nazwaDnia(d));
      }
      opisLimitu = `po ${sztuk} szt./dzień`;
    } else {
      // Zwykłe wypieki: okno 3 dni, wariant na każdą godzinę.
      const godziny = godzinyZTekstu((p.godziny && p.godziny.value) || DOMYSLNE_GODZINY);
      sztuk = p.sztuk && p.sztuk.value !== '' ? Math.max(0, parseInt(p.sztuk.value, 10) || 0) : DOMYSLNE_SZTUK;
      for (const d of okno) for (const h of godziny[d.dt] || []) chce.set(sku(d, h), nazwa(d, h));
      opisLimitu = `po ${sztuk} szt./godz.`;
    }

    let warianty = p.variants.nodes;
    let opcja = p.options.find(o => o.name === OPCJA);
    const zm = { dodane: 0, usuniete: 0 };

    // Produkt bez opcji „Odbiór” (np. świeżo dodany z jednym wariantem): zamień go na pierwszy termin.
    if (!opcja) {
      const pierwszy = [...chce.entries()][0];
      if (!pierwszy) { log(`${p.title}: brak godzin odbioru w oknie, pomijam`); continue; }
      if (warianty.length > 1 || p.options.length > 1 || p.options[0].name !== 'Title') {
        log(`${p.title}: ma inne opcje (${p.options.map(o => o.name).join(', ')}) – nie ruszam, popraw ręcznie`);
        continue;
      }
      if (!proba) {
        const r = (await gql(`mutation($id:ID!,$o:[OptionCreateInput!]!){ productOptionsCreate(productId:$id, options:$o, variantStrategy:LEAVE_AS_IS){ userErrors{message} } }`,
          { id: p.id, o: [{ name: OPCJA, values: [{ name: pierwszy[1] }] }] })).productOptionsCreate;
        if (r.userErrors.length) throw new Error(p.title + ': ' + JSON.stringify(r.userErrors));
        const v = warianty[0];
        const u = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$p, variants:$v){ userErrors{message} } }`,
          { p: p.id, v: [{ id: v.id, inventoryPolicy: 'DENY', inventoryItem: { sku: pierwszy[0], tracked: true, requiresShipping: false } }] })).productVariantsBulkUpdate;
        if (u.userErrors.length) throw new Error(p.title + ': ' + JSON.stringify(u.userErrors));
        await ustawStan(gql, v.id, lok, sztuk);
      }
      warianty = [{ ...warianty[0], sku: pierwszy[0], title: pierwszy[1] }];
      zm.dodane++;
    }

    const sa = new Set(warianty.map(v => v.sku));
    const nowe = [...chce.entries()].filter(([s]) => !sa.has(s)).map(([s, n]) => ({
      optionValues: [{ optionName: OPCJA, name: n }],
      price: cena,
      inventoryPolicy: 'DENY',
      inventoryItem: { sku: s, tracked: true, requiresShipping: false },
      inventoryQuantities: [{ locationId: lok, availableQuantity: sztuk }],
    }));
    if (nowe.length && !proba) {
      for (let i = 0; i < nowe.length; i += 100) {
        const r = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkCreate(productId:$p, variants:$v){ userErrors{field message} } }`,
          { p: p.id, v: nowe.slice(i, i + 100) })).productVariantsBulkCreate;
        if (r.userErrors.length) throw new Error(p.title + ': ' + JSON.stringify(r.userErrors));
      }
    }
    zm.dodane += nowe.length;

    // Usuń warianty spoza okna. Zostaw zawsze co najmniej jeden (Shopify tego wymaga) – wtedy ze stanem 0.
    let doUsuniecia = warianty.filter(v => !chce.has(v.sku));
    const zostanie = warianty.length + nowe.length - doUsuniecia.length;
    if (zostanie < 1 && doUsuniecia.length) {
      const ostatni = doUsuniecia.pop();
      if (!proba) await ustawStan(gql, ostatni.id, lok, 0);
      log(`${p.title}: brak terminów w oknie, zostawiam „${ostatni.title}” ze stanem 0`);
    }
    if (doUsuniecia.length && !proba) {
      const r = (await gql(`mutation($p:ID!,$v:[ID!]!){ productVariantsBulkDelete(productId:$p, variantsIds:$v){ userErrors{message} } }`,
        { p: p.id, v: doUsuniecia.map(v => v.id) })).productVariantsBulkDelete;
      if (r.userErrors.length) throw new Error(p.title + ': ' + JSON.stringify(r.userErrors));
    }
    zm.usuniete = doUsuniecia.length;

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

    raport.push(`${p.title}: +${zm.dodane} / −${zm.usuniete} (${opisLimitu})`);
  }
  raport.forEach(r => log(r));
  return raport;
}

async function ustawStan(gql, wariantId, lok, ile) {
  const v = (await gql(`query($id:ID!){ productVariant(id:$id){ inventoryItem{ id } } }`, { id: wariantId })).productVariant;
  const r = (await gql(`mutation($i:InventorySetQuantitiesInput!){ inventorySetQuantities(input:$i){ userErrors{message} } }`,
    { i: { name: 'available', reason: 'correction', ignoreCompareQuantity: true, quantities: [{ inventoryItemId: v.inventoryItem.id, locationId: lok, quantity: ile }] } })).inventorySetQuantities;
  if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
}

module.exports = { synchronizuj, godzinyZTekstu, oknoRezerwacji, DOMYSLNE_GODZINY, DOMYSLNE_SZTUK };

// ---- uruchomienie lokalne ----
if (require.main === module) {
  (async () => {
    const { gql, sklep } = await require('./polacz.js').polacz();
    console.log('Sklep: ' + sklep);
    await synchronizuj({ gql, proba: process.argv.includes('--proba') });
  })().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
}
