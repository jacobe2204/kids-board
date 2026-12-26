'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { openStage, at } = require('./stage.js');

const SIZES = { iPhone: [390, 844], 'iPad across': [1024, 768], 'iPad upright': [768, 1024], Mac: [1440, 900] };
const timed = (id, title, day, a, b, more) => Object.assign({ id, title, start: at(day, a), end: at(day, b) }, more);
const EVENTS = () => [
  timed('e1@g', 'Sam recital', '2026-12-28', 18, 19.5, { where: 'Music hall' }),
  timed('e2@g', 'Max and Ann swim', '2026-12-28', 7, 8),
  timed('e3@g', 'Jo work call', '2026-12-29', 10, 11),
  { id: 'e4@g', title: 'No school', from: '2026-12-30', to: '2027-01-02' },
  timed('e5@g', 'Alex <b>late</b> shift', '2026-12-31', 22, 26),
  timed('e6@g', 'Lee soccer', '2027-01-12', 16, 17),
  timed('e7@g', 'Dinner with the neighbors', '2026-12-28', 19.75, 21)
];

async function open(t, options, view) {
  const stage = await openStage(Object.assign({ events: EVENTS() }, options));
  t.after(() => stage.close());
  const add = (text, who, more) => stage.ask('todo.add', Object.assign({ text, for: [].concat(who) }, more)).todos[0];
  add('Feed the cat', 'sam', { days: '0123456' });
  add('Library books', 'sam', { due: '2026-12-27' });
  add('Take out trash', 'max', { days: '2' }); // Tuesdays only
  add('Milk', 'list-groceries');
  const page = await stage.page(Object.assign({ url: stage.link('family'), init: () => Object.defineProperty(navigator, 'standalone', { value: true }) }, view));
  await page.locator('#todos .todo').first().waitFor();
  await page.locator('#sky .temp').waitFor();
  return { stage, page };
}
const texts = (page, css) => page.locator(css).evaluateAll((all) => all.map((n) => n.innerText.replace(/\s+/g, ' ').trim()));

test('the weather band shows now, today and the coming hours', async (t) => {
  const { page, stage } = await open(t);
  const sky = (await page.locator('#sky').innerText()).replace(/\s+/g, ' ');
  ['54°', 'Sunny', 'Feels like 50°', 'High 61°', 'Low 38°', 'Rain 0%', 'Wind 11 mph', '9:00 AM', 'Monday, December 28'].forEach((w) => assert.ok(sky.includes(w), w + ' in ' + sky));
  const hours = await texts(page, '#sky .hours li');
  assert.ok(hours.length >= 6);
  assert.match(hours[0], /^10 AM \d+°/);
  const asked = stage.world.log.filter((r) => r.host === 'api.open-meteo.com');
  assert.equal(asked.length, 1);
  assert.match(asked[0].path, /latitude=40&longitude=-100/);
  assert.match(await page.locator('#sky').getAttribute('class'), /tone-sun/);
});

test('when the weather service is down the rest still works', async (t) => {
  const stage = await openStage({ events: EVENTS() });
  t.after(() => stage.close());
  stage.world.weather = false;
  const page = await stage.page({ url: stage.link('wall'), init: () => Object.defineProperty(navigator, 'standalone', { value: true }) });
  await page.locator('#cal .ev').first().waitFor();
  await page.getByText("The weather isn't loading").waitFor();
  assert.deepEqual(page.problems, []);
});

test('while the weather is on its way it says so and nothing jumps around', async (t) => {
  const stage = await openStage({ events: EVENTS() });
  t.after(() => stage.close());
  stage.world.weather = 'slow';
  const url = stage.link('family');
  for (const name of Object.keys(SIZES)) {
    const page = await stage.page({ url, width: SIZES[name][0], height: SIZES[name][1], init: () => Object.defineProperty(navigator, 'standalone', { value: true }) });
    await page.locator('#cal .ev').first().waitFor();
    assert.match(await page.locator('#sky').innerText(), /Getting the weather/, name);
    const gear = await page.getByRole('button', { name: 'Settings' }).boundingBox();
    assert.ok(gear.x + gear.width > SIZES[name][0] - 40, name + ': settings button at the right edge');
    await page.close();
  }
});

