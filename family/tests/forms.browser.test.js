'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { openStage, borrow, at, PAGE } = require('./stage.js');

const alone = () => Object.defineProperty(navigator, 'standalone', { value: true });
const timed = (id, title, day, a, b, more) => Object.assign({ id, title, start: at(day, a), end: at(day, b) }, more);
const EVENTS = () => [
  timed('e1@g', 'Sam recital', '2026-12-28', 18, 19.5, { where: 'Music hall', note: 'Bring the blue folder' }),
  timed('w1@g', 'Lee soccer', '2026-12-29', 16, 17, { rep: true }),
  timed('w1@g', 'Lee soccer', '2027-01-05', 16, 17, { rep: true }),
  timed('d1@g', 'Kids dentist', '2026-12-30', 10, 11)
];
async function open(t, options, view) {
  const stage = await openStage(Object.assign({ events: EVENTS() }, options));
  t.after(() => stage.close());
  const page = await stage.page(Object.assign({ url: stage.link('family'), init: alone }, view));
  await page.locator('#cal .ev').first().waitFor();
  return { stage, page };
}
const sheet = (page) => page.getByRole('dialog');
const gone = (page) => sheet(page).waitFor({ state: 'detached' });
const titles = (page, day) => page.locator('#cal .col[data-day="' + day + '"] .ev-title').allInnerTexts();
const button = (where, name) => where.getByRole('button', { name, exact: true });

test('adding a to-do for two people puts one on each of their lists', async (t) => {
  const { page, stage } = await open(t);
  await button(page, 'Add').click();
  const s = sheet(page);
  await s.getByRole('radio', { name: 'To-do' }).check();
  await s.getByRole('textbox', { name: 'What needs doing?' }).fill('Pack lunch');
  await s.getByRole('checkbox', { name: 'Sam' }).check();
  await s.getByRole('checkbox', { name: 'Max' }).check();
  await s.getByRole('radio', { name: 'Tomorrow' }).check();
  await button(s, 'Save').click();
  await gone(page);
  for (const who of ['sam', 'max']) assert.match(await page.locator('#todos .group[data-for="' + who + '"]').innerText(), /Pack lunch\s+Due tomorrow/);
  assert.deepEqual(stage.ask('todo.all', {}).todos.map((x) => [x.for, x.due, x.by]), [['sam', '2026-12-29', 'Phone'], ['max', '2026-12-29', 'Phone']]);
});

test('a repeating to-do can be set for chosen days', async (t) => {
  const { page, stage } = await open(t);
  await button(page, 'Add').click();
  const s = sheet(page);
  await s.getByRole('radio', { name: 'To-do' }).check();
  await s.getByRole('textbox', { name: 'What needs doing?' }).fill('Trash out');
  await s.getByRole('checkbox', { name: 'Family' }).check();
  await s.getByRole('radio', { name: 'Repeats' }).check();
  await button(s, 'Save').click();
  await s.getByText('Choose at least one day').waitFor();
  await s.getByRole('checkbox', { name: 'Monday' }).check();
  await s.getByRole('checkbox', { name: 'Thursday' }).check();
  await button(s, 'Save').click();
  await gone(page);
  assert.equal(stage.ask('todo.all', {}).todos[0].days, '14');
  assert.match(await page.locator('#todos .group[data-for="list-family"]').innerText(), /Mon, Thu/);
});

test('a to-do can be changed, and deleting it asks first', async (t) => {
  const { page, stage } = await open(t);
  stage.ask('todo.add', { text: 'Milk', for: ['list-groceries'] });
  await page.evaluate(() => Fam.refresh());
  await page.locator('#todos .todo-body', { hasText: 'Milk' }).click();
  let s = sheet(page);
  await s.getByRole('textbox', { name: 'What needs doing?' }).fill('Oat milk');
  await s.getByRole('radio', { name: 'Family' }).check();
  await button(s, 'Save').click();
  await gone(page);
  assert.match(await page.locator('#todos .group[data-for="list-family"]').innerText(), /Oat milk/);
  await page.locator('#todos .todo-body', { hasText: 'Oat milk' }).click();
  s = sheet(page);
  await button(s, 'Delete').click();
  assert.equal(stage.ask('todo.all', {}).todos.length, 1);
  await button(s, 'Keep it').click();
  await button(s, 'Delete').click();
  await button(s, 'Delete to-do').click();
  await gone(page);
  assert.equal(stage.ask('todo.all', {}).todos.length, 0);
  assert.equal(await page.locator('#todos .todo').count(), 0);
});

