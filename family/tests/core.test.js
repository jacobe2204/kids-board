'use strict';
process.env.TZ = 'America/Chicago';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const ms = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h || 0, mi || 0).getTime();
const timed = (a, b, title) => ({ id: title || 'e', title: title || 'e', allDay: false, at: a, end: b, who: [] });
const whole = (day, last, title) => ({ id: title || 'w', title: title || 'w', allDay: true, day, last, at: 0, end: 0, who: [] });

test('days add up across clock changes and the new year', () => {
  assert.equal(C.addDays('2027-03-13', 1), '2027-03-14');
  assert.equal(C.addDays('2027-03-14', 1), '2027-03-15');
  assert.equal(C.addDays('2027-11-06', 2), '2027-11-08');
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(C.dow('2026-12-28'), 1);
  assert.equal(C.dayKey(new Date(2027, 2, 14, 23, 59)), '2027-03-14');
});

test('the day in another time zone is spelled the same in every browser', () => {
  const late = new Date(Date.UTC(2026, 11, 29, 5, 30)); // 11:30 PM on the 28th in Chicago
  assert.equal(C.dayIn('America/Chicago', late), '2026-12-28');
  assert.equal(C.dayIn('America/New_York', late), '2026-12-29');
  assert.equal(C.dayIn('Not/AZone', new Date(2026, 0, 5)), '2026-01-05'); // falls back to this device
});

