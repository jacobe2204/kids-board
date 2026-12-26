'use strict';
process.env.TZ = 'America/Chicago';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeScript, midnight } = require('./google-fake.js');

// A made-up family. No real names belong in this repo.
const FAMILY = {
  title: 'The Sample House',
  calendar: 'Sample Family',
  place: { name: 'Sampleton', lat: 40, lon: -100 },
  people: [
    { name: 'Alex', color: 'blue' },
    { name: 'Jo', color: 'green' },
    { name: 'Sam', also: ['Sammy'], color: 'orange', kid: true },
    { name: 'Max', color: 'purple', kid: true },
    { name: 'Ann', color: 'pink', kid: true }
  ],
  lists: ['Family', 'Groceries']
};
const TZ = 'America/Chicago';
const at = (key, hour, min) => midnight(key, TZ) + (hour * 60 + (min || 0)) * 60000;
const timed = (id, title, key, h1, h2, more) => Object.assign({ id, title, start: at(key, h1), end: at(key, h2) }, more);

function setUp(events, more) {
  let clock = at('2026-12-28', 9);
  const s = makeScript(Object.assign({
    now: () => clock,
    firstRun: FAMILY,
    calendars: [
      { id: 'me@x', name: 'me@x', primary: true },
      { id: 'fam@x', name: 'Sample Family', events: events || [] }
    ]
  }, more));
  const code = s.post({ v: 1, do: 'claim', name: 'First' }).code;
  const ask = (action, args, as) => s.post(Object.assign({ v: 1, code: as || code, do: action }, args));
  const wall = ask('device.add', { name: 'Kitchen', role: 'wall' }).code;
  return {
    s, code, wall, ask,
    fam: s.calendars[1],
    setClock: (ms) => { clock = ms; },
    sync: (as) => ask('sync', { from: '2026-12-27', to: '2027-01-03' }, as)
  };
}

test('the first device can claim a code once, and it works', () => {
  const s = makeScript({ now: at('2026-12-28', 9), firstRun: FAMILY, calendars: [{ id: 'fam@x', name: 'Sample Family' }] });
  const first = s.post({ v: 1, do: 'claim', name: 'First' });
  assert.equal(first.ok, true);
  assert.equal(s.post({ v: 1, code: first.code, do: 'sync', from: '2026-12-27', to: '2027-01-03' }).role, 'family');
  const second = s.post({ v: 1, do: 'claim', name: 'Someone else' });
  assert.equal(second.ok, false);
  assert.equal(second.why, 'claimed');
  assert.equal(second.code, undefined);
});

test('if the first answer gets lost, asking again works until a device has really connected', () => {
  const s = makeScript({ now: at('2026-12-28', 9), firstRun: FAMILY, calendars: [{ id: 'fam@x', name: 'Sample Family' }] });
  const lost = s.post({ v: 1, do: 'claim', name: 'First' }).code;
  const again = s.post({ v: 1, do: 'claim', name: 'First' });
  assert.equal(again.ok, true);
  const sync = (code) => s.post({ v: 1, code, do: 'sync', from: '2026-12-27', to: '2027-01-03' });
  assert.equal(sync(lost).why, 'code'); // the lost one is no longer good
  assert.equal(sync(again.code).ok, true);
  assert.equal(s.post({ v: 1, do: 'claim', name: 'Late' }).why, 'claimed');
});

test('if the calendar was not allowed, the first connection says what to do', () => {
  const s = makeScript({ now: at('2026-12-28', 9), calendars: [{ id: 'fam@x', name: 'Family', broken: true }] });
  const r = s.post({ v: 1, do: 'claim', name: 'First' });
  assert.equal(r.why, 'google');
  assert.match(r.say, /checkUp/);
});

test('when two people save at once, both changes show right away', () => {
  const { s, ask, sync } = setUp();
  const lunch = { who: [], start: at('2026-12-30', 12), end: at('2026-12-30', 13) };
  sync();
  let nested = false;
  s.locks.before = () => {
    if (nested) return;
    nested = true;
    ask('event.add', Object.assign({ title: 'Theirs' }, lunch)); // lands while ours is waiting its turn
    sync();
  };
  ask('event.add', Object.assign({ title: 'Ours' }, lunch));
  s.locks.before = null;
  assert.deepEqual(sync().events.map((e) => e.title).sort(), ['Ours', 'Theirs']);
});

