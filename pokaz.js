// Podgląd: warianty (termin, SKU, stan) wypieków i oferty świątecznej.
(async () => {
  const { gql } = await require('./polacz.js').polacz();
  for (const k of ['wypieki', 'swieta']) {
    const c = (await gql(`query($k:String!){ collectionByHandle(handle:$k){ products(first:50){ nodes{ title options{ name optionValues{ name } } variants(first:250){ nodes{ title sku inventoryQuantity inventoryPolicy price inventoryItem{ requiresShipping } } } } } } }`, { k })).collectionByHandle;
    if (!c) continue;
    for (const p of c.products.nodes) {
      const v = p.variants.nodes;
      console.log(`${p.title} [${p.options.map(o => o.name + ':' + o.optionValues.length).join(', ')}] – ${v.length} wariantów, ${v[0].price} zł`);
      console.log('   ' + v.map(x => `${x.title}=${x.inventoryQuantity}${x.inventoryItem.requiresShipping ? '!wys' : ''}${x.inventoryPolicy !== 'DENY' ? '!' + x.inventoryPolicy : ''}`).join(' | '));
    }
  }
})().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