test('Save is always in reach, even on a small phone with a long form', async (t) => {
  const { page } = await open(t, {}, { width: 375, height: 600 });
  await button(page, 'Add').click();
  const save = button(sheet(page), 'Save');
  const box = await save.boundingBox();
  assert.ok(box.y + box.height <= 600, 'Save sits at ' + Math.round(box.y + box.height));
  await sheet(page).locator('.sheet-body').evaluate((n) => { n.scrollTop = n.scrollHeight; });
  const hint = await sheet(page).getByText('For something that repeats').boundingBox();
  assert.ok(hint.y + hint.height <= (await save.boundingBox()).y + 1, 'the last line is not hidden behind Save');
});

test('a new event lands on its day and in Google Calendar with the name in front', async (t) => {
  const { page, stage } = await open(t);
  await button(page, 'Add').click();
  const s = sheet(page);
  await s.getByRole('radio', { name: 'Event' }).check();
  await s.getByRole('textbox', { name: 'What is it?' }).fill('Haircut');
  await s.getByRole('checkbox', { name: 'Ann' }).check();
  await s.getByLabel('Day', { exact: true }).fill('2026-12-31');
  await s.getByLabel('Starts').fill('15:30');
  assert.equal(await s.getByLabel('Ends').inputValue(), '16:30'); // keeps the length
  await s.getByRole('textbox', { name: 'Where' }).fill('Main Street');
  await button(s, 'Save').click();
  await gone(page);
  assert.deepEqual(await titles(page, '2026-12-31'), ['Ann Haircut']);
  const e = stage.fam.events.find((x) => x.title === 'Ann Haircut');
  assert.deepEqual([e.start, e.end, e.where], [at('2026-12-31', 15, 30), at('2026-12-31', 16, 30), 'Main Street']);
});

test('all-day events and evenings past midnight are saved right, backwards times are refused', async (t) => {
  const { page, stage } = await open(t);
  const start = async (title) => {
    await button(page, 'Add').click();
    await sheet(page).getByRole('radio', { name: 'Event' }).check();
    await sheet(page).getByRole('textbox', { name: 'What is it?' }).fill(title);
    return sheet(page);
  };
  let s = await start('Trip');
  await s.getByRole('checkbox', { name: 'All day' }).check();
  await s.getByLabel('First day').fill('2026-12-31');
  await s.getByLabel('Last day').fill('2027-01-02');
  await button(s, 'Save').click();
  await gone(page);
  assert.deepEqual(await titles(page, '2027-01-01'), ['Trip']);
  s = await start('Late movie');
  await s.getByLabel('Day', { exact: true }).fill('2026-12-29');
  await s.getByLabel('Starts').fill('22:00');
  await s.getByLabel('Ends').fill('00:30');
  await button(s, 'Save').click();
  await gone(page);
  assert.equal(stage.fam.events.find((x) => x.title === 'Late movie').end, at('2026-12-30', 0, 30));
  s = await start('Mistake');
  await s.getByLabel('Starts').fill('15:00');
  await s.getByLabel('Ends').fill('14:00');
  await button(s, 'Save').click();
  await s.getByText('It ends before it starts').waitFor();
  assert.equal(stage.fam.events.some((x) => x.title === 'Mistake'), false);
});