test('settings and event choices saved by two people at once are both kept', () => {
  const { s, ask, sync } = setUp([timed('d@g', 'Dinner', '2026-12-28', 18, 19)]);
  const atOnce = (theirs, ours) => {
    let nested = false;
    s.locks.before = () => { if (!nested) { nested = true; ask(...theirs); } };
    ask(...ours);
    s.locks.before = null;
  };
  atOnce(['settings.save', { set: { title: 'New title' } }], ['settings.save', { set: { night: { from: '22:00', to: '07:00' } } }]);
  atOnce(['event.mark', { id: 'd@g', hide: true }], ['event.mark', { id: 'd@g', who: ['sam'] }]);
  const now = sync();
  assert.deepEqual([now.set.title, now.set.night.from, now.events[0].hide, now.events[0].who], ['New title', '22:00', true, ['sam']]);
});

test('a to-do removed while someone is checking it off does not come back', () => {
  const { s, ask } = setUp();
  const { id } = ask('todo.add', { text: 'Milk', for: ['list-groceries'] }).todos[0];
  const set = s.props.set;
  let told = null;
  s.props.set = function (k, v) { // the removal arrives at the very moment the check mark is saved
    if (k === 't:' + id && !told) told = ask('todo.remove', { id });
    return set.call(this, k, v);
  };
  ask('todo.check', { id, on: true });
  delete s.props.set;
  assert.equal(told.ok && s.props.has('t:' + id), false); // never "removed" and still there
});

test('multi-day changes are right however Google counts the last day', () => {
  [false, true].forEach((endCounts) => {
    const { ask, fam } = setUp([{ id: 'd@g', title: 'Trip', from: '2026-12-29', to: '2026-12-31' }], { endCounts });
    const edit = (day, last) => ask('event.edit', { id: 'd@g', cal: 'fam@x', at: midnight(fam.events[0].from, TZ), title: 'Trip', allDay: true, day, last }).event;
    let e = edit('2026-12-30', '2027-01-02');
    assert.deepEqual([fam.events[0].from, fam.events[0].to, e.day, e.last], ['2026-12-30', '2027-01-03', '2026-12-30', '2027-01-02'], String(endCounts));
    e = edit('2026-12-30', '2026-12-30');
    assert.deepEqual([fam.events[0].from, fam.events[0].to, e.last], ['2026-12-30', '2026-12-31', '2026-12-30'], String(endCounts));
  });
});

test('event notes read the way they were typed', () => {
  const { sync } = setUp([timed('n@g', 'Dinner', '2026-12-28', 18, 19, { note: 'Bring &quot;the&quot; pie<br>Tom &amp; Al&#39;s &lt;3' })]);
  assert.equal(sync().events[0].note, 'Bring "the" pie\nTom & Al\'s <3');
});

test('the owner can reopen the claim once from the script editor', () => {
  const { s, sync } = setUp();
  sync();
  assert.equal(s.post({ v: 1, do: 'claim', name: 'New' }).why, 'claimed');
  s.allowOneMoreDevice();
  const back = s.post({ v: 1, do: 'claim', name: 'New' });
  assert.equal(back.ok, true);
  assert.equal(sync(back.code).ok, true);
  assert.equal(s.post({ v: 1, do: 'claim', name: 'Newer' }).why, 'claimed');
});

test('wrong, empty, missing and removed codes get nothing', () => {
  const { s, ask, wall, code } = setUp([timed('a@g', 'Sam practice', '2026-12-28', 16, 17)]);
  const id = wall.split('.')[0];
  ask('device.remove', { id });
  const tries = ['', 'nope', 'a.b', id + '.wrong', wall, code + 'x', code.split('.')[0] + '.', '__proto__.x', null, { a: 1 }, undefined];
  tries.forEach((c) => {
    const raw = s.postRaw(JSON.stringify({ v: 1, code: c, do: 'sync', from: '2026-12-27', to: '2027-01-03' }));
    const r = JSON.parse(raw);
    assert.equal(r.ok, false, String(c));
    assert.equal(r.why, 'code', String(c));
    assert.deepEqual(Object.keys(r).sort(), ['ok', 'say', 'why']);
  });
});

test('codes are kept only as hashes', () => {
  const { s, code, wall } = setUp();
  const stored = JSON.stringify([...s.props]);
  assert.equal(stored.includes(code.split('.')[1]), false);
  assert.equal(stored.includes(wall.split('.')[1]), false);
  assert.ok(code.split('.')[1].length >= 32);
});

