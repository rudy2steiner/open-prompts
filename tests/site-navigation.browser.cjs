const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const baseUrl = process.env.SITE_NAV_TEST_BASE_URL || 'http://localhost:3210';

for (const destination of ['pricing', 'motion-prompts']) {
  test(`slow navigation to ${destination} keeps the current document and shows pending feedback`, async () => {
    const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(10_000);

    try {
      await page.goto(`${baseUrl}/zh/image-prompts`, { waitUntil: 'domcontentloaded' });
      await page.locator(`header a[href='/zh/${destination}']`).first().waitFor();
      await page.evaluate(() => {
        window.__openPromptsNavigationProbe = 'preserved';
      });

      await page.route(`**/zh/${destination}*`, async route => {
        if (route.request().resourceType() === 'document') return route.continue();
        await new Promise(resolve => setTimeout(resolve, 1200));
        return route.continue();
      });

      await page.locator(`header a[href='/zh/${destination}']`).first().click();
      await page.locator('[data-nav-pending="true"]').waitFor({ state: 'visible' });
      await page.waitForURL(`**/zh/${destination}`);

      assert.equal(await page.evaluate(() => window.__openPromptsNavigationProbe), 'preserved');
      assert.notEqual(await page.locator('body').innerText(), '');
    } finally {
      await browser.close();
    }
  });
}

test('header navigation stays on the visible page until hydration is available', async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  let documentRequests = 0;

  try {
    await page.route('**/_next/static/chunks/**', route => route.abort());
    await page.route('**/zh/pricing', async route => {
      if (route.request().resourceType() !== 'document') {
        await route.continue();
        return;
      }
      documentRequests += 1;
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><html><body><h1>Pre-hydration pricing fallback</h1></body></html>',
      });
    });
    await page.goto(`${baseUrl}/zh/image-prompts`, { waitUntil: 'domcontentloaded' });

    const pricing = page.locator("header a[href='/zh/pricing']").first();
    await pricing.dispatchEvent('click', { button: 0 });
    await page.waitForTimeout(300);

    assert.equal(page.url(), `${baseUrl}/zh/image-prompts`);
    assert.equal(await pricing.getAttribute('aria-busy'), 'true');
    assert.notEqual(await page.locator('body').innerText(), '');

    await page.waitForTimeout(4_200);
    assert.equal(documentRequests, 1);
    assert.equal(page.url(), `${baseUrl}/zh/pricing`);
    assert.equal(await page.locator('h1').innerText(), 'Pre-hydration pricing fallback');
  } finally {
    await browser.close();
  }
});

test('idle navigation prefetch starts without a click', async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  let pricingPrefetches = 0;

  try {
    await page.route('**/zh/pricing*', async route => {
      if (route.request().resourceType() !== 'document') pricingPrefetches += 1;
      await route.continue();
    });
    await page.goto(`${baseUrl}/zh/image-prompts`, { waitUntil: 'domcontentloaded' });
    await page.locator("html[data-op-site-nav-ready='true']").waitFor();
    await page.waitForFunction(() => {
      const link = document.querySelector("header a[href='/zh/pricing']");
      return link?.getAttribute('data-prefetch-enabled') === 'true';
    });

    assert.ok(pricingPrefetches > 0);
  } finally {
    await browser.close();
  }
});

test('stalled route chunk falls back to a document navigation after four seconds', async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  let documentRequests = 0;

  try {
    await page.route('**/zh/pricing*', async route => {
      if (route.request().resourceType() === 'document') {
        documentRequests += 1;
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html><body><h1>Pricing document fallback</h1></body></html>',
        });
        return;
      }
      await new Promise(() => {});
    });
    await page.goto(`${baseUrl}/zh/image-prompts`, { waitUntil: 'domcontentloaded' });
    await page.locator("html[data-op-site-nav-ready='true']").waitFor();
    await page.locator("header a[href='/zh/pricing']").first().click();
    await page.waitForTimeout(4_500);

    assert.equal(documentRequests, 1);
    assert.equal(page.url(), `${baseUrl}/zh/pricing`);
    assert.equal(await page.locator('h1').innerText(), 'Pricing document fallback');
  } finally {
    await browser.close();
  }
});
