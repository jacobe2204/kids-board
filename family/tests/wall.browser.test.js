'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStage, at } = require('./stage.js');

const alone = () => Object.defineProperty(navigator, 'standalone', { value: true });
const timed = (id, title, day, a, b, more) => Object.assign({ id, title, start: at(day, a), end: at(day, b) }, more);
const EVENTS = () => [
  timed('p1@g', 'Sam counseling', '2026-12-28', 16, 17, { where: '12 Quiet Street', note: 'Blue folder' }),
  timed('e1@g', 'Max practice', '2026-12-28', 18, 19, { where: 'Gym', note: 'Gate code 4471' }),
  timed('e2@g', 'Jo reunion', '2026-12-29', 10, 11)
];
async function open(t, role, options, view) {
  const stage = await openStage(Object.assign({ events: EVENTS() }, options));
  t.after(() => stage.close());
  stage.ask('todo.add', { text: 'Feed the cat', for: ['sam'], days: '0123456' });
  const page = await stage.page(Object.assign({ url: stage.link(role), init: alone }, view));
  await page.locator('#cal .ev').first().waitFor();
  return { stage, page };
}
const minute = (page) => page.evaluate(() => Fam.tick()); // what the page does by itself every few seconds
const text = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');

test('a wall screen shows private entries as Busy and offers no way to change things', async (t) => {
  const { page } = await open(t, 'wall');
  const seen = await text(page);
  assert.ok(seen.includes('Busy') && seen.includes('Max practice'));
  const everything = (await page.content()) + (await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage))));
  ['counseling', 'Quiet', 'folder', '4471', 'p1@g'].forEach((w) => assert.equal(everything.includes(w), false, w));
  assert.equal(await page.getByRole('button', { name: 'Settings' }).count(), 0);
  await page.locator('#cal .ev', { hasText: 'Max practice' }).click();
  const s = page.getByRole('dialog');
  assert.match(await s.innerText(), /Gym/);
  assert.equal(await s.getByRole('button').count(), 1); // only Close
  await s.getByRole('button', { name: 'Close' }).click();
  // Tapping the words ticks it off too: easier for small hands.
  await page.locator('#todos .todo-body', { hasText: 'Feed the cat' }).click();
  assert.equal(await page.getByRole('checkbox', { name: 'Feed the cat' }).getAttribute('aria-checked'), 'true');
  assert.equal(await page.getByRole('button', { name: 'Add', exact: true }).isVisible(), true);
});

test('a wall screen uses bigger lettering than a phone or computer of the same size', async (t) => {
  const { stage, page } = await open(t, 'wall');
  const other = await stage.page({ url: stage.link('family'), init: alone });
  await other.locator('#todos .todo').first().waitFor();
  const size = (p, css) => p.locator(css).first().evaluate((n) => parseFloat(getComputedStyle(n).fontSize));
  for (const css of ['.clock', '.temp', '.todo-text', '.day-name b']) assert.ok(await size(page, css) >= await size(other, css) * 1.1, css);
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), true);
});

test('at night a wall screen goes dark, a tap wakes it for a minute, and morning brings it back', async (t) => {
  const { page, stage } = await open(t, 'wall');
  const night = page.locator('#night');
  assert.equal(await night.isVisible(), false);
  await stage.setNow(at('2026-12-28', 21, 31));
  await minute(page);
  assert.equal(await night.isVisible(), true);
  assert.match(await night.innerText(), /9:31/);
  const shade = await night.evaluate((n) => { const c = getComputedStyle(n); return [c.backgroundColor, c.color]; });
  assert.equal(shade[0], 'rgb(0, 0, 0)');
  await night.click();
  assert.equal(await night.isVisible(), false);
  assert.equal(await page.getByRole('checkbox', { name: 'Feed the cat' }).getAttribute('aria-checked'), 'false'); // the waking tap does nothing else
  await stage.setNow(at('2026-12-28', 21, 33));
  await minute(page);
  assert.equal(await night.isVisible(), true);
  await stage.setNow(at('2026-12-29', 6, 1));
  await minute(page);
  assert.equal(await night.isVisible(), false);
});

test('the nightly fresh start waits for the internet, then goes straight back to dark', async (t) => {
  const { page, stage } = await open(t, 'wall');
  await page.evaluate(() => { window.sameLoad = true; });
  const tick = () => page.evaluate(() => { Fam.tick(); });
  stage.world.site = false;
  await stage.setNow(at('2026-12-29', 3, 5));
  await tick();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.sameLoad), true); // the same page, not an error page
  assert.equal(await page.locator('#night').isVisible(), true);
  stage.world.site = true;
  await stage.setNow(at('2026-12-29', 3, 20));
  await Promise.all([page.waitForNavigation(), tick()]);
  await page.locator('#night').waitFor({ timeout: 2000 });
  assert.equal(await page.evaluate(() => window.sameLoad), undefined);
});