test('people are found in titles the way families type them', () => {
  const cases = {
    'Sam’s party': ['sam'],
    "Sam's party": ['sam'],
    'alex and jo dentist': ['alex', 'jo'],
    'Max/Ann payday': ['max', 'ann'],
    'Kids dentist appointment': ['sam', 'max', 'ann'],
    'SAMMY recital': ['sam'],
    'Samantha visit': [],
    'Banner sale': [],
    'No school': [],
    'Piano (Ann)': ['ann']
  };
  const titles = Object.keys(cases);
  const { sync } = setUp(titles.map((t, i) => timed('e' + i + '@g', t, '2026-12-29', 8 + i, 9 + i)));
  const got = {};
  sync().events.forEach((e) => { got[e.title] = e.who; });
  assert.deepEqual(got, cases);
});

test('private entries reach a wall screen only as Busy', () => {
  const { s, sync, wall } = setUp([
    timed('p1@g', 'Sam counseling with Dr. Poe', '2026-12-28', 16, 17, { where: '12 Quiet Street', note: 'Bring the blue folder' }),
    timed('p2@g', 'Alex surprise errand', '2026-12-29', 10, 11, { visibility: 'PRIVATE' }),
    timed('p3@g', 'Max practice', '2026-12-30', 10, 11)
  ]);
  const raw = s.postRaw(JSON.stringify({ v: 1, code: wall, do: 'sync', from: '2026-12-27', to: '2027-01-03' }));
  ['counseling', 'Poe', 'Quiet', 'folder', 'surprise', 'errand', 'p1@g', 'p2@g'].forEach((w) => assert.equal(raw.includes(w), false, w));
  const [a, b, c] = JSON.parse(raw).events;
  assert.deepEqual([a.title, a.id, a.where, a.note, a.hide, a.who], ['Busy', '', '', '', true, ['sam']]);
  assert.equal(b.title, 'Busy');
  assert.equal(c.title, 'Max practice');
  const full = sync().events;
  assert.equal(full[0].title, 'Sam counseling with Dr. Poe');
  assert.equal(full[0].hide, true);
  assert.equal(full[0].where, '12 Quiet Street');
  assert.equal(full[2].hide, false);
});

test('a wall screen never gets the notes of an event', () => {
  const { s, wall, sync } = setUp([timed('n1@g', 'Max practice', '2026-12-28', 16, 17, { where: 'Gym', note: 'Gate code 4471' })]);
  const raw = s.postRaw(JSON.stringify({ v: 1, code: wall, do: 'sync', from: '2026-12-27', to: '2027-01-03' }));
  assert.equal(raw.includes('4471'), false);
  assert.equal(JSON.parse(raw).events[0].where, 'Gym');
  assert.equal(sync().events[0].note, 'Gate code 4471');
});

test('a device removed while it is loading stays removed', () => {
  const { s, wall, ask, sync } = setUp();
  const key = 'd:' + wall.split('.')[0];
  ['sync', 'device.me'].forEach((action) => {
    const saved = s.props.get(key);
    s.locks.before = () => s.props.delete(key);
    if (action === 'sync') sync(wall); else ask('device.me', { name: 'Still here' }, wall);
    s.locks.before = null;
    assert.equal(s.props.has(key), false, action);
    s.props.set(key, saved);
  });
});

test('private words match whole words only', () => {
  const { sync } = setUp([
    timed('w1@g', 'Flute lesson', '2026-12-28', 10, 11),
    timed('w2@g', 'Ann flu shot', '2026-12-28', 12, 13),
    timed('w3@g', 'Therapy dog visit at library', '2026-12-28', 14, 15)
  ]);
  assert.deepEqual(sync().events.map((e) => e.hide), [false, true, true]);
});

test('marking an entry by hand beats the automatic choice', () => {
  const { ask, sync, wall } = setUp([timed('m1@g', 'Kids dentist', '2026-12-28', 10, 11), timed('m2@g', 'Dinner', '2026-12-28', 18, 19)]);
  assert.equal(sync(wall).events[0].title, 'Busy');
  assert.equal(ask('event.mark', { id: 'm1@g', hide: false }).ok, true);
  assert.equal(sync(wall).events[0].title, 'Kids dentist');
  ask('event.mark', { id: 'm2@g', who: ['jo'], hide: true });
  assert.equal(sync(wall).events[1].title, 'Busy');
  assert.deepEqual(sync().events[1].who, ['jo']);
  ask('event.mark', { id: 'm2@g', who: null, hide: null });
  assert.equal(sync(wall).events[1].title, 'Dinner');
  assert.deepEqual(sync().events[1].who, []);
});

