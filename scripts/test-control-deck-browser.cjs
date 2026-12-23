/* NODE_PATH=<Playwright packages> node scripts/test-control-deck-browser.cjs [base URL] */
const { chromium } = require('playwright');
const {mockRsvpFeed} = require('./browser-rsvp-fixture.cjs');
const assert = require('node:assert/strict');
const { mttPoster, versions = {} } = require('../images/fw/gallery-manifest.json');
const base = process.argv[2] || 'http://127.0.0.1:8767';
const pages = ['dashboard','standings','form-lab','knockouts','streaks','player-movement',
  'players','trophy-room','gallery','voice-of-god','player','structures'];
(async () => {
  const browser = await chromium.launch({ ...(process.env.CI ? {} : {channel:'chrome'}), headless:true });
  try {
    for (const width of [1440,820,390,320]) {
      const page = await browser.newPage({ viewport:{width,height:1000}, reducedMotion:'reduce' });
      await mockRsvpFeed(page);
      for (const name of pages) {
        const errors = [];
        const onError = e => errors.push(e.message);
        page.on('pageerror', onError);
        await page.goto(base + '/' + name + '.html' + (name === 'player' ? '?name=BostnMike' : ''));
        await page.evaluate(() => document.fonts.ready);
        const deck = page.locator('.tlpt-control-deck');
        assert.equal(await deck.count(), 1, name + ': one control panel');
        const ready = {
          dashboard: '#dashboard-grid .dashboard-card', standings: '.standings-row-link',
          players: '#crew-tier-counts button', 'trophy-room': '.trophy-card',
          gallery: '.gallery-poster-button', 'voice-of-god': '.vog-clip-card',
          structures: '#format-content table', player: '#player-profile .profile-shell'
        }[name];
        if (ready) await page.locator(ready).first().waitFor({state:'attached'});
        if (name === 'voice-of-god') {
          const group = value => page.locator('#vog-collections input[value="' + value + '"]').check();
          const first = page.locator('.vog-clip-card').first();
          const status = () => page.locator('#vog-status').textContent();
          assert.match(await status(), /of 1,?050 matching/);
          await group('intros');
          assert.match(await status(), /of 50 matching/);
          await page.locator('#vog-load-more').click();
          await page.locator('#vog-load-more').click();
          const ids = await page.locator('.vog-clip-card').evaluateAll(cards => cards.map(c => c.dataset.clipId));
          assert.deepEqual(ids, Array.from({length:50}, (_, i) => 'TLPT-INTRO-SHARED-' + String(i+5).padStart(4,'0')));
          const search = page.locator('#vog-search');
          for (const query of ['2007', 'two thousand seven']) {
            await search.fill(query);
            assert.match(await status(), /of 3 matching/);
            assert.match(await first.locator('.vog-card-transcript').textContent(), /2007/);
          }
          await search.fill('AI Dave');
          assert.match(await first.locator('.vog-card-transcript').textContent(), /A\.I\. Dave/);
          await search.fill('light ice');
          const transcript = page.locator('#vog-current-transcript');
          assert.match(await transcript.textContent(), /^“Large iced coffee\..+“Oh, a bunch\.”$/);
          assert.equal(await transcript.evaluate(el => getComputedStyle(el, '::before').content), 'none');
          await search.fill('');
          await page.locator('#vog-player-filter-trigger').click();
          await page.locator('#vog-player-filter-menu [data-value="nasa-al"]').click();
          assert.match(await status(), /of 3 matching/);
          await page.locator('#vog-search').fill('mission control');
          assert.match(await status(), /of 1 matching/);
          assert.equal(await first.getAttribute('data-clip-id'), 'TLPT-INTRO-SHARED-0013');
          assert.equal(await page.locator('#vog-now-playing-title').textContent(), 'Mission control');
          assert.equal(await first.locator('.vog-card-players').textContent(), 'Mission control');
          await page.locator('#vog-search').fill('no-sounds-match-this');
          assert.equal(await page.locator('#vog-audio').getAttribute('src'), null);
          for (const id of ['random','previous','next']) assert.ok(await page.locator('#vog-' + id).isDisabled());
          await page.locator('#vog-clear').click();
          await page.waitForFunction(() => document.querySelectorAll('.vog-clip-card').length === 24);
          assert.match(await status(), /of 50 matching/);
          await group('roasts');
          assert.match(await status(), /of 1,?000 matching/);
          assert.equal(await first.getAttribute('data-clip-id'), '001');
          await group('all');
          assert.match(await status(), /of 1,?050 matching/);
        }
        if (name === 'dashboard' && width <= 700) {
          assert.equal(await page.locator('#dashboard-event-scope').isVisible(), false);
          await page.locator('#dashboard-filter-toggle').click();
        }
        if (await page.locator('[data-stat-scope]').count()) {
          await page.locator('#stat-format-trigger').waitFor();
          assert.equal(await deck.locator('[data-stat-scope]').count(), 1, name + ': event filters consolidated');
          assert.equal(await page.locator('#stat-format').inputValue(), 'all');
          assert.equal(await page.locator('#stat-bounty').inputValue(), 'all');
          await page.locator('#stat-format-trigger').click();
          // The fixed menu can already be visible at the viewport origin before
          // it moves below the trigger. Check its final hit target before the
          // single click, including when the last option needs an internal scroll.
          const mtt = page.locator('#stat-format-menu [data-value="mtt"]');
          await mtt.scrollIntoViewIfNeeded();
          await page.waitForFunction(() => {
            const menu = document.getElementById('stat-format-menu');
            const trigger = document.getElementById('stat-format-trigger');
            const option = menu?.querySelector('[data-value="mtt"]');
            if (!option || !trigger || menu.hidden) return false;
            const field = trigger.getBoundingClientRect(), box = menu.getBoundingClientRect();
            const rect = option.getBoundingClientRect();
            const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
            return box.top >= field.bottom - 1 && box.bottom <= innerHeight + 1 &&
              y >= box.top && y <= box.bottom && option.contains(document.elementFromPoint(x, y));
          });
          await mtt.click();
          assert.equal(await page.locator('#stat-format').inputValue(), 'mtt', name + ' at ' + width + 'px: MTT selected');
          assert.match(await page.locator('[data-stat-scope-summary]').textContent(), /Filtered view/);
          await page.locator('[data-stat-reset]').click();
          assert.equal(await page.locator('#stat-format').inputValue(), 'all');
          assert.equal(await page.locator('#stat-format-trigger').textContent(), 'All Formats');
          if (name === 'dashboard') assert.equal(await page.locator('[data-stat-reset]').isVisible(),false);
        }
        if (name === 'form-lab') {
          await page.locator('#fl-preset-select').selectOption('custom', {force:true});
          assert.equal(await page.locator('.fl-chart-options').getAttribute('open'), '');
          await page.locator('#fl-x-select').waitFor({state:'attached'});
        }
        // Every dropdown, including advanced chart axes, must open BELOW its field
        // and remain above the next section/card artwork.
        const triggers = deck.locator('.site-select-trigger:visible, .fl-select-trigger:visible');
        for (let n=0; n<await triggers.count(); n++) {
          const trigger = triggers.nth(n);
          await trigger.scrollIntoViewIfNeeded();
          await trigger.click();
          const id = await trigger.getAttribute('aria-controls');
          const menu = page.locator('#' + id);
          await menu.waitFor({state:'visible'});
          // Opening a menu may scroll its anchor into view. Wait for the final
          // anchored geometry rather than sampling halfway through that scroll.
          await page.waitForFunction(id => {
            const menu=document.getElementById(id), trigger=document.querySelector('[aria-controls="'+id+'"]');
            if(!menu||!trigger)return false;
            const m=menu.getBoundingClientRect(),t=trigger.getBoundingClientRect();
            return m.y>=t.bottom-1&&m.bottom<=innerHeight+1;
          },id);
          const fieldBox = await trigger.boundingBox(), menuBox = await menu.boundingBox();
          assert.ok(menuBox.y >= fieldBox.y + fieldBox.height - 1, name + ': dropdown below field');
          assert.ok(menuBox.x >= 0 && menuBox.x + menuBox.width <= width + 1, name + ': dropdown within width');
          assert.ok(menuBox.y + menuBox.height <= 1001, name + ': dropdown within height');
          assert.ok(await menu.evaluate(el => {
            const r=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+Math.min(r.height/2,24)));
          }), name + ': dropdown not obscured');
          await page.keyboard.press('Escape');
          assert.equal(await menu.isVisible(), false);
        }
        if (await triggers.count()) {
          const first = triggers.first();
          await first.focus();
          await page.keyboard.press('ArrowDown');
          const menu = page.locator('#' + await first.getAttribute('aria-controls'));
          await menu.waitFor({state:'visible'});
          await page.keyboard.press('Escape');
          assert.equal(await first.evaluate(el => document.activeElement === el), true, name + ': keyboard focus returns to field');
        }
        if (name === 'form-lab') await page.locator('.fl-chart-options summary').click();
        if (name === 'gallery') {
          const poster = page.locator('.gallery-poster-button').first();
          const thumbnail = poster.locator('img');
          await poster.scrollIntoViewIfNeeded();
          await thumbnail.evaluate(image => image.decode());
          const thumbnailSrc = await thumbnail.getAttribute('src');
          const card = poster.locator('..');
          const isMtt = mttPoster && await card.getAttribute('id') === mttPoster.file.replace(/\.jpg$/, '');
          const thumbnailPattern = isMtt
            ? /^images\/fw\/mtt\/[a-z0-9-]+-thumb\.jpg$/
            : /^images\/fw\/thumbs\/fw\d{2}-\d{2}-\d{2}\.(?:jpg|png)(?:\?v=[a-f0-9]{16})?$/i;
          assert.match(thumbnailSrc, thumbnailPattern);
          const caption = await card.locator('.gallery-card-subline').textContent();
          await poster.click();
          const original = page.locator('#gallery-lightbox-image');
          await original.evaluate(image => image.decode());
          const filename = thumbnailSrc.split('?')[0].split('/').pop();
          const imageVersion = versions[filename]?.image;
          const originalSrc = isMtt ? thumbnailSrc.replace(/-thumb\.jpg$/, '.jpg') : thumbnailSrc.split('?')[0].replace('/thumbs/', '/') + (imageVersion ? '?v=' + imageVersion : '');
          assert.equal(await original.getAttribute('src'), originalSrc, 'Viewer opens original JPG/PNG, not thumbnail');
          assert.equal(await page.locator('#gallery-lightbox-title').textContent(), 'The BostnMike Collection');
          assert.equal(await page.locator('#gallery-lightbox-date').textContent(), caption, 'Event date stays in the caption');
          const bounds = await original.boundingBox();
          assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1 && bounds.y >= 0 && bounds.y + bounds.height <= 1001, 'Full poster fits the viewer');
          const frameBounds = await page.locator('.gallery-lightbox-frame').boundingBox();
          assert.ok(frameBounds.x >= 0 && frameBounds.x + frameBounds.width <= width + 1, 'Entire poster frame fits without horizontal clipping');
          if (width <= 640) {
            const captionBounds = await page.locator('.gallery-lightbox-meta').boundingBox();
            const controlsBounds = await page.locator('.gallery-lightbox-controls').boundingBox();
            assert.ok(controlsBounds.y >= captionBounds.y + captionBounds.height, 'Phone viewer controls do not obscure the event caption');
          }
          await page.screenshot({path:'/tmp/tlpt-gallery-poster-' + width + '.png'});
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('#gallery-lightbox').isVisible(), false);
          assert.equal(await poster.evaluate(element => element === document.activeElement), true, 'Poster viewer returns keyboard focus');
        }
        if (name === 'trophy-room') {
          await page.locator('#trophy-search').fill('NO_MATCH_TEST_823');
          await page.locator('#trophy-empty-state').waitFor({state:'visible'});
          await page.locator('#trophy-reset').click();
          assert.equal(await page.locator('#trophy-search').inputValue(), '');
          assert.equal(await page.locator('#trophy-empty-state').isVisible(), false);
        }
        if (name === 'players') {
          await page.locator('#crew-player-search').fill('NO_MATCH_TEST_823');
          await page.locator('.crew-search-empty').waitFor();
          await page.locator('#crew-player-search').fill('');
          await page.locator('.crew-search-empty').waitFor({state:'detached'});
          await page.locator('[data-crew-roster="alumni"]').click();
          assert.equal(await page.locator('[data-crew-roster="alumni"]').getAttribute('aria-pressed'),'true');
          await page.locator('[data-crew-roster="active"]').click();
        }
        if (name === 'dashboard') {
          for (const category of ['performance','bounties','player-dna','coffee']) {
            await page.locator('[data-dashboard-category="' + category + '"]').click();
            await page.locator('[data-dashboard-help-open]').click();
            const dialog = page.locator('#dashboard-help');
            await dialog.waitFor({state:'visible'});
            assert.match(await dialog.locator('h2').textContent(), /How to use this view/);
            assert.ok(await dialog.locator('dt').count() >= (category === 'coffee' ? 1 : 2));
            assert.equal(await dialog.evaluate(el => el.scrollWidth > el.clientWidth + 1), false, 'Help has no horizontal overflow');
            const bounds = await dialog.boundingBox();
            assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= 1001);
            await page.keyboard.press('Tab');
            assert.equal(await dialog.evaluate(el => el.contains(document.activeElement)),true,'Modal keeps keyboard focus');
            if (category === 'performance') await page.screenshot({path:'/tmp/tlpt-help-results-' + width + '.png'});
            await page.keyboard.press('Escape');
            assert.equal(await dialog.isVisible(),false);
            assert.equal(await page.locator('[data-dashboard-help-open]').evaluate(el => el === document.activeElement),true);
          }
          await page.locator('[data-dashboard-category="performance"]').click();
          await page.locator('[data-dashboard-help-open]').click();
          await page.locator('[data-dashboard-help-close]').click();
          await page.locator('[data-dashboard-help-open]').click();
          await page.mouse.click(2,2);
          assert.equal(await page.locator('#dashboard-help').isVisible(),false);
          assert.equal(await page.locator('[data-metric-choice][aria-pressed="true"]').getAttribute('data-metric-choice'), 'roi');
          assert.match(await page.locator('#dashboard-studio-strip').textContent(), /Ranking \d+ players? by return on investment \(roi\) across \d+ events?\./);
          const {controlsFirst, rowLeft, toolbar, summary} = await page.locator('.dashboard-summary-row').evaluate(row => {
            const controls = row.querySelector('.norm-narration-toolbar');
            const count = row.querySelector('#dashboard-studio-strip');
            return {
              controlsFirst: row.firstElementChild === controls && controls.nextElementSibling === count,
              rowLeft: row.getBoundingClientRect().left,
              toolbar: controls.getBoundingClientRect().toJSON(),
              summary: count.getBoundingClientRect().toJSON()
            };
          });
          assert.ok(controlsFirst, 'The narration controls precede the count in reading order');
          assert.ok(Math.abs(toolbar.left - rowLeft) < 1, 'The switch and guide align to the left');
          if (width <= 700) {
            assert.ok(summary.top >= toolbar.bottom, 'The count follows below the controls on phones');
          } else {
            assert.ok(summary.left >= toolbar.right && summary.top < toolbar.bottom, 'The count follows to the right on wide screens');
          }
          await page.locator('#stat-format').selectOption('mtt', {force:true});
          await page.locator('[data-dashboard-category="player-dna"]').click();
          assert.equal(await page.locator('#dashboard-career-note').isVisible(),true);
          assert.equal(await page.locator('.dashboard-event-filters').isVisible(),false);
          assert.match(await page.locator('#dashboard-studio-strip').textContent(), /using career-wide ratings/);
          await page.locator('[data-dashboard-category="performance"]').click();
          assert.equal(await page.locator('#dashboard-career-note').isVisible(),false);
          assert.equal(await page.locator('#stat-format').inputValue(),'mtt');
          await page.locator('[data-stat-reset]').click();
          if (width <= 700) {
            await page.locator('#stat-format').selectOption('mtt', {force:true});
            await page.locator('#dashboard-filter-toggle').click();
            assert.equal(await page.locator('#dashboard-event-scope').isVisible(),false);
            assert.match(await page.locator('[data-dashboard-filter-label]').textContent(), /Multi-table/);
            await page.setViewportSize({width:1440,height:1000});
            assert.equal(await page.locator('#stat-format').inputValue(),'mtt');
            await page.locator('#stat-format-trigger').waitFor();
            await page.setViewportSize({width,height:1000});
            await page.locator('#dashboard-filter-toggle').click();
            await page.locator('[data-stat-reset]').click();
            assert.equal(await page.locator('#stat-format-trigger').evaluate(el=>document.activeElement===el),true);
            await page.locator('#dashboard-filter-toggle').click();
            assert.match(await page.locator('[data-dashboard-filter-label]').textContent(), /All \d+ events/);
          }
        }
        if (name === 'structures') {
          await page.locator('#format-btn-500k').click();
          assert.equal(await page.locator('#format-btn-500k').getAttribute('aria-pressed'),'true');
          await page.locator('#format-btn-40k').click();
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth+1), false, name + ': no horizontal page overflow');
        await deck.scrollIntoViewIfNeeded();
        await page.screenshot({path:'/tmp/tlpt-controls-' + name + '-' + width + '.png'});
        assert.deepEqual(errors, [], name + ': no JavaScript errors');
        page.off('pageerror', onError);
        console.log('PASS ' + width + 'px ' + name);
      }
      await page.close();
    }
    for (const viewport of [{width:320,height:568},{width:640,height:360}]) {
      const page = await browser.newPage({viewport,reducedMotion:'reduce'});
      await mockRsvpFeed(page);
      await page.goto(base + '/gallery.html');
      await page.locator('.gallery-poster-button').first().click();
      for (let posterIndex=0; posterIndex<2; posterIndex++) {
        await page.locator('#gallery-lightbox-image').evaluate(image => image.decode());
        for (const selector of ['.gallery-lightbox-frame','.gallery-lightbox-meta','.gallery-lightbox-controls']) {
          const box = await page.locator(selector).boundingBox();
          assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width + 1 && box.y + box.height <= viewport.height + 1, selector + ': fits short phone viewport');
        }
        if (posterIndex === 0) await page.locator('#gallery-lightbox-next').click();
      }
      await page.locator('#gallery-lightbox-prev').click();
      await page.locator('#gallery-lightbox-image').evaluate(image => image.decode());
      await page.screenshot({path:'/tmp/tlpt-gallery-poster-' + viewport.width + 'x' + viewport.height + '.png'});
      await page.keyboard.press('Escape');
      await page.close();
      console.log('PASS gallery short viewport ' + viewport.width + 'x' + viewport.height);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