test('an event can be opened, changed and, after a question, deleted', async (t) => {
  const { page, stage } = await open(t);
  await page.locator('#cal .ev', { hasText: 'Sam recital' }).click();
  let s = sheet(page);
  const seen = await s.innerText();
  ['Sam recital', 'Today', '6 to 7:30 PM', 'Music hall', 'Bring the blue folder'].forEach((w) => assert.ok(seen.includes(w), w));
  await button(s, 'Edit').click();
  await s.getByLabel('Starts').fill('17:00');
  await button(s, 'Save').click();
  await gone(page);
  assert.deepEqual([stage.fam.events[0].start, stage.fam.events[0].end], [at('2026-12-28', 17), at('2026-12-28', 18, 30)]);
  await page.locator('#cal .ev', { hasText: 'Sam recital' }).click();
  s = sheet(page);
  await button(s, 'Delete').click();
  assert.equal(stage.fam.events.length, 4);
  await button(s, 'Delete event').click();
  await gone(page);
  assert.equal(stage.fam.events.some((x) => x.title === 'Sam recital'), false);
  assert.deepEqual(await titles(page, '2026-12-28'), []);
});

test('a repeating event can only be changed in Google Calendar', async (t) => {
  const { page } = await open(t);
  await page.locator('#cal .ev', { hasText: 'Lee soccer' }).click();
  const s = sheet(page);
  assert.equal(await button(s, 'Edit').count(), 0);
  assert.equal(await button(s, 'Delete').count(), 0);
  await s.getByText('This one repeats').waitFor();
  assert.equal(await s.getByRole('link', { name: 'Open Google Calendar' }).getAttribute('href'), 'https://calendar.google.com/calendar/r/day/2026/12/29');
});

test('who an event is for and whether walls show it can be set by hand', async (t) => {
  const { page, stage } = await open(t);
  const wall = await stage.page({ url: stage.link('wall'), init: alone });
  await wall.locator('#cal .ev').first().waitFor();
  assert.deepEqual(await titles(wall, '2026-12-30'), ['Busy']);
  await page.locator('#cal .ev', { hasText: 'Kids dentist' }).click();
  const s = sheet(page);
  const hide = s.getByRole('checkbox', { name: 'Show as Busy on wall screens' });
  assert.equal(await hide.isChecked(), true);
  await hide.uncheck();
  await s.getByRole('checkbox', { name: 'Jo' }).check();
  await page.waitForTimeout(400);
  await button(s, 'Close').click();
  await gone(page);
  assert.equal(await page.locator('#cal .ev', { hasText: 'Kids dentist' }).locator('.mag').count(), 5);
  await wall.evaluate(() => Fam.refresh());
  assert.deepEqual(await titles(wall, '2026-12-30'), ['Kids dentist']);
  // Tapping Busy on a wall opens nothing.
  stage.ask('event.mark', { id: 'd1@g', hide: true });
  await wall.evaluate(() => Fam.refresh());
  await wall.locator('#cal .ev', { hasText: 'Busy' }).click();
  assert.equal(await sheet(wall).count(), 0);
});

test('tapping outside a panel closes it and touches nothing underneath', async (t) => {
  const { page, stage } = await open(t);
  stage.ask('todo.add', { text: 'Milk', for: ['list-groceries'] });
  await page.evaluate(() => Fam.refresh());
  const row = await page.locator('#todos .todo-body', { hasText: 'Milk' }).boundingBox(); // tapping this opens the to-do
  await button(page, 'Settings').click();
  await sheet(page).waitFor();
  const panel = await sheet(page).boundingBox(), x = row.x + row.width - 12;
  assert.ok(x > panel.x + panel.width); // beside the panel
  await page.touchscreen.tap(x, row.y + row.height / 2);
  await gone(page);
  await page.waitForTimeout(400);
  assert.equal(await sheet(page).count(), 0);
  // Selecting text and letting go outside the panel must not close it.
  await button(page, 'Add').click();
  const name = await sheet(page).getByRole('textbox', { name: 'What is it?' }).boundingBox();
  await page.mouse.move(name.x + 20, name.y + 20);
  await page.mouse.down();
  await page.mouse.move(5, 400);
  await page.mouse.up();
  assert.equal(await sheet(page).isVisible(), true);
});