test('a to-do for two people becomes one each, and shows who added and finished it', () => {
  const { ask, sync } = setUp();
  ask('device.me', { name: 'Alex phone', me: 'alex' });
  const made = ask('todo.add', { text: 'Pack bags', for: ['sam', 'max'], due: '2026-12-30', days: '' }).todos;
  assert.deepEqual(made.map((t) => [t.for, t.text, t.due, t.by, t.done]), [['sam', 'Pack bags', '2026-12-30', 'Alex', ''], ['max', 'Pack bags', '2026-12-30', 'Alex', '']]);
  const done = ask('todo.check', { id: made[0].id, on: true }).todo;
  assert.deepEqual([done.done, done.doneBy], ['2026-12-28', 'Alex']);
  const undone = ask('todo.check', { id: made[0].id, on: false }).todo;
  assert.deepEqual([undone.done, undone.doneBy], ['', '']);
  assert.equal(sync().todos.length, 2);
});

test('finished to-dos leave the list the next day but stay in the download', () => {
  const { ask, sync, setClock } = setUp();
  const once = ask('todo.add', { text: 'Buy stamps', for: ['list-family'], due: '', days: '' }).todos[0];
  const daily = ask('todo.add', { text: 'Feed the cat', for: ['ann'], due: '', days: '0123456' }).todos[0];
  ask('todo.check', { id: once.id, on: true });
  ask('todo.check', { id: daily.id, on: true });
  assert.equal(sync().todos.length, 2);
  setClock(at('2026-12-29', 7));
  assert.deepEqual(sync().todos.map((t) => t.text), ['Feed the cat']);
  assert.equal(sync().today, '2026-12-29');
  assert.deepEqual(ask('todo.all', {}).todos.map((t) => t.text).sort(), ['Buy stamps', 'Feed the cat']);
});

test('a wall screen can look, add and check off, and nothing else', () => {
  const { ask, wall, sync, fam } = setUp([timed('x@g', 'Dinner', '2026-12-28', 18, 19)]);
  const todo = ask('todo.add', { text: 'Milk', for: ['list-groceries'] }, wall);
  assert.equal(todo.ok, true);
  assert.equal(todo.todos[0].by, 'Kitchen');
  assert.equal(ask('todo.check', { id: todo.todos[0].id, on: true }, wall).ok, true);
  assert.equal(ask('event.add', { title: 'Game night', who: [], start: at('2026-12-30', 18), end: at('2026-12-30', 20) }, wall).ok, true);
  const no = {
    'todo.edit': { id: todo.todos[0].id, text: 'Eggs', for: 'list-groceries' }, 'todo.remove': { id: todo.todos[0].id }, 'todo.all': {},
    'event.edit': { id: 'x@g', cal: 'fam@x', at: at('2026-12-28', 18), title: 'Gone' }, 'event.remove': { id: 'x@g', cal: 'fam@x', at: at('2026-12-28', 18) },
    'event.mark': { id: 'x@g', hide: true }, 'settings.save': { set: { title: 'Mine now' } }, calendars: {}, devices: {},
    'device.add': { name: 'Extra', role: 'family' }, 'device.remove': { id: 'x' }
  };
  Object.keys(no).forEach((a) => assert.equal(ask(a, no[a], wall).why, 'role', a));
  assert.equal(sync().set.title, 'The Sample House');
  assert.equal(fam.events.length, 2);
  assert.equal(fam.events[0].title, 'Dinner');
});

test('a wall screen is not told the private words, nicknames or calendars', () => {
  const { sync, wall } = setUp();
  assert.deepEqual(Object.keys(sync(wall).set).sort(), ['lists', 'night', 'people', 'place', 'title', 'tz']);
  assert.deepEqual(Object.keys(sync(wall).set.people[2]).sort(), ['color', 'id', 'name']);
  assert.ok(sync().set.words.length > 5);
});

