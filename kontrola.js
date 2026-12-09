/*
  Kontrola spójności – Z pieca YEM. Tylko czyta (nic nie zmienia). Uruchamiana w GitHub Actions po terminy.js
  (błąd = czerwony przebieg = mail z GitHuba) i lokalnie: node kontrola.js

  Sprawdza każdy produkt z kolekcji wypieki / swieta / swieta-slone / swieta-wysylka-slodkie / swieta-wysylka-slone
  (aktywny – błędy, szkic – pomijany):
  - oferta główna i świąteczna to osobne produkty; kopia wysyłkowa ma tag yem-swieta-podzielona-pula, pole yem.wysylka
    zgodne z kolekcją i stan wyłącznie we właściwej lokalizacji,
  - wspólna pula połówek: cały = dwie połówki, spójne pule,
  - terminy (warianty „Odbiór”) zgadzają się z polami produktu: są wszystkie, których produkt chce, i nie ma nadmiarowych,
  - każdy aktywny termin: SKU ODB-…, śledzony stan, „nie sprzedawaj bez stanu”, fizyczny wariant dla odbioru Shopify, pole yem.pula, zostało ≤ pula,
  - cena: ta sama wersja (np. „pół / bez glutenu”) ma tę samą cenę w każdym terminie,
  - alergeny: ta sama wersja ma tę samą wartość pola yem.alergeny w każdym terminie,
  - informacyjnie: pula terminu inna niż z pól produktu (np. pani zmieniła jeden dzień) – to nie błąd.
*/
try { require('./_nowy-env.js'); } catch (e) { /* GitHub Actions: zmienne środowiska */ }
const { terminyProduktu, oknoRezerwacji, zaplanowanePule, wariantyPolowek, powiazaniePolowek, KOLEKCJE, KOLEKCJE_WYSYLKI, REZERWACJE_RECZNE, LOKALIZACJA_ODBIORU, LOKALIZACJA_WYSYLKI, WYMAGA_WYSYLKI, slug, SKU_TERMINU } = require('./terminy.js');
const OPCJA = 'Odbiór';

const Q = `query($k:String!, $po:String){ collectionByHandle(handle:$k){ products(first:50, after:$po){ pageInfo{hasNextPage endCursor} nodes{
  id title handle status tags options{ name }
  godziny: metafield(namespace:"yem", key:"godziny_odbioru"){ value }
  porcje: metafield(namespace:"yem", key:"porcje"){ value }
  daty: metafield(namespace:"yem", key:"daty_odbioru"){ value }
  sztukDzien: metafield(namespace:"yem", key:"sztuk_na_dzien"){ value }
  puleTerminow: metafield(namespace:"yem", key:"pule_terminow"){ value }
  pulaPolowek: metafield(namespace:"yem", key:"pula_polowek"){ value }
  zamowieniaDo: metafield(namespace:"yem", key:"zamowienia_do"){ value }
  wysylka: metafield(namespace:"yem", key:"wysylka"){ value }
  variants(first:250){ nodes{ sku title price inventoryQuantity inventoryPolicy selectedOptions{ name value }
    inventoryItem{ tracked requiresShipping } pula: metafield(namespace:"yem", key:"pula"){ value }
    alergeny: metafield(namespace:"yem", key:"alergeny"){ value } } }
} } } }`;

const Q_STANY = `query($id:ID!,$po:String){ product(id:$id){ variants(first:30,after:$po){ pageInfo{hasNextPage endCursor} nodes{ sku inventoryItem{
  inventoryLevels(first:3){ pageInfo{hasNextPage} nodes{ location{id} } }
} } } } }`;

