/**
 * End-to-end smoke + AIRPLANE-MODE test (Playwright library, no test runner needed).
 *   npm run build && npm run preview &   then   npm run test:e2e
 * Env: BASE_URL (default http://localhost:4173/supreme-guide/), SHOTS=dir to save screenshots.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/supreme-guide/';
const SHOTS = process.env.SHOTS;
const ok = (msg) => console.log(`  ✔ ${msg}`);
const fail = (msg) => { console.error(`  ✘ ${msg}`); process.exitCode = 1; };

async function run(name, ctxOpts) {
  let estimates = 0;
  console.log(`\n▶ ${name}`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
  const shot = (f) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}-${f}.png` });

  // 1. Online first visit
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.hero-logo img');
  const logoOk = await page.$eval('.hero-logo img', (i) => i.complete && i.naturalWidth > 0);
  logoOk ? ok('official logo renders') : fail('logo image missing');
  // First launch: 3 questions (mobile plays them, desktop skips with “Later”); shown only once.
  await page.waitForSelector('text=What is your name?', { timeout: 8000 }).then(() => ok('first-launch questions shown to a new player'), () => fail('first-launch questions missing'));
  if (name === 'mobile') {
    await page.fill('input[aria-label="Your first name"]', 'Lea');
    await page.click('.modal .chip >> nth=2');
    await page.click('text=Next');
    await page.click('text=8 or older');
    await page.click('text=Not now, I want to play');
    await page.waitForSelector('.question-card', { timeout: 10000 });
    ok('first launch: name, avatar, age, then straight into a quick quiz');
    await page.goto(`${BASE}#/profile`);
    (await page.inputValue('#nm')) === 'Lea' ? ok('first launch saved the name') : fail('first launch did not save the name');
    await page.goto(BASE);
  } else {
    await page.click('text=Later');
  }
  await page.waitForSelector('.hero-logo img');
  await page.waitForTimeout(600);
  (await page.$('text=What is your name?')) ? fail('first-launch questions shown twice') : ok('first-launch questions not shown again');
  await page.waitForTimeout(1500); // let animations move (the logo orbit rotates)
  const overflow = await page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const culprits = [...document.querySelectorAll('body *')]
      .filter((e) => !e.closest('.maplibregl-map') && e.getBoundingClientRect().right > W + 0.5)
      .slice(0, 3).map((e) => `${e.tagName}.${String(e.className).slice(0, 30)}`);
    return { px: document.documentElement.scrollWidth - W, culprits };
  });
  overflow.px <= 0 ? ok('no horizontal scroll') : fail(`horizontal overflow ${overflow.px}px (${overflow.culprits.join(', ')})`);
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null || false, null, { timeout: 20000 }).catch(() => {});
  // Ensure SW controls the page (first load installs it; reload to be controlled).
  await page.reload({ waitUntil: 'networkidle' });
  const controlled = await page.evaluate(() => !!navigator.serviceWorker?.controller);
  controlled ? ok('service worker controls the page') : fail('service worker not controlling');
  await page.waitForSelector('.map[data-loaded="1"]', { timeout: 20000 }).then(() => ok('interactive map loaded (online)'), () => fail('map did not load online'));
  (await page.$$('.legend-card')).length === 10 ? ok('10 legendary journeys on the home page') : fail('legendary journeys missing');
  await shot('home');

  // 2. AIRPLANE MODE
  await ctx.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.hero-logo img', { timeout: 15000 });
  ok('app shell reloads offline');
  (await page.isVisible('text=Offline')) ? ok('offline badge visible') : fail('offline badge missing');

  // Quiz offline
  await page.goto(`${BASE}#/quiz/quick`);
  await page.waitForSelector('.question-card', { timeout: 15000 });
  for (let i = 0; i < 8; i++) {
    if (await page.$('.chrono-item')) { for (const it of await page.$$('.chrono-item')) await it.click(); await page.click('text=Check order'); }
    else if (await page.$('.svgmap')) { await page.click('text=Can’t tap the map? Choose from a list'); await page.click('.answer >> nth=0'); }
    else if (await page.$('.estimate')) { await page.fill('.estimate input[type=range]', '700'); await page.click('text=Lock in my guess'); estimates++; }
    else await page.click('.answer >> nth=0');
    await page.waitForSelector('.feedback');
    await page.click('.feedback .btn');
  }
  await page.waitForSelector('.big-score');
  ok('full quiz played offline');
  await shot('quiz-result');

  // Trip creation offline (curated train, stop-to-stop geometry, offline country detection)
  await page.goto(`${BASE}#/plan/train`);
  await page.click('text=Ride this route → >> nth=0');
  await page.waitForSelector('text=Countries along the way', { timeout: 20000 });
  ok('trip created offline with countries computed locally');
  (await page.isVisible('.phrases')) ? ok('local phrases card on a legendary journey') : fail('phrases card missing');
  await page.waitForSelector('.map[data-loaded="1"]', { timeout: 20000 }).then(() => ok('interactive map loaded OFFLINE with route'), () => fail('map did not load offline'));
  await page.click('text=Play stage quiz');
  await page.waitForSelector('.question-card');
  // Finish the stage quiz: countries reached on the trip are stamped whatever the score.
  while (await page.$('.question-card')) {
    if (await page.$('.chrono-item')) { for (const it of await page.$$('.chrono-item')) await it.click(); await page.click('text=Check order'); }
    else if (await page.$('.svgmap')) { await page.click('text=Can’t tap the map? Choose from a list'); await page.click('.answer >> nth=0'); }
    else if (await page.$('.estimate')) { await page.fill('.estimate input[type=range]', '700'); await page.click('text=Lock in my guess'); estimates++; }
    else await page.click('.answer >> nth=0');
    await page.waitForSelector('.feedback');
    await page.click('.feedback .btn');
  }
  ok(`stage quiz played offline${estimates ? ` (incl. ${estimates} estimation question(s))` : ''}`);
  // Duel on one phone, still offline, with the route's questions: the profile + one added player.
  await page.click('text=Duel on this phone');
  await page.fill('input[aria-label="Another player’s first name"]', 'Ana');
  await page.click('button:has-text("Add")');
  await page.click('button:has-text("5 questions")');
  await page.click('button:has-text("Start!")');
  let turns = 0, reveals = 0;
  while (!(await page.$('.podium'))) {
    if (await page.$('.pass-card')) {
      await page.click('.pass-card .btn');
      if (await page.$('.answer.right')) fail('previous answer visible to the next player');
      await page.click('.answer >> nth=0'); turns++;
    } else if (await page.$('text=Next question')) { reveals++; await page.click('text=Next question'); }
    else await page.waitForTimeout(100);
    if (turns > 40) break;
  }
  turns === 10 && reveals === 5 ? ok('duel on one phone played offline (2 players × 5 route questions, podium)') : fail(`duel: ${turns} turns, ${reveals} reveals`);
  await shot('duel');
  await page.click('text=Leave the game');
  // Arrival: the memory quiz on what the guide told along this route, offline.
  await page.click('text=Mark journey as complete');
  await page.click('text=Play the memory quiz');
  await page.waitForSelector('.question-card');
  let mq = 0;
  while (await page.$('.question-card')) {
    await page.click('.answer >> nth=0');
    await page.waitForSelector('.feedback');
    await page.click('.feedback .btn'); mq++;
    if (mq > 10) break;
  }
  const memScore = await page.textContent('.memory-box').catch(() => '');
  mq >= 4 && /\d+\/\d+/.test(memScore ?? '') ? ok(`memory quiz played offline (${mq} questions about the trip)`) : fail(`memory quiz: ${mq} questions, box: ${memScore}`);
  // Guide mode (statements instead of questions), still offline.
  await page.click('.seg button >> nth=1');
  await page.waitForSelector('.guide-now', { timeout: 10000 }).then(() => ok('guide mode shows facts offline'), () => fail('guide mode did not render'));
  await page.click('.seg button >> nth=0');
  await shot('trip');

  // Persisted progress survives reload offline
  const xp = await page.textContent('.topbar .pill.gold');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.topbar .pill.gold');
  (await page.textContent('.topbar .pill.gold')) === xp ? ok('progress persisted (IndexedDB)') : fail('progress lost after reload');

  // Play screen: 6 games up front, the 10 others behind “More games” — none lost.
  await page.goto(`${BASE}#/play`);
  await page.waitForSelector('text=More games');
  const front = await page.$$eval('.page > .grid a.tile', (as) => as.map((a) => a.getAttribute('href')).filter((h) => !h.includes('/quiz/tour')));
  await page.click('text=More games');
  const all = await page.$$eval('.page > .grid a.tile', (as) => as.map((a) => a.getAttribute('href')).filter((h) => !h.includes('/quiz/tour')));
  const expected = ['daily', 'quick', 'estimate', 'blitz', 'map', 'timeline', 'landmarks', 'photos', 'topics', 'survival', 'review', 'learn'].map((x) => `#/quiz/${x}`).concat(['#/kids', '#/bingo', '#/duel', '#/live']);
  front.length === 6 && expected.every((h) => all.includes(h)) ? ok('play screen: 6 games up front, all 16 behind “More games”') : fail(`play screen: front ${front.length}, missing ${expected.filter((h) => !all.includes(h))}`);
  await page.click('text=Fewer games');

  // Estimation quiz (offline): slider answers, scored by closeness, the true value is shown after.
  await page.goto(`${BASE}#/quiz/estimate`);
  await page.waitForSelector('.estimate input[type=range]');
  let eq = 0, shown = 0;
  while (await page.$('.question-card')) {
    await page.fill('.estimate input[type=range]', String(200 + eq * 120));
    await page.click('text=Lock in my guess');
    await page.waitForSelector('.estimate-result');
    if (await page.$('.estimate-truth')) shown++;
    await page.click('.feedback .btn'); eq++;
    if (eq > 8) break;
  }
  eq === 6 && shown === 6 && (await page.$('.big-score')) ? ok('estimation quiz played offline (6 slider questions, true value shown)') : fail(`estimation quiz: ${eq} questions, ${shown} truths shown`);

  // Road bingo (offline): a 3×3 train card, tick the first row → Bingo!
  await page.goto(`${BASE}#/bingo`);
  await page.click('.chip:has-text("Train")');
  await page.click('text=Deal the cards');
  await page.waitForSelector('.bingo-cell');
  for (const k of [0, 1, 2]) await page.click(`.bingo-cell >> nth=${k}`);
  (await page.isVisible('text=Bingo! Well spotted')) && (await page.$$('.bingo-cell.on')).length === 3 ? ok('road bingo: a full row gives Bingo! (offline)') : fail('road bingo did not detect the line');
  await shot('bingo');

  // “Show the game to someone”: the QR code is made on the phone, so it works offline.
  await page.goto(`${BASE}#/profile`);
  await page.click('text=Show the game to someone');
  await page.waitForSelector('img[alt="QR code of the Supreme Guide game"]', { timeout: 10000 })
    .then(() => ok('share-the-game QR code made offline'), () => fail('share-the-game QR code missing offline'));
  await page.click('.modal-back .btn.ghost');

  // Night mode (offline): forced on, then forced off, from the Profile.
  await page.goto(`${BASE}#/profile`);
  const themeIs = (v) => page.waitForFunction((x) => document.documentElement.dataset.theme === x, v, { timeout: 5000 }).then(() => v, () => 'timeout');
  await page.click('button:has-text("🌙 Night")');
  const nightOn = await themeIs('night');
  await page.click('button:has-text("☀️ Day")');
  const nightOff = await themeIs('day');
  nightOn === 'night' && nightOff === 'day' ? ok('night mode switches on and off offline') : fail(`night mode: ${nightOn} / ${nightOff}`);

  // Little travellers (kids who can't read): picture answers, retry until found — offline.
  await page.goto(`${BASE}#/kids`);
  await page.waitForSelector('.kids-opt', { timeout: 15000 });
  let kq = 0;
  while (!(await page.$('text=You found them all!')) && kq < 10) {
    await page.waitForFunction(() => [...document.querySelectorAll('.kids-opt img')].every((i) => i.complete), null, { timeout: 10000 }).catch(() => {});
    const imgs = await page.$$eval('.kids-opt img', (xs) => xs.map((i) => i.complete && i.naturalWidth > 0));
    if (imgs.some((x) => !x)) fail('a landmark photo did not load offline');
    for (const b of await page.$$('.kids-opt:not([disabled])')) {
      await b.click();
      if (await page.$('.kids-opt.right')) break;
    }
    await page.waitForSelector('.feedback.ok');
    await page.click('.feedback.ok .btn'); kq++;
  }
  kq === 6 && (await page.isVisible('text=You found them all!')) ? ok('little travellers quiz played offline (6 picture questions)') : fail(`kids quiz: ${kq} questions`);
  await shot('kids');

  // Passport & airports search offline
  await page.goto(`${BASE}#/passport`);
  await page.waitForSelector('.stamp');
  ok('passport stamps shown');
  await page.goto(`${BASE}#/plan/flight`);
  await page.fill('#ap-from', 'TLV');
  await page.waitForSelector('.suggest button');
  ok('airport search works offline');
  // City search in another language, offline (GeoNames names): “Londres” finds London.
  await page.goto(`${BASE}#/plan/car`);
  await page.fill('.field input >> nth=0', 'Londres');
  await page.waitForSelector('.suggest button:has-text("London")', { timeout: 10000 })
    .then(() => ok('city search in another language works offline'), () => fail('“Londres” did not find London offline'));

  // Languages, still in airplane mode: switch to Hebrew (right-to-left) and play a quiz.
  if (name === 'mobile') {
    await page.goto(`${BASE}#/`);
    await page.click('.lang-btn');
    await page.click('.lang-chip[lang="he"]');
    await page.waitForFunction(() => document.documentElement.dir === 'rtl' && document.documentElement.lang === 'he', null, { timeout: 10000 })
      .then(() => ok('switched to Hebrew offline (dir=rtl)'), () => fail('language switch failed'));
    // Nothing on screen may stay in the previous language (e.g. the mascot's speech bubble).
    const bubble = (await page.textContent('.bubble')) ?? '';
    /[֐-׿]/.test(bubble) ? ok('mascot bubble switched to Hebrew') : fail(`mascot bubble not in Hebrew: ${bubble}`);
    await page.goto(`${BASE}#/quiz/quick`);
    await page.waitForSelector('.question-card');
    const qText = await page.textContent('.question');
    /[\u0590-\u05FF]/.test(qText ?? '') ? ok('quiz question shown in Hebrew') : fail(`question not in Hebrew: ${qText}`);
    const rtlOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    rtlOverflow <= 0 ? ok('no horizontal scroll in RTL') : fail(`RTL overflow ${rtlOverflow}px`);
    await shot('hebrew-quiz');
    await page.goto(`${BASE}#/`);
    await page.click('.lang-btn');
    await page.click('.lang-chip[lang="en"]');
    await page.waitForFunction(() => document.documentElement.dir === 'ltr');
  }

  // My year in travels: the recap opens offline, its cards can be swiped through, and the share button is there.
  await page.goto(`${BASE}#/recap`);
  await page.waitForSelector('.recap .recap-card', { timeout: 10000 });
  for (let k = 0; k < 4; k++) await page.click('.recap > .row .btn.green');
  (await page.$('.recap .recap-card .btn.big.green')) && !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    ? ok('my year in travels: 5 cards offline, share button shown')
    : fail('year recap incomplete or overflowing');

  // Text size: “Extra large” scales every text by 1.3 without horizontal overflow, then back to normal.
  await page.goto(`${BASE}#/profile`);
  await page.click('[data-text-size="xl"]');
  await page.waitForFunction(() => document.documentElement.dataset.text === 'xl');
  await page.goto(`${BASE}#/quiz/quick`);
  await page.waitForSelector('.question', { timeout: 10000 });
  const big = await page.evaluate(() => ({ ts: getComputedStyle(document.documentElement).getPropertyValue('--ts').trim(), over: document.documentElement.scrollWidth > innerWidth }));
  big.ts === '1.3' && !big.over ? ok('text size “extra large” applied offline, no overflow') : fail(`text size not applied (${JSON.stringify(big)})`);
  await page.goto(`${BASE}#/profile`);
  await page.click('[data-text-size="normal"]');
  await page.waitForFunction(() => !document.documentElement.dataset.text);

  // My recent games: the games just played show on the passport, and a line opens the same game again.
  await page.goto(`${BASE}#/passport`);
  await page.waitForSelector('[data-game-log]', { timeout: 10000 }).catch(() => {});
  const gl = await page.$$eval('[data-game-log]', (els) => els.map((e) => e.getAttribute('href')));
  gl.length > 0 && gl[0].startsWith('#/quiz/') ? ok(`my recent games: ${gl.length} game(s) listed, offline`) : fail('my recent games missing');

  // Touch targets: chips and link buttons are at least 44 px high (Apple / Google guidance), on the profile screen.
  await page.goto(`${BASE}#/profile`);
  await page.waitForSelector('.chip', { timeout: 10000 });
  const tt = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.chip, .link-btn')].filter((e) => e.offsetParent !== null);
    const small = els.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent || '').trim().slice(0, 24));
    return { n: els.length, small, over: document.documentElement.scrollWidth > innerWidth + 1 };
  });
  tt.n > 0 && tt.small.length === 0 && !tt.over ? ok(`touch targets: ${tt.n} chips/links, all at least 44 px high`) : fail(`touch targets too small or overflow (${JSON.stringify(tt)})`);

  // Curiosity notebook: keep a fact with ☆ after an answer, find it in the notebook offline, remove it.
  await page.goto(`${BASE}#/quiz/quick`);
  await page.waitForSelector('.question-card', { timeout: 15000 });
  if (await page.$('.chrono-item')) { for (const it of await page.$$('.chrono-item')) await it.click(); await page.click('text=Check order'); }
  else if (await page.$('.svgmap')) { await page.click('text=Can’t tap the map? Choose from a list'); await page.click('.answer >> nth=0'); }
  else if (await page.$('.estimate')) { await page.fill('.estimate input[type=range]', '700'); await page.click('text=Lock in my guess'); }
  else await page.click('.answer >> nth=0');
  await page.click('.feedback .fav-btn');
  await page.waitForSelector('.feedback .fav-btn[aria-pressed="true"]');
  await page.goto(`${BASE}#/passport`);
  await page.click('[data-notebook-link]');
  await page.waitForSelector('.fav-card', { timeout: 10000 });
  const nb = await page.evaluate(() => ({ cards: document.querySelectorAll('.fav-card').length, over: document.documentElement.scrollWidth > innerWidth }));
  await shot('notebook');
  await page.click('.fav-card .fav-btn');
  await page.waitForFunction(() => !document.querySelector('.fav-card'));
  nb.cards === 1 && !nb.over ? ok('curiosity notebook: fact kept, shown offline, removed') : fail(`curiosity notebook wrong (${JSON.stringify(nb)})`);

  // Joker 50/50: once per game, leaves the right answer and one wrong one; then it is gone for the game.
  let jk = null;
  for (let round = 0; round < 4 && !jk; round++) {
    await page.goto(`${BASE}#/quiz/quick`); await page.reload();
    await page.waitForSelector('.question-card', { timeout: 15000 });
    for (let i = 0; i < 8; i++) {
      if (await page.$('.joker-btn')) {
        await page.click('.joker-btn');
        const left = await page.$$eval('.answer', (b) => b.filter((x) => !x.classList.contains('gone')).length);
        await page.click('.answer:not(.gone) >> nth=0');
        await page.waitForSelector('.feedback');
        const right = await page.$$eval('.answer.right', (b) => b.filter((x) => !x.classList.contains('gone')).length);
        await page.click('.feedback .btn');
        await page.waitForSelector('.question-card, .big-score');
        jk = { left, right, again: !!(await page.$('.joker-btn')), over: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) };
        break;
      }
      if (await page.$('.chrono-item')) { for (const it of await page.$$('.chrono-item')) await it.click(); await page.click('text=Check order'); }
      else if (await page.$('.svgmap')) { await page.click('text=Can’t tap the map? Choose from a list'); await page.click('.answer >> nth=0'); }
      else if (await page.$('.estimate')) { await page.fill('.estimate input[type=range]', '700'); await page.click('text=Lock in my guess'); }
      else await page.click('.answer >> nth=0');
      await page.waitForSelector('.feedback');
      await page.click('.feedback .btn');
      if (await page.$('.big-score')) break;
    }
  }
  jk && jk.left === 2 && jk.right === 1 && !jk.again && !jk.over ? ok('joker 50/50: two answers left, once per game (offline)') : fail(`joker 50/50 wrong (${JSON.stringify(jk)})`);

  // Flags and Capitals modes: a tile on Play, one question answered offline, the result screen reached.
  await page.goto(`${BASE}#/play`);
  await page.waitForSelector('button:has-text("➕"), a.tile', { timeout: 10000 }).catch(() => {});
  if (await page.locator('button:has-text("➕")').count()) await page.locator('button:has-text("➕")').first().click();
  const hasCap = await page.waitForSelector('a.tile[href="#/quiz/capitals"]', { timeout: 5000 }).then(() => true, () => false);
  await page.goto(`${BASE}#/quiz/capitals`);
  await page.waitForSelector('.question-card', { timeout: 15000 });
  for (let i = 0; i < 10; i++) {
    if (await page.$('.big-score')) break;
    await page.click('.answer >> nth=0');
    await page.waitForSelector('.feedback');
    await page.click('.feedback .btn');
  }
  await page.waitForSelector('.big-score', { timeout: 10000 });
  hasCap ? ok('capitals quiz played offline (10 questions, result shown)') : fail('capitals tile missing on Play');

  // Parents' corner: a kid profile over today's limit gets a friendly pause; Road bingo stays open;
  // the parent code grants 15 more minutes. (State written straight into the phone's storage.)
  if (name === 'mobile') {
    // Write from a same-origin page where the app isn't running, so no pending in-app save can overwrite it.
    await page.goto(`${BASE}manifest.webmanifest`);
    await page.evaluate(async () => {
      const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('supreme-guide:1234'));
      const pinHash = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
      const db = await new Promise((res, rej) => { const r = indexedDB.open('supreme-guide'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const tx = db.transaction(['profiles', 'kv'], 'readwrite');
      const profiles = tx.objectStore('profiles');
      await new Promise((res) => { const g = profiles.getAll(); g.onsuccess = () => { for (const p of g.result) { p.kidMode = true; p.activity = { [day()]: { ms: 20 * 60_000, answered: 0, correct: 0, countries: [] } }; profiles.put(p); } res(); }; });
      tx.objectStore('kv').put({ limitMin: 15, pinHash }, 'parental');
      await new Promise((res) => { tx.oncomplete = res; });
    });
    await page.goto(`${BASE}#/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.pause-screen', { timeout: 10000 }).then(() => ok('kid over the daily limit: friendly pause'), async () => {
      fail('pause screen missing');
      console.log(await page.evaluate(async () => {
        const db = await new Promise((res) => { const r = indexedDB.open('supreme-guide'); r.onsuccess = () => res(r.result); });
        const get = (st, k) => new Promise((res) => { const q = db.transaction(st).objectStore(st)[k === undefined ? 'getAll' : 'get'](k); q.onsuccess = () => res(q.result); });
        return JSON.stringify({ parental: await get('kv', 'parental'), profiles: (await get('profiles')).map((p) => ({ kid: p.kidMode, activity: p.activity })), now: new Date().toString() });
      }));
    });
    await page.click('.pause-screen .btn.green');
    await page.waitForFunction(() => location.hash.startsWith('#/bingo'), null, { timeout: 10000 });
    await page.waitForTimeout(300);
    (await page.$('.pause-screen')) ? fail('pause screen blocks Road bingo') : ok('Road bingo stays open during the pause');
    await page.goto(`${BASE}#/`);
    await page.click('.pause-screen .btn.ghost');
    await page.fill('#pin', '1234');
    await page.click('.pause-screen button[type=submit]');
    await page.waitForSelector('.pause-screen', { state: 'detached', timeout: 5000 })
      .then(() => ok('parent code grants 15 more minutes'), () => fail('parent code did not lift the pause'));
  }

  await ctx.setOffline(false);
  errors.length ? fail(`JS errors: ${errors.join(' | ')}`) : ok('no JavaScript errors');
  await browser.close();
}

await run('mobile', { ...devices['iPhone 13'] });
await run('desktop', { viewport: { width: 1366, height: 900 } });
console.log(process.exitCode ? '\nE2E FAILED' : '\nE2E PASSED');