test('new events get missing names in front, the way the family writes them', () => {
  const { ask, fam, sync } = setUp();
  const add = (title, who) => ask('event.add', { title, who, start: at('2026-12-30', 10), end: at('2026-12-30', 11) }).event;
  assert.equal(add('Dentist', ['sam']).title, 'Sam Dentist');
  assert.equal(add("Ann's recital", ['ann']).title, "Ann's recital");
  assert.equal(add('Haircuts', ['sam', 'max', 'ann']).title, 'Kids Haircuts');
  assert.equal(add('Date night', ['alex', 'jo']).title, 'Alex and Jo Date night');
  assert.equal(add('Movie', []).title, 'Movie');
  assert.deepEqual(fam.events.map((e) => e.title), ['Sam Dentist', "Ann's recital", 'Kids Haircuts', 'Alex and Jo Date night', 'Movie']);
  // The title names Sam, but the person chosen is Max: the choice wins.
  const odd = add("Sam's birthday gift", ['max']);
  assert.deepEqual(odd.who, ['max']);
  assert.deepEqual(sync().events.filter((e) => e.id === odd.id)[0].who, ['max']);
});

test('adding, changing and deleting an event changes Google Calendar', () => {
  const { ask, fam } = setUp();
  const e = ask('event.add', { title: 'Lunch', who: [], where: 'Cafe', start: at('2026-12-30', 12), end: at('2026-12-30', 13) }).event;
  assert.deepEqual([fam.events[0].title, fam.events[0].where, fam.events[0].start, fam.events[0].end], ['Lunch', 'Cafe', at('2026-12-30', 12), at('2026-12-30', 13)]);
  const moved = ask('event.edit', { id: e.id, cal: e.cal, at: e.at, title: 'Late lunch', where: '', start: at('2026-12-31', 14), end: at('2026-12-31', 15) }).event;
  assert.deepEqual([fam.events[0].title, fam.events[0].where, fam.events[0].start], ['Late lunch', '', at('2026-12-31', 14)]);
  const long = ask('event.edit', { id: e.id, cal: e.cal, at: moved.at, title: 'Trip', allDay: true, day: '2026-12-31', last: '2027-01-02' }).event;
  assert.deepEqual([fam.events[0].from, fam.events[0].to], ['2026-12-31', '2027-01-03']);
  assert.deepEqual([long.allDay, long.day, long.last], [true, '2026-12-31', '2027-01-02']);
  assert.equal(ask('event.remove', { id: e.id, cal: e.cal, at: long.at }).ok, true);
  assert.equal(fam.events.length, 0);
  assert.equal(ask('event.remove', { id: e.id, cal: e.cal, at: long.at }).why, 'gone');
});

test('repeating events cannot be changed or deleted from the dashboard', () => {
  const weekly = [timed('r@g', 'Max piano', '2026-12-28', 16, 17, { rep: true }), timed('r@g', 'Max piano', '2027-01-04', 16, 17, { rep: true })];
  const { ask, fam, sync } = setUp(weekly);
  assert.equal(sync().events[0].rep, true);
  const where = { id: 'r@g', cal: 'fam@x', at: at('2026-12-28', 16) };
  assert.equal(ask('event.remove', where).why, 'bad');
  assert.equal(ask('event.edit', Object.assign({ title: 'X', start: at('2026-12-28', 1), end: at('2026-12-28', 2) }, where)).why, 'bad');
  assert.deepEqual(fam.events.map((e) => e.title), ['Max piano', 'Max piano']);
});

test('events in calendars the family did not choose stay out of reach', () => {
  const { ask, s, sync } = setUp();
  s.calendars[0].events.push(timed('mine@g', 'My own thing', '2026-12-28', 12, 13));
  assert.equal(sync().events.length, 0);
  assert.equal(ask('event.remove', { id: 'mine@g', cal: 'me@x', at: at('2026-12-28', 12) }).why, 'gone');
  assert.equal(s.calendars[0].events.length, 1);
});

test('odd text is kept exactly as typed, up to 200 characters', () => {
  const { ask, sync } = setUp();
  ['<b>Bold</b> & "quotes"', '=1+1', '🎂 cake for Sam', '  spaced  out  '].forEach((t) => ask('todo.add', { text: t, for: ['sam'] }));
  ask('todo.add', { text: 'x'.repeat(400), for: ['sam'] });
  assert.deepEqual(sync().todos.map((t) => t.text), ['<b>Bold</b> & "quotes"', '=1+1', '🎂 cake for Sam', 'spaced  out', 'x'.repeat(200)]);
});

