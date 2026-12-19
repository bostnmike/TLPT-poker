/* Required public-artifact regression: NODE_PATH=<playwright packages> node scripts/test-stat-scope-browser.cjs [base URL] */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const {mockRsvpFeed} = require('./browser-rsvp-fixture.cjs');
const events = require('../data/generated/stat-events.json').events;
const siteData = require('../data/generated/site-data.json');
const qualified = new Set(siteData.players.filter(p => new Set(events.filter(e =>
  e.players.some(row => row.slug === p.slug && row.buyIns > 0)).map(e => e.eventId)).size >= 3).map(p => p.slug));
const coffeePlayers = siteData.players
  .filter(p => qualified.has(p.slug))
  .filter(player => siteData.coffeeConsumption[player.slug] > 0)
  .sort((a, b) => siteData.coffeeConsumption[b.slug] - siteData.coffeeConsumption[a.slug] || a.name.localeCompare(b.name));
const mttBounty = events.filter(e => e.format === 'mtt' && e.bounty);
const mttNoBounty = events.filter(e => e.format === 'mtt' && !e.bounty);
const mttPlayers = new Set(mttBounty.flatMap(e => e.players.filter(p => p.entries > 0).map(p => p.slug)));
const providenceCash = mttBounty.reduce((sum,e) => sum + (e.players.find(p => p.slug === 'providencemike')?.totalWinnings || 0), 0);
const base = process.argv[2] || 'http://127.0.0.1:8766';
(async () => {
  const browser = await chromium.launch({ ...(process.env.CI ? {} : {channel:'chrome'}), headless: true });
  try {
    for (const width of [1440, 820, 390, 320]) {
      const context = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: 'reduce' });
      // Legacy saved choices must never change the default on any page.
      await context.addInitScript(() => sessionStorage.setItem('tlpt-stat-scope', JSON.stringify({format:'mtt',bounty:'with'})));
      const page = await context.newPage();
      await mockRsvpFeed(page);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      async function choose(key, value) {
        const trigger = page.locator(`#stat-${key}-trigger`);
        await trigger.click();
        const menu = page.locator(`#stat-${key}-menu`);
        await page.waitForFunction(key => {
          const a = document.getElementById(`stat-${key}-trigger`).getBoundingClientRect();
          const b = document.getElementById(`stat-${key}-menu`).getBoundingClientRect();
          return b.top >= a.bottom - 1;
        }, key);
        const a = await trigger.boundingBox(), b = await menu.boundingBox();
        assert.ok(b.y >= a.y + a.height - 1, 'Menu must sit below control');
        assert.ok(b.x >= 0 && b.x + b.width <= width + 1, 'Menu must fit viewport');
        await menu.locator(`[data-value="${value}"]`).click();
      }
      async function assertFinancialParticipants(selected, metric) {
        const participants = new Map();
        for (const event of selected) for (const row of event.players) {
          if (metric === 'bountyNet' && !event.bounty) continue;
          if (!(row.buyIns > 0) || !qualified.has(row.slug)) continue;
          const total = participants.get(row.name) || {profit:0, cost:0, bountyNet:0, games:0};
          total.games += row.buyIns;
          total.profit += Math.round(row.profit * 100);
          total.cost += Math.round(row.totalCost * 100);
          total.bountyNet += Math.round((row.bountyNet || 0) * 100);
          participants.set(row.name, total);
        }
        const cards = await page.locator('#dashboard-grid .dashboard-card').evaluateAll(nodes => nodes.map(el => ({
          name:new URL(el.href).searchParams.get('name'),
          rank:Number(el.querySelector('.dashboard-list-rank').textContent),
          value:el.querySelector('.dashboard-card-value').dataset.targetValue,
          games:el.querySelector('.field-games')?.textContent,
          neutral:el.querySelector('.dashboard-card-value').classList.contains('neutral')
        })));
        assert.deepEqual(cards.map(c => c.name).sort(), [...participants.keys()].sort(), `${metric}: career-qualified participants, including zero and a single matching appearance`);
        if (metric === 'bountyNet') {
          if (!participants.has('BuffaloMike')) assert.equal(cards.some(c => c.name === 'BuffaloMike'), false, 'No bounty-game appearance: exclude BuffaloMike');
          if (selected.length === events.length && participants.get('BostnMike')?.bountyNet === 0) {
            assert.equal(cards.find(c => c.name === 'BostnMike')?.value, '$0', 'BostnMike played bounty games and broke even');
          }
          if (!participants.size) assert.match(await page.locator('#dashboard-grid').innerText(), /No bounty results in this view/);
        }
        const actualByRank = [...cards].sort((a,b) => a.rank-b.rank);
        const valueFor = name => {
          const p = participants.get(name);
          return metric === 'roi' ? (p.cost ? p.profit/p.cost : 0) : p[metric];
        };
        for (let i=0; i<actualByRank.length; i++) {
          const card = actualByRank[i];
          assert.equal(card.rank, i+1, 'Global ranks remain contiguous across roster sections');
          if (i) assert.ok(valueFor(actualByRank[i-1].name) >= valueFor(card.name), 'Positive, zero and negative values rank numerically');
          if (metric === 'roi') {
            const row = participants.get(card.name);
            assert.equal(card.games, row.games + (row.games === 1 ? ' game' : ' games'), card.name + ': matching appearances beside ROI');
            const cost = BigInt(row.cost);
            const profit = BigInt(row.profit);
            const positive = profit < 0n ? -profit : profit;
            const tenths = cost > 0n ? (positive * 2000n + cost) / (2n * cost) : 0n;
            const expected = (profit < 0n ? '-' : '') + tenths / 10n + '.' + tenths % 10n + '%';
            assert.equal(card.value, expected, card.name + ': ROI rounded from exact cents');
          } else {
            assert.equal(card.games, undefined, card.name + ': bounty results retain their existing layout');
          }
          if (valueFor(card.name) === 0) {
            assert.equal(card.value, metric === 'roi' ? '0.0%' : '$0', `${card.name}: recorded zero is visible`);
            if (metric !== 'roi') assert.equal(card.neutral, true, `${card.name}: zero is neutral`);
          }
        }
      }
      for (const file of ['dashboard.html', 'standings.html', 'knockouts.html', 'player.html?name=ProvidenceMike', 'form-lab.html', 'streaks.html', 'player-movement.html']) {
        await page.goto(`${base}/${file}`);
        await page.evaluate(() => document.fonts.ready);
        if (file.startsWith('dashboard') && width <= 700) {
          await page.locator('#dashboard-grid .dashboard-card').first().waitFor({state:'attached'});
          assert.equal(await page.locator('#dashboard-event-scope').isVisible(), false);
          await page.locator('#dashboard-filter-toggle').click();
        }
        await page.locator('#stat-format-trigger').waitFor();
        assert.match(await page.locator('#stat-format-trigger').innerText(), /All Formats/);
        assert.match(await page.locator('#stat-bounty-trigger').innerText(), /All Events/);
        await page.waitForFunction(count => document.querySelector('[data-stat-scope-summary]').textContent.includes(`${count} matching event`), events.length);
        assert.equal(await page.locator('[data-stat-reset]').getAttribute('aria-disabled'), 'true');
        let heaterColdBaseline;
        const heaterBoard = (id='pm-player-grid') => page.locator('#'+id+' .pm-player-card').evaluateAll(cards => cards.map(card => ({
          name:card.querySelector('.pm-player-heading strong').textContent,
          rank:card.querySelector('.pm-player-subhead').textContent,
          arrow:card.querySelector('.pm-rank-badge').textContent.trim(),
          comparison:card.querySelector('.pm-rank-badge').title,
          metric:card.querySelector('.pm-metric-label').textContent,
          score:card.querySelector('.pm-metric-value').textContent
        })));
        if (file.startsWith('player-movement')) {
          await page.locator('#pm-player-grid .pm-player-card').first().waitFor();
          // A narrower grid can overflow its own shell without overflowing the viewport.
          for (const mode of ['momentum','cold','consistent','volatile']) {
            await page.locator('.pm-btn[data-sort="'+mode+'"]').click();
            const expectedLeaders = (await heaterBoard()).filter(card =>
              siteData.players.find(player => player.name === card.name).rosterStatus !== 'alumni').slice(0, 5);
            assert.deepEqual(await heaterBoard('pm-top-movers'), expectedLeaders,
              mode+' shows the first five active players with original rank, score and arrow');
            for (const id of ['pm-top-movers','pm-player-grid']) {
              const layout = await page.locator('#'+id).evaluate(grid => {
                const cards = [...grid.querySelectorAll('.pm-player-card')];
                const bounds = grid.getBoundingClientRect();
                const inside = (box, parent) => box.left >= parent.left-1 && box.right <= parent.right+1
                  && box.top >= parent.top-1 && box.bottom <= parent.bottom+1;
                return {count: cards.length, fits: cards.every(card => {
                  const rect = card.getBoundingClientRect();
                  const chart = card.querySelector('canvas').getBoundingClientRect();
                  const badge = card.querySelector('.pm-rank-badge').getBoundingClientRect();
                  const items = card.querySelectorAll('strong,canvas,.pm-rank-badge,.pm-metric-value,.pm-card-badges,.pm-stats');
                  return inside(rect,bounds) && chart.right <= badge.left
                    && Math.abs(chart.top + chart.height/2 - badge.top - badge.height/2) < 2
                    && [...items].every(item => inside(item.getBoundingClientRect(),rect));
                })};
              });
              assert.ok(layout.count > 0 && layout.fits, mode+' '+id+' must contain all cards and metrics at '+width);
            }
          }
          await page.locator('.pm-btn[data-sort="momentum"]').click();
          const hot = await heaterBoard();
          assert.ok(hot.every(row => row.metric === 'Heat Score'));
          assert.ok(hot.every(row => /latest matching event|qualif/.test(row.comparison)));
          await page.locator('.pm-btn[data-sort="consistent"]').click();
          assert.ok((await heaterBoard()).every(row => row.metric === 'Steady Score'));
          await page.locator('.pm-btn[data-sort="momentum"]').click();
          assert.deepEqual(await heaterBoard(), hot, 'Mode switches preserve actual results movement');
          await page.locator('.pm-btn[data-sort="cold"]').click();
          heaterColdBaseline = await heaterBoard();
          await page.locator('.pm-btn[data-sort="momentum"]').click();
          assert.match(await page.locator('#pm-top-movers').innerText(), /Current tournament cash streak/);
        }
        if (file.startsWith('dashboard')) assert.equal(await page.locator('[data-stat-reset]').isVisible(), false);
        const profileCoffee = page.locator('#player-stats .player-stat-card').filter({hasText:'Caffeination (Career)'});
        const expectedCups = String(siteData.coffeeConsumption.providencemike ?? 0);
        if (file.startsWith('player.html')) {
          assert.equal(await profileCoffee.locator('.player-stat-metric').textContent(), expectedCups);
        }
        if (file.startsWith('dashboard')) {
          const field = page.locator('#dashboard-grid');
          assert.equal(await field.locator('.field-card:visible').count(), 8);
          await field.locator('.field-more').click();
          assert.equal(await field.locator('.field-card:visible').count(), await field.locator('.field-card').count());
          await field.locator('.field-more').click();
          await field.locator('.field-card').first().click();
          assert.equal(await page.locator('#field-detail[open] a').getAttribute('href'),
            await field.locator('.field-card').first().evaluate(node => node.href));
          await page.keyboard.press('Escape');
          for (const group of ['performance','bounties','player-dna']) {
            await page.locator('[data-dashboard-category="'+group+'"]').click();
            for (const button of await page.locator('[data-metric-choice]').all()) {
              await button.click();
              const key = await button.getAttribute('data-metric-choice');
              assert.ok(!['profit','hits','timesPlaced','bubbles'].includes(key));
              const all = await field.locator('.field-card').evaluateAll(cards => cards.map(card => {
                const r = card.getBoundingClientRect();
                const shell = card.closest('.dashboard-cards-shell').getBoundingClientRect();
                return {name:new URL(card.href).searchParams.get('name'),
                  games:card.querySelector('.field-games')?.textContent,
                  inside:card.hidden || (r.left >= shell.left && r.right <= shell.right && card.scrollWidth <= card.clientWidth+1)};
              }));
              assert.ok(all.every(c => c.inside), key+' cards must fit their shell');
              for (const card of all) {
                const games = siteData.players.find(player => player.name === card.name).buyIns;
                assert.equal(card.games, group === 'performance' ? games + ' games' : undefined,
                  key+' shows career game counts only beside the performance rates');
              }
              assert.match(await page.locator('#qualifier').innerText(), /Three distinct career events/);
              if (key !== 'bountyNet') {
                const eligible = siteData.players.filter(p => qualified.has(p.slug) && Number.isFinite(p[key]) && (key === "roi" || p[key] !== 0));
                assert.deepEqual(all.map(c => c.name).sort(),eligible.map(p => p.name).sort(),key+' distinct appearances');
              }
              assert.match(await page.locator('#field-mean').innerText(),/Field average/);
            }
          }
          await page.locator('[data-dashboard-category="performance"]').click();
          await page.locator('[data-metric-choice="roi"]').click();
          for (const format of ['all','single','mtt']) for (const bounty of ['all','with','without']) {
            await choose('format', format);
            await choose('bounty', bounty);
            const selected = events.filter(e => (format === 'all' || e.format === format)
              && (bounty === 'all' || e.bounty === (bounty === 'with')));
            assert.equal(await page.locator('[data-metric-choice="profit"]').count(), 0);
            for (const metric of ['bountyNet','roi']) {
              await page.locator(`[data-dashboard-category="${metric === 'roi' ? 'performance' : 'bounties'}"]`).click();
              await page.locator(`[data-metric-choice="${metric}"]`).click();
              await assertFinancialParticipants(selected, metric);
            }
          }
          await page.locator('[data-dashboard-category="performance"]').click();
          await page.locator('[data-stat-reset]').click();
        }
        await choose('format', 'mtt');
        await choose('bounty', 'with');
        await page.waitForFunction(count => document.querySelector('[data-stat-scope-summary]').textContent.includes(`${count} matching event`), mttBounty.length);
        if (file.startsWith('dashboard')) {
          assert.ok(await page.locator('#dashboard-grid').innerText());
          const dnaTab = page.getByRole('tab', {name:'Player DNA'});
          await dnaTab.click();
          await dnaTab.press('ArrowRight');
          const coffee = page.getByRole('tab', {name:'Caffeination'});
          assert.equal(await coffee.getAttribute('aria-selected'), 'true');
          const placement = await coffee.evaluate(tab => {
            const dna = tab.previousElementSibling;
            return {
              afterDNA: dna.id === 'dashboard-category-player-dna',
              toRight: tab.offsetLeft > dna.offsetLeft,
              sameRow: tab.offsetTop === dna.offsetTop
            };
          });
          assert.deepEqual(placement, {afterDNA:true,toRight:true,sameRow:true}, 'Coffee sits to the right of Player DNA');
          const contentsFit = await coffee.evaluate(tab => {
            const bounds = tab.getBoundingClientRect();
            return [tab.lastElementChild, tab.querySelector('.coffee-icon')].every(child => {
              const content = child.getBoundingClientRect();
              return content.left >= bounds.left + 4 && content.right <= bounds.right - 4;
            });
          });
          assert.ok(contentsFit, 'Caffeination text and cup have room inside the tab');
          assert.equal(await page.locator('.dashboard-event-filters').isVisible(), false);
          assert.equal(await page.locator('#dashboard-metric-select-trigger').isVisible(), false, 'Coffee opens the ranking directly');
          const cards = page.locator('#dashboard-grid .dashboard-card');
          assert.equal(await cards.count(), coffeePlayers.length);
          assert.deepEqual(await cards.evaluateAll(items => items.map(item => [
            new URL(item.href).searchParams.get('name'),
            Number(item.querySelector('.dashboard-card-value').dataset.targetValue),
            Number(item.querySelector('.dashboard-list-rank').textContent)
          ])), coffeePlayers.map((player, index) => [player.name, siteData.coffeeConsumption[player.slug], index + 1]),
          'Coffee ranks active and alumni with positive counts across all events');
          await dnaTab.click();
          assert.equal(await page.locator('#dashboard-career-note').isVisible(), true);
          await page.locator('[data-dashboard-category="performance"]').click();
        }
        if (file.startsWith('standings')) assert.equal(await page.locator('#standings-table tbody .standings-row-link').count(), mttPlayers.size);
        if (file.startsWith('player.html')) {
          await page.locator('.player-body-count-card').waitFor();
          assert.ok((await page.locator('#player-stats').innerText()).includes(`$${providenceCash.toLocaleString('en-US')}`));
          assert.equal(await page.locator('.player-dna-card').count(), 1);
          assert.equal(await profileCoffee.locator('.player-stat-metric').textContent(), expectedCups);
          assert.equal(await profileCoffee.locator('.coffee-icon').count(), 1);
          await profileCoffee.focus();
          assert.equal(await page.locator('#player-formula-display').textContent(), 'Confirmed cups served across all dated tallies.');
        }
        if (file.startsWith('form-lab')) {
          await page.locator('#fl-player-select').selectOption({ label: 'Liam O' }, { force: true });
          const liamCount = mttBounty.filter(e => e.players.some(p => p.slug === 'liam-o' && p.entries > 0)).length;
          assert.ok((await page.locator('#fl-player-card').innerText()).includes(`${Math.min(6,liamCount)} shown / ${liamCount} matching event`));
        }
        if (file.startsWith('streaks')) {
          assert.match(await page.locator('#streak-longest-title').innerText(), /in This View/);
          if (mttBounty.length < 2) assert.match(await page.locator('#streak-player-detail').innerText(), /two matching appearances/);
        }
        if (file.startsWith('player-movement')) {
          await page.locator('.pm-btn[data-sort="cold"]').click();
          if (mttBounty.length < 4) assert.match(await page.locator('#pm-top-movers').innerText(), /four matching appearances/);
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        assert.equal(overflow, false, `${file} overflows at ${width}px`);
        await choose('bounty', 'without');
        await page.waitForFunction(count => document.querySelector('[data-stat-scope-summary]').textContent.includes(`${count} matching event`), mttNoBounty.length);
        if (!mttNoBounty.length && file.startsWith('standings')) assert.match(await page.locator('#standings-table tbody').innerText(), /No results match/);
        if (!mttNoBounty.length && file.startsWith('form-lab')) assert.match(await page.locator('#fl-chart-subtitle').innerText(), /no results in the selected events/);
        await page.locator('[data-stat-reset]').click();
        assert.match(await page.locator('#stat-format-trigger').innerText(), /All Formats/);
        assert.match(await page.locator('#stat-bounty-trigger').innerText(), /All Events/);
        if (file.startsWith('streaks')) {
          assert.match(await page.locator('#streak-longest-title').innerText(), /All-Time Heaters/);
          assert.ok(await page.locator('#streak-player-select option').count() > 1);
        }
        if (file.startsWith('player-movement')) {
          assert.equal(await page.locator('.pm-btn[data-sort="cold"]').getAttribute('aria-pressed'), 'true');
          assert.ok(await page.locator('#pm-player-grid .pm-player-card').count() > 0);
          assert.deepEqual(await heaterBoard(), heaterColdBaseline, 'Reset rebuilds the same prior-event baseline, without cross-scope movement');
        }
        console.log(`PASS ${width}px ${file}: filters, empty state, reset, overlay and width`);
      }
      await choose('format', 'mtt');
      await choose('bounty', 'with');
      await page.reload();
      await page.locator('#stat-format-trigger').waitFor();
      assert.match(await page.locator('#stat-format-trigger').innerText(), /All Formats/);
      assert.match(await page.locator('#stat-bounty-trigger').innerText(), /All Events/);
      await choose('format', 'mtt');
      await choose('bounty', 'with');
      await page.goto(`${base}/standings.html`);
      await page.locator('#stat-format-trigger').waitFor();
      assert.match(await page.locator('#stat-format-trigger').innerText(), /All Formats/);
      assert.match(await page.locator('#stat-bounty-trigger').innerText(), /All Events/);
      await page.locator('#stat-format-trigger').focus();
      await page.keyboard.press('Home');
      await page.keyboard.press('Enter');
      assert.match(await page.locator('#stat-format-trigger').innerText(), /All Formats/);
      assert.equal(errors.length, 0, errors.join('\n'));
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