test('if saving fails the form stays open with everything typed', async (t) => {
  const { page, stage } = await open(t);
  await button(page, 'Add').click();
  const s = sheet(page);
  await s.getByRole('radio', { name: 'To-do' }).check();
  await s.getByRole('textbox', { name: 'What needs doing?' }).fill('Long story');
  await s.getByRole('checkbox', { name: 'Sam' }).check();
  stage.world.script = false;
  await button(s, 'Save').click();
  await s.getByText("Can't reach your family's Google script").waitFor();
  assert.equal(await s.getByRole('textbox', { name: 'What needs doing?' }).inputValue(), 'Long story');
  stage.world.script = true;
  await button(s, 'Save').click();
  await gone(page);
  assert.equal(stage.ask('todo.all', {}).todos.length, 1);
});

const settings = async (page, name) => {
  await button(page, 'Settings').click();
  await sheet(page).getByRole('button', { name: new RegExp('^' + name) }).click();
  return sheet(page);
};

test('people can be renamed, recolored and added in Settings', async (t) => {
  const { page, stage } = await open(t);
  const s = await settings(page, 'People');
  await s.getByRole('button', { name: /^Sam/ }).click();
  await s.getByRole('textbox', { name: 'Name', exact: true }).fill('Samuel');
  await s.getByRole('textbox', { name: 'Nicknames' }).fill('Sam, Sammy');
  await s.getByRole('radio', { name: 'Pink flower' }).check();
  await button(s, 'Save').click();
  await s.getByRole('button', { name: /^Samuel/ }).waitFor();
  await button(s, 'Add a person').click();
  await s.getByRole('textbox', { name: 'Name', exact: true }).fill('Grandma');
  await button(s, 'Save').click();
  await s.getByRole('button', { name: /^Grandma/ }).waitFor();
  await button(s, 'Close').click();
  await page.evaluate(() => Fam.refresh());
  assert.match(await page.locator('#cal .ev', { hasText: 'Sam recital' }).getAttribute('class'), /m-pink/);
  const people = stage.ask('sync', { from: '2026-12-28', to: '2026-12-29' }).set.people;
  assert.deepEqual(people[2], { id: 'sam', name: 'Samuel', color: 'pink', also: ['Sam', 'Sammy'], kid: true });
  assert.equal(people[6].name, 'Grandma');
});

test('a wall screen can be added with a code to scan, and removed again', async (t) => {
  const { page, stage } = await open(t);
  let s = await settings(page, 'Devices');
  await button(s, 'Add a device').click();
  await s.getByRole('textbox', { name: 'Name for the device' }).fill('Hallway');
  await s.getByRole('radio', { name: 'Wall screen' }).check();
  await button(s, 'Make the code').click();
  const pic = s.locator('svg.qr');
  await pic.waitFor();
  // Read the picture the way a camera would.
  const shot = await pic.screenshot();
  const { PNG } = borrow('pngjs');
  const jsQR = borrow('jsqr');
  const png = PNG.sync.read(shot);
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.ok(code, 'the code can be scanned');
  assert.ok(code.data.startsWith(PAGE + '#c='));
  const wall = await stage.page({ url: code.data, init: alone });
  await wall.waitForSelector('body.is-wall');
  await button(s, 'Back').click();
  await s.getByText('Hallway', { exact: true }).waitFor();
  await button(s, 'Remove Hallway').click();
  assert.equal(stage.ask('devices', {}).devices.length, 3);
  await button(s, 'Remove it').click();
  await s.getByText('Hallway', { exact: true }).waitFor({ state: 'detached' });
  assert.equal(stage.ask('devices', {}).devices.length, 2);
  await wall.evaluate(() => Fam.refresh());
  await wall.getByRole('textbox', { name: 'Family code' }).waitFor();
});

