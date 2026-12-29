import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright';

const site = process.argv[2] || 'https://aiagentabdullah.github.io/ratelyn-fx/';
const api = 'https://api.frankfurter.dev/v2';
const get = async (url) => {
  const response = await fetch(url, { headers: { accept: 'application/json' } });
  assert.equal(response.status, 200, `HTTP ${response.status}: ${url}`);
  return response.json();
};
const iso = (d) => d.toISOString().slice(0, 10);
const currencies = await get(api + '/currencies');
assert.ok(Array.isArray(currencies) && currencies.length >= 100, 'Currency catalogue should contain at least 100 supported entries');
const codes = currencies.map(x => x.iso_code);
assert.equal(new Set(codes).size, codes.length, 'Currency catalogue contains duplicate ISO codes');
assert.ok(codes.every(x => /^[A-Z0-9]{3,8}$/.test(x)), 'Currency catalogue contains malformed codes');
for (const code of ['USD','SAR','EUR','GBP','AED','JPY']) assert.ok(codes.includes(code), `Required currency missing: ${code}`);
console.log(`PASS currency catalogue: ${codes.length} unique supported currencies/assets; USD, SAR, EUR, GBP, AED and JPY present`);

const allUsd = await get(api + '/rates?base=USD&quotes=' + codes.join(','));
const usdSet = new Set(allUsd.map(x => x.quote));
const missingUsd = codes.filter(c => c !== 'USD' && !usdSet.has(c));
assert.equal(missingUsd.length, 0, 'Some catalogue currencies have no USD reference rate: ' + missingUsd.join(','));
console.log(`PASS USD coverage: all ${codes.length - 1} non-USD catalogue entries returned a reference rate`);

const sampleBases = ['SAR','EUR','GBP','AED','JPY','CNY','INR','KWD','CHF','CAD'];
const sampleQuotes = ['USD','SAR','EUR','GBP','AED','JPY','CNY','INR','KWD','CHF','CAD'];
for (const base of sampleBases) {
  const quotes = sampleQuotes.filter(q => q !== base);
  const rows = await get(api + '/rates?base=' + base + '&quotes=' + quotes.join(','));
  const returned = new Set(rows.map(x => x.quote));
  const missing = quotes.filter(q => !returned.has(q));
  assert.equal(missing.length, 0, `Missing cross-rates for ${base}: ${missing.join(',')}`);
  assert.ok(rows.every(x => x.base === base && Number.isFinite(x.rate) && x.rate > 0), `Invalid rate in ${base} response`);
}
console.log('PASS cross-rate coverage: 10 base currencies × up to 10 quote currencies');

const usdSar = await get(api + '/rates?base=USD&quotes=SAR');
const sarUsd = await get(api + '/rates?base=SAR&quotes=USD');
const fwd = usdSar.find(x => x.quote === 'SAR');
const rev = sarUsd.find(x => x.quote === 'USD');
assert.ok(fwd && rev, 'USD/SAR or SAR/USD missing');
assert.ok(Math.abs(fwd.rate * rev.rate - 1) < 0.0001, 'USD/SAR reciprocal rates are inconsistent');
assert.ok(fwd.date <= iso(new Date()), 'Rate date is in the future');
const ageDays = Math.floor((Date.now() - new Date(fwd.date + 'T00:00:00Z').getTime()) / 86400000);
assert.ok(ageDays <= 10, `Latest USD/SAR reference date is too old: ${fwd.date} (${ageDays} days)`);
console.log(`PASS USD/SAR integrity: USD→SAR ${fwd.rate}, SAR→USD ${rev.rate}, reference date ${fwd.date}, age ${ageDays} day(s)`);

