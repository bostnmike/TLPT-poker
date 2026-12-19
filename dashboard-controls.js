/* Dashboard-only compact layout. Shared scope calculations remain untouched. */
(() => {
  const host = document.getElementById('dashboard-event-scope');
  const toggle = document.getElementById('dashboard-filter-toggle');
  if (!host || !toggle) return;
  const mobile = window.matchMedia('(max-width:700px)');
  const panel = document.getElementById('dashboard-metric-panel');
  const filters = host.closest('.dashboard-event-filters');
  let expanded = false;
  const layout = () => {
    const career = ['player-dna', 'coffee'].includes(panel?.dataset.dashboardMetricGroup);
    filters.hidden = career;
    toggle.hidden = career || !mobile.matches;
    host.hidden = career || (mobile.matches && !expanded);
    toggle.setAttribute('aria-expanded', String(!host.hidden));
  };
  toggle.addEventListener('click', () => { expanded = !expanded; layout(); });
  mobile.addEventListener('change', layout);
  if (panel) new MutationObserver(layout).observe(panel, {attributes:true, attributeFilter:['data-dashboard-metric-group']});
  layout();
  const sync = () => {
    const format = host.querySelector('#stat-format');
    const bounty = host.querySelector('#stat-bounty');
    if (!format || !bounty) return;
    const active = format.value !== 'all' || bounty.value !== 'all';
    const label = toggle.querySelector('[data-dashboard-filter-label]');
    const count = window.TLPTStats?.selectedEvents().length || 0;
    label.textContent = active ? [
      format.value === 'all' ? 'All formats' : format.value === 'single' ? 'Sit & Go' : 'Multi-table',
      bounty.selectedOptions[0].textContent
    ].join(' · ') : `All ${count} events`;
    const formatLabel = host.querySelector('label > span');
    if (formatLabel) formatLabel.textContent = 'Event format';
    const formatTrigger = document.getElementById('stat-format-trigger');
    if (formatTrigger) {
      formatTrigger.dataset.fieldLabel = 'Event format';
      formatTrigger.setAttribute('aria-label', `Event format: ${format.selectedOptions[0].textContent}`);
    }
    toggle.classList.toggle('is-filtered', active);
    const reset = host.querySelector('[data-stat-reset]');
    const feedback = host.querySelector('.stat-scope-feedback');
    if (reset && feedback) {
      if (!feedback.contains(reset)) feedback.insertBefore(reset, feedback.querySelector('details'));
      if (!active && document.activeElement === reset) {
        (host.hidden ? toggle : document.getElementById('stat-format-trigger'))?.focus();
      }
      reset.hidden = !active;
      reset.textContent = 'Reset';
    }
    const summary = host.querySelector('[data-stat-scope-summary]');
    if (summary) summary.hidden = true;
    const help = host.querySelector('.stat-scope-help > summary');
    if (help) help.textContent = 'About these filters';
  };
  window.addEventListener('tlpt:stat-scope-change', sync);
  const observer = new MutationObserver(() => {
    if (host.querySelector('#stat-format')) { observer.disconnect(); sync(); }
  });
  observer.observe(host, {childList:true, subtree:true});
  sync();
})();

