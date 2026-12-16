/* Required public-artifact regression: NODE_PATH=<playwright packages> node scripts/test-crew-browser.cjs [base URL] */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const {mockRsvpFeed} = require('./browser-rsvp-fixture.cjs');
const base = process.argv[2] || 'http://127.0.0.1:8767';

const tierChipValues = { S: 250000, A: 100000, B: 25000, C: 10000, D: 5000, PRO: 1000, RKI: 500, UNS: 100 };

async function assertCareerCards(page) {
  const errors = await page.locator('#players-grid .crew-ultimate-card').evaluateAll(cards => {
    const problems = [];
    for (const card of cards) {
      const player = window.siteData.players.find(p => playerUrl(p) === card.getAttribute('href'));
      const score = isCrewEstablished(player) ? getPlayerTierScore(player).toFixed(1) : 'NR';
      const overall = String(playerCardOverallRating(player, window.siteData.players));
      const top = card.querySelector('.crew-ultimate-rating-block');
      const bottom = card.querySelector('.crew-ultimate-attributes + .crew-overall-row');
      const label = top.querySelector('.crew-ranking-label');
      const tier = top.querySelector('.crew-ultimate-tier-code');
      const badge = card.querySelector('.crew-ultimate-edition em');
      const scoreBox = top.firstElementChild.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      if (scoreBox.top - cardBox.top < cardBox.height * .105 ||
          top.firstElementChild.textContent !== score || label.textContent !== 'Crew Ranking' ||
          label.nextElementSibling !== tier || label.getBoundingClientRect().right > badge.getBoundingClientRect().left ||
          !bottom.nextElementSibling.matches('.crew-ultimate-footer') ||
          bottom.querySelector('.crew-ultimate-overall').textContent !== overall ||
          bottom.lastElementChild.textContent !== 'Overall' ||
          card.querySelectorAll('.crew-ultimate-attribute').length !== 6 ||
          !card.getAttribute('aria-label').includes(`Crew Ranking ${score}. Overall rating ${overall}.`)) {
        problems.push(player.slug);
      }
    }
    return problems;
  });
  assert.deepEqual(errors, [], 'Crew Ranking, six attributes, Overall and footer must remain distinct');
  const cards = await page.locator('.crew-ultimate-card').evaluateAll(cards => cards.map(card => ({
    tier: card.querySelector('.crew-ultimate-tier-code').textContent,
    src: card.querySelector('.crew-ultimate-chip').getAttribute('src'),
  })));
  for (const {tier, src} of cards) {
    assert.equal(src, 'images/site/chip-T-' + tierChipValues[tier] + '.png', 'Chip for tier ' + tier);
  }
}
(async () => {
  const browser = await chromium.launch({ ...(process.env.CI ? {} : {channel:'chrome'}), headless: true });
  try {
    for (const width of [1440, 820, 521, 390, 320]) {
      const page = await browser.newPage({ viewport: { width, height: 950 }, reducedMotion: 'reduce' });
      await mockRsvpFeed(page);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${base}/players.html`);
      await page.locator('.crew-ultimate-card').first().waitFor();
      const expected = await page.evaluate(() => {
        const active = crewRosterPlayers(window.siteData.players, 'active');
        return { active:active.length, ranked:active.filter(isCrewEstablished).length,
          provisional:active.filter(isCrewProvisional).length,
          rookie:active.filter(isCrewRookie).length,
          unscouted:active.filter(isPlayerUnscouted).length, full:window.siteData.players.length };
      });
      const snapshot = await page.evaluate(() => JSON.stringify(window.siteData.players));
      assert.equal(await page.locator('.crew-ultimate-card').count(), expected.ranked);
      await assertCareerCards(page);
      assert.equal(await page.locator('#crew-tier-summary').evaluate(e => e.open), width >= 760);
      const firstCard = await page.locator('.crew-ultimate-card').first().boundingBox();
      console.log(`${width}px: first player card at ${Math.round(firstCard.y)}px`);
      const deck = await page.locator('.crew-control-deck').boundingBox();
      for (const selector of ['.crew-header-controls', '#crew-tier-summary']) {
        const box = await page.locator(selector).boundingBox();
        assert.ok(box.x >= deck.x - 1 && box.x + box.width <= deck.x + deck.width + 1,
          selector + ' stays inside the shared Crew controls');
      }
      if (width < 760) await page.locator('#crew-tier-summary > summary').click();
      assert.equal(Number(await page.locator('[data-crew-tier="all"] strong').innerText()), expected.active);
      for (const category of ['provisional', 'rookie', 'unscouted']) {
        assert.equal(Number(await page.locator(`[data-crew-tier="${category}"] strong`).innerText()), expected[category]);
        if (expected[category]) {
          await page.locator(`[data-crew-tier="${category}"]`).click();
          assert.equal(await page.locator('.crew-ultimate-card').count(), expected[category]);
          await assertCareerCards(page);
        }
      }
      await page.locator('[data-crew-tier="all"]').click();
      if (width < 760) await page.locator('#crew-tier-summary > summary').click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('[data-crew-display="map"]').click();
      assert.equal(await page.locator('.crew-ultimate-card').count(), 0);
      assert.equal(await page.locator('.crew-map-bubble').count(), expected.ranked);
      await page.waitForFunction(() => [...document.querySelectorAll('.crew-map-bubble img')].every(img => img.complete && img.naturalWidth > 0));
      assert.equal(await page.locator('.crew-map-bubble img').count(), expected.ranked);
      assert.equal(await page.locator('.crew-map-bubble').evaluateAll(buttons => buttons.every(button => {
        const player = window.siteData.players.find(p => p.slug === button.dataset.slug);
        return button.textContent.trim() === '' && button.querySelector('img').getAttribute('src') === player.image;
      })), true, 'Every map bubble must use its matching player avatar, not initials');
      const medianText = await page.locator('.crew-map-guide').filter({ hasText:'Dashed lines' }).innerText();
      await page.locator('.crew-map-bubble').last().focus();
      const focusedSlug = await page.locator('.crew-map-bubble').last().getAttribute('data-slug');
      assert.equal(await page.locator('#crew-map-player').inputValue(), focusedSlug);
      const trigger = page.locator('#crew-map-player-trigger');
      await trigger.waitFor();
      await trigger.click();
      const menu = page.locator('#crew-map-player-menu');
      await page.waitForFunction(() => {
        const t=document.querySelector('#crew-map-player-trigger').getBoundingClientRect();
        const m=document.querySelector('#crew-map-player-menu').getBoundingClientRect();
        return m.top >= t.bottom - 1 && m.left >= 0 && m.right <= innerWidth + 1;
      });
      assert.equal(await menu.evaluate(e => {
        const r=e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(r.x+10,r.y+10));
      }), true, 'Dropdown must not be covered by page artwork');
      await menu.locator('[data-value="bostnmike"]').click();
      assert.match(await page.locator('.crew-map-detail').innerText(), /BostnMike/);
      await page.locator('[data-crew-roster="all"]').click();
      assert.equal(await page.locator('.crew-map-guide').filter({ hasText:'Dashed lines' }).innerText(), medianText);
      assert.equal(Number(await page.locator('[data-crew-tier="all"] strong').textContent()), expected.full);
      assert.ok(await page.locator('#crew-map-player optgroup[label="Alumni"] option').count());
      await page.locator('[data-crew-roster="alumni"]').click();
      assert.equal(await page.locator('.crew-map-guide').filter({ hasText:'Dashed lines' }).innerText(), medianText);
      await page.locator('[data-crew-roster="active"]').click();
      await page.locator('.crew-map').scrollIntoViewIfNeeded();
      await page.locator('#crew-player-search').fill('no-such-player');
      assert.equal(await page.locator('.crew-map-bubble').count(), 0);
      assert.match(await page.locator('.crew-search-empty').innerText(), /No established players/);
      await page.locator('#crew-player-search').fill('');
      await page.locator('[data-map-cards]').click();
      await page.locator('#crew-view-archetype').click();
      assert.equal(await page.locator('#players-visual').isVisible(), true);
      await assertCareerCards(page);
      await page.locator('#crew-view-tier').click();
      assert.equal(await page.locator('.crew-ultimate-card').count(), expected.ranked);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      assert.equal(await page.evaluate(() => JSON.stringify(window.siteData.players)), snapshot);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('PASS: Crew cards, tier counts, map, fixed ratings/medians, alumni, search, keyboard and dropdowns at five widths.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
