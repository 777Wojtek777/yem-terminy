const assert = require('node:assert/strict');
const { test } = require('node:test');
const { sprzedane } = require('./sprzedane.js');

const teraz = new Date('2026-12-09T12:00:00.000Z');
const produkt = (i, handle = `produkt-${i}`, licznik = null) => ({
  id: `gid://shopify/Product/${i}`, handle, licznik,
});
const zamowienie = (id, pola = {}) => ({
  id, createdAt: '2026-12-09T11:00:00Z', updatedAt: '2026-12-09T11:01:00Z',
  cancelledAt: null, test: false, displayFinancialStatus: 'PAID', ...pola,
});
const pozycja = (id, p, quantity, currentQuantity = quantity) => ({
  id, quantity, currentQuantity, product: p && { id: p.id },
});
const strona = (nodes, endCursor = null) => ({ nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } });
const zwrot = (id, pozycja, quantity, cursor = id) => ({
  cursor, node: { id, quantity, lineItem: { id: pozycja } },
});

test('sumuje warianty i kopie odbioru z wysyłką, stronicuje i zapisuje jawne zera', async () => {
  const odbior = produkt(1, 'odbior', { compareDigest: 'istniejace-pole' });
  const wysylka = produkt(2, 'yem-swieta-wysylka-1');
  const samodzielny = produkt(3);
  const a = zamowienie('a', { displayFinancialStatus: 'PARTIALLY_REFUNDED' });
  const b = zamowienie('b', { createdAt: '2026-12-08T12:00:00Z' });
  const usunieta = pozycja('usunieta', odbior, 3, 0);
  const zwracana = pozycja('zwracana', odbior, 5, 3);
  const edytowana = pozycja('edytowana', samodzielny, 8, 3);
  const refundowanaBezZmiany = pozycja('osobny-zwrot', wysylka, 3);
  const dlaZwrotu = { updatedAt: a.updatedAt, refunds: [{ id: 'r' }, { id: 'r' }, { id: 's' }] };
  const produkty = [odbior, wysylka, samodzielny, ...Array.from({ length: 25 }, (_, i) => produkt(i + 4))];
  const zapisy = [];
  const odczyty = [];
  const gql = async (q, vars) => {
    odczyty.push([q, vars]);
    if (q.includes('ProduktySprzedaz')) {
      return { products: vars.po ? strona(produkty.slice(1)) : strona([odbior], 'p2') };
    }
    if (q.includes('ZamowieniaSprzedaz')) {
      assert.equal(vars.q, 'created_at:>="2026-12-08T12:00:00.000Z" created_at:<"2026-12-09T12:00:00.000Z"');
      assert.doesNotMatch(q, /customer|email|address|phone|name/i);
      return { orders: vars.po ? strona([a, b]) : strona([
        a, zamowienie('za-stare', { createdAt: '2026-12-08T11:59:59Z' }),
        zamowienie('za-nowe', { createdAt: '2026-12-09T12:00:00Z' }),
        zamowienie('test', { test: true }),
        zamowienie('anulowane', { cancelledAt: '2026-12-09T11:15:00Z' }),
        zamowienie('pending', { displayFinancialStatus: 'PENDING' }),
        zamowienie('refunded', { displayFinancialStatus: 'REFUNDED' }),
        zamowienie('brak-statusu', { displayFinancialStatus: null }),
      ], 'z2') };
    }
    if (q.includes('PozycjeSprzedaz')) {
      if (vars.id === 'b') return { order: {
        updatedAt: b.updatedAt, refunds: [],
        lineItems: strona([pozycja('zwykly', samodzielny, 2), pozycja('reczna', null, 9)]),
      } };
      assert.equal(vars.id, 'a');
      return { order: { ...dlaZwrotu, lineItems: vars.po ?
        strona([zwracana, refundowanaBezZmiany, edytowana, pozycja('drugi-wariant', wysylka, 1)]) :
        strona([usunieta, zwracana], 'l2') } };
    }
    if (q.includes('PozycjeZwrotu')) {
      const wpis = zwrot('rl', zwracana.id, 2);
      const edges = vars.id === 's' ? [zwrot('rl3', refundowanaBezZmiany.id, 1)] :
        (vars.po ? [wpis, zwrot('rl2', usunieta.id, 3), zwrot(null, edytowana.id, 1, 'x')] : [wpis]);
      return { node: { refundLineItems: {
        edges, pageInfo: { hasNextPage: vars.id === 'r' && !vars.po, endCursor: 'rl2' },
      } } };
    }
    assert.ok(q.includes('ZapisSprzedazy'));
    zapisy.push(vars.m);
    return { metafieldsSet: { metafields: vars.m.map(() => ({ id: 'm' })), userErrors: [] } };
  };

  assert.deepEqual(await sprzedane({ gql, teraz, log() {} }), { zapisano: 28 });
  assert.deepEqual(zapisy.map(m => m.length), [25, 3]);
  const pola = zapisy.flat();
  assert.deepEqual(pola.map(p => JSON.parse(p.value).count), [6, 6, 5, ...new Array(25).fill(0)]);
  assert.ok(pola.every(p => p.type === 'json' && p.namespace === 'yem' && p.key === 'sprzedane_24h' &&
    JSON.parse(p.value).asOf === teraz.toISOString()));
  assert.equal(pola[0].compareDigest, 'istniejace-pole');
  assert.equal(pola[1].compareDigest, null);
  assert.deepEqual(odczyty.filter(([q]) => q.includes('PozycjeSprzedaz')).map(([, v]) => v.id), ['a', 'a', 'b']);
  assert.deepEqual(odczyty.filter(([q]) => q.includes('PozycjeZwrotu')).map(([, v]) => v.id), ['r', 'r', 's']);
});

