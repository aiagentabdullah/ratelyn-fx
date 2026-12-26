import assert from 'node:assert/strict';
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
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
const response = await page.goto(site, { waitUntil: 'domcontentloaded', timeout: 60000 });
assert.equal(response?.status(), 200, 'Published page did not return HTTP 200');
await page.waitForFunction(() => document.querySelectorAll('#from option').length > 100 && document.querySelector('#value')?.textContent.includes('SAR'), undefined, { timeout: 60000 });
assert.ok(await page.title().then(x => x.includes('Ratelyn FX')), 'Page title missing brand');
const optionCount = await page.locator('#from option').count();
assert.equal(optionCount, currencies.length, 'UI currency dropdown does not match provider catalogue');
for (const code of ['USD','SAR','EUR','GBP','AED','JPY']) assert.ok(await page.locator('#from option').evaluateAll((os, c) => os.some(o => o.value === c), code), `UI missing ${code}`);
assert.ok((await page.locator('#table .row').count()) >= 8, 'Popular market table did not populate');
await page.waitForFunction(() => /observations|قراءة مرجعية/.test(document.querySelector('#chartstatus')?.textContent || ''), undefined, { timeout: 60000 });
console.log(`PASS live UI: HTTP 200, ${optionCount} currency options, conversion, market table and chart rendered`);

await page.locator('#fromSearch').fill('EUR');
assert.equal(await page.locator('#from option').count(), 1, 'Currency search did not filter by ISO code');
assert.equal(await page.locator('#from option').first().getAttribute('value'), 'EUR', 'Currency search returned the wrong ISO code');
await page.locator('#from').selectOption('EUR');
await page.waitForFunction(() => document.querySelector('#pair')?.textContent === 'EUR / SAR', undefined, { timeout: 30000 });
assert.equal(await page.locator('#from option').count(), currencies.length, 'Currency list did not restore after selection');
await page.locator('#to').selectOption('USD');
await page.waitForFunction(() => document.querySelector('#pair')?.textContent === 'EUR / USD', undefined, { timeout: 30000 });
await page.locator('#fromSearch').fill('ريال سعودي');
assert.ok(await page.locator('#from option').evaluateAll(os => os.some(o => o.value === 'SAR')), 'Arabic currency alias search did not find SAR');
await page.locator('#from').selectOption('SAR');
await page.waitForFunction(() => document.querySelector('#pair')?.textContent === 'SAR / USD', undefined, { timeout: 30000 });
await page.locator('#fromSearch').fill('USD');
await page.locator('#from').selectOption('USD');
await page.locator('#to').selectOption('SAR');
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

assert.equal(pageErrors.length, 0, 'Browser JavaScript errors: ' + pageErrors.join(' | '));
console.log('PASS browser console: no uncaught JavaScript errors');
await browser.close();
console.log('ALL RATELYN FX SMOKE TESTS PASSED');