// Render the same ranked set used by the counter and the scope controls.
window.TLPTField = (() => {
  const choices = document.getElementById('metric-choices');
  const detail = document.getElementById('field-detail');
  const short = {roi:'ROI', hitRate:'Knockout rate', bountyNet:'Bounty P/L'};
  const make = (tag, cls, text) => {
    const node = document.createElement(tag);
    node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const qualification = key => {
    const minimum = 'Three distinct career events. Rebuys don’t count. ';
    if (key === 'coffeeConsumed') return minimum + 'At least one confirmed cup, including decaf.';
    const scope = window.TLPTStats?.active() && dashboardCategoryForSort(key) !== 'player-dna'
      ? 'Only matching games count here, even if there’s just one. ' : '';
    if (key === 'roi') return minimum + scope + 'Break-even results and losses count.';
    if (key === 'bountyNet') return minimum + 'One matching bounty game, including opt-outs, zeroes and losses.';
    return minimum + scope + 'A nonzero result is required.';
  };
  function fieldValue(player, key) {
    if (key !== 'roi' || !Number.isFinite(player.profit) || !Number.isFinite(player.totalCost) || player.totalCost <= 0) {
      return formatStatValue(player, key);
    }
    // Use the original cents to round at the half-tenth, avoiding a floating
    // point percentage such as 193.64999999999998 for an exact 193.65%.
    const profitCents = Math.round(player.profit * 100);
    const costCents = Math.round(player.totalCost * 100);
    const tenths = Math.round(Math.abs(profitCents) * 1000 / costCents);
    return (profitCents < 0 ? '-' : '') + (tenths / 10).toFixed(1) + '%';
  }
  function switchMetric(key) {
    const select = document.getElementById('dashboard-metric-select');
    select.value = key;
    select.dispatchEvent(new Event('change', {bubbles:true}));
  }
  function compare(player, metrics, key, link, mean) {
    const close = make('button','field-btn','Close');
    close.addEventListener('click', () => detail.close());
    const title = make('h2','',player.name);
    title.id = 'field-player';
    const profile = make('a','field-btn','Full profile ↗');
    profile.href = link;
    const values = make('dl','field-numbers');
    const add = (label,value) => values.append(make('dt','',label), make('dd','',value));
    if (key !== 'coffeeConsumed') add('Tournament appearances',player.buyIns);
    for (const metric of metrics) {
      add(metric.label, Number.isFinite(player[metric.key]) ? fieldValue(player, metric.key) : '—');
    }
    add(dashboardMetricLabel(key) + ' · field average',mean);
    detail.replaceChildren(close,title,values,profile);
    detail.showModal();
  }
  function render(grid, sorted, key) {
    const group = dashboardCategoryForSort(key);
    const metrics = DASHBOARD_METRICS_BY_CATEGORY[group];
    if (!metrics) return;
    if (choices.dataset.group !== group) {
      choices.dataset.group = group;
      choices.replaceChildren();
      if (metrics.length > 1) for (const metric of metrics) {
        const btn = make('button','field-btn');
        btn.type = 'button';
        btn.dataset.metricChoice = metric.key;
        const icon = make('span','',metric.icon);
        icon.setAttribute('aria-hidden','true');
        btn.append(icon, ' ' + (short[metric.key] || metric.label));
        btn.addEventListener('click', () => switchMetric(metric.key));
        choices.append(btn);
      }
    }
    for (const btn of choices.children) btn.setAttribute('aria-pressed',String(btn.dataset.metricChoice === key));
    document.getElementById('qualifier').replaceChildren(make('strong','','Who qualifies? '),qualification(key));
    const average = document.getElementById('field-mean');
    const hero = document.getElementById('dashboard-current-stat');
    const explanation = {
      roi:'How much each dollar put into play earned or lost.',
      cashRate:'How often a player finishes in the money.',
      hitRate:'100% means one knockout per entry.',
      bubbleRate:'How often a player finishes one spot short of the money.',
      bountiesWon:'Eligible bounties collected from opponents.',
      bountyNet:'The net return from bounties alone.',
      trueSkillScore:'A career score combining six performance measures.',
      luckIndex:'How actual career results compare with expectations.',
      clutchIndex:'How consistently a player finishes in the money.',
      aggressionIndex:'How often a player eliminates an opponent.',
      survivorIndex:'A blend of cashes, bubble avoidance and eliminations.',
      tiltIndex:'Fewer rebuys and bubbles raise this career score.',
      coffeeConsumed:'Confirmed cups served across the league.'
    };
    hero.append(make('small','field-meaning',explanation[key]));
    average.replaceChildren();
    if (!sorted.length) return;
    const values = sorted.map(p => p[key]);
    const mean = values.reduce((sum,x) => sum+x,0)/values.length;
    const formatted = ['coffeeConsumed','bountiesWon'].includes(key) ? mean.toFixed(1) : formatStatValue({[key]:mean},key);
    average.append('Field average ', make('strong','',formatted));
    const min = Math.min(0,...values);
    const span = Math.max(0,...values)-min || 1;
    const percent = x => (x-min)*100/span + '%';
    const podium = make('div','field-podium');
    podium.dataset.count = Math.min(3,sorted.length);
    const rows = make('div','field-rows');
    const cards = [...grid.querySelectorAll('.dashboard-card')].sort((a,b) =>
      Number(a.querySelector('.dashboard-list-rank').textContent)-Number(b.querySelector('.dashboard-list-rank').textContent));
    const order = cards.map((card,i) => i);
    if (key !== 'coffeeConsumed') {
      order.sort((a,b) => Number(window.TLPTRoster.isAlumni(sorted[a])) - Number(window.TLPTRoster.isAlumni(sorted[b])));
    }
    const more = make('button','field-btn field-more');
    let full = false;
    const refresh = () => {
      rows.replaceChildren();
      let prior = '';
      for (const i of order) {
        const card = cards[i];
        if (i < 3) continue;
        const label = key === 'coffeeConsumed' ? 'All players' : window.TLPTRoster.isAlumni(sorted[i]) ? 'Alumni' : 'Active players';
        card.hidden = !full && i >= 8;
        if (prior !== label && !card.hidden) {
          rows.append(make('h3','field-subhead',label));
          prior = label;
        }
        rows.append(card);
      }
      more.setAttribute('aria-expanded',String(full));
      more.textContent = full ? 'Show top 8 ↑' : 'Show all ' + cards.length + ' players ↓';
    };
    for (const [i,card] of cards.entries()) {
      const player = sorted[i];
      const name = card.querySelector('.dashboard-player-name');
      const rank = card.querySelector('.dashboard-list-rank');
      const portrait = card.querySelector('.dashboard-card-top');
      const value = card.querySelector('.dashboard-card-value');
      card.className = 'dashboard-card field-card';
      card.dataset.rank = i+1;
      card.setAttribute('aria-haspopup','dialog');
      const label = fieldValue(player, key);
      value.dataset.targetValue = label;
      value.textContent = label;
      const games = group === 'performance'
        ? player.buyIns + (player.buyIns === 1 ? ' game' : ' games')
        : '';
      card.setAttribute('aria-label', 'Rank ' + (i+1) + ', ' + player.name + ', ' + label + (games ? ', ' + games : '') + '. Compare stats');
      if (window.TLPTRoster.isAlumni(player)) name.append(make('small','field-alum','Alumni'));
      card.replaceChildren(rank,portrait,name);
      if (i < 3) podium.append(card);
      else {
        const bar = make('span','field-bar');
        bar.setAttribute('aria-hidden','true');
        bar.style.setProperty('--mean',percent(mean));
        bar.style.setProperty('--from',percent(Math.min(0,player[key])));
        bar.style.setProperty('--length',Math.abs(player[key])*100/span + '%');
        if (player[key] < 0) bar.classList.add('loss');
        card.append(bar);
      }
      if (games) {
        const result = make('div', 'field-result');
        result.append(value, make('small', 'field-games', games));
        card.append(result);
      } else {
        card.append(value);
      }
      card.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        compare(player,metrics,key,card.href,formatted);
      });
    }
    grid.replaceChildren(podium);
    if (cards.length > 3) {
      grid.append(make('p','field-caption','Rankings continue below. The dashed line marks the field average.'), rows);
      refresh();
      if (cards.length > 8) {
        more.addEventListener('click', () => { full = !full; refresh(); });
        grid.append(more);
      }
    }
  }
  return {render, qualification};
})();
