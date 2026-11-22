// Jednorazowo: wszystkie warianty wypieków i oferty świątecznej bez wysyłki (odbiór w sklepie).
(async () => {
  const { gql } = await require('./polacz.js').polacz();
  for (const k of ['wypieki', 'swieta']) {
    const c = (await gql(`query($k:String!){ collectionByHandle(handle:$k){ products(first:50){ nodes{ id title variants(first:250){ nodes{ id inventoryItem{ requiresShipping } } } } } } }`, { k })).collectionByHandle;
    if (!c) continue;
    for (const p of c.products.nodes) {
      const v = p.variants.nodes.filter(x => x.inventoryItem.requiresShipping).map(x => ({ id: x.id, inventoryItem: { requiresShipping: false } }));
      if (!v.length) continue;
      const r = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$p, variants:$v){ userErrors{message} } }`, { p: p.id, v })).productVariantsBulkUpdate;
      console.log(`${p.title}: bez wysyłki ${v.length} ${r.userErrors.length ? JSON.stringify(r.userErrors) : ''}`);
    }
  }
})().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
