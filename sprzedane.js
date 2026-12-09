/*
  Licznik sprzedanych sztuk – Z pieca YEM. Uruchamiany w GitHub Actions po kontrola.js i lokalnie: node sprzedane.js [--proba]

  Liczy z prawdziwych zamówień Shopify z ostatnich 7 dni (bez anulowanych; zwroty i usunięte pozycje odpadają,
  bo liczy currentQuantity) sprzedane sztuki każdego „realnego” produktu oferty świątecznej:
  kopia odbiorowa i wysyłkowa (yem-swieta-wysylka-<id odbiorowej>) liczone razem, wszystkie warianty/terminy razem.

  Zapisuje w obu kopiach to samo:
  - yem.sprzedane        = S, prawdziwa sprzedaż (nie jest pokazywana na stronie),
  - yem.sprzedane_pokaz  = min(R, S), liczba X do napisu „Sprzedane w ostatnich 7 dniach: ponad X szt.” (nigdy więcej niż S).
  R = liczba rotacyjna: 3 stałe liczby 5–35 z uchwytu produktu odbiorowego (druga i trzecia różnią się od pierwszej
  najwyżej o 10), zmiana codziennie o północy czasu Warszawy (dzień 1, 2, 3, 1…).
  Strona pokazuje napis dopiero od X ≥ 5. Napis jest tylko w nieopublikowanym motywie „YEM – podgląd sprzedane”.

  Wymaga uprawnienia read_orders. Bez niego nic nie zapisuje i kończy się bez błędu (komunikat w logu).
*/
try { require('./_nowy-env.js'); } catch (e) { /* GitHub Actions: zmienne środowiska */ }

const KOLEKCJE_OFERTY = ['swieta', 'swieta-slone', 'swieta-wysylka-slodkie', 'swieta-wysylka-slone'];
const PREFIKS_KOPII = 'yem-swieta-wysylka-';
const DNI = 7;

/* Stałe 3 liczby z uchwytu (FNV-1a), bez losowania przy każdym wejściu. */
function liczbyRotacji(uchwyt) {
  let h = 2166136261;
  for (const z of uchwyt) { h ^= z.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const nast = () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0; return h; };
  const r1 = 5 + (nast() % 31);
  const od = Math.max(5, r1 - 10), doo = Math.min(35, r1 + 10);
  return [r1, od + (nast() % (doo - od + 1)), od + (nast() % (doo - od + 1))];
}

/* Numer dnia w czasie Warszawy (0, 1, 2 – rotacja). */
function dzienRotacji(teraz = new Date()) {
  const [r, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(teraz).split('-').map(Number);
  return Math.floor(Date.UTC(r, m - 1, d) / 86400000) % 3;
}

function doPokazania(uchwyt, S, teraz) {
  const R = liczbyRotacji(uchwyt)[dzienRotacji(teraz)];
  return Math.max(0, Math.min(R, S));
}

const Q_PRODUKTY = `query($k:String!,$po:String){ collectionByHandle(handle:$k){ products(first:100, after:$po){ pageInfo{hasNextPage endCursor} nodes{
  id handle title status
  s: metafield(namespace:"yem", key:"sprzedane"){ value }
  sp: metafield(namespace:"yem", key:"sprzedane_pokaz"){ value }
} } } }`;

const Q_ZAMOWIENIA = `query($q:String!,$po:String){ orders(first:50, after:$po, query:$q){ pageInfo{hasNextPage endCursor} nodes{
  name cancelledAt lineItems(first:100){ nodes{ currentQuantity product{ id } } }
} } }`;

async function sprzedane({ gql, teraz = new Date(), proba = false, log = console.log }) {
  // produkty oferty świątecznej
  const produkty = new Map();
  for (const k of KOLEKCJE_OFERTY) {
    let po = null;
    do {
      const { collectionByHandle: c } = await gql(Q_PRODUKTY, { k, po });
      if (!c) break;
      for (const p of c.products.nodes) produkty.set(p.id, p);
      po = c.products.pageInfo.hasNextPage ? c.products.pageInfo.endCursor : null;
    } while (po);
  }
  const idOdbiorowej = p => p.handle.startsWith(PREFIKS_KOPII) ? 'gid://shopify/Product/' + p.handle.slice(PREFIKS_KOPII.length) : p.id;

  // zamówienia z ostatnich 7 dni
  const od = new Date(teraz.getTime() - DNI * 86400000).toISOString();
  const S = new Map();
  let zamowien = 0, po = null;
  try {
    do {
      const { orders } = await gql(Q_ZAMOWIENIA, { q: `created_at:>=${od}`, po });
      for (const o of orders.nodes) {
        if (o.cancelledAt) continue;
        zamowien++;
        for (const l of o.lineItems.nodes) {
          const p = l.product && produkty.get(l.product.id);
          if (!p || !l.currentQuantity) continue;
          const klucz = idOdbiorowej(p);
          S.set(klucz, (S.get(klucz) || 0) + l.currentQuantity);
        }
      }
      po = orders.pageInfo.hasNextPage ? orders.pageInfo.endCursor : null;
    } while (po);
  } catch (e) {
    if (/ACCESS_DENIED|access/i.test(e.message)) {
      log('Sprzedane: brak uprawnienia read_orders w aplikacji Shopify – licznik nie działa, nic nie zapisano.');
      return { zapisano: 0, brakUprawnien: true };
    }
    throw e;
  }
  log(`Sprzedane: ${zamowien} zamówień z ${DNI} dni (od ${od}), ${produkty.size} produktów oferty świątecznej`);

  const zapis = [];
  for (const p of produkty.values()) {
    const klucz = idOdbiorowej(p);
    const odb = produkty.get(klucz);
    const s = S.get(klucz) || 0;
    const x = doPokazania(odb ? odb.handle : p.handle, s, teraz);
    log(`  ${p.title} (${p.handle}): sprzedane ${s}, pokaz ${x >= 5 ? 'ponad ' + x : '—'}`);
    if (String(s) !== p.s?.value) zapis.push({ ownerId: p.id, namespace: 'yem', key: 'sprzedane', type: 'number_integer', value: String(s) });
    if (String(x) !== p.sp?.value) zapis.push({ ownerId: p.id, namespace: 'yem', key: 'sprzedane_pokaz', type: 'number_integer', value: String(x) });
  }
  if (proba) { log(`Sprzedane (próba): do zapisu ${zapis.length} pól`); return { zapisano: 0 }; }
  for (let i = 0; i < zapis.length; i += 25) {
    const r = await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{ field message } } }`, { m: zapis.slice(i, i + 25) });
    if (r.metafieldsSet.userErrors.length) throw new Error('metafieldsSet: ' + JSON.stringify(r.metafieldsSet.userErrors));
  }
  log(`Sprzedane: zapisano ${zapis.length} pól`);
  return { zapisano: zapis.length };
}

module.exports = { sprzedane, liczbyRotacji, dzienRotacji, doPokazania };

if (require.main === module) {
  (async () => {
    const { gql, sklep } = await require('./polacz.js').polacz();
    console.log('Sklep: ' + sklep);
    await sprzedane({ gql, proba: process.argv.includes('--proba') });
  })().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
}
