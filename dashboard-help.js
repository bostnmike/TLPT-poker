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
      tip: 'Wins count opponent bounties. Profit / loss includes your retained bounty too. Play three distinct career events in any format. One matching bounty game is enough. Rebuys add no appearances.',
      metrics: {
        bountiesWon: 'Opponent bounties collected. Keeping your own bounty and winner-only forfeitures do not count.',
        bountyNet: 'Collected and retained bounty returns minus bounty money posted. This includes recorded zeroes and opt-outs from the first matching bounty event.'
      }
    },
    performance: {
      title: 'Performance', portrait: 'classic',
      intro: 'Compare efficiency and frequency. Find raw totals and overall profit on Standings.',
      tip: 'Play three distinct career events in any format. Rebuys stay in the same event. With two single-table games and one MTT, the MTT filter uses just that one MTT. Zero ROI and losses count. The other three rates require a nonzero result.',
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
      tip: 'Play three distinct career events in any format. Rebuys add no appearances. Choose a rating with a nonzero score. DNA always uses your whole career. Your filters are saved for when you switch back.',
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
      tip: 'Players need three distinct career events in any format. Rebuys add no appearances. All their dated tallies count, including decaf. Event filters do not apply.',
      metrics: { coffeeConsumed: 'Cups served from the league’s dated coffee tallies.' }
    }
  };
  const panel = document.getElementById('dashboard-metric-panel');
  const select = document.getElementById('dashboard-metric-select');
  // The written guide and the audio player must resolve the same selected metric.
  function currentSelection() {
    const category = panel?.dataset.dashboardMetricGroup || 'performance';
    const view = views[category] || views.performance;
    const metrics = DASHBOARD_METRICS_BY_CATEGORY[category] || DASHBOARD_METRICS_BY_CATEGORY.performance;
    const selected = metrics.find(metric => metric.key === select?.value) || metrics[0];
    return {category, view, metrics, selected};
  }

  const recordings = {
    roi: 'media/norm-narrates/norm-dashboard-roi.mp3?v=ceee01629edcef08',
    cashRate: 'media/norm-narrates/norm-dashboard-cash-rate.mp3?v=a20a6fb6aa74c5a4',
    hitRate: 'media/norm-narrates/norm-dashboard-knockouts-per-entry.mp3?v=8192878073cd4666',
    bubbleRate: 'media/norm-narrates/norm-dashboard-bubble-rate.mp3?v=aaa34e0a01c18838',
    bountiesWon: 'media/norm-narrates/norm-dashboard-bounties-won.mp3?v=28650781c7a9deb3',
    bountyNet: 'media/norm-narrates/norm-dashboard-bounty-profit-loss.mp3?v=0229539b16253fcf',
    trueSkillScore: 'media/norm-narrates/norm-dashboard-power.mp3?v=8ad6675a43063ee3',
    luckIndex: 'media/norm-narrates/norm-dashboard-luck.mp3?v=5c44497a19b73582',
    clutchIndex: 'media/norm-narrates/norm-dashboard-clutch.mp3?v=abc2ae421511f9c5',
    aggressionIndex: 'media/norm-narrates/norm-dashboard-aggression.mp3?v=a94c4db18c38c0e5',
    survivorIndex: 'media/norm-narrates/norm-dashboard-survivor.mp3?v=ca260812bf68a4b4',
    tiltIndex: 'media/norm-narrates/norm-dashboard-composure.mp3?v=343bf28d22a0dfde',
    coffeeConsumed: 'media/norm-narrates/norm-dashboard-coffee-analytics.mp3?v=c0dd7683ed42a793'
  };
  const syncNarration = window.TLPTGuide.mount(opener, () => {
    const {view, selected} = currentSelection();
    return {
      title: selected.label,
      portrait: view.portrait,
      description: view.description || 'Norm’s take on ' + view.title + '.',
      audio: recordings[selected.key]
    };
  });
  select?.addEventListener('change', syncNarration);
  // Switching tabs restores the last metric without firing a select change.
  if (panel) new MutationObserver(syncNarration).observe(panel, {attributes:true,attributeFilter:['data-dashboard-metric-group']});
  const add = (tag, text, parent = content) => {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  let priorOverflow = '';
  opener.addEventListener('click', () => {
    const {category, view, metrics, selected} = currentSelection();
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
    add('h3', 'Who qualifies?');
    add('p', window.TLPTField.qualification(selected.key));
    if (category !== 'coffee') {
      add('p', 'Below the podium, active players and alumni keep their original ranks within separate groups.');
    }
    if (eventRanked) {
      add('h3', 'What the event filters do');
      add('p', 'Event format selects single-table / Sit & Go, multi-table, or both. Bounties selects events with bounties, without bounties, or both—not whether an individual player opted in. ' + (selected.key === 'bountyNet' ? 'This bounty ranking requires a matching bounty-game appearance, including opt-outs. Without Bounties has no bounty results.' : 'After three career tournaments, one matching game is enough. Only matching games contribute to the selected stat.'));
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