test('phones and computers never go dark at night', async (t) => {
  const { page, stage } = await open(t, 'family');
  await stage.setNow(at('2026-12-28', 23, 0));
  await minute(page);
  assert.equal(await page.locator('#night').isVisible(), false);
});

test('when the internet drops it keeps the last info, says so, and recovers by itself', async (t) => {
  const { page, stage } = await open(t, 'wall');
  stage.world.script = false;
  await stage.setNow(at('2026-12-28', 9, 2));
  await page.evaluate(() => Fam.refresh());
  assert.equal(await page.locator('#stale').isVisible(), false); // one miss is not worth a warning
  await stage.setNow(at('2026-12-28', 9, 12));
  await page.evaluate(() => Fam.refresh());
  assert.match(await page.locator('#stale').innerText(), /Not updating\. Last updated 9 AM/);
  assert.ok((await text(page)).includes('Max practice'));
  await page.reload(); // even a restart keeps it
  await page.locator('#cal .ev', { hasText: 'Max practice' }).waitFor();
  stage.world.script = true;
  await page.evaluate(() => Fam.refresh());
  assert.equal(await page.locator('#stale').isVisible(), false);
  assert.deepEqual(page.problems, []);
});

test('something added elsewhere shows up without touching the screen', async (t) => {
  const { page, stage } = await open(t, 'wall');
  stage.ask('todo.add', { text: 'Buy stamps', for: ['jo'] });
  stage.ask('event.add', { title: 'Movie', who: [], start: at('2026-12-28', 20), end: at('2026-12-28', 22) });
  await stage.setNow(at('2026-12-28', 9, 1));
  await minute(page);
  await page.locator('#todos').getByText('Buy stamps').waitFor();
  await page.locator('#cal .ev', { hasText: 'Movie' }).waitFor();
});

test('at midnight the screen moves on to the new day', async (t) => {
  const { page, stage } = await open(t, 'family');
  await page.getByRole('checkbox', { name: 'Feed the cat' }).click();
  await page.waitForTimeout(300);
  await stage.setNow(at('2026-12-29', 0, 1));
  await minute(page);
  assert.equal(await page.locator('#cal .col').first().getAttribute('data-day'), '2026-12-29');
  assert.match(await page.locator('#sky .date').innerText(), /Tuesday, December 29/);
  assert.equal(await page.getByRole('checkbox', { name: 'Feed the cat' }).getAttribute('aria-checked'), 'false');
});

test('a wall screen left on another page finds its way back', async (t) => {
  const { page, stage } = await open(t, 'wall');
  await page.getByRole('radio', { name: 'Month' }).check();
  await page.getByRole('button', { name: 'Later' }).click();
  await page.locator('#todos').getByRole('button', { name: 'Only Sam' }).click();
  await stage.setNow(at('2026-12-28', 9, 2));
  await minute(page);
  assert.equal(await page.locator('#cal h2').innerText(), 'January 2027');
  await stage.setNow(at('2026-12-28', 9, 6));
  await minute(page);
  assert.equal(await page.locator('#cal h2').innerText(), 'December 2026'); // same view, back to now, everyone shown
  assert.equal(await page.getByRole('button', { name: 'Show everyone' }).count(), 0);
});

test('a new version loads itself once nobody is using the screen', async (t) => {
  const { page, stage } = await open(t, 'wall');
  await page.evaluate(() => { window.sameLoad = true; });
  stage.world.files['version.json'] = '{"version":"999"}';
  await stage.setNow(at('2026-12-28', 10, 5));
  await page.locator('#todos').getByRole('button', { name: 'Only Sam' }).click(); // someone is here right now
  await page.evaluate(() => Fam.checkVersion());
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.sameLoad), true);
  await stage.setNow(at('2026-12-28', 10, 9));
  await Promise.all([page.waitForNavigation(), page.evaluate(() => { Fam.checkVersion(); })]);
  await page.locator('#cal .ev').first().waitFor();
  assert.equal(await page.evaluate(() => window.sameLoad), undefined);
  // The same announcement never causes a second reload.
  await page.evaluate(() => { window.sameLoad = true; });
  await stage.setNow(at('2026-12-28', 11, 30));
  await page.evaluate(() => Fam.checkVersion());
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.sameLoad), true);
});

test('a sleeping page asks for nothing and catches up when it wakes', async (t) => {
  const { page, stage } = await open(t, 'family');
  const before = stage.calls().length;
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); });
  await stage.setNow(at('2026-12-28', 12, 0));
  await minute(page);
  await page.waitForTimeout(200);
  assert.equal(stage.calls().length, before);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(400);
  assert.equal(stage.calls().length, before + 1);
});
