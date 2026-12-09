/*
  Sprzedaż netto z zamówień utworzonych w ostatnich 24 godzinach.
  Zapisuje yem.sprzedane_24h na wszystkich produktach. Kopie świąteczne
  odbioru i wysyłki mają wspólną sumę ze wszystkich wariantów.
  Uruchom node sprzedane.js --proba, żeby zweryfikować odczyt bez zapisu.
*/

const SKLEP = 'g3cq0w-rk.myshopify.com';
const DOBA = 24 * 60 * 60 * 1000;
const STATUSY = new Set(['PAID', 'PARTIALLY_REFUNDED']);
const PAGE_INFO = 'pageInfo { hasNextPage endCursor }';

const Q_PRODUKTY = `query ProduktySprzedaz($po: String) {
  products(first: 100, after: $po) {
    ${PAGE_INFO}
    nodes {
      id handle
      licznik: metafield(namespace: "yem", key: "sprzedane_24h") { compareDigest }
    }
  }
}`;

const Q_ZAMOWIENIA = `query ZamowieniaSprzedaz($q: String!, $po: String) {
  orders(first: 50, after: $po, query: $q, sortKey: CREATED_AT) {
    ${PAGE_INFO}
    nodes { id createdAt updatedAt cancelledAt test displayFinancialStatus }
  }
}`;

const Q_POZYCJE = `query PozycjeSprzedaz($id: ID!, $po: String) {
  order(id: $id) {
    updatedAt
    refunds { id }
    lineItems(first: 100, after: $po) {
      ${PAGE_INFO}
      nodes { id quantity currentQuantity product { id } }
    }
  }
}`;

const Q_ZWROTY = `query PozycjeZwrotu($id: ID!, $po: String) {
  node(id: $id) {
    ... on Refund {
      refundLineItems(first: 100, after: $po) {
        ${PAGE_INFO}
        edges { cursor node { id quantity lineItem { id } } }
      }
    }
  }
}`;

const M_ZAPIS = `mutation ZapisSprzedazy($m: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $m) { metafields { id } userErrors { code } }
}`;

async function* strony(pobierz, opis, pole = 'nodes') {
  const kursory = new Set();
  let po = null;
  do {
    const strona = await pobierz(po);
    if (!Array.isArray(strona?.[pole]) || typeof strona.pageInfo?.hasNextPage !== 'boolean') {
      throw new Error(`Sprzedane: niepełna odpowiedź Shopify (${opis}).`);
    }
    yield* strona[pole];
    if (!strona.pageInfo.hasNextPage) return;
    po = strona.pageInfo.endCursor;
    if (!po || kursory.has(po)) {
      throw new Error(`Sprzedane: niepełne stronicowanie Shopify (${opis}).`);
    }
    kursory.add(po);
  } while (po);
}

function poprawnaIlosc(n) {
  return Number.isSafeInteger(n) && n >= 0;
}

async function obliczZamowienie(gql, zamowienie, uchwyty, sumy) {
  const zwroty = new Set();
  const pozycje = new Map();
  for await (const pozycja of strony(async po => {
    const wynik = await gql(Q_POZYCJE, { id: zamowienie.id, po });
    const zam = wynik?.order;
    if (!zam || zam.updatedAt !== zamowienie.updatedAt || !Array.isArray(zam.refunds)) {
      throw new Error('Sprzedane: niepełne dane lub zamówienie zmieniło się podczas odczytu.');
    }
    for (const zwrot of zam.refunds) {
      if (!zwrot?.id) throw new Error('Sprzedane: brakuje identyfikatora zwrotu.');
      zwroty.add(zwrot.id);
    }
    return zam.lineItems;
  }, 'pozycje zamówienia')) {
    if (!pozycja?.id || !poprawnaIlosc(pozycja.quantity) || !poprawnaIlosc(pozycja.currentQuantity) ||
        pozycja.currentQuantity > pozycja.quantity || !Object.hasOwn(pozycja, 'product')) {
      throw new Error('Sprzedane: niepełne dane pozycji zamówienia.');
    }
    pozycje.set(pozycja.id, pozycja);
  }

  const zwrocone = new Map();
  const pozycjeZwrotow = new Set();
  for (const id of zwroty) {
    for await (const wpis of strony(async po => {
      const wynik = await gql(Q_ZWROTY, { id, po });
      return wynik?.node?.refundLineItems;
    }, 'pozycje zwrotu', 'edges')) {
      const linia = wpis?.node;
      const pozycja = linia?.lineItem?.id;
      if (!pozycja || !poprawnaIlosc(linia.quantity) || !wpis.cursor) {
        throw new Error('Sprzedane: niepełne dane pozycji zwrotu.');
      }
      const klucz = linia.id || `${id}:${wpis.cursor}`;
      if (pozycjeZwrotow.has(klucz)) continue;
      pozycjeZwrotow.add(klucz);
      zwrocone.set(pozycja, (zwrocone.get(pozycja) || 0) + linia.quantity);
    }
  }

  for (const pozycja of pozycje.values()) {
    const uchwyt = uchwyty.get(pozycja.product?.id);
    if (!uchwyt) {
      // Pozycja ręczna lub produkt skasowany może nie mieć powiązanego produktu.
      if (pozycja.product !== null) throw new Error('Sprzedane: produktu z zamówienia brakuje w katalogu.');
      continue;
    }
    // currentQuantity już uwzględnia zwroty i usunięcia. Zwroty ograniczają
    // wynik od strony quantity (wartości brutto) bez ponownego odejmowania.
    const poZwrotach = pozycja.quantity - (zwrocone.get(pozycja.id) || 0);
    const count = Math.max(0, Math.min(pozycja.currentQuantity, poZwrotach));
    sumy.set(uchwyt, (sumy.get(uchwyt) || 0) + count);
  }
}

