// Eksport wszystkiego, co trzeba odtworzyć na nowym sklepie: produkty (bez wariantów terminów), kolekcje, strony, menu, polityki.
// node eksport.js  ->  ../eksport-sklepu-yem.json
const fs = require('fs'), path = require('path');
(async () => {
  const { gql, sklep } = await require('./polacz.js').polacz();
  const prod = (await gql(`{ products(first:100){ nodes{ handle title status productType vendor descriptionHtml tags
    collections(first:10){ nodes{ handle } }
    media(first:10){ nodes{ ... on MediaImage{ alt image{ url } } } }
    variants(first:1){ nodes{ price } }
    metafields(first:20, namespace:"yem"){ nodes{ key type value } } } } }`)).products.nodes
    .map(p => ({ ...p, cena: p.variants.nodes[0] && p.variants.nodes[0].price, variants: undefined,
      collections: p.collections.nodes.map(c => c.handle), media: p.media.nodes.filter(m => m.image).map(m => ({ alt: m.alt, url: m.image.url })),
      metafields: p.metafields.nodes }));
  const kol = (await gql(`{ collections(first:50){ nodes{ handle title descriptionHtml } } }`)).collections.nodes;
  const strony = (await gql(`{ pages(first:50){ nodes{ handle title body isPublished } } }`)).pages.nodes;
  let menu = [];
  try { menu = (await gql(`{ menus(first:20){ nodes{ handle title items{ title url items{ title url } } } } }`)).menus.nodes; } catch (e) { menu = 'brak dostępu: ' + e.message.slice(0, 80); }
  const sklepInfo = (await gql(`{ shop{ name email currencyCode ianaTimezone shopPolicies{ type title body } } locations(first:5){ nodes{ name address{ address1 address2 city zip countryCode } } } }`));
  const plik = path.join(__dirname, '..', 'eksport-sklepu-yem.json');
  fs.writeFileSync(plik, JSON.stringify({ zrodlo: sklep, data: new Date().toISOString(), sklep: sklepInfo.shop, lokalizacje: sklepInfo.locations.nodes, kolekcje: kol, produkty: prod, strony, menu }, null, 2));
  console.log(`Zapisano ${plik}: ${prod.length} produktów, ${kol.length} kolekcji, ${strony.length} stron, polityk: ${sklepInfo.shop.shopPolicies.length}`);
})().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
