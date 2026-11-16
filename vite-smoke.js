(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = [];
  const buttons = () => [...document.querySelectorAll('#actions button')];
  const labels = () => buttons().map(b => b.querySelector('.action-label span:last-child').textContent);
  const click = async (prefix, wait = 150) => {
    const btn = buttons().find(b => b.querySelector('.action-label span:last-child').textContent.startsWith(prefix));
    if (!btn) throw new Error(`No button "${prefix}" among ${JSON.stringify(labels())}`);
    if (btn.disabled) throw new Error(`Button "${prefix}" is disabled`);
    btn.click();
    await sleep(wait);
  };
  const text = () => document.querySelector('#text').textContent;
  localStorage.clear();
  out.push({ title: labels() });
  await click('Begin');
  out.push({ town: labels(), saved: Boolean(localStorage.getItem('dragons-reckoning-save-v1')) });
  // Market: buy a weapon, then check inventory back button.
  await click('Visit the Market');
  await click('Blacksmith');
  const buy = [...document.querySelectorAll('#inventory .mini-btn')].find(b => b.textContent === 'Buy' && !b.disabled);
  const goldBefore = document.querySelector('#goldText').textContent;
  if (buy) buy.click();
  await sleep(150);
  out.push({ shop: { goldBefore, goldAfter: document.querySelector('#goldText').textContent, msg: text(), weapon: document.querySelector('#gearWeapon').textContent } });
  await click('Sell items');
  out.push({ inventoryOpen: !document.querySelector('#inventory').classList.contains('hidden'), invActions: labels() });
  await click('Back');
  out.push({ afterInventoryBack: labels().slice(0, 2) });
  await click('Back to Town Square');
  // Inventory from town, Back must return to town.
  await click('Open Inventory');
  await click('Back');
  out.push({ backToTown: labels()[0] === 'Visit the Market' });
  // World map -> Cave -> Explore -> fight.
  await click('Set Out');
  const travel = [...document.querySelectorAll('#inventory .mini-btn')].find(b => b.textContent === 'Travel');
  travel.click();
  await sleep(150);
  out.push({ zone: text().slice(0, 40), zoneActions: labels() });
  await click('Explore', 400);
  const panelVisible = !document.querySelector('#monsterPanel').classList.contains('hidden');
  const sprite = document.querySelector('#monsterSprite');
  await sleep(600);
  out.push({ battle: { panelVisible, monster: document.querySelector('#monsterName').textContent, spriteSrc: sprite.getAttribute('src'), spriteLoaded: sprite.complete && sprite.naturalWidth > 0, actions: labels() } });
  // Fight until it ends (bounded).
  let rounds = 0;
  while (rounds < 25 && !document.querySelector('#monsterPanel').classList.contains('hidden')) {
    const atk = buttons().find(b => b.textContent.includes('Attack') && !b.disabled);
    if (atk) atk.click();
    await sleep(1300);
    rounds++;
  }
  await sleep(1200);
  const logLines = [...document.querySelectorAll('#log .log-line')].map(l => l.textContent);
  out.push({ fight: { rounds, ended: document.querySelector('#monsterPanel').classList.contains('hidden'), hp: document.querySelector('#hpText').textContent, lastLog: logLines.slice(-3), afterActions: labels() } });
  // Hero background and mute button.
  const bg = getComputedStyle(document.body).backgroundImage;
  document.querySelector('#muteBtn').click();
  out.push({ bg, muteLabel: document.querySelector('#muteBtn').textContent, muteStored: localStorage.getItem('dragons-reckoning-muted') });
  return JSON.stringify(out, null, 1);
})()