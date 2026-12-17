/* Contextual help uses the same metric names and formulas as the Dashboard. */
(() => {
  const dialog = document.getElementById('dashboard-help');
  const opener = document.querySelector('[data-dashboard-help-open]');
  const content = document.getElementById('dashboard-help-content');
  if (!dialog || !opener || !content) return;
  const views = {
    bounties: {
      title: 'Bounties', portrait: 'hotline',
      intro: 'Compare bounty wins and the money players kept after paying for bounties.',
      tip: 'Wins count opponent bounties. Profit / loss includes your retained bounty too. A single filtered game can qualify for wins. The full board needs two separate games and a win.',
      metrics: {
        bountiesWon: 'Opponent bounties collected. Keeping your own bounty and winner-only forfeitures do not count.',
        bountyNet: 'Collected and retained bounty returns minus bounty money posted. This includes recorded zeroes and opt-outs from the first matching bounty event.'
      }
    },
    performance: {
      title: 'Performance', portrait: 'classic',
      intro: 'Compare efficiency and frequency. Find raw totals and overall profit on Standings.',
      tip: 'ROI counts from the first game. The other three rates require two separate games and a non-zero rate. Filtering reduces that minimum to one matching game. A rebuy adds an entry, never an appearance.',
      metrics: {
        roi: 'Profit divided by total cost, including bounty purchases. This is a percentage, not total winnings.',
        hitRate: 'Knockouts divided by all entries: initial buy-ins plus rebuys and reloads. It is shown as a percentage; 100% means one knockout per entry, not a guaranteed elimination.',
        cashRate: 'Tournament cashes divided by initial buy-ins. Rebuys do not add another tournament appearance.',
        bubbleRate: 'Bubble finishes divided by initial buy-ins. A higher value means more near-misses, not better performance.'
      }
    },
    'player-dna': {
      title: 'Player DNA', portrait: 'detective',
      intro: 'Explore career-wide statistical ratings. These describe recorded results—not a scientific personality assessment.',
      tip: 'Choose a career rating above the rankings. Event filters are hidden because they do not change these ratings. Your event selections are kept for when you return to another view.',
      metrics: {
        trueSkillScore: 'The combined Power Index blends normalized performance measures and an appearance bonus using fixed benchmarks.',
        luckIndex: 'Actual profit compared with modeled expected profit. It is a statistical comparison, not evidence that the deck has a personal agenda.',
        clutchIndex: 'Normalized career cash frequency: how often a player finishes in the money.',
        aggressionIndex: 'Normalized knockouts per entry—not a measurement of betting behavior.',
        survivorIndex: 'A normalized blend of cash rate, bubble avoidance and knockout rate.',
        tiltIndex: 'A score rewarding fewer rebuys and bubble finishes, with small samples softened toward the middle. It does not measure actual mood.'
      }
    },
    coffee: {
      title: 'Caffeination', portrait: 'classic', description: 'How the coffee tally works.',
      intro: 'See how many confirmed cups each player has had.',
      tip: 'All dated tallies count, including decaf. Event filters do not apply.',
      metrics: { coffeeConsumed: 'Cups served from the league’s dated coffee tallies.' }
    }
  };
  const currentCategory = () => document.getElementById('dashboard-metric-panel')?.dataset.dashboardMetricGroup || 'performance';
  const syncNarration = window.TLPTGuide.mount(opener, () => {
    const category = currentCategory();
    const view = views[category] || views.performance;
    return {title:view.title, portrait:view.portrait, description:view.description, audio:'media/norm-narrates/norm-dashboard-' + category + '-analytics.mp3'};
  });
  const panel = document.getElementById('dashboard-metric-panel');
  if (panel) new MutationObserver(syncNarration).observe(panel, {attributes:true,attributeFilter:['data-dashboard-metric-group']});
  const add = (tag, text, parent = content) => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  let priorOverflow = '';
  opener.addEventListener('click', () => {
    const select = document.getElementById('dashboard-metric-select');
    const category = document.getElementById('dashboard-metric-panel')?.dataset.dashboardMetricGroup || 'performance';
    const view = views[category] || views.performance;
    const metrics = DASHBOARD_METRICS_BY_CATEGORY[category] || DASHBOARD_METRICS_BY_CATEGORY.performance;
    const selected = metrics.find(metric => metric.key === select?.value) || metrics[0];
    document.getElementById('dashboard-help-title').textContent = view.title + ' · How to use this view';
    content.replaceChildren();
    add('p', view.intro).className = 'dashboard-help-intro';
    add('h3', 'Start here');
    add('p', view.tip);
    add('h3', 'What the numbers mean');
    const list = add('dl', '');
    for (const metric of metrics) {
      const term = add('dt', metric.label + (metric.key === selected.key ? ' · Selected' : ''), list);
      if (metric.key === selected.key) term.className = 'dashboard-help-selected';
      add('dd', view.metrics[metric.key], list);
    }
    const calculation = add('details', '');
    add('summary', selected.label + ' · Calculation', calculation);
    add('p', STAT_FORMULAS[selected.key] || 'See the metric definition above.', calculation);
    add('h3', 'Reading the ranking');
    add('p', 'The podium shows the top three. The dashed line marks the average of all qualifying players, with each player counted once. Bars start at zero. Expand the list for the full field or select a player to compare their numbers and open their profile.');
    const keepZero = dashboardIncludesZero(selected.key);
    add('p', category === 'coffee'
      ? 'Players are ranked by cups served, with alphabetical tie-breaks.'
      : 'Players are ordered from highest value to lowest, with alphabetical tie-breaks. Higher is not always better—for example, bubbles. ' + (keepZero ? 'Recorded $0 and 0% results remain visible, between positive and negative results.' : 'Zero values are omitted; negative financial results remain visible.'));
    const eventRanked = category !== 'player-dna' && category !== 'coffee';
    const scoped = eventRanked && window.TLPTStats?.active();
    add('p', category === 'coffee'
      ? 'Players enter this ranking when they have at least one recorded cup.'
      : selected.key === 'bountyNet'
      ? 'Bounty profit / loss includes players with a recorded appearance in a bounty-enabled event within this view, including first-time players and recorded $0 results. Players who have not played a matching bounty game are excluded.'
      : keepZero
      ? 'Financial rankings include everyone with a recorded tournament appearance in this view, including first-time players and players with a zero result. Never-played players and missing results are excluded.'
      : dashboardNeedsTwoAppearances(selected.key, scoped)
      ? 'Players must have played in at least two separate tournaments over their career and have a non-zero result for this metric. A rebuy in the same tournament does not add an appearance.'
      : scoped
      ? 'This filtered view includes players with a matching tournament appearance and a non-zero value for the selected metric.'
      : 'This view includes players with at least two career entries (initial buy-ins plus rebuys) and a non-zero value for the selected metric.');
    if (category !== 'coffee') {
      add('p', 'Below the podium, active players and alumni keep their original ranks within separate groups.');
    }
    if (eventRanked) {
      add('h3', 'What the event filters do');
      add('p', 'Event format selects single-table / Sit & Go, multi-table, or both. Bounties selects events with bounties, without bounties, or both—not whether an individual player opted in. ' + (selected.key === 'bountyNet' ? 'This bounty ranking requires a matching bounty-game appearance, including opt-outs. Without Bounties has no bounty results.' : 'The qualification rules above still apply.'));
      add('p', 'Filters start at All. Reset clears only event filters, not your chosen stat. Career ratings, cards and awards never change. Small samples deserve caution, even when they make you look terrific.');
    }
    priorOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  dialog.querySelector('[data-dashboard-help-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.body.style.overflow = priorOverflow;
    opener.focus();
  });
})();
