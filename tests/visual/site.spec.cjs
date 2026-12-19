// Public frozen fixtures only. Never call live RSVP, registration or payment APIs.
const {test, expect, chromium} = require('playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const {rsvpFeedFixture} = require('../../scripts/browser-rsvp-fixture.cjs');
const fixtures = path.join(__dirname, 'fixtures');
async function prepare(page) {
  await page.clock.setFixedTime(new Date('2026-10-26T16:00:00-04:00'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') {
      if (url.href.includes('/api/public/events')) {
        return route.fulfill({json: rsvpFeedFixture()});
      }
      return route.abort();
    }
    if (url.pathname.endsWith('.json')) {
      const file = path.join(fixtures, url.pathname);
      if (!file.startsWith(fixtures + path.sep) || !fs.existsSync(file))
        throw new Error('Missing frozen visual fixture: ' + url.pathname);
      return route.fulfill({path: file, contentType: 'application/json'});
    }
    return route.continue();
  });
}
test.beforeEach(async ({page}) => prepare(page));
async function ready(page, name) {
  await page.goto('/' + name + '.html');
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(1, 1);
}
// The welcome portrait decodes asynchronously and hides on load error.
// Require the actual image, even when that fallback leaves only its gold ring.
async function checkRegistrationPortrait(page) {
  await page.locator('.register-commish-avatar img').evaluate(async img => {
    const src = img.currentSrc || img.src;
    await img.decode();
    // Let the decoded frame reach the compositor before comparing the page.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const box = img.getBoundingClientRect();
    if (!img.isConnected || img.currentSrc !== src || !img.complete ||
        !img.naturalWidth || !img.naturalHeight || !box.width || !box.height ||
        !img.checkVisibility({opacityProperty: true, visibilityProperty: true})) {
      throw new Error('Registration portrait not ready for capture: ' + src);
    }
  });
}
async function snapshot(target, name, page) {
  if (typeof target.scrollIntoViewIfNeeded === 'function') {
    await target.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await target.scrollIntoViewIfNeeded();
  }
  // Native Chromium audio chrome changes its own compact control selection
  // nondeterministically. Mask only that browser-owned rectangle, never TLPT's
  // headshot, caption, switch, written guide or container. Functional gates verify playback,
  // dimensions and wrapping separately; all site-owned pixels stay compared.
  await page.waitForLoadState('networkidle');
  await page.evaluate(async dashboard => {
    // A lazy portrait can intersect the bottom edge by only a few pixels.
    // Check the wrapper too so a failed image hidden by its fallback is caught.
    const portrait = img => dashboard && img.matches('#dashboard-grid img.player-avatar');
    const visible = () => Array.from(document.images).filter(img => {
      const box = (portrait(img) ? img.closest('.player-avatar-wrap') || img : img).getBoundingClientRect();
      return box.width && box.height && box.top < innerHeight && box.bottom > 0;
    });
    // An async image can be decoded while a thin strip at the viewport edge
    // still shows only the card background. Bring that row fully on screen
    // before capture. Never change the image, styling or comparison region.
    if (dashboard) {
      const partial = visible().filter(img => portrait(img) && img.getBoundingClientRect().bottom > innerHeight);
      if (partial.length) {
        const x = scrollX, y = scrollY;
        const initial = partial.map(img => img.getBoundingClientRect().top);
        const paintedFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        try {
          partial[0].scrollIntoView({block:'center', behavior:'instant'});
          await Promise.all(partial.map(img => img.decode()));
          await paintedFrame();
          for (const img of partial) {
            const box = img.getBoundingClientRect();
            if (!img.isConnected || !box.width || !box.height || box.top < 0 || box.bottom > innerHeight)
              throw new Error('Dashboard portrait was never fully visible: ' + img.src);
          }
        } finally {
          window.scrollTo({left:x, top:y, behavior:'instant'});
          await paintedFrame();
        }
        if (scrollX !== x || scrollY !== y ||
            partial.some((img, i) => !img.isConnected || img.getBoundingClientRect().top !== initial[i]))
          throw new Error('Dashboard viewport changed during portrait preparation');
      }
    }
    const images = visible();
    const portraits = images.filter(portrait).map(img => ({img, src: img.currentSrc || img.src}));
    await Promise.all(images.map(async img => {
      try {
        await img.decode();
      } catch (err) {
        if (portrait(img)) throw new Error('Dashboard portrait failed to decode: ' + img.src, {cause: err});
      }
    }));
    if (!dashboard) return;
    // Let Chromium paint after decoding, then fail if the grid changed underneath us.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const painted = visible().filter(portrait);
    if (painted.length !== portraits.length) throw new Error('Visible dashboard portraits changed before capture');
    portraits.forEach(({img, src}, index) => {
      if (img !== painted[index] || !img.isConnected || img.currentSrc !== src ||
          !img.complete || !img.naturalWidth || !img.naturalHeight || !img.getClientRects().length)
        throw new Error('Dashboard portrait not ready for capture: ' + src);
    });
  }, name === 'dashboard-entrance.png');
  if (name === 'register-entrance.png') await checkRegistrationPortrait(page);
  const options = {mask: [target.locator('audio')], maskColor: '#c9d1d9'};
  // With updateSnapshots:none Playwright rejects missing references before
  // writing an actual image. Save a review candidate ONLY in the report folder;
  // never write or approve a baseline from this test.
  if (!fs.existsSync(test.info().snapshotPath(name))) {
    const candidate = test.info().outputPath(name.replace('.png', '-candidate.png'));
    await target.screenshot({...options, path: candidate, animations: 'disabled', caret: 'hide', scale: 'css'});
    await test.info().attach(name, {path: candidate, contentType: 'image/png'});
  }
  // Collect all differences in a scene while still failing the test/run.
  await expect.soft(target).toHaveScreenshot(name, options);
}
const pages = ['index', 'dashboard', 'players', 'rules', 'structures', 'trophy-room', 'form-lab', 'register'];
for (const name of pages) test(name + ' page entrance', async ({page}) => {
  await ready(page, name);
  if (name === 'dashboard') await expect(page.locator('#dashboard-grid')).not.toBeEmpty();
  if (name === 'players') await expect(page.locator('#players-grid')).not.toBeEmpty();
  if (name === 'trophy-room') await expect(page.locator('#trophy-result-count')).not.toContainText('Loading');
  if (name === 'form-lab') await expect(page.locator('#fl-player-select')).not.toBeEmpty();
  await snapshot(page, name + '-entrance.png', page);
});
test('rules badges and avatars', async ({page}) => {
  await ready(page, 'rules');
  // This isolated case captures a chapter taller than the viewport. Remove
  // only the unrelated fixed overlays before scrolling; screenshot-time style
  // injection can race Chromium's sticky-layer repaint. Keep their layout space.
  // Separate entrance/menu cases still compare the unmodified header/skip link.
  await page.locator('.site-header, .skip-link').evaluateAll(elements => {
    for (const element of elements) element.style.setProperty('opacity', '0', 'important');
  });
  await snapshot(page.locator('#rules-money'), 'rules-money.png', page);
});
test('Behind the Cards journey map', async ({page}) => {
  await ready(page, 'ecosystem');
  await page.locator('#journey-picker-trigger').click();
  await page.getByRole('option', {name:'Join the league', exact:true}).click();
  await page.locator('#next').click();
  await expect(page.locator('.journey-marker')).toHaveCount(9);
  await expect(page.locator('.journey-marker.is-current')).toHaveText('1');
  await snapshot(page.locator('.ecosystem-app'), 'ecosystem-journey.png', page);
});
test('trophy dropdown above artwork', async ({page}) => {
  await ready(page, 'trophy-room');
  await page.locator('#trophy-year-filter-trigger').click();
  await expect(page.locator('#trophy-year-filter-menu')).toBeVisible();
  await snapshot(page, 'trophy-dropdown.png', page);
});
test('form lab axis dropdown', async ({page}) => {
  await ready(page, 'form-lab');
  await page.locator('.fl-chart-options summary').click();
  await page.locator('#fl-x-select-trigger').click();
  await expect(page.locator('#fl-x-select-menu')).toBeVisible();
  await snapshot(page, 'form-lab-dropdown.png', page);
});
test('dashboard help dialog', async ({page}) => {
  await ready(page, 'dashboard');
  await page.locator('[data-dashboard-help-open]').click();
  await snapshot(page.locator('#dashboard-help'), 'dashboard-help.png', page);
});
test('Norm inline player and read-me', async ({page}) => {
  await ready(page, 'dashboard');
  const toggle = page.getByRole('switch', {name:'Norm Narrates', exact:true});
  const guide = page.locator('.norm-page-guide');
  const writtenGuide = page.locator('.norm-narration-toolbar [data-dashboard-help-open]');
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(guide).toBeHidden();
  await expect(writtenGuide).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(guide).toBeVisible();
  await expect(writtenGuide).toBeVisible();
  await page.mouse.move(1, 1);
  await snapshot(guide, 'norm-inline.png', page);
});
test('shared navigation expanded and footer', async ({page}) => {
  await ready(page, 'rules');
  const toggle = page.locator('.site-nav-toggle');
  if (await toggle.isVisible()) {
    await toggle.click();
    const menu = page.locator('.nav-dropdown').filter({has: page.locator('a.nav-dropdown-parent[href$="schedule.html"]')});
    await menu.getByRole('button').click();
    await snapshot(page.locator('.site-header'), 'navigation-expanded.png', page);
  }
  // A tab/context still shares Chromium's process-level font/raster caches.
  // Isolate this fractional-position text capture from prior viewport scenes.
  // Keep the same pinned Chromium, context settings, fixtures and screenshot
  // comparison. All three independent captures must pass; these are not
  // assertion retries. Do not modify, mask or move any footer content.
  const {browserName, headless, trace, ...contextOptions} = test.info().project.use;
  for (let capture = 0; capture < 3; capture++) {
    const footerBrowser = await chromium.launch({headless});
    try {
      const footerContext = await footerBrowser.newContext(contextOptions);
      const footerPage = await footerContext.newPage();
      await prepare(footerPage);
      await ready(footerPage, 'rules');
      await footerPage.locator('.site-footer').scrollIntoViewIfNeeded();
      await footerPage.mouse.move(1, 1);
      for (const link of await footerPage.locator('.site-footer a').all()) await expect(link).toHaveCSS('color', 'rgb(255, 184, 28)');
      await snapshot(footerPage.locator('.site-footer'), 'footer.png', footerPage);
      await test.info().attach('footer-render-state-' + (capture + 1), {contentType:'application/json', body:JSON.stringify(await footerPage.locator('.site-footer a[href="https://thetournamentdirector.net/"]').evaluate(link => {
        const box = link.getBoundingClientRect(), style = getComputedStyle(link);
          const gap = document.createRange(); gap.selectNodeContents(link.previousElementSibling);
          const gapBox = gap.getBoundingClientRect();
        return {x:box.x, y:box.y, width:box.width, height:box.height, font:style.font, color:style.color,
          hovered:link.matches(':hover'), focused:document.activeElement === link,
          fonts:document.fonts.status, deviceScaleFactor:devicePixelRatio,
            gapWidth:gapBox.width, gapKerning:getComputedStyle(link.previousElementSibling).fontKerning};
      }))});
    } finally {
      await footerBrowser.close();
    }
  }
});