for (const days of [30,90,180,365]) {
  const start = new Date(); start.setUTCDate(start.getUTCDate() - days);
  const rows = await get(api + '/rates?from=' + iso(start) + '&to=' + iso(new Date()) + '&base=USD&quotes=SAR');
  assert.ok(Array.isArray(rows) && rows.length > 0, `No historical rows for ${days}-day chart`);
  assert.ok(rows.every(x => x.base === 'USD' && x.quote === 'SAR' && Number.isFinite(x.rate)), `Malformed historical row for ${days}-day chart`);
}
console.log('PASS historical API: 1M, 3M, 6M and 1Y ranges');

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1365, height: 900 }, permissions: ['clipboard-read','clipboard-write'] });
const page = await context.newPage();
const pageErrors = [], browserDiagnostics = [];
page.on('pageerror', e => pageErrors.push(e.message));
page.on('console', msg => { if (msg.type() === 'error') browserDiagnostics.push('console: ' + msg.text()); });
page.on('requestfailed', req => browserDiagnostics.push('request failed: ' + req.url() + ' ' + (req.failure()?.errorText || '')));
page.on('response', res => { if (res.status() >= 400) browserDiagnostics.push('HTTP ' + res.status() + ' ' + res.url()); });
const response = await page.goto(site, { waitUntil: 'domcontentloaded', timeout: 60000 });
assert.equal(response?.status(), 200, 'Published page did not return HTTP 200');
try { await page.waitForFunction(() => document.querySelectorAll('#from option').length > 100 && document.querySelector('#pair')?.textContent === 'USD / SAR' && !!document.querySelector('#rate')?.textContent.includes('USD =') && document.querySelector('#connection')?.textContent.includes('ONLINE'), undefined, { timeout: 60000 }); } catch (error) { const state = await page.evaluate(() => Object.fromEntries(['connection','rate','value','error','updated','pair','count'].map(id => [id, document.getElementById(id)?.textContent || null]))); throw new Error('Live converter did not become ONLINE. State=' + JSON.stringify(state) + ' Browser=' + browserDiagnostics.join(' || ') + ' PageErrors=' + pageErrors.join(' || ') + ' Cause=' + error.message); }
assert.ok(await page.title().then(x => x.includes('Ratelyn FX')), 'Page title missing brand');
const optionCount = await page.locator('#from option').count();
assert.equal(optionCount, currencies.length, 'UI currency dropdown does not match provider catalogue');
for (const code of ['USD','SAR','EUR','GBP','AED','JPY']) assert.ok(await page.locator('#from option').evaluateAll((os, c) => os.some(o => o.value === c), code), `UI missing ${code}`);
assert.ok((await page.locator('#table .row').count()) >= 8, 'Popular market table did not populate');
await page.waitForFunction(() => /observations|قراءة مرجعية/.test(document.querySelector('#chartstatus')?.textContent || ''), undefined, { timeout: 60000 });
console.log(`PASS live UI: HTTP 200, ${optionCount} currency options, conversion, market table and chart rendered`);

await page.locator('#fromSearch').focus();
await page.locator('#fromSearch').fill('EUR');
await page.waitForFunction(() => document.querySelectorAll('#fromOptions .currency-option').length === 1, undefined, { timeout: 10000 });
assert.equal(await page.locator('#fromOptions .currency-option').count(), 1, 'Currency search did not filter the visible list by ISO code');
assert.ok((await page.locator('#fromOptions .currency-option').first().innerText()).includes('EUR'), 'Currency search returned the wrong ISO code');
await page.locator('#fromOptions .currency-option').first().click();
await page.waitForFunction(() => document.querySelector('#pair')?.textContent === 'EUR / SAR', undefined, { timeout: 30000 });
assert.equal(await page.locator('#from option').count(), currencies.length, 'Hidden source currency catalogue was unexpectedly modified');
await page.locator('#toSearch').focus();
await page.locator('#toSearch').fill('USD');
await page.waitForFunction(() => [...document.querySelectorAll('#toOptions .currency-option')].some(x => x.querySelector('strong')?.textContent === 'USD'), undefined, { timeout: 10000 });
await page.locator('#toOptions .currency-option').first().click();
await page.waitForFunction(() => document.querySelector('#pair')?.textContent === 'EUR / USD', undefined, { timeout: 30000 });
await page.locator('#fromSearch').focus();
await page.locator('#fromSearch').fill('ريال سعودي');
await page.waitForFunction(() => [...document.querySelectorAll('#fromOptions .currency-option')].some(x => x.querySelector('strong')?.textContent === 'SAR'), undefined, { timeout: 10000 });
assert.equal(await page.locator('#fromOptions .currency-option').count(), 1, 'Arabic currency alias search did not filter to SAR');
assert.ok((await page.locator('#fromOptions .currency-option').first().innerText()).includes('SAR'), 'Arabic alias search returned the wrong currency');
await page.locator('#fromOptions .currency-option').first().click();
await page.waitForFunction(() => document.querySelector('#pair')?.textContent === 'SAR / USD', undefined, { timeout: 30000 });
await page.locator('#fromSearch').focus();
await page.locator('#fromSearch').fill('USD');
await page.locator('#fromOptions .currency-option').first().click();
await page.locator('#toSearch').focus();
await page.locator('#toSearch').fill('SAR');
await page.waitForFunction(() => [...document.querySelectorAll('#toOptions .currency-option')].some(x => x.querySelector('strong')?.textContent === 'SAR'), undefined, { timeout: 10000 });
await page.locator('#toOptions .currency-option').first().click();
await page.waitForFunction(() => document.querySelector('#pair')?.textContent === 'USD / SAR', undefined, { timeout: 30000 });
console.log('PASS searchable currency selectors: ISO code, Arabic alias, selection and full-list restoration');

