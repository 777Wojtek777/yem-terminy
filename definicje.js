/*
  Pola w produktach widoczne dla pani w adminie (Produkty → wypiek → Metapola).
  Uruchom raz na sklep: node definicje.js
  Wypiekom z kolekcji „wypieki” wpisuje też domyślne godziny i sztuki, jeśli są puste.
*/
const { DOMYSLNE_GODZINY, DOMYSLNE_SZTUK } = require('./terminy.js');
const { polacz } = require('./polacz.js');

const POLA = [
  { key: 'godziny_odbioru', name: 'Godziny odbioru', type: 'single_line_text_field',
    description: 'Pełne godziny, od których można odebrać, np. „pn 15-18; wt-pt 9-18; sb 10-12”. Dotyczy nowych dni w kalendarzu.' },
  { key: 'sztuk_na_godzine', name: 'Sztuk na godzinę', type: 'number_integer',
    description: 'Ile sztuk można zarezerwować na każdą godzinę odbioru (dla nowych dni). Stan konkretnej godziny zmieniasz w wariantach.' },
  { key: 'daty_odbioru', name: 'Daty odbioru (oferta na konkretne dni)', type: 'list.date',
    description: 'Tylko dla ofert typu święta: dni, w które można odebrać. Puste = zwykły wypiek (3 dni naprzód).' },
  { key: 'sztuk_na_dzien', name: 'Sztuk na dzień (oferta na konkretne dni)', type: 'number_integer',
    description: 'Limit na każdy z dni odbioru oferty. Stan konkretnego dnia zmieniasz w wariantach.' },
  { key: 'sklad', name: 'Skład', type: 'multi_line_text_field',
    description: 'Krótki skład pokazywany w rezerwacji.' },
  { key: 'alergeny', name: 'Alergeny', type: 'multi_line_text_field',
    description: 'Np. gluten, jaja, mleko. Pokazywane w rezerwacji przed zapłatą.' },
];

(async () => {
  const { gql, sklep } = await polacz();
  console.log('Sklep: ' + sklep);
  for (const p of POLA) {
    const r = (await gql(`mutation($d:MetafieldDefinitionInput!){ metafieldDefinitionCreate(definition:$d){ createdDefinition{ id } userErrors{ code message } } }`,
      { d: { ...p, namespace: 'yem', ownerType: 'PRODUCT', pin: true, access: { storefront: 'PUBLIC_READ' } } })).metafieldDefinitionCreate;
    const juz = r.userErrors.some(e => e.code === 'TAKEN');
    console.log(`${p.name}: ${r.createdDefinition ? 'utworzone' : juz ? 'już było' : JSON.stringify(r.userErrors)}`);
  }

  const prod = (await gql(`{ collectionByHandle(handle:"wypieki"){ products(first:50){ nodes{ id title
    g: metafield(namespace:"yem", key:"godziny_odbioru"){ id } s: metafield(namespace:"yem", key:"sztuk_na_godzine"){ id } } } } }`)).collectionByHandle.products.nodes;
  const mf = [];
  for (const p of prod) {
    if (!p.g) mf.push({ ownerId: p.id, namespace: 'yem', key: 'godziny_odbioru', type: 'single_line_text_field', value: DOMYSLNE_GODZINY });
    if (!p.s) mf.push({ ownerId: p.id, namespace: 'yem', key: 'sztuk_na_godzine', type: 'number_integer', value: String(DOMYSLNE_SZTUK) });
  }
  for (let i = 0; i < mf.length; i += 25) {
    const r = (await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{ message } } }`, { m: mf.slice(i, i + 25) })).metafieldsSet;
    if (r.userErrors.length) throw new Error(JSON.stringify(r.userErrors));
  }
  console.log(`Domyślne wartości wpisane: ${mf.length}`);
})().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