test('empty or impossible input is refused and nothing is saved', () => {
  const { ask, sync, fam } = setUp();
  const bad = [
    ['todo.add', { text: '   ', for: ['sam'] }], ['todo.add', { text: 'Hi', for: [] }], ['todo.add', { text: 'Hi', for: ['nobody'] }],
    ['todo.add', { text: 'Hi', for: ['sam'], due: '2026-13-45' }], ['todo.add', { text: 'Hi', for: ['sam'], days: '9' }],
    ['event.add', { title: '', who: [], start: at('2026-12-30', 10), end: at('2026-12-30', 11) }],
    ['event.add', { title: 'Back to front', who: [], start: at('2026-12-30', 11), end: at('2026-12-30', 10) }],
    ['event.add', { title: 'No time', who: [] }],
    ['event.add', { title: 'Back to front', who: [], allDay: true, day: '2026-12-31', last: '2026-12-30' }],
    ['sync', { from: '2026-12-27', to: '2026-12-20' }], ['sync', { from: '2026-01-01', to: '2027-01-01' }], ['sync', {}], ['nonsense', {}]
  ];
  bad.forEach(([a, x]) => assert.equal(ask(a, x).why, 'bad', a + JSON.stringify(x)));
  assert.equal(sync().todos.length, 0);
  assert.equal(fam.events.length, 0);
});

test('all-day and multi-day events list their first and last day', () => {
  const events = [{ id: 'd1@g', title: 'No school', from: '2026-12-29', to: '2026-12-30' }, { id: 'd2@g', title: 'Trip', from: '2026-12-30', to: '2027-01-02' }];
  const days = (s) => s.sync().events.map((e) => [e.allDay, e.day, e.last]);
  const want = [[true, '2026-12-29', '2026-12-29'], [true, '2026-12-30', '2027-01-01']];
  assert.deepEqual(days(setUp(events)), want);
  // A new script can start out in another time zone than the calendar.
  assert.deepEqual(days(setUp(events, { scriptTz: 'America/New_York' })), want);
  assert.deepEqual(days(setUp(events, { scriptTz: 'America/Los_Angeles' })), want);
});

test('all-day events are saved on the right day in any script time zone', () => {
  ['America/Chicago', 'America/New_York', 'America/Los_Angeles'].forEach((scriptTz) => {
    process.env.TZ = scriptTz; // In Google, plain dates follow the script's own time zone.
    const { ask, fam } = setUp([], { scriptTz });
    ask('event.add', { title: 'Picture day', who: [], allDay: true, day: '2026-12-31', last: '2026-12-31' });
    process.env.TZ = 'America/Chicago';
    assert.deepEqual([fam.events[0].from, fam.events[0].to], ['2026-12-31', '2027-01-01'], scriptTz);
  });
});

test('when Google Calendar is down, to-dos still arrive and changes say so', () => {
  const { ask, sync, fam } = setUp();
  ask('todo.add', { text: 'Milk', for: ['list-groceries'] });
  fam.broken = true;
  const r = sync();
  assert.equal(r.ok, true);
  assert.equal(r.events, null);
  assert.equal(r.todos.length, 1);
  assert.equal(ask('event.add', { title: 'Lunch', who: [], start: at('2026-12-30', 12), end: at('2026-12-30', 13) }).why, 'google');
});

test('junk requests get a JSON answer, never a crash', () => {
  const { s } = setUp();
  ['', 'not json', '[]', 'null', '5', '{"do":"claim"', '{"do":{}}'].forEach((t) => assert.equal(JSON.parse(s.postRaw(t)).ok, false, t));
});

test('calendar reads are shared for two minutes and refreshed after a change', () => {
  const { sync, fam, ask, setClock } = setUp();
  const before = fam.reads || 0;
  sync(); sync(); sync();
  assert.equal(fam.reads - before, 1);
  ask('event.add', { title: 'Lunch', who: [], start: at('2026-12-30', 12), end: at('2026-12-30', 13) });
  assert.equal(sync().events.length, 1);
  fam.events.push(timed('late@g', 'Added in Google', '2026-12-31', 9, 10));
  setClock(at('2026-12-28', 9, 3));
  assert.equal(sync().events.length, 2);
});

