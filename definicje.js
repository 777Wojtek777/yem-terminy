/*
  Pola w produktach widoczne dla pani w adminie (Produkty → wypiek → Metapola).
  Uruchom na sklepie: node definicje.js  (tworzy brakujące pola, istniejącym poprawia nazwę i opis).
  Opis działania: nagłówek terminy.js (wersja 1.12 – pula dzienna z porcjami od godziny).
*/
try { require('./_nowy-env.js'); } catch (e) { /* GitHub Actions: zmienne środowiska */ }
const { polacz } = require('./polacz.js');

const POLA = [
  { key: 'godziny_odbioru', name: 'Godziny odbioru', type: 'single_line_text_field',
    description: 'Dni i pełne godziny odbioru, np. „pn 15-18; wt-pt 9-18; sb 10-12”. Puste = godziny sklepu.' },
  { key: 'porcje', name: 'Porcje (od godziny = sztuk)', type: 'single_line_text_field',
    description: 'Ile sztuk jest gotowych od której godziny, np. „9=12; 11=12; 13=12”. Osobno na dni: „pt 9=24; sb 10=24”. Puste = pula na cały dzień (pole niżej) albo bez limitu.' },
  { key: 'sztuk_na_dzien', name: 'Sztuk na dzień (pula)', type: 'number_integer',
    description: 'Pula na cały dzień, gdy nie ma porcji; dla oferty na konkretne dni – limit na każdy dzień. Puste = bez limitu. Stan konkretnego dnia zmieniasz w wariantach.' },
  { key: 'daty_odbioru', name: 'Daty odbioru (oferta na konkretne dni)', type: 'list.date',
    description: 'Tylko dla ofert typu święta: dni odbioru (bez wyboru godziny). Puste = zwykły wypiek (3 dni naprzód).' },
  { key: 'zamowienia_do', name: 'Zamówienia do (oferta na konkretne dni)', type: 'date',
    description: 'Ostatni dzień zamawiania oferty na konkretne dni, np. 12.12. Puste = do dnia odbioru.' },
  { key: 'sztuk_na_godzine', name: 'Sztuk na godzinę (nieużywane)', type: 'number_integer',
    description: 'Stare pole – już nieużywane. Ilości wpisuj w „Porcje” albo „Sztuk na dzień (pula)”.' },
  { key: 'sklad', name: 'Skład', type: 'multi_line_text_field',
    description: 'Krótki skład pokazywany w rezerwacji.' },
  { key: 'alergeny', name: 'Alergeny', type: 'multi_line_text_field',
    description: 'Np. gluten, jaja, mleko. Pokazywane w rezerwacji przed zapłatą.' },
  { key: 'wysylka', name: 'Wysyłka (też paczką)', type: 'boolean',
    description: 'Zaznaczone = produkt można też wysłać (odbiór w cukierni zostaje). Automat ustawia „wymaga wysyłki” we wszystkich terminach.' },
];

(async () => {
  const { gql, sklep } = await polacz();
  console.log('Sklep: ' + sklep);
  for (const p of POLA) {
    const r = (await gql(`mutation($d:MetafieldDefinitionInput!){ metafieldDefinitionCreate(definition:$d){ createdDefinition{ id } userErrors{ code message } } }`,
      { d: { ...p, namespace: 'yem', ownerType: 'PRODUCT', pin: true, access: { storefront: 'PUBLIC_READ' } } })).metafieldDefinitionCreate;
    if (r.createdDefinition) { console.log(`${p.name}: utworzone`); continue; }
    if (!r.userErrors.some(e => e.code === 'TAKEN')) { console.log(`${p.name}: ${JSON.stringify(r.userErrors)}`); continue; }
    const u = (await gql(`mutation($d:MetafieldDefinitionUpdateInput!){ metafieldDefinitionUpdate(definition:$d){ updatedDefinition{ id } userErrors{ message } } }`,
      { d: { namespace: 'yem', key: p.key, ownerType: 'PRODUCT', name: p.name, description: p.description } })).metafieldDefinitionUpdate;
    console.log(`${p.name}: było, ${u.updatedDefinition ? 'opis poprawiony' : JSON.stringify(u.userErrors)}`);
  }
})().catch(e => { console.error('BŁĄD: ' + e.message); process.exit(1); });
