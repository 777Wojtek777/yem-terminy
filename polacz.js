// Token Admin API z .env.shopify (client_credentials). Tokenu nie wypisujemy.
const fs = require('fs'), path = require('path');

async function polacz() {
  // Najpierw zmienne środowiska (GitHub Actions), inaczej plik ../.env.shopify (komputer).
  const env = {};
  const plik = path.join(__dirname, '..', '.env.shopify');
  if (!process.env.SHOPIFY_STORE && fs.existsSync(plik)) {
    for (const l of fs.readFileSync(plik, 'utf8').split(/\r?\n/)) {
      const i = l.indexOf('=');
      if (i > 0 && !l.trim().startsWith('#')) env[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    }
  } else for (const k of ['SHOPIFY_STORE', 'SHOPIFY_CLIENT_ID', 'SHOPIFY_CLIENT_SECRET']) env[k] = process.env[k];
  let sklep = env.SHOPIFY_STORE;
  if (!sklep.endsWith('.myshopify.com')) sklep += '.myshopify.com';
  const t = await (await fetch(`https://${sklep}/admin/oauth/access_token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET }),
  })).json();
  if (!t.access_token) throw new Error('Nie udało się pobrać tokenu.');
  const gql = async (query, variables) => {
    const r = await (await fetch(`https://${sklep}/admin/api/2025-10/graphql.json`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': t.access_token },
      body: JSON.stringify({ query, variables: variables || {} }),
    })).json();
    if (r.errors) throw new Error(JSON.stringify(r.errors));
    return r.data;
  };
  return { gql, sklep };
}

module.exports = { polacz };
