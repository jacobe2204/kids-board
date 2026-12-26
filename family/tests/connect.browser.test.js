'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStage, PAGE, APP, EXEC, at } = require('./stage.js');

const SIZES = { iPhone: [390, 844], 'iPad across': [1024, 768], 'iPad upright': [768, 1024], Mac: [1440, 900] };
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const stored = (page) => page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)));
const ready = (page) => page.waitForSelector('body.is-family, body.is-wall');

test('without a code there is only a code box, and nothing is asked of anyone', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  for (const name of Object.keys(SIZES)) {
    const page = await stage.page({ width: SIZES[name][0], height: SIZES[name][1] });
    await page.getByRole('textbox', { name: 'Family code' }).waitFor();
    await page.waitForTimeout(300);
    assert.equal(await fits(page), true, name);
    const seen = await page.locator('body').innerText();
    ['Sample', 'Alex', 'calendar', 'weather', 'To-dos'].forEach((w) => assert.equal(seen.includes(w), false, w));
    assert.deepEqual(page.problems, []);
    await page.close();
  }
  assert.deepEqual([...new Set(stage.world.log.map((r) => r.host))], ['board.test']);
});

test('pasting the script address connects the first device, step by step', async (t) => {
  const stage = await openStage({ unclaimed: true });
  t.after(() => stage.close());
  const page = await stage.page();
  await page.getByRole('textbox', { name: 'Family code' }).fill(EXEC);
  await page.getByRole('button', { name: 'Connect' }).click();
  await page.getByRole('heading', { name: 'Who uses this device?' }).waitFor();
  await page.getByRole('radio', { name: 'Jo' }).check();
  await page.getByRole('textbox', { name: 'Name for this device' }).fill('Jo laptop');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('heading', { name: 'Save it like an app' }).waitFor();
  assert.match(page.url(), /#c=AKfycb.+~[a-z0-9]{8}\./);
  await page.getByRole('button', { name: 'Done' }).click();
  await ready(page);
  assert.equal(page.url(), PAGE);
  const d = JSON.parse([...stage.script.props].find(([k]) => k.startsWith('d:'))[1]);
  assert.deepEqual([d.name, d.me, d.role], ['Jo laptop', 'jo', 'family']);
  // Google only accepts plain-text requests from other sites, and needs no cookies.
  stage.world.log.filter((r) => r.host === 'script.google.com').forEach((r) => {
    assert.equal(r.method, 'POST');
    assert.match(r.type, /^text\/plain/);
    assert.equal(r.path.includes('?'), false);
    assert.equal(r.cookie, '');
  });
  await page.reload();
  await ready(page);
  assert.deepEqual(page.problems, []);
});

test('the script address stops working once a device is connected', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  const page = await stage.page();
  await page.getByRole('textbox', { name: 'Family code' }).fill(EXEC);
  await page.getByRole('button', { name: 'Connect' }).click();
  await page.getByText('already has its first device').waitFor();
  assert.equal(await page.getByRole('textbox', { name: 'Family code' }).isVisible(), true);
});

test('a setup link connects by itself, for a phone and for a wall screen', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  for (const role of ['family', 'wall']) {
    const page = await stage.page({ url: stage.link(role) });
    await page.getByRole('heading', { name: 'Save it like an app' }).waitFor();
    assert.match(page.url(), /#c=/);
    await page.getByRole('button', { name: 'Done' }).click();
    await page.waitForSelector('body.is-' + role);
    assert.equal(page.url(), PAGE);
    assert.deepEqual(page.problems, []);
  }
});

test('if the script cannot be reached during setup, it says what to check', async (t) => {
  const stage = await openStage({ unclaimed: true });
  t.after(() => stage.close());
  const page = await stage.page();
  assert.match(await page.locator('#door').innerText(), /Google script/); // the owner is told what to paste first
  stage.world.script = false;
  await page.getByRole('textbox', { name: 'Family code' }).fill(EXEC);
  await page.getByRole('button', { name: 'Connect' }).click();
  await page.getByText('"Who has access" is set to Anyone').waitFor();
  stage.world.script = true;
  await page.getByRole('button', { name: 'Connect' }).click();
  await page.getByRole('heading', { name: 'Who uses this device?' }).waitFor();
});

test('a setup link pasted over the address of a page that is already open works too', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  const page = await stage.page();
  await page.getByRole('textbox', { name: 'Family code' }).waitFor();
  await page.evaluate((link) => { location.href = link; }, stage.link('family'));
  await page.getByRole('heading', { name: 'Save it like an app' }).waitFor();
  assert.deepEqual(page.problems, []);
});