test('calendars, private words, night hours, town and lists can be set', async (t) => {
  const { page, stage } = await open(t);
  const now = () => stage.ask('sync', { from: '2026-12-28', to: '2026-12-29' }).set;
  let s = await settings(page, 'Calendars');
  await s.getByRole('checkbox', { name: 'me@x' }).check();
  await button(s, 'Save').click();
  await button(s, 'Private entries').waitFor();
  assert.deepEqual(now().calendars, ['me@x', 'fam@x']);
  await button(s, 'Private entries').click();
  await s.getByRole('textbox').fill('surprise, dentist');
  await button(s, 'Save').click();
  await button(s, 'Wall screens').click();
  await s.getByLabel('Darken at').fill('20:15');
  await button(s, 'Save').click();
  await button(s, 'Town for the weather').click();
  await s.getByRole('textbox', { name: 'Town' }).fill('Exampleville');
  await button(s, 'Search').click();
  await s.getByRole('button', { name: 'Exampleville, Ohio' }).click();
  await button(s, 'Lists').click();
  await s.getByRole('textbox', { name: 'List 2' }).fill('Shopping');
  await button(s, 'Add a list').click();
  await s.getByRole('textbox', { name: 'List 3' }).fill('Trip packing');
  await button(s, 'Save').click();
  await button(s, 'Lists').waitFor();
  const set = now();
  assert.deepEqual(set.words, ['surprise', 'dentist']);
  assert.deepEqual(set.night, { from: '20:15', to: '06:00' });
  assert.deepEqual(set.place, { name: 'Exampleville, Ohio', lat: 40.1, lon: -82.9 });
  assert.deepEqual(set.lists.map((l) => l.name), ['Family', 'Shopping', 'Trip packing']);
  assert.equal(set.lists[1].id, 'list-groceries');
  assert.ok(stage.world.log.some((r) => r.host === 'api.open-meteo.com' && r.path.includes('latitude=40.1')));
});

test('to-dos can be downloaded as a file a spreadsheet can open', async (t) => {
  const { page, stage } = await open(t);
  const done = stage.ask('todo.add', { text: 'Milk, eggs', for: ['list-groceries'], due: '2026-12-29' }).todos[0];
  stage.ask('todo.check', { id: done.id, on: true });
  stage.ask('todo.add', { text: 'Feed the cat', for: ['sam'], days: '0123456' });
  await button(page, 'Settings').click();
  const [file] = await Promise.all([page.waitForEvent('download'), button(sheet(page), 'Download all to-dos').click()]);
  assert.match(file.suggestedFilename(), /^Family to-dos.*\.csv$/);
  assert.equal(fs.readFileSync(await file.path(), 'utf8').replace(/^\ufeff/, ''),
    'To-do,For,Due,Repeats,Done on,Done by,Added by,Added on\r\n"Milk, eggs",Groceries,2026-12-29,,2026-12-28,Test bench,Test bench,2026-12-28\r\nFeed the cat,Sam,,Every day,,,Test bench,2026-12-28\r\n');
});

test('going back before a settings page has loaded stays back', async (t) => {
  const { page, stage } = await open(t);
  stage.world.delay = 500;
  for (const name of ['Devices', 'Calendars']) {
    const s = await settings(page, name);
    await button(s, 'Back').click();
    await page.waitForTimeout(900);
    assert.equal(await s.getByRole('heading').innerText(), 'Settings', name);
    await button(s, 'Close').click();
  }
});

test('this device can be renamed and switched to dark', async (t) => {
  const { page, stage } = await open(t);
  const s = await settings(page, 'This device');
  await s.getByRole('textbox', { name: 'Name for this device' }).fill('Jo phone');
  await s.getByRole('radio', { name: 'Jo' }).check();
  await s.getByRole('radio', { name: 'Dark' }).check();
  await button(s, 'Save').click();
  await button(s, 'People').waitFor();
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(13, 18, 27)');
  await page.reload();
  await page.locator('#cal .ev').first().waitFor();
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(13, 18, 27)');
  assert.deepEqual(stage.ask('devices', {}).devices.map((d) => [d.name, d.who]), [['Jo phone', 'jo'], ['Test bench', '']]);
});

test('on a phone the bar at the bottom jumps to each part and adds things', async (t) => {
  const { page } = await open(t, {}, { width: 390, height: 844 });
  await button(page, 'Calendar').click();
  await page.waitForTimeout(500);
  assert.ok(Math.abs((await page.locator('#cal').boundingBox()).y) < 60);
  await button(page, 'Today').first().click();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => Math.round(window.scrollY)), 0);
  await button(page, 'Add').click();
  const box = await sheet(page).boundingBox();
  assert.ok(box.x >= 0 && box.width <= 390 && box.y + box.height <= 845);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});
