/*
  Oferta świąteczna: kolekcja „swieta” i produkty z własnymi dniami odbioru.
  Uruchom raz: node swieta.js   (nie dubluje – istniejących produktów nie rusza)
  Cena 0 zł, godziny odbioru i opis do uzupełnienia przez panią. Sztuk na dzień: 10 (testowo).
*/
const { polacz } = require('./polacz.js');

const ROK = 2026;
const PRODUKTY = [
  { handle: 'piernik-swiateczny', title: 'Piernik świąteczny', daty: [18, 19, 21, 22, 23] },
  { handle: 'sernik-swiateczny', title: 'Sernik świąteczny', daty: [23] },
];
const SZTUK_NA_DZIEN = 10;

(async () => {
  const { gql, sklep } = await polacz();
  console.log('Sklep: ' + sklep);
  const pub = (await gql('{ publications(first:20){ nodes{ id name } } }')).publications.nodes.find(p => p.name === 'Online Store');
  const opublikuj = async id => {
    const r = (await gql('mutation($id:ID!,$p:[PublicationInput!]!){ publishablePublish(id:$id, input:$p){ userErrors{message} } }', { id, p: [{ publicationId: pub.id }] })).publishablePublish;
    if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
  };

  let kol = (await gql('{ collectionByHandle(handle:"swieta"){ id } }')).collectionByHandle;
  if (!kol) {
    const r = (await gql('mutation($c:CollectionInput!){ collectionCreate(input:$c){ collection{ id } userErrors{message} } }',
      { c: { title: 'Oferta świąteczna', handle: 'swieta', descriptionHtml: '' } })).collectionCreate;
    if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
    kol = r.collection;
    await opublikuj(kol.id);
    console.log('Kolekcja „Oferta świąteczna” utworzona');
  }

  for (const p of PRODUKTY) {
    const jest = (await gql('query($h:String!){ productByHandle(handle:$h){ id } }', { h: p.handle })).productByHandle;
    if (jest) { console.log(`${p.title}: już jest, nie ruszam`); continue; }
    const daty = p.daty.map(d => `${ROK}-12-${String(d).padStart(2, '0')}`);
    const r = (await gql(`mutation($p:ProductCreateInput!){ productCreate(product:$p){ product{ id variants(first:1){ nodes{ id } } } userErrors{message} } }`, {
      p: {
        title: p.title, handle: p.handle, status: 'ACTIVE', collectionsToJoin: [kol.id],
        metafields: [
          { namespace: 'yem', key: 'daty_odbioru', type: 'list.date', value: JSON.stringify(daty) },
          { namespace: 'yem', key: 'sztuk_na_dzien', type: 'number_integer', value: String(SZTUK_NA_DZIEN) },
        ],
      },
    })).productCreate;
    if (r.userErrors.length) throw new Error(p.title + ': ' + JSON.stringify(r.userErrors));
    const v = r.product.variants.nodes[0].id;
    const u = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$p, variants:$v){ userErrors{message} } }`,
      { p: r.product.id, v: [{ id: v, price: '0.00', inventoryPolicy: 'DENY', inventoryItem: { tracked: true, requiresShipping: false } }] })).productVariantsBulkUpdate;
    if (u.userErrors.length) throw new Error(p.title + ': ' + JSON.stringify(u.userErrors));
    await opublikuj(r.product.id);
    console.log(`${p.title}: utworzony (${daty.join(', ')})`);
  }
})().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