test('weeks start on Sunday, months fill six weeks', () => {
  assert.deepEqual(C.weekOf('2026-12-31'), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(C.weekOf('2026-12-27')[0], '2026-12-27');
  const g = C.monthGrid('2027-11-20');
  assert.equal(g.length, 42);
  assert.equal(g[0], '2027-10-31');
  assert.equal(g[41], '2027-12-11');
  assert.equal(new Set(g).size, 42);
});

test('an event shows on every day it touches and no other', () => {
  assert.deepEqual(C.eventDays(timed(ms(2026, 12, 31, 22), ms(2027, 1, 1, 1))), ['2026-12-31', '2027-01-01']);
  assert.deepEqual(C.eventDays(timed(ms(2026, 12, 28, 20), ms(2026, 12, 29, 0))), ['2026-12-28']);
  assert.deepEqual(C.eventDays(timed(ms(2026, 12, 28, 9), ms(2026, 12, 28, 9))), ['2026-12-28']);
  assert.deepEqual(C.eventDays(timed(ms(2027, 3, 14, 1), ms(2027, 3, 14, 4))), ['2027-03-14']);
  assert.deepEqual(C.eventDays(whole('2027-01-01', '2027-01-03')), ['2027-01-01', '2027-01-02', '2027-01-03']);
});

test('a day lists all-day events first, then by time', () => {
  const list = [timed(ms(2026, 12, 28, 15), ms(2026, 12, 28, 16), 'late'), whole('2026-12-27', '2026-12-29', 'trip'), timed(ms(2026, 12, 28, 8), ms(2026, 12, 28, 9), 'early'), timed(ms(2026, 12, 29, 8), ms(2026, 12, 29, 9), 'other')];
  assert.deepEqual(C.onDay(list, '2026-12-28').map((e) => e.title), ['trip', 'early', 'late']);
});

test('next up skips what is over', () => {
  const list = [timed(ms(2026, 12, 28, 8), ms(2026, 12, 28, 9), 'over'), timed(ms(2026, 12, 28, 9), ms(2026, 12, 28, 11), 'now'), timed(ms(2026, 12, 28, 18), ms(2026, 12, 28, 19), 'dinner'), whole('2026-12-28', '2026-12-28', 'holiday')];
  assert.deepEqual(C.nextUp(list, ms(2026, 12, 28, 10), '2026-12-28').map((e) => e.title), ['holiday', 'now', 'dinner']);
});

test('times read the way people say them', () => {
  assert.equal(C.timeText(ms(2026, 12, 28, 15)), '3 PM');
  assert.equal(C.timeText(ms(2026, 12, 28, 0, 5)), '12:05 AM');
  assert.equal(C.timeText(ms(2026, 12, 28, 12, 30)), '12:30 PM');
  const e = timed(ms(2026, 12, 28, 15), ms(2026, 12, 28, 16, 30));
  assert.equal(C.spanText(e, '2026-12-28'), '3 to 4:30 PM');
  assert.equal(C.spanText(timed(ms(2026, 12, 28, 11), ms(2026, 12, 28, 13)), '2026-12-28'), '11 AM to 1 PM');
  const night = timed(ms(2026, 12, 28, 22), ms(2026, 12, 30, 1));
  assert.equal(C.spanText(night, '2026-12-28'), 'From 10 PM');
  assert.equal(C.spanText(night, '2026-12-29'), 'All day');
  assert.equal(C.spanText(night, '2026-12-30'), 'Until 1 AM');
  assert.equal(C.spanText(timed(ms(2026, 12, 28, 9), ms(2026, 12, 28, 9)), '2026-12-28'), '9 AM');
  assert.equal(C.spanText(timed(ms(2026, 12, 28, 21), ms(2026, 12, 29, 0)), '2026-12-28'), '9 PM to midnight');
  assert.equal(C.spanText(whole('2026-12-28', '2026-12-28'), '2026-12-28'), 'All day');
  assert.equal(C.startText(e, '2026-12-28'), '3 PM');
  assert.equal(C.startText(night, '2026-12-28'), '10 PM');
  assert.equal(C.startText(night, '2026-12-29'), 'All day');
  assert.equal(C.startText(night, '2026-12-30'), 'Until 1 AM');
  assert.equal(C.dayText('2026-12-28', '2026-12-28'), 'Today');
  assert.equal(C.dayText('2026-12-29', '2026-12-28'), 'Tomorrow');
  assert.equal(C.dayText('2026-12-31', '2026-12-28'), 'Thu, Dec 31');
});

const todo = (x) => Object.assign({ id: 't', for: 'sam', text: 'x', due: '', days: '', done: '', by: '', doneBy: '' }, x);

test('a one-time to-do stays until done, then leaves the next day', () => {
  assert.deepEqual(C.todoState(todo(), '2026-12-28'), { show: true, done: false, late: false });
  assert.deepEqual(C.todoState(todo({ done: '2026-12-28' }), '2026-12-28'), { show: true, done: true, late: false });
  assert.equal(C.todoState(todo({ done: '2026-12-27' }), '2026-12-28').show, false);
  assert.equal(C.todoState(todo({ due: '2026-12-27' }), '2026-12-28').late, true);
  assert.equal(C.todoState(todo({ due: '2026-12-28' }), '2026-12-28').late, false);
});

test('a repeating to-do shows on its days and starts fresh each time', () => {
  const t = todo({ days: '13', done: '2026-12-28' }); // Mondays and Wednesdays, done Monday
  assert.deepEqual(C.todoState(t, '2026-12-28'), { show: true, done: true, late: false });
  assert.equal(C.todoState(t, '2026-12-29').show, false);
  assert.deepEqual(C.todoState(t, '2026-12-30'), { show: true, done: false, late: false });
  assert.equal(C.daysText('0123456'), 'Every day');
  assert.equal(C.daysText('12345'), 'Weekdays');
  assert.equal(C.daysText('06'), 'Weekends');
  assert.equal(C.daysText('2'), 'Tuesdays');
  assert.equal(C.daysText('135'), 'Mon, Wed, Fri');
});

test('to-dos are grouped by person then list, in an order that ticking never changes', () => {
  const set = { people: [{ id: 'sam', name: 'Sam', color: 'orange' }, { id: 'ann', name: 'Ann', color: 'pink' }], lists: [{ id: 'list-family', name: 'Family' }] };
  const list = [todo({ id: '1', text: 'done', done: '2026-12-28' }), todo({ id: '2', text: 'no date' }), todo({ id: '3', text: 'later', due: '2027-01-05' }), todo({ id: '4', text: 'late', due: '2026-12-20' }), todo({ id: '5', text: 'moved away', for: 'gone-person' })];
  const s = C.sections(set, list, '2026-12-28');
  assert.deepEqual(s.map((x) => [x.id, x.kind, x.left]), [['sam', 'person', 3], ['ann', 'person', 0], ['list-family', 'list', 1]]);
  assert.deepEqual(s[0].items.map((i) => i.todo.text), ['late', 'later', 'done', 'no date']);
  assert.equal(s[2].items[0].todo.text, 'moved away');
});

const APP = 'AKfycbx_TEST-1234567890abcdefghij';
const CODE = 'ab12cd34.Zk3-_xYz0123456789abcdefghijklmnopqrstuv';

test('setup links, bare codes and script addresses are all understood', () => {
  const link = C.makeSetup('https://example.test/family/', APP, CODE);
  assert.equal(link, 'https://example.test/family/#c=' + APP + '~' + CODE);
  assert.deepEqual(C.readSetup(link), { app: APP, code: CODE });
  assert.deepEqual(C.readSetup('  ' + link + '\n'), { app: APP, code: CODE });
  assert.deepEqual(C.readSetup('#c=' + APP + '~' + CODE), { app: APP, code: CODE });
  assert.deepEqual(C.readSetup(APP + '~' + CODE), { app: APP, code: CODE });
  assert.deepEqual(C.readSetup('https://script.google.com/macros/s/' + APP + '/exec'), { app: APP, code: null });
  assert.deepEqual(C.readSetup('https://script.google.com/a/macros/example.test/s/' + APP + '/exec?x=1'), { app: APP, code: null });
  assert.deepEqual(C.readSetup('https://script.google.com/macros/u/1/s/' + APP + '/exec'), { app: APP, code: null }); // two Google accounts signed in
  assert.deepEqual(C.readSetup(' ' + APP + ' '), { app: APP, code: null }); // Google's "Deployment ID", which has its own Copy button
  ['', 'hello', 'https://script.google.com/macros/s/' + APP + '/dev', 'https://evil.test/macros/s/' + APP + '/exec', '#c=', APP + '~', '~' + CODE, APP + '~nope', '#today', null, undefined]
    .forEach((t) => assert.equal(C.readSetup(t), null, String(t)));
});

test('night hours work across midnight', () => {
  const at = (h, m) => h * 60 + (m || 0);
  assert.equal(C.isNight(at(21, 29), '21:30', '06:00'), false);
  assert.equal(C.isNight(at(21, 30), '21:30', '06:00'), true);
  assert.equal(C.isNight(at(2), '21:30', '06:00'), true);
  assert.equal(C.isNight(at(6), '21:30', '06:00'), false);
  assert.equal(C.isNight(at(13), '13:00', '15:00'), true);
  assert.equal(C.isNight(at(16), '13:00', '15:00'), false);
  assert.equal(C.isNight(at(3), '08:00', '08:00'), false);
});

test('the download opens safely in a spreadsheet', () => {
  assert.equal(C.csv([['To-do', 'Who'], ['Milk, eggs', 'Sam "S"'], ['two\nlines', ''], ['=1+1', '-5'], ['@x', '+y']]),
    'To-do,Who\r\n"Milk, eggs","Sam ""S"""\r\n"two\nlines",\r\n\'=1+1,\'-5\r\n\'@x,\'+y\r\n');
});

const FORECAST = {
  current: { time: '2026-12-28T15:45', temperature_2m: 41.6, apparent_temperature: 33.2, weather_code: 2, is_day: 1, wind_speed_10m: 12.4, wind_gusts_10m: 24.1 },
  hourly: { time: ['2026-12-28T14:00', '2026-12-28T15:00', '2026-12-28T16:00', '2026-12-28T17:00'], temperature_2m: [43, 42, 40.4, 37], precipitation_probability: [0, 5, 20, null], weather_code: [1, 2, 61, 3], is_day: [1, 1, 1, 0] },
  daily: { time: ['2026-12-28', '2026-12-29'], weather_code: [2, 73], temperature_2m_max: [44.5, 30.2], temperature_2m_min: [25.4, 18], precipitation_probability_max: [20, 80] }
};

test('the forecast is read into now, the coming hours and days', () => {
  const f = C.readForecast(FORECAST);
  assert.deepEqual(f.now, { temp: 42, feels: 33, code: 2, isDay: true, wind: 12, gust: 24 });
  assert.deepEqual(f.hours, [{ hour: 15, temp: 42, rain: 5, code: 2, isDay: true }, { hour: 16, temp: 40, rain: 20, code: 61, isDay: true }, { hour: 17, temp: 37, rain: 0, code: 3, isDay: false }]);
  assert.deepEqual(f.days, { '2026-12-28': { hi: 45, lo: 25, rain: 20, code: 2 }, '2026-12-29': { hi: 30, lo: 18, rain: 80, code: 73 } });
});

test('a broken forecast gives blanks, not a crash', () => {
  [null, {}, { current: {} }, { hourly: { time: ['2026-12-28T14:00'] } }, { daily: { time: ['2026-12-28'], temperature_2m_max: [null] } }, { error: true }].forEach((j) => {
    const f = C.readForecast(j);
    assert.equal(f.now, null);
    assert.deepEqual(f.hours, []);
    assert.deepEqual(f.days, {});
  });
});

test('weather codes become words and pictures', () => {
  const s = (c, d) => { const x = C.skyOf(c, d); return [x.icon, x.words, x.tone]; };
  assert.deepEqual(s(0, true), ['sun', 'Sunny', 'sun']);
  assert.deepEqual(s(0, false), ['moon', 'Clear', 'night']);
  assert.deepEqual(s(2, true), ['partly', 'Partly cloudy', 'part']);
  assert.deepEqual(s(2, false), ['partly-night', 'Partly cloudy', 'night']);
  assert.deepEqual(s(3, true), ['cloud', 'Cloudy', 'cloud']);
  assert.deepEqual(s(45, true), ['fog', 'Foggy', 'cloud']);
  assert.deepEqual(s(63, true), ['rain', 'Rain', 'rain']);
  assert.deepEqual(s(66, true), ['sleet', 'Freezing rain', 'snow']);
  assert.deepEqual(s(75, true), ['snow', 'Heavy snow', 'snow']);
  assert.deepEqual(s(95, false), ['storm', 'Thunderstorms', 'storm']);
  assert.deepEqual(s(undefined, true), ['cloud', '', 'cloud']);
});

test('the page asks for enough days to fill the month and the week ahead', () => {
  assert.deepEqual(C.nearWindow('2026-12-28'), { from: '2026-11-29', to: '2027-01-12' });
  assert.deepEqual(C.nearWindow('2027-02-02'), { from: '2027-01-31', to: '2027-03-14' });
  assert.deepEqual(C.monthWindow('2027-05-19'), { from: '2027-04-25', to: '2027-06-06' });
});