test('the week starts today and puts every event on its day', async (t) => {
  const { page } = await open(t);
  const days = await page.locator('#cal .col').evaluateAll((all) => all.map((c) => c.dataset.day));
  assert.deepEqual(days, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  const on = (d) => texts(page, '#cal .col[data-day="' + d + '"] .ev-title');
  assert.deepEqual(await on('2026-12-28'), ['Max and Ann swim', 'Sam recital', 'Dinner with the neighbors']);
  assert.deepEqual(await on('2026-12-30'), ['No school']);
  assert.deepEqual(await on('2026-12-31'), ['No school', 'Alex <b>late</b> shift']);
  assert.deepEqual(await on('2027-01-01'), ['No school', 'Alex <b>late</b> shift']);
  assert.deepEqual(await on('2027-01-03'), []);
  assert.equal(await page.locator('#cal .ev-title b').count(), 0);
  // Each day carries its own forecast.
  assert.match((await texts(page, '#cal .col[data-day="2026-12-30"] .day-sky'))[0], /49° 36°/);
  // Whose it is shows as that person's magnet: color and shape.
  const recital = page.locator('.ev', { hasText: 'Sam recital' });
  assert.match(await recital.getAttribute('class'), /m-red/);
  assert.equal(await recital.locator('.mag').count(), 1);
  assert.equal(await page.locator('.ev', { hasText: 'swim' }).locator('.mag').count(), 2);
});

test('later, earlier and today move through the weeks', async (t) => {
  const { page } = await open(t);
  const title = page.locator('#cal h2');
  assert.equal(await title.innerText(), 'Next 7 days');
  assert.equal(await page.getByRole('button', { name: 'Go to today' }).isVisible(), false);
  await page.getByRole('button', { name: 'Later' }).click();
  assert.equal(await title.innerText(), 'Jan 4 to Jan 10');
  await page.getByRole('button', { name: 'Later' }).click();
  await page.locator('.ev', { hasText: 'Lee soccer' }).waitFor();
  await page.getByRole('button', { name: 'Go to today' }).click();
  assert.equal(await title.innerText(), 'Next 7 days');
});

test('the day view gives each person a column', async (t) => {
  const { page } = await open(t);
  await page.getByRole('radio', { name: 'Day' }).check();
  assert.equal(await page.locator('#cal h2').innerText(), 'Today');
  assert.deepEqual(await page.locator('#cal .col').evaluateAll((all) => all.map((c) => c.dataset.who)), ['', 'alex', 'jo', 'sam', 'max', 'ann', 'lee']);
  assert.deepEqual(await texts(page, '#cal .col[data-who="max"] .ev-title'), ['Max and Ann swim']);
  assert.deepEqual(await texts(page, '#cal .col[data-who="ann"] .ev-title'), ['Max and Ann swim']);
  assert.deepEqual(await texts(page, '#cal .col[data-who=""] .ev-title'), ['Dinner with the neighbors']);
  await page.getByRole('button', { name: 'Later' }).click();
  assert.equal(await page.locator('#cal h2').innerText(), 'Tomorrow');
});

test('the month view shows six weeks and opens a day', async (t) => {
  const { page } = await open(t);
  await page.getByRole('radio', { name: 'Month' }).check();
  assert.equal(await page.locator('#cal h2').innerText(), 'December 2026');
  assert.equal(await page.locator('#cal .cell').count(), 42);
  assert.match((await texts(page, '#cal .cell[data-day="2026-12-29"]'))[0], /29 Jo work call/);
  await page.getByRole('button', { name: 'Later' }).click();
  assert.equal(await page.locator('#cal h2').innerText(), 'January 2027');
  await page.locator('#cal .cell[data-day="2027-01-12"]').click();
  assert.equal(await page.locator('#cal h2').innerText(), 'Tue, Jan 12');
  assert.deepEqual(await texts(page, '#cal .col[data-who="lee"] .ev-title'), ['Lee soccer']);
});

test('months far away are fetched when someone looks at them', async (t) => {
  const { page, stage } = await open(t, { events: EVENTS().concat([timed('far@g', 'Jo reunion', '2027-06-18', 17, 20)]) });
  await page.getByRole('radio', { name: 'Month' }).check();
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Later' }).click();
  await page.locator('#cal .cell[data-day="2027-06-18"]', { hasText: 'Jo reunion' }).waitFor();
  assert.ok(stage.calls().some((c) => c.do === 'sync' && c.from === '2027-05-30'));
});

test('to-dos show by person, with only what is due today', async (t) => {
  const { page } = await open(t);
  assert.deepEqual(await texts(page, '#todos .group[data-for="sam"] .todo-text'), ['Library books', 'Feed the cat']);
  assert.match((await texts(page, '#todos .group[data-for="sam"] .todo'))[0], /Was due yesterday/i);
  assert.equal(await page.locator('#todos').getByText('Take out trash').count(), 0);
  assert.deepEqual(await texts(page, '#todos .group[data-for="list-groceries"] .todo-text'), ['Milk']);
  assert.match((await page.locator('#todos .rest').innerText()).replace(/\s+/g, ' '), /Alex.*Jo.*Max.*Ann.*Lee/);
});

test('checking something off shows at once and reaches the script', async (t) => {
  const { page, stage } = await open(t);
  stage.world.delay = 600;
  const box = page.getByRole('checkbox', { name: 'Feed the cat' });
  assert.equal(await box.getAttribute('aria-checked'), 'false');
  await box.click();
  assert.equal(await box.getAttribute('aria-checked'), 'true'); // before the reply is back
  await page.waitForTimeout(1200);
  assert.equal(await box.getAttribute('aria-checked'), 'true');
  assert.equal(stage.ask('todo.all', {}).todos.find((x) => x.text === 'Feed the cat').done, '2026-12-28');
  await box.click();
  await page.waitForTimeout(1200);
  assert.equal(stage.ask('todo.all', {}).todos.find((x) => x.text === 'Feed the cat').done, '');
});

test('a phone held sideways keeps the phone layout', async (t) => {
  const { page } = await open(t, {}, { width: 844, height: 390 });
  for (const css of ['#people', '#today', '#bar']) assert.equal(await page.locator(css).isVisible(), true, css);
  const day = await page.locator('#cal .col').first().boundingBox();
  assert.ok(day.width > 700, 'one day per row');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.setViewportSize({ width: 390, height: 844 }); // turning it changes nothing else
  assert.equal(await page.locator('#people').isVisible(), true);
});

test('a ticked to-do stays where it was, so a second tap never hits its neighbor', async (t) => {
  const { page } = await open(t);
  const order = () => texts(page, '#todos .group[data-for="sam"] .todo-text');
  const before = await order();
  await page.getByRole('checkbox', { name: before[0] }).click();
  assert.deepEqual(await order(), before);
  await page.waitForTimeout(500);
  assert.deepEqual(await order(), before);
});

test('the minute-by-minute redraw keeps scrolling and keyboard focus where they were', async (t) => {
  const { page, stage } = await open(t, {}, { width: 390, height: 844 });
  await page.locator('#sky .hours').evaluate((n) => { n.scrollLeft = 150; });
  await page.locator('#people .inside').evaluate((n) => { n.scrollLeft = 60; });
  await page.getByRole('checkbox', { name: 'Feed the cat' }).focus();
  await stage.setNow(at('2026-12-28', 9, 1));
  await page.evaluate(() => Fam.tick());
  assert.equal(await page.locator('#sky .hours').evaluate((n) => n.scrollLeft), 150);
  assert.equal(await page.locator('#people .inside').evaluate((n) => n.scrollLeft), 60);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Feed the cat');
});

test('a slow answer is waited for, not asked for again and again', async (t) => {
  const { page, stage } = await open(t);
  await page.getByRole('radio', { name: 'Month' }).check();
  stage.world.delay = 4000;
  const before = stage.calls().length;
  await page.getByRole('button', { name: 'Later' }).click();
  for (const wait of [10, 20, 30]) {
    await stage.setNow(at('2026-12-28', 9) + wait * 1000);
    await page.evaluate(() => Fam.tick());
  }
  await page.waitForTimeout(300);
  assert.equal(stage.calls().length, before + 1);
});

test('a broken page says what broke instead of blaming the internet', async (t) => {
  const { page, stage } = await open(t);
  const views = fs.readFileSync(path.join(__dirname, '..', 'views.js'), 'utf8');
  stage.world.files['views.js'] = views + "\nPromise.reject(new TypeError('lost promise'));";
  await page.reload();
  await page.getByText(/lost promise \(views\.js, line \d+:\d+\)/).waitFor();
  stage.world.files['views.js'] = views + "\n(function () { var draw = Fam.views.draw; Fam.views.draw = function (st) { if (st.info.todos.some(function (t) { return t.text === 'New thing'; })) throw new TypeError('made-up failure'); draw(st); }; })();";
  await page.reload();
  await page.locator('#cal .ev').first().waitFor();
  assert.equal(await page.locator('#oops').isVisible(), false);
  stage.ask('todo.add', { text: 'New thing', for: ['sam'] });
  await page.evaluate(() => Fam.refresh());
  await page.waitForTimeout(100);
  assert.match(await page.locator('#oops').innerText(), /made-up failure \(views\.js, line \d+:\d+\)/);
  assert.equal(await page.locator('#stale').isVisible(), false);
});

test('if saving fails the tick comes back off and says why', async (t) => {
  const { page, stage } = await open(t);
  stage.world.script = false;
  const box = page.getByRole('checkbox', { name: 'Milk' });
  await box.click();
  await page.getByText("Can't reach your family's Google script").waitFor();
  assert.equal(await box.getAttribute('aria-checked'), 'false');
  assert.equal(await page.locator('#cal .ev').count() > 3, true); // the rest stays up
});

test('choosing a person shows only their events and to-dos', async (t) => {
  const { page } = await open(t);
  await page.locator('#todos').getByRole('button', { name: 'Only Sam' }).click();
  assert.deepEqual([...new Set(await texts(page, '#cal .ev-title'))], ['Sam recital']);
  assert.deepEqual(await page.locator('#todos .group').evaluateAll((all) => all.map((g) => g.dataset.for)), ['sam']);
  await page.getByRole('button', { name: 'Show everyone' }).first().click();
  assert.ok((await texts(page, '#cal .ev-title')).length > 4);
});

test('on a phone it starts with what is next today, then to-dos, then the calendar', async (t) => {
  const { page } = await open(t, {}, { width: 390, height: 844 });
  assert.deepEqual(await texts(page, '#today .ev-title'), ['Sam recital', 'Dinner with the neighbors']); // swim is over
  const tops = await page.evaluate(() => ['sky', 'today', 'todos', 'cal'].map((id) => Math.round(document.getElementById(id).getBoundingClientRect().top)));
  assert.deepEqual(tops.slice().sort((a, b) => a - b), tops);
  await page.locator('#people').getByRole('button', { name: 'Only Max' }).click();
  assert.deepEqual(await texts(page, '#today .ev-title'), []);
  assert.match(await page.locator('#today').innerText(), /Nothing else today/);
});

test('nothing runs off the side at any size, in light or dark, even with long names', async (t) => {
  const long = 'Supercalifragilisticexpialidocious '.repeat(5).trim();
  const { stage } = await open(t, { events: EVENTS().concat([timed('l@g', long, '2026-12-28', 12, 13, { where: long })]) });
  stage.ask('todo.add', { text: 'W'.repeat(190), for: ['lee'] });
  const url = stage.link('family');
  for (const name of Object.keys(SIZES)) {
    for (const dark of [false, true]) {
      const page = await stage.page({ url, width: SIZES[name][0], height: SIZES[name][1], dark, init: () => Object.defineProperty(navigator, 'standalone', { value: true }) });
      await page.locator('#todos .todo').first().waitFor();
      for (const view of ['Day', 'Week', 'Month']) {
        await page.getByRole('radio', { name: view }).check();
        const over = await page.evaluate(() => {
          const w = document.documentElement.clientWidth;
          if (document.documentElement.scrollWidth > w) return 'page is ' + document.documentElement.scrollWidth + ' wide';
          const lost = [...document.querySelectorAll('.group, .rest, .col, .cell')].find((n) => n.getClientRects().length && n.getBoundingClientRect().right > w + 1);
          if (lost) return 'off to the right: ' + lost.innerText.slice(0, 30);
          const bad = [...document.querySelectorAll('.ev, .mini, .todo, .group h3')].find((n) => n.getClientRects().length && (n.scrollWidth > n.clientWidth + 1));
          return bad ? bad.className + ': ' + bad.innerText.slice(0, 30) : '';
        });
        assert.equal(over, '', name + ' ' + view);
      }
      assert.deepEqual(page.problems, []);
      await page.close();
    }
  }
});

test('week columns on an iPad keep times short, and the day view gives them in full', async (t) => {
  const { page } = await open(t);
  const time = (view) => page.locator('.board.' + view + ' .ev', { hasText: 'Sam recital' }).locator('.ev-time').evaluateAll((all) => all.filter((n) => n.offsetWidth > 2).map((n) => n.innerText));
  assert.deepEqual(await time('week'), ['6 PM']);
  await page.getByRole('radio', { name: 'Day' }).check();
  assert.deepEqual(await time('day'), ['6 to 7:30 PM']);
});

test('a busy day in the month view says how many more there are', async (t) => {
  const many = [9, 10, 11, 12, 13, 14, 15].map((h, i) => timed('m' + i, 'Thing ' + i, '2026-12-29', h, h + 1));
  const { page } = await open(t, { events: many });
  await page.getByRole('radio', { name: 'Month' }).check();
  const cell = page.locator('.cell[data-day="2026-12-29"]');
  const shown = await cell.locator('.mini').count();
  assert.ok(shown >= 1 && shown < 7);
  assert.equal(await cell.locator('.more').innerText(), '+' + (7 - shown) + ' more');
  const [c, m] = [await cell.boundingBox(), await cell.locator('.more').boundingBox()];
  assert.ok(m.y + m.height <= c.y + c.height, 'the last line is cut off');
  assert.equal(await cell.locator('.mini .mag').count(), 0); // nobody is named, so no magnet
});

test('on a phone the coming days start tomorrow, because today is already at the top', async (t) => {
  const { page } = await open(t, {}, { width: 390, height: 844 });
  const days = await page.locator('#cal .col').evaluateAll((all) => all.filter((c) => c.getClientRects().length).map((c) => c.dataset.day));
  assert.deepEqual([days[0], days.length], ['2026-12-29', 7]);
});

test('iPad and Mac fit everything on one screen without scrolling the page', async (t) => {
  const { stage } = await open(t);
  const url = stage.link('family');
  for (const name of ['iPad across', 'iPad upright', 'Mac']) {
    const page = await stage.page({ url, width: SIZES[name][0], height: SIZES[name][1], init: () => Object.defineProperty(navigator, 'standalone', { value: true }) });
    await page.locator('#todos .todo').first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), true, name);
    const box = await page.locator('#cal').boundingBox();
    assert.ok(box.height > SIZES[name][1] * 0.35, name);
    await page.close();
  }
});
