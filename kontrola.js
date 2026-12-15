if(!process.env.GITHUB_ACTIONS)require('./_nowy-env.js');
// Kontrola spójności produktów dowozu i ich terminów.
const { czesci } = require('./terminy-warszawa.js');
const { terminyProduktu, oknoRezerwacji, zaplanowanePule, wariantyPolowek, powiazaniePolowek, KOLEKCJE, godzinyZTekstu, DOMYSLNE_GODZINY, WYMAGA_WYSYLKI, slug, SKU_TERMINU } = require('./terminy.js');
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



async function kontrola(gql, log = console.log, teraz = new Date()) {
  const produkty = new Map();
  for (const k of KOLEKCJE) for (let po = null; ;) {
    const c = (await gql(Q, { k, po })).collectionByHandle;
    if (!c) break;
    for (const p of c.products.nodes) {
      if (!produkty.has(p.id)) produkty.set(p.id, { ...p, kolekcja: k, kolekcje: [] });
      produkty.get(p.id).kolekcje.push(k);
    }
    if (!c.products.pageInfo.hasNextPage) break;
    po = c.products.pageInfo.endCursor;
  }
  const okno = oknoRezerwacji(teraz);
  const dzis = czesci(teraz);
  const d0 = dzis.rok * 10000 + dzis.mies * 100 + dzis.dzien;
  const bledy = [], info = [];
  let aktywne = 0;
  for (const p of produkty.values()) {
    if (p.status !== 'ACTIVE') continue;
    aktywne++;
    const e = [];
    const W = p.variants.nodes;
    const wys = WYMAGA_WYSYLKI(p, p.kolekcja);
    try {
      const godziny = godzinyZTekstu(p.godziny?.value || DOMYSLNE_GODZINY);
      if ([2, 3, 4, 5].some(d => !godziny[d]?.length)) {
        e.push('dostępność produktu musi obejmować wszystkie dni od wtorku do piątku');
      }
    } catch (blad) { e.push(blad.message); }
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
    if (brak.length) e.push('brak terminów: ' + brak.join(', '));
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
      if (!oczek.has(v.sku)) continue; // zachowany termin poza oknem może mieć historyczną cenę i alergeny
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
    const teraz=new Date(); const { gql, sklep } = await require('./polacz.js').polacz();
    if(sklep!=='g3cq0w-rk.myshopify.com')throw Error('Zły sklep');console.log('Sklep: ' + sklep);
    const bledy = await kontrola(gql, console.log, teraz);
    if (bledy.length) process.exit(1);
  })().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
}