test('settings can be changed, are cleaned up, and keep to-dos in place', () => {
  const { ask, sync } = setUp([timed('z@g', 'Lee soccer', '2026-12-28', 10, 11)]);
  ask('todo.add', { text: 'Homework', for: ['max'] });
  const people = sync().set.people.map((p) => (p.id === 'max' ? Object.assign({}, p, { name: 'Maxine', color: 'teal' }) : p)).concat([{ name: ' Lee ', color: 'red', also: ['', 'Leelee'], kid: true }, { name: '', color: 'red' }]);
  const saved = ask('settings.save', { set: { people, night: { from: '20:00', to: '07:15' }, words: ['Secret', ' secret ', ''], lists: [{ id: 'list-family', name: 'House' }, { name: 'Packing' }] } }).set;
  assert.deepEqual(saved.people.map((p) => [p.id, p.name, p.color]).slice(3), [['max', 'Maxine', 'teal'], ['ann', 'Ann', 'pink'], ['lee', 'Lee', 'red']]);
  assert.deepEqual(saved.lists, [{ id: 'list-family', name: 'House' }, { id: 'list-packing', name: 'Packing' }]);
  assert.deepEqual(saved.night, { from: '20:00', to: '07:15' });
  assert.deepEqual(saved.words, ['secret']);
  assert.equal(saved.title, 'The Sample House');
  assert.equal(sync().todos[0].for, 'max');
  assert.deepEqual(sync().events[0].who, ['lee']);
  assert.equal(ask('settings.save', { set: { night: { from: '25:00', to: '07:00' } } }).why, 'bad');
  assert.equal(ask('settings.save', { set: { people: [] } }).why, 'bad');
  assert.deepEqual(sync().set.night, { from: '20:00', to: '07:15' });
});

test('calendars to show can be chosen, and new events go to the chosen one', () => {
  const { ask, s, sync } = setUp();
  s.calendars[0].events.push(timed('mine@g', 'My own thing', '2026-12-28', 12, 13));
  assert.deepEqual(ask('calendars').calendars.map((c) => [c.id, c.on, c.main]), [['me@x', false, false], ['fam@x', true, true]]);
  ask('settings.save', { set: { calendars: ['me@x', 'fam@x', 'made-up@x'], addTo: 'me@x' } });
  assert.deepEqual(sync().set.calendars, ['me@x', 'fam@x']);
  assert.deepEqual(sync().events.map((e) => e.title), ['My own thing']);
  ask('event.add', { title: 'Lunch', who: [], start: at('2026-12-30', 12), end: at('2026-12-30', 13) });
  assert.equal(s.calendars[0].events.length, 2);
});

test('devices can be listed and removed, but not the one in your hand', () => {
  const { ask, code, wall, s } = setUp();
  const list = ask('devices').devices;
  assert.deepEqual(list.map((d) => [d.name, d.role, d.me]), [['First', 'family', true], ['Kitchen', 'wall', false]]);
  assert.equal(JSON.stringify(list).includes('hash'), false);
  assert.equal(ask('device.remove', { id: code.split('.')[0] }).why, 'bad');
  assert.equal(ask('device.remove', { id: wall.split('.')[0] }).ok, true);
  assert.equal(ask('devices').devices.length, 1);
  assert.equal(ask('device.remove', { id: 'cfg' }).why, 'gone');
  assert.ok(s.props.has('cfg'));
});

test('with nothing filled in, it finds the family calendar that is in use', () => {
  const busy = [1, 2, 3].map((n) => timed('b' + n + '@g', 'Thing', '2026-12-3' + (n % 2), 8 + n, 9 + n));
  const s = makeScript({
    now: at('2026-12-28', 9),
    calendars: [{ id: 'me@x', name: 'me@x', primary: true, events: busy.concat(busy) }, { id: 'old@x', name: 'Family', events: busy.slice(0, 1) }, { id: 'new@x', name: 'Our family plans', events: busy }]
  });
  const code = s.post({ v: 1, do: 'claim', name: 'First' }).code;
  const r = s.post({ v: 1, code, do: 'sync', from: '2026-12-27', to: '2027-01-03' });
  assert.deepEqual(r.set.calendars, ['new@x']);
  assert.deepEqual(r.set.people, []);
  assert.equal(r.events.length, 3);
});

test('the page at the script address gives nothing away', () => {
  const { s } = setUp([timed('a@g', 'Sam practice', '2026-12-28', 16, 17)]);
  const html = s.doGet().html;
  ['Sam', 'Sample', 'practice', 'Kitchen'].forEach((w) => assert.equal(html.includes(w), false, w));
});
