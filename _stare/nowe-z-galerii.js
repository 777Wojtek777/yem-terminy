/*
  Wypieki z galerii, których nie było w ofercie. Nazwy i ceny robocze (do potwierdzenia przez panią).
  Uruchom raz: node nowe-z-galerii.js  (istniejących nie rusza), potem node terminy.js.
*/
const fs = require('fs'), path = require('path');
const { polacz } = require('./polacz.js');
const { DOMYSLNE_GODZINY, DOMYSLNE_SZTUK } = require('./terminy.js');
const ASSETS = path.join(__dirname, '..', 'motyw-yem-cukiernia', 'assets');

const NOWE = [
  { handle: 'drozdzowka-z-truskawkami', title: 'Drożdżówka z truskawkami', cena: '9.00', plik: 'yem-wypiek-12.jpg', alt: 'Drożdżówki z kruszonką i pokrojonymi truskawkami w środku' },
  { handle: 'drozdzowka-z-poziomkami-i-kremem', title: 'Drożdżówka z poziomkami i kremem', cena: '9.50', plik: 'yem-wypiek-14.jpg', alt: 'Drożdżówki z kruszonką z poziomkami i kremem' },
  { handle: 'drozdzowka-z-morelami', title: 'Drożdżówka z morelami', cena: '9.00', plik: 'yem-wypiek-10.jpg', alt: 'Drożdżówki z kruszonką i kawałkami moreli w środku' },
  { handle: 'drozdzowka-z-ciemna-konfitura', title: 'Drożdżówka z ciemną konfiturą', cena: '9.00', plik: 'yem-wypiek-11.jpg', alt: 'Drożdżówki z ciemną konfiturą, obsypane cukrem pudrem' },
];

(async () => {
  const { gql, sklep } = await polacz();
  console.log('Sklep: ' + sklep);
  const kol = (await gql('{ collectionByHandle(handle:"wypieki"){ id } }')).collectionByHandle;
  const pub = (await gql('{ publications(first:20){ nodes{ id name } } }')).publications.nodes.find(p => p.name === 'Online Store');

  for (const n of NOWE) {
    if ((await gql('query($h:String!){ productByHandle(handle:$h){ id } }', { h: n.handle })).productByHandle) { console.log(`${n.title}: już jest`); continue; }

    // zdjęcie: staged upload z pliku motywu
    const bufor = fs.readFileSync(path.join(ASSETS, n.plik));
    const st = (await gql(`mutation($i:[StagedUploadInput!]!){ stagedUploadsCreate(input:$i){ stagedTargets{ url resourceUrl parameters{ name value } } userErrors{message} } }`,
      { i: [{ resource: 'IMAGE', filename: n.plik, mimeType: 'image/jpeg', httpMethod: 'POST', fileSize: String(bufor.length) }] })).stagedUploadsCreate;
    if (st.userErrors.length) throw new Error(JSON.stringify(st.userErrors));
    const t = st.stagedTargets[0], fd = new FormData();
    t.parameters.forEach(p => fd.append(p.name, p.value));
    fd.append('file', new Blob([bufor], { type: 'image/jpeg' }), n.plik);
    const up = await fetch(t.url, { method: 'POST', body: fd });
    if (!up.ok) throw new Error('Upload zdjęcia: ' + up.status);

    const r = (await gql(`mutation($p:ProductCreateInput!,$m:[CreateMediaInput!]){ productCreate(product:$p, media:$m){ product{ id variants(first:1){ nodes{ id } } } userErrors{message} } }`, {
      p: { title: n.title, handle: n.handle, status: 'ACTIVE', collectionsToJoin: [kol.id], metafields: [
        { namespace: 'yem', key: 'godziny_odbioru', type: 'single_line_text_field', value: DOMYSLNE_GODZINY },
        { namespace: 'yem', key: 'sztuk_na_godzine', type: 'number_integer', value: String(DOMYSLNE_SZTUK) },
      ] },
      m: [{ originalSource: t.resourceUrl, mediaContentType: 'IMAGE', alt: n.alt }],
    })).productCreate;
    if (r.userErrors.length) throw new Error(n.title + ': ' + JSON.stringify(r.userErrors));
    const u = (await gql(`mutation($p:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$p, variants:$v){ userErrors{message} } }`,
      { p: r.product.id, v: [{ id: r.product.variants.nodes[0].id, price: n.cena, inventoryPolicy: 'DENY', inventoryItem: { tracked: true, requiresShipping: false } }] })).productVariantsBulkUpdate;
    if (u.userErrors.length) throw new Error(n.title + ': ' + JSON.stringify(u.userErrors));
    const pb = (await gql('mutation($id:ID!,$p:[PublicationInput!]!){ publishablePublish(id:$id, input:$p){ userErrors{message} } }', { id: r.product.id, p: [{ publicationId: pub.id }] })).publishablePublish;
    if (pb.userErrors.length) throw new Error(JSON.stringify(pb.userErrors));
    console.log(`${n.title}: utworzony (${n.cena} zł)`);
  }
})().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
