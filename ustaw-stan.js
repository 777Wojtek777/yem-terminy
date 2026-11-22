// Ustawia limit we wszystkich wypiekach i ofercie świątecznej: node ustaw-stan.js 999
(async () => {
  const ile = parseInt(process.argv[2], 10);
  if (!(ile >= 0)) throw new Error('Podaj liczbę, np. node ustaw-stan.js 999');
  const { gql } = await require('./polacz.js').polacz();
  const lok = (await gql('{ locations(first:1){ nodes{ id } } }')).locations.nodes[0].id;
  for (const k of ['wypieki', 'swieta']) {
    const c = (await gql(`query($k:String!){ collectionByHandle(handle:$k){ products(first:50){ nodes{ id title
      d: metafield(namespace:"yem", key:"daty_odbioru"){ value } variants(first:250){ nodes{ inventoryItem{ id } } } } } } }`, { k })).collectionByHandle;
    if (!c) continue;
    for (const p of c.products.nodes) {
      const key = p.d && p.d.value ? 'sztuk_na_dzien' : 'sztuk_na_godzine';
      const m = (await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{message} } }`,
        { m: [{ ownerId: p.id, namespace: 'yem', key, type: 'number_integer', value: String(ile) }] })).metafieldsSet;
      if (m.userErrors.length) throw new Error(JSON.stringify(m.userErrors));
      const q = p.variants.nodes.map(v => ({ inventoryItemId: v.inventoryItem.id, locationId: lok, quantity: ile }));
      const r = (await gql(`mutation($i:InventorySetQuantitiesInput!){ inventorySetQuantities(input:$i){ userErrors{message} } }`,
        { i: { name: 'available', reason: 'correction', ignoreCompareQuantity: true, quantities: q } })).inventorySetQuantities;
      if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
      console.log(`${p.title}: ${q.length} wariantów = ${ile}`);
    }
  }
})().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