async function kontrola(gql, log = console.log) {
  const produkty = new Map();
  for (const k of [...KOLEKCJE, ...KOLEKCJE_WYSYLKI]) for (let po = null; ;) {
    const c = (await gql(Q, { k, po })).collectionByHandle;
    if (!c) break;
    for (const p of c.products.nodes) {
      if (!produkty.has(p.id)) produkty.set(p.id, { ...p, kolekcja: k, kolekcje: [] });
      produkty.get(p.id).kolekcje.push(k);
    }
    if (!c.products.pageInfo.hasNextPage) break;
    po = c.products.pageInfo.endCursor;
  }
  const okno = oknoRezerwacji();
  const d0 = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date()).replace(/-/g, '');
  const bledy = [], info = [];
  let aktywne = 0;
  for (const p of produkty.values()) {
    if (p.status !== 'ACTIVE') continue;
    aktywne++;
    const e = [];
    const W = p.variants.nodes;
    const wys = WYMAGA_WYSYLKI(p, p.kolekcja);
    const kopiaWysylkowa = p.kolekcje.some(k => KOLEKCJE_WYSYLKI.includes(k));
    const podzielonaPula = p.tags.includes(REZERWACJE_RECZNE);
    if (p.kolekcje.includes('wypieki') && (p.kolekcje.includes('swieta') || p.kolekcje.includes('swieta-slone'))) {
      e.push('główna i świąteczna oferta wymagają osobnych produktów');
    }
    if (kopiaWysylkowa && !podzielonaPula) e.push('brak oznaczenia podzielonej puli');
    if (podzielonaPula || kopiaWysylkowa) {
      if (p.kolekcje.includes('wypieki') || (kopiaWysylkowa && p.kolekcje.length !== 1)) e.push('produkt należy do niezgodnych kolekcji');
      if ((p.wysylka?.value === 'true') !== kopiaWysylkowa) e.push('pole wysyłka nie odpowiada kolekcji');
      const lokalizacja = kopiaWysylkowa ? LOKALIZACJA_WYSYLKI : LOKALIZACJA_ODBIORU;
      for (let po = null; ;) {
        const { product } = await gql(Q_STANY, { id: p.id, po });
        for (const v of product.variants.nodes) {
          const poziomy = v.inventoryItem.inventoryLevels;
          if (poziomy.pageInfo.hasNextPage || poziomy.nodes.length !== 1 || poziomy.nodes[0].location.id !== lokalizacja) {
            e.push(`${v.sku}: wariant musi być przypisany wyłącznie do właściwej lokalizacji`);
          }
        }
        if (!product.variants.pageInfo.hasNextPage) break;
        po = product.variants.pageInfo.endCursor;
      }
    }
    if (!p.options.some(o => o.name === OPCJA)) e.push('brak opcji „Odbiór” (terminy.js doda ją przy najbliższym przebiegu)');
    const wersjaV = v => (v.selectedOptions || []).filter(o => o.name !== OPCJA && o.name !== 'Title').map(o => o.value).join(' / ');
    const wersje = [...new Set(W.map(wersjaV))];
    const { chce } = terminyProduktu(p, okno, +d0, () => {});
    const wspolnaPula = p.pulaPolowek?.value != null;
    let plan = {};
    try { plan = zaplanowanePule(p); } catch (blad) { e.push(blad.message); }
    const oczek = new Map();
    for (const [s, t] of chce) for (const w of wersje) {
      const sku = w ? s + '/' + slug(w) : s;
      const pula = plan[wspolnaPula ? s : sku] ?? t.ile;
      oczek.set(sku, { ...t, ile: wspolnaPula && slug(w) === 'caly' ? Math.floor(pula / 2) : pula });
    }
    if (wspolnaPula) {
      if (p.porcje?.value || p.daty?.value || !/^\d+$/.test(p.pulaPolowek.value)) e.push('wspólna pula wymaga dziennych terminów bez porcji');
      if (wersje.length !== 2 || !wersje.every(w => ['caly', 'pol'].includes(slug(w)))) e.push('wspólna pula wymaga rozmiarów cały i pół');
      const warianty = await wariantyPolowek(gql, p.id);
      for (const s of chce.keys()) {
        const caly = warianty.get(s + '/caly'), pol = warianty.get(s + '/pol');
        if (!caly || !pol || !caly.requiresComponents || pol.requiresComponents || !powiazaniePolowek(caly, pol)) {
          e.push(`${s}: brak wspólnego stanu (cały musi zużywać dwie połówki)`);
          continue;
        }
        if (Number(caly.pula?.value) !== Math.floor(Number(pol.pula?.value) / 2)) e.push(`${s}: pule całego i połówki są niespójne`);
      }
    }
    const sa = new Set(W.map(v => v.sku));
    const brak = [...oczek.keys()].filter(s => !sa.has(s));
    // Nadmiar dozwolony tylko jako „uśpiona” wersja: jedyny wariant wersji bez terminów, ze stanem 0.
    const nadm = W.filter(v => !oczek.has(v.sku)).filter(v => {
      const w = wersjaV(v);
      const usp = ![...oczek.keys()].some(s => (s.split('/')[1] || '') === (w ? slug(w) : '')) && W.filter(x => wersjaV(x) === w).length === 1 && v.inventoryQuantity === 0;
      return !usp;
    });
    if (brak.length) e.push('brak terminów: ' + brak.join(', '));
    if (nadm.length) e.push('nadmiarowe terminy: ' + nadm.map(v => v.sku || v.title).join(', '));
    if (!oczek.size && !W.some(v => v.inventoryQuantity > 0)) info.push(`${p.title.slice(0, 60)}: brak terminów w oknie (np. zamawianie zakończone)`);
    const ceny = new Map();
    const alergeny = new Map();
    for (const v of W) {
      const s = v.sku || '(bez SKU)';
      if (!SKU_TERMINU.test(v.sku || '')) e.push(`${v.title}: SKU „${s}” nie jest terminem`);
      if (!v.inventoryItem.tracked) e.push(`${s}: stan nieśledzony`);
      if (v.inventoryPolicy !== 'DENY') e.push(`${s}: sprzedaż bez stanu włączona`);
      if (v.inventoryItem.requiresShipping !== wys) e.push(`${s}: typ produktu powinien być ${wys ? 'fizyczny' : 'niefizyczny'}`);
      const pula = v.pula && v.pula.value != null ? parseInt(v.pula.value, 10) : null;
      if (pula === null && oczek.has(v.sku)) e.push(`${s}: brak pola yem.pula`);
      if (pula !== null && v.inventoryQuantity > pula) e.push(`${s}: zostało ${v.inventoryQuantity} > pula ${pula}`);
      const t = oczek.get(v.sku);
      if (t && pula !== null && pula !== t.ile) info.push(`${p.title.slice(0, 50)} ${s}: pula ${pula}, z pól produktu ${t.ile} (zmiana jednego dnia?)`);
      const w = wersjaV(v);
      if (!ceny.has(w)) ceny.set(w, new Set());
      ceny.get(w).add(v.price);
      if (!alergeny.has(w)) alergeny.set(w, new Map());
      const wartosc = v.alergeny?.value.trim() || '';
      const terminy = alergeny.get(w);
      if (!terminy.has(wartosc)) terminy.set(wartosc, []);
      terminy.get(wartosc).push(v.sku || v.title);
    }
    for (const [w, c] of ceny) if (c.size > 1) e.push(`różne ceny wersji „${w || 'jedyna'}”: ${[...c].join(' / ')}`);
    for (const [w, terminy] of alergeny) {
      if (terminy.size < 2) continue;
      const roznice = [...terminy].map(([a, sku]) => `„${a || '(brak pola)'}” (${sku.join(', ')})`);
      e.push(`różne alergeny wersji „${w || 'jedyna'}”: ${roznice.join(' / ')}`);
    }
    if (e.length) bledy.push(`✗ ${p.title}\n    ` + e.join('\n    '));
  }
  log(`Kontrola: ${aktywne} aktywnych produktów, błędów: ${bledy.length}`);
  bledy.forEach(b => log(b));
  if (info.length) log('Informacyjnie:\n  ' + info.join('\n  '));
  return bledy;
}

module.exports = { kontrola };

if (require.main === module) {
  (async () => {
    const { gql } = await require('./polacz.js').polacz();
    const bledy = await kontrola(gql);
    if (bledy.length) process.exit(1);
  })().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
}