test('brak uprawnień, urwane dane i powtarzający się kursor zatrzymują zapis', async () => {
  for (const [odczyt, komunikat] of [
    [() => { throw new Error('ACCESS_DENIED'); }, /read_orders/],
    [() => ({ orders: null }), /niepełna odpowiedź/],
    [() => ({ orders: strona([], 'ten-sam-kursor') }), /stronicowanie/],
    [q => q.includes('ZamowieniaSprzedaz') ? { orders: strona([zamowienie('a')]) } :
      { order: { updatedAt: 'inne', refunds: [], lineItems: strona([]) } }, /zamówienie zmieniło/],
  ]) {
    const gql = async q => {
      if (q.includes('ProduktySprzedaz')) return { products: strona([produkt(1)]) };
      assert.doesNotMatch(q, /mutation/);
      return odczyt(q);
    };
    await assert.rejects(() => sprzedane({ gql, teraz, log() {} }), komunikat);
  }
});

test('pełny pusty odczyt zamówień daje zero, próba wykonuje wyłącznie odczyt', async () => {
  const gql = async (q, vars) => {
    if (q.includes('ProduktySprzedaz')) return { products: strona([produkt(1)]) };
    if (q.includes('ZamowieniaSprzedaz')) return { orders: strona([]) };
    assert.deepEqual(JSON.parse(vars.m[0].value), { count: 0, asOf: teraz.toISOString() });
    return { metafieldsSet: { metafields: [{ id: 'm' }], userErrors: [] } };
  };
  assert.deepEqual(await sprzedane({ gql, teraz, log() {} }), { zapisano: 1 });
  const tylkoOdczyt = (q, vars) => {
    assert.doesNotMatch(q, /mutation/);
    return gql(q, vars);
  };
  assert.deepEqual(await sprzedane({ gql: tylkoOdczyt, teraz, proba: true, log() {} }), { zapisano: 0 });
});

test('błąd zapisu pola zwraca błąd całego przebiegu', async () => {
  const gql = async q => {
    if (q.includes('ProduktySprzedaz')) return { products: strona([produkt(1)]) };
    if (q.includes('ZamowieniaSprzedaz')) return { orders: strona([]) };
    return { metafieldsSet: { metafields: [], userErrors: [{ code: 'STALE_OBJECT' }] } };
  };
  await assert.rejects(() => sprzedane({ gql, teraz, log() {} }), /Shopify odrzuciło partię zapisu/);
});