const firstValue = await page.locator('#value').innerText();
await page.locator('#amount').fill('-5');
assert.equal(await page.locator('#value').innerText(), '—', 'Negative amount was accepted');
assert.ok((await page.locator('#error').innerText()).length > 0, 'Invalid amount did not show validation feedback');
await page.locator('#amount').fill('1000');
await page.locator('#amount').fill('2000');
await page.waitForTimeout(250);
const doubledValue = await page.locator('#value').innerText();
assert.notEqual(firstValue, doubledValue, 'Amount input did not recalculate the result');
await page.locator('#swap').click();
await page.waitForFunction(() => document.querySelector('#pair')?.textContent === 'SAR / USD', undefined, { timeout: 30000 });
await page.locator('#swap').click();
await page.waitForFunction(() => document.querySelector('#pair')?.textContent === 'USD / SAR', undefined, { timeout: 30000 });
for (const days of ['30','90','180','365']) {
  await page.locator('[data-days="' + days + '"]').click();
  await page.waitForFunction(() => /observations|قراءة مرجعية/.test(document.querySelector('#chartstatus')?.textContent || ''), undefined, { timeout: 60000 });
}
await page.locator('#copy').click();
await page.waitForFunction(() => /Copied|تم النسخ/.test(document.querySelector('#copy')?.textContent || ''), undefined, { timeout: 5000 });
assert.match(await page.locator('#copy').innerText(), /Copied|تم النسخ/);
await page.locator('#lang').click();
assert.equal(await page.locator('html').getAttribute('lang'), 'ar');
assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
await page.locator('#lang').click();
assert.equal(await page.locator('html').getAttribute('lang'), 'en');
await page.locator('#refresh').click();
await page.waitForFunction(() => document.querySelector('#connection')?.textContent.includes('ONLINE'), undefined, { timeout: 30000 });
console.log('PASS interactions: amount validation/recalculation, swap, 3M chart, copy, Arabic/RTL, English/LTR and refresh');
const appScript = await page.locator('script').last().textContent();
assert.match(appScript, /base=USD/, 'Main converter must use USD as the common reference base');
assert.match(appScript, /const usdRate=code=>/, 'Main converter cross-rate calculation is missing');
assert.match(appScript, /const grouped=new Map\(\)/, 'Historical chart must derive cross-rates from USD-based observations');
assert.match(appScript, /setInterval\(\(\)=>\{if\(!document\.hidden\)refreshAll\(\)\},15\*60\*1000\)/, '15-minute automatic refresh is missing');
assert.match(appScript, /visibilitychange/, 'Refresh-on-return behavior is missing');
console.log('PASS automatic refresh configuration: every 15 minutes and when returning to the tab');

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
assert.equal(overflow, false, 'Mobile layout has horizontal overflow');
console.log('PASS responsive layout: 390px mobile viewport without horizontal overflow');

