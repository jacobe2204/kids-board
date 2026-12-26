'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStage, PAGE } = require('./stage.js');

const button = (where, name) => where.getByRole('button', { name, exact: true });

test('the demo fills every part with a made-up family and never asks the script', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  for (const [hash, width, height] of [['#demo', 390, 844], ['#demo', 1440, 900], ['#demo-wall', 1024, 768]]) {
    const page = await stage.page({ url: PAGE + hash, width, height });
    await page.locator('#todos .todo').first().waitFor();
    await page.locator('#sky .temp').waitFor();
    assert.ok(await page.locator('#cal .ev').count() > 5);
    assert.ok(await page.locator('#todos .group').count() >= 4);
    await page.getByText('Demo with a made-up family').waitFor();
    assert.match(await page.locator('body').getAttribute('class'), hash === '#demo' ? /is-family/ : /is-wall/);
    if (hash === '#demo-wall') assert.ok((await page.locator('#cal').innerText()).includes('Busy'));
    assert.deepEqual(page.problems, []);
    await page.reload();
    await page.locator('#todos .todo').first().waitFor();
    await page.close();
  }
  assert.equal(stage.calls().length, 0);
});

test('things can be tried in the demo', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  const page = await stage.page({ url: PAGE + '#demo' });
  await page.locator('#todos .todo').first().waitFor();
  await button(page, 'Add').click();
  const s = page.getByRole('dialog');
  await s.getByRole('radio', { name: 'To-do' }).check();
  await s.getByRole('textbox', { name: 'What needs doing?' }).fill('Try this');
  await s.locator('.pick input[type=checkbox]').first().check();
  await button(s, 'Save').click();
  await page.locator('#todos').getByText('Try this').waitFor();
  await page.getByRole('checkbox', { name: 'Try this' }).click();
  assert.equal(await page.getByRole('checkbox', { name: 'Try this' }).getAttribute('aria-checked'), 'true');
  await page.locator('#cal .ev').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await button(page, 'Settings').click();
  for (const name of ['Calendars', 'Devices', 'People']) {
    await button(page.getByRole('dialog'), name).click();
    await button(page.getByRole('dialog'), 'Back').click();
  }
  assert.deepEqual(page.problems, []);
  assert.equal(stage.calls().length, 0);
});

test('the demo leaves a connected device exactly as it was', async (t) => {
  const stage = await openStage();
  t.after(() => stage.close());
  const page = await stage.page({ url: stage.link('family') });
  await button(page, 'Done').click();
  await page.waitForSelector('body.is-family');
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)));
  const demo = await stage.page({ url: PAGE + '#demo', context: page.context() });
  await demo.locator('#todos .todo').first().waitFor();
  await demo.getByRole('checkbox').first().click();
  await demo.getByRole('radio', { name: 'Month' }).check();
  await demo.waitForTimeout(300);
  assert.equal(await demo.evaluate(() => JSON.stringify(Object.assign({}, localStorage))), before);
});