async function sprzedane({ gql, teraz = new Date(), proba = false, log = console.log }) {
  const asOf = teraz.toISOString();
  const start = new Date(teraz.getTime() - DOBA);
  const q = `created_at:>="${start.toISOString()}" created_at:<"${asOf}"`;

  const produkty = new Map();
  for await (const p of strony(async po => (await gql(Q_PRODUKTY, { po }))?.products, 'produkty')) {
    if (!p?.id || !p.handle || (p.licznik !== null && typeof p.licznik?.compareDigest !== 'string')) {
      throw new Error('Sprzedane: niepełne dane katalogu produktów.');
    }
    produkty.set(p.id, p);
  }
  if (!produkty.size) throw new Error('Sprzedane: pusty katalog produktów.');

  const uchwyty = new Map();
  for (const p of produkty.values()) {
    const kopia = /^yem-swieta-wysylka-(\d+)$/.exec(p.handle);
    const odbior = kopia && produkty.get(`gid://shopify/Product/${kopia[1]}`);
    uchwyty.set(p.id, odbior?.handle || p.handle);
  }

  const zamowienia = new Set();
  const sumy = new Map();
  let policzono = 0;
  try {
    for await (const zam of strony(async po => (await gql(Q_ZAMOWIENIA, { q, po }))?.orders, 'zamówienia')) {
      const utworzone = Date.parse(zam?.createdAt);
      if (!zam?.id || !Number.isFinite(utworzone) || !zam.updatedAt ||
          !Object.hasOwn(zam, 'cancelledAt') || typeof zam.test !== 'boolean' ||
          (zam.displayFinancialStatus !== null && typeof zam.displayFinancialStatus !== 'string')) {
        throw new Error('Sprzedane: niepełne dane zamówienia.');
      }
      if (zamowienia.has(zam.id)) continue;
      zamowienia.add(zam.id);
      if (utworzone < start.getTime() || utworzone >= teraz.getTime() ||
          zam.cancelledAt || zam.test || !STATUSY.has(zam.displayFinancialStatus)) continue;
      await obliczZamowienie(gql, zam, uchwyty, sumy);
      policzono++;
    }
  } catch (e) {
    if (/ACCESS_DENIED|access denied|protected customer data/i.test(e.message)) {
      throw new Error('Sprzedane: brak dostępu do zamówień Shopify. Sprawdź uprawnienie read_orders.');
    }
    throw e;
  }

  const zapis = Array.from(produkty.values(), p => ({
    ownerId: p.id,
    namespace: 'yem',
    key: 'sprzedane_24h',
    type: 'json',
    compareDigest: p.licznik?.compareDigest ?? null,
    value: JSON.stringify({ count: sumy.get(uchwyty.get(p.id)) || 0, asOf }),
  }));
  log(`Sprzedane: ${policzono} opłaconych zamówień z 24 godzin, ${produkty.size} produktów.`);
  if (proba) {
    log(`Sprzedane (próba): przygotowano ${zapis.length} pól, zapisano 0.`);
    return { zapisano: 0 };
  }
  for (let i = 0; i < zapis.length; i += 25) {
    const m = zapis.slice(i, i + 25);
    const { metafieldsSet: wynik } = (await gql(M_ZAPIS, { m })) || {};
    if (wynik?.userErrors?.length) {
      throw new Error(`Sprzedane: Shopify odrzuciło partię zapisu (${wynik.userErrors.map(e => e.code).join(', ')}).`);
    }
    if (!Array.isArray(wynik?.userErrors) || wynik.metafields?.length !== m.length) {
      throw new Error('Sprzedane: Shopify nie potwierdziło zapisu całej partii.');
    }
  }
  log(`Sprzedane: zapisano ${zapis.length} pól.`);
  return { zapisano: zapis.length };
}

module.exports = { sprzedane };

if (require.main === module) {
  (async () => {
    try {
      require('./_nowy-env.js');
    } catch (e) {
      if (e.code !== 'MODULE_NOT_FOUND') throw e;
    }
    const { gql, sklep } = await require('./polacz.js').polacz();
    if (sklep !== SKLEP) throw new Error('Sprzedane: połączenie wskazuje inny sklep niż YEM.');
    console.log('Sklep: ' + sklep);
    if (process.argv.includes('--jesli-uprawnione')) {
      const { currentAppInstallation } = await gql('{ currentAppInstallation { accessScopes { handle } } }');
      if (!currentAppInstallation.accessScopes.some(scope => scope.handle === 'read_orders')) {
        console.warn('::warning::Licznik 24 h pominięty: aplikacja czeka na dostęp read_orders.');
        return;
      }
    }
    await sprzedane({ gql, proba: process.argv.includes('--proba') });
  })().catch(e => {
    console.error('BŁĄD: ' + e.message);
    process.exitCode = 1;
  });
}