await page.route('https://api.frankfurter.dev/v2/rates?base=USD&quotes=SAR', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
await page.locator('#refresh').click();
await page.waitForFunction(() => document.querySelector('#connection')?.textContent.includes('OFFLINE'), undefined, { timeout: 30000 });
assert.notEqual(await page.locator('#value').innerText(), 'Loading…', 'Loading state remained stuck after API failure');
await page.unroute('https://api.frankfurter.dev/v2/rates?base=USD&quotes=SAR');
console.log('PASS failure handling: API outage shows OFFLINE instead of a false online state');

const locales = ['ar','es','hi','fr','pt','de','zh'];
const pairs = ['usd-to-sar','eur-to-usd','gbp-to-sar','aed-to-sar'];
const expectedHreflang = ['en','ar','es','hi','fr','pt','de','zh','x-default'];
const contextHeadings = { ar: 'معلومات عن زوج العملات', es: 'Contexto del par de divisas', hi: 'मुद्रा जोड़ी का संदर्भ', fr: 'Contexte de la paire de devises', pt: 'Contexto do par de moedas', de: 'Hintergrund zum Währungspaar', zh: '货币对背景' };
const localBase = new URL(site);
const fileForUrl = (url) => {
  const u = new URL(url, localBase);
  if (u.origin !== localBase.origin || !u.pathname.startsWith(localBase.pathname)) return null;
  let rel = u.pathname.slice(localBase.pathname.length);
  if (!rel) rel = 'index.html';
  else if (rel.endsWith('/')) rel += 'index.html';
  return rel;
};
const sitemap = readFileSync('sitemap.xml','utf8');
const sitemapUrls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
assert.equal(sitemapUrls.length, 41, 'Expected 41 sitemap URLs after localization');
assert.equal(new Set(sitemapUrls).size, sitemapUrls.length, 'Sitemap contains duplicate URLs');
for (const url of sitemapUrls) {
  const file = fileForUrl(url);
  assert.ok(file && existsSync(file), 'Sitemap target missing from repository: ' + url);
}
for (const locale of locales) {
  const homePath = locale + '/index.html';
  const home = readFileSync(homePath,'utf8');
  assert.match(home, new RegExp('<html[^>]+lang="' + locale + '"'), 'Wrong html lang on ' + homePath);
  assert.match(home, /<title>[^<]+Ratelyn FX<\/title>/, 'Missing localized homepage title: ' + homePath);
  assert.match(home, /<meta name="description" content="[^"]+"/, 'Missing localized homepage description: ' + homePath);
  for (const pair of pairs) {
    const path = locale + '/' + pair + '/index.html';
    assert.ok(existsSync(path), 'Missing localized landing page: ' + path);
    const html = readFileSync(path,'utf8');
    assert.match(html, new RegExp('<html[^>]+lang="' + locale + '"'), 'Wrong html lang on ' + path);
    assert.match(html, /<title>[^<]+Ratelyn FX<\/title>/, 'Missing title: ' + path);
    assert.match(html, /<meta name="description" content="[^"]+"/, 'Missing description: ' + path);
    assert.match(html, /<link rel="canonical" href="[^"]+"/, 'Missing canonical: ' + path);
    assert.match(html, /api\.frankfurter\.dev\/v2\/(?:rate\/|rates\?base=)/, 'Missing Frankfurter v2 rate endpoint: ' + path);
    assert.match(html, /api\.frankfurter\.dev\/v2\/rates\?base=USD/, 'Localized converter must derive cross-rates from the USD reference base: ' + path);
    assert.match(html, /setInterval\(loadRate,15\*60\*1000\)/, 'Missing 15-minute automatic refresh: ' + path);
    assert.match(html, /visibilitychange/, 'Missing refresh-on-return behavior: ' + path);
    assert.ok(html.includes(contextHeadings[locale]), 'Missing currency-specific context section: ' + path);
    const tags = [...html.matchAll(/hreflang="([^"]+)"/g)].map(m => m[1]);
    for (const code of expectedHreflang) assert.equal(tags.filter(x => x === code).length, 1, 'Expected exactly one ' + code + ' hreflang on ' + path);
    for (const match of html.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)) {
      const target = fileForUrl(match[2]);
      assert.ok(target && existsSync(target), 'Broken ' + match[1] + ' hreflang target from ' + path + ': ' + match[2]);
    }
  }
}
console.log('PASS multilingual static audit: ' + locales.length + ' languages, ' + (locales.length*pairs.length) + ' localized pair pages, ' + sitemapUrls.length + ' sitemap URLs');

for (const locale of locales) {
  const url = new URL(locale + '/usd-to-sar/', site).href;
  const localizedResponse = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  assert.equal(localizedResponse?.status(), 200, 'Localized page HTTP error: ' + url);
  assert.equal(await page.locator('html').getAttribute('lang'), locale, 'Wrong language on ' + url);
  assert.ok(await page.locator('h1').innerText().then(x => x.trim().length > 5), 'Missing localized heading: ' + url);
  await page.waitForFunction(() => {
    const v = document.querySelector('#value')?.textContent?.trim();
    return !!v && v !== '—';
  }, undefined, { timeout: 45000 });
  assert.ok((await page.locator('#rate').innerText()).length > 5, 'Reference rate did not load: ' + url);
}
console.log('PASS localized browser smoke test: USD/SAR converter loaded in all seven additional languages');
await page.setViewportSize({ width: 390, height: 844 });
for (const locale of ['ar','zh']) {
  const url = new URL(locale + '/usd-to-sar/', site).href;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(overflow, false, 'Mobile horizontal overflow on ' + url);
}
console.log('PASS localized mobile layout: Arabic and Chinese at 390px without horizontal overflow');

assert.equal(pageErrors.length, 0, 'Browser JavaScript errors: ' + pageErrors.join(' | '));
console.log('PASS browser console: no uncaught JavaScript errors');
await browser.close();
console.log('ALL RATELYN FX SMOKE TESTS PASSED');