test('when answers get lost during setup, pressing Connect again still works', async (t) => {
  const stage = await openStage({ unclaimed: true });
  t.after(() => stage.close());
  const page = await stage.page();
  await page.getByRole('textbox', { name: 'Family code' }).fill(EXEC);
  for (const lost of ['claim', 'sync']) {
    stage.world.lose = lost;
    await page.getByRole('button', { name: 'Connect' }).click();
    await page.getByText(/^Can't reach/).waitFor();
    assert.equal(stage.world.lose, '', lost + ' did reach the script');
  }
  await page.getByRole('button', { name: 'Connect' }).click();
  await page.getByRole('heading', { name: 'Who uses this device?' }).waitFor();
  assert.equal([...stage.script.props.keys()].filter((k) => k.startsWith('d:')).length, 1); // no leftovers
});

test('a connected device with nothing saved yet says so and keeps trying', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  const page = await stage.page({ url: stage.link('wall'), init: () => Object.defineProperty(navigator, 'standalone', { value: true }) });
  await page.waitForSelector('body.is-wall');
  await page.evaluate(() => localStorage.removeItem('famdash.info'));
  stage.world.script = false;
  await page.reload();
  await page.getByText("Can't reach your family's Google script").waitFor();
  stage.world.script = true;
  await stage.setNow(at('2026-12-28', 9, 1));
  await page.evaluate(() => Fam.tick());
  await page.locator('#cal .col').first().waitFor();
  assert.deepEqual(page.problems, []);
});

test('an answer that arrives after a device was cut off saves nothing', async (t) => {
  const stage = await openStage({ events: [{ id: 'a@g', title: 'Sam recital', start: at('2026-12-28', 18), end: at('2026-12-28', 19) }] });
  t.after(() => stage.close());
  const link = stage.link('family');
  const page = await stage.page({ url: link, init: () => Object.defineProperty(navigator, 'standalone', { value: true }) });
  await page.waitForSelector('body.is-family');
  stage.ask('todo.add', { text: 'Slow one', for: ['sam'] });
  await page.evaluate(() => Fam.refresh());
  stage.world.delay = 900;
  await page.getByRole('checkbox', { name: 'Slow one' }).click(); // still on its way back when...
  await page.waitForTimeout(100);
  stage.world.delay = 0;
  stage.ask('device.remove', { id: link.split('~')[1].split('.')[0] });
  await page.evaluate(() => Fam.refresh());
  await page.getByRole('textbox', { name: 'Family code' }).waitFor();
  await page.waitForTimeout(1200);
  assert.equal(/recital|Slow one|Alex/.test(await stored(page)), false);
  assert.equal(await page.locator('#oops').isVisible(), false);
  assert.deepEqual(page.problems, []);
});

test('a code that is wrong says so in plain words and stays on the code box', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  const page = await stage.page();
  const box = page.getByRole('textbox', { name: 'Family code' });
  const go = page.getByRole('button', { name: 'Connect' });
  await box.fill('happy birthday');
  await go.click();
  await page.getByText("That doesn't look like a family code").waitFor();
  assert.equal(stage.calls().length, 0);
  await box.fill(APP + '~ab12cd34.' + 'x'.repeat(43));
  await go.click();
  await page.getByText('That code does not work').waitFor();
  stage.world.script = false;
  await go.click();
  await page.getByText("Can't reach").waitFor();
  assert.equal((await stored(page)).includes('ab12cd34'), false);
  assert.equal(await box.isVisible(), true);
});

test('a removed device goes back to the code box and forgets the family', async (t) => {
  const stage = await openStage({ events: [{ id: 'a@g', title: 'Sam recital', start: at('2026-12-28', 18), end: at('2026-12-28', 19) }] });
  t.after(() => stage.close());
  const link = stage.link('family');
  const page = await stage.page({ url: link });
  await page.getByRole('button', { name: 'Done' }).click();
  await ready(page);
  await page.waitForFunction(() => JSON.stringify(Object.assign({}, localStorage)).includes('recital'));
  stage.ask('device.remove', { id: link.split('~')[1].split('.')[0] });
  await page.evaluate(() => Fam.refresh());
  await page.getByRole('textbox', { name: 'Family code' }).waitFor();
  const left = await stored(page);
  ['recital', 'Alex', 'Sample', link.split('~')[1]].forEach((w) => assert.equal(left.includes(w), false, w));
  assert.equal((await page.locator('body').innerText()).includes('recital'), false);
});

test('a Home Screen app keeps working when its saved data is cleared', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  const page = await stage.page({ url: stage.link('wall'), init: () => Object.defineProperty(navigator, 'standalone', { value: true }) });
  await page.waitForSelector('body.is-wall');
  const url = page.url();
  assert.match(url, /#c=/); // iPad keeps this address behind the icon, so it stays put.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('body.is-wall');
});
