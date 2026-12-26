/**
 * Family dashboard: the private side.
 *
 * This runs inside your own Google account. It reads and changes the calendars
 * you choose, keeps your to-dos and settings, and answers only to devices that
 * have a working code. The public web page has none of this information in it.
 *
 * SET IT UP (on a computer, about five steps)
 *  1. Go to script.new and sign in to the Google account that has the family calendar.
 *  2. Delete everything in the editor, paste this whole file in, and press the Save icon.
 *  3. Press Deploy > New deployment. Click the gear, choose Web app.
 *     "Execute as" stays on Me. Set "Who has access" to Anyone. Press Deploy.
 *  4. Press Authorize access and pick your account. Google warns that it has not
 *     verified the app, because it is your own. Choose Advanced > Go to ... > Allow.
 *  5. Copy the Web app address and paste it into the code box on the dashboard.
 *
 * CHANGE IT LATER: paste the new version over the old one, press Save, then
 * Deploy > Manage deployments > pencil > Version: New version > Deploy.
 * That way the address stays the same and every device keeps working.
 *
 * LOST EVERY DEVICE? Choose allowOneMoreDevice in the menu above, press Run,
 * then paste the Web app address into the code box again.
 */

/* ---- Your family. Used once, the first time the script runs. ---- */
var FIRST_RUN = {};
/* ---- Nothing below needs changing. ---- */

// Entries with one of these words in the title start out as "Busy" on wall screens.
var PRIVATE_WORDS = ['appt', 'appts', 'appointment', 'appointments', 'doctor', 'dr', 'checkup', 'physical', 'pediatrician',
  'counseling', 'counselor', 'therapy', 'therapist', 'psychiatrist', 'psychologist', 'gyn', 'obgyn', 'pcp', 'dentist', 'dental',
  'orthodontist', 'shot', 'shots', 'vaccine', 'vaccines', 'flu', 'hpv', 'clinic', 'hospital', 'surgery', 'urgent care',
  'bloodwork', 'lab work', 'meds', 'medication', 'test results'];
var KIDS_WORDS = ['kids', 'kid', 'kiddos', 'children'];
var DAY_MS = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ */
/* Doors                                                              */
/* ------------------------------------------------------------------ */

function doGet() {
  return HtmlService.createHtmlOutput(
    '<div style="font:18px/1.5 sans-serif;max-width:32em;margin:12vh auto;padding:0 20px">' +
    '<h1 style="font-size:24px">This part is running</h1>' +
    '<p>To connect your first device, copy this page\'s web address and paste it into the code box on the dashboard.</p></div>'
  ).setTitle('Running');
}

function doPost(e) {
  var reply;
  try {
    reply = answer_(JSON.parse(e.postData.contents));
  } catch (err) {
    if (err && err.why) {
      reply = { ok: false, why: err.why, say: err.say };
    } else if (err instanceof SyntaxError) {
      reply = { ok: false, why: 'bad', say: 'That request could not be read.' };
    } else {
      console.error(err);
      reply = { ok: false, why: 'server', say: 'The Google script had a problem. Try again in a minute.' };
    }
  }
  return ContentService.createTextOutput(JSON.stringify(reply)).setMimeType(ContentService.MimeType.JSON);
}

/** Run this from the editor to connect a new device after losing the others. */
function allowOneMoreDevice() {
  store_().setProperty('open', 'yes');
  console.log('Ready. Paste the Web app address into the code box on the dashboard. It will work once.');
}

/** Run this from the editor to see whether everything is in order. */
function checkUp() {
  var props = store_().getProperties();
  var cfg = config_(props);
  var today = dayOf_(new Date(), cfg.tz);
  var raw = readRange_(cfg, props, today, addDays_(today, 7));
  console.log('Calendars in use: ' + cfg.calendars.length + '. Events in the next 7 days: ' + raw.length +
    '. To-dos: ' + withPrefix_(props, 't:').length + '. Devices: ' + withPrefix_(props, 'd:').length + '.');
}

// What each request does, and whether a wall screen may ask for it.
var ACTIONS = {
  'sync': { wall: true, run: sync_ },
  'todo.add': { wall: true, run: addTodo_ },
  'todo.check': { wall: true, run: checkTodo_ },
  'todo.edit': { run: editTodo_ },
  'todo.remove': { run: removeTodo_ },
  'todo.all': { run: function (req, me) { return { todos: todos_(me.props, me.cfg, true) }; } },
  'event.add': { wall: true, run: addEvent_ },
  'event.edit': { run: editEvent_ },
  'event.remove': { run: removeEvent_ },
  'event.mark': { run: markEvent_ },
  'settings.save': { run: saveSettings_ },
  'calendars': { run: listCalendars_ },
  'devices': { run: listDevices_ },
  'device.add': { run: addDevice_ },
  'device.remove': { run: removeDevice_ },
  'device.me': { wall: true, run: renameMe_ }
};

function answer_(req) {
  if (!req || typeof req !== 'object' || typeof req['do'] !== 'string') fail_('bad', 'That request could not be read.');
  var action = req['do'];
  if (action === 'claim') return ok_(claim_(req));

  var props = store_().getProperties();
  var me = whoIsAsking_(req.code, props);
  if (!me) fail_('code', 'That code does not work. It may have been removed.');
  if (!has_(ACTIONS, action)) fail_('bad', 'The Google script does not know how to do that. It may need the newer version.');
  if (me.role !== 'family' && !ACTIONS[action].wall) fail_('role', 'Wall screens cannot do that. Use a family phone or computer.');
  me.props = props;
  me.cfg = config_(props);
  return ok_(ACTIONS[action].run(req, me));
}

/* ------------------------------------------------------------------ */
/* Codes and devices                                                  */
/* ------------------------------------------------------------------ */

// The first device counts as connected once it has also asked for its information (see saveMe_).
// Until then it may ask again, in case Google's answer got lost on the way.
function claim_(req) {
  return locked_(function () {
    var props = store_().getProperties();
    var taken = withPrefix_(props, 'd:').some(function (d) { return d.role === 'family' && d.seen; });
    if (taken && props.open !== 'yes') fail_('claimed', 'This dashboard already has its first device. Ask for a setup link from Settings > Devices on that one.');
    try {
      config_(props);
    } catch (err) {
      if (!err || err.why !== 'google') throw err;
      fail_('google', 'Google has not let the script see your calendar yet. In the script editor, choose checkUp in the menu at the top, press Run, and allow everything it asks for. Then press Connect again.');
    }
    Object.keys(props).forEach(function (k) {
      if (k.indexOf('d:') !== 0) return;
      var d = JSON.parse(props[k]);
      if (d.first && !d.seen) store_().deleteProperty(k);
    });
    return { code: newDevice_(clip_(req.name, 40) || 'First device', 'family', '', true).code };
  });
}

function newDevice_(name, role, me, first) {
  var id = Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  var secret = hash_(Utilities.getUuid() + Utilities.getUuid());
  var d = { name: name, role: role, me: me, hash: hash_(secret), added: Date.now(), seen: '' };
  if (first) d.first = true;
  save_('d:' + id, d);
  return { id: id, code: id + '.' + secret };
}

function whoIsAsking_(code, props) {
  if (typeof code !== 'string') return null;
  var dot = code.indexOf('.');
  var id = code.slice(0, dot);
  var secret = code.slice(dot + 1);
  if (dot < 1 || !secret || !/^[a-z0-9]{8}$/.test(id) || !has_(props, 'd:' + id)) return null;
  var d = JSON.parse(props['d:' + id]);
  if (hash_(secret) !== d.hash) return null;
  return { id: id, name: d.name, role: d.role, me: d.me || '', record: d };
}

function listDevices_(req, me) {
  var list = Object.keys(me.props).filter(function (k) { return k.indexOf('d:') === 0; }).map(function (k) {
    var d = JSON.parse(me.props[k]);
    return { id: k.slice(2), name: d.name, role: d.role, who: d.me || '', added: d.added, seen: d.seen, me: k.slice(2) === me.id };
  });
  list.sort(function (a, b) { return a.added - b.added || (a.name < b.name ? -1 : 1); });
  list.forEach(function (d) { d.added = dayOf_(new Date(d.added), me.cfg.tz); });
  return { devices: list };
}

function addDevice_(req, me) {
  var name = clip_(req.name, 40);
  if (!name) fail_('bad', 'Give the device a name first.');
  if (req.role !== 'family' && req.role !== 'wall') fail_('bad', 'Choose what kind of device it is.');
  return locked_(function () {
    if (withPrefix_(me.props, 'd:').length >= 40) fail_('bad', 'That is a lot of devices. Remove an old one first.');
    return newDevice_(name, req.role, personId_(me.cfg, req.me));
  });
}

function removeDevice_(req, me) {
  if (typeof req.id !== 'string' || !has_(me.props, 'd:' + req.id)) fail_('gone', 'That device was already removed.');
  if (req.id === me.id) fail_('bad', 'You are using this device right now. Remove it from another one.');
  locked_(function () { store_().deleteProperty('d:' + req.id); });
  return {};
}

// A device that was removed a moment ago must not write itself back in.
function saveMe_(me) {
  locked_(function () {
    if (!store_().getProperty('d:' + me.id)) return;
    if (me.record.first && me.record.seen) { // The first device is connected, so that door closes.
      delete me.record.first;
      store_().deleteProperty('open');
    }
    save_('d:' + me.id, me.record);
  });
}

function renameMe_(req, me) {
  var d = me.record;
  d.name = clip_(req.name, 40) || d.name;
  d.me = personId_(me.cfg, req.me);
  saveMe_(me);
  return { device: { id: me.id, name: d.name, who: d.me } };
}

function signature_(me) {
  var person = me.cfg.people.filter(function (p) { return p.id === me.me; })[0];
  return person ? person.name : me.name;
}

/* ------------------------------------------------------------------ */
/* Everything a screen shows                                          */
/* ------------------------------------------------------------------ */

function sync_(req, me) {
  if (!isDay_(req.from) || !isDay_(req.to) || req.to <= req.from || daysBetween_(req.from, req.to) > 70) fail_('bad', 'Those dates do not work.');
  var today = dayOf_(new Date(), me.cfg.tz);
  if (me.record.seen !== today) {
    me.record.seen = today;
    saveMe_(me);
  }
  var events = null;
  try {
    events = showEvents_(readRange_(me.cfg, me.props, req.from, req.to), me);
  } catch (err) {
    console.error(err); // To-dos still go out. The page keeps the events it had.
  }
  return {
    role: me.role,
    device: { id: me.id, name: me.name, who: me.me },
    today: today,
    set: settingsFor_(me.cfg, me.role),
    todos: todos_(me.props, me.cfg, false),
    events: events
  };
}

/* ------------------------------------------------------------------ */
/* To-dos                                                             */
/* ------------------------------------------------------------------ */

function todos_(props, cfg, everything) {
  var today = dayOf_(new Date(), cfg.tz);
  return Object.keys(props).filter(function (k) { return k.indexOf('t:') === 0; }).map(function (k) {
    var t = JSON.parse(props[k]);
    t.id = k.slice(2);
    return t;
  }).filter(function (t) {
    return everything || t.days || !t.done || t.done >= today;
  }).sort(function (a, b) { return a.n - b.n; }).map(showTodo_);
}

function showTodo_(t) {
  return { id: t.id, 'for': t['for'], text: t.text, due: t.due, days: t.days, done: t.done, by: t.by, doneBy: t.doneBy, added: t.added };
}

function addTodo_(req, me) {
  var what = todoFields_(req);
  var places = Array.isArray(req['for']) ? req['for'].filter(function (id, i, all) { return isSection_(me.cfg, id) && all.indexOf(id) === i; }) : [];
  if (!places.length) fail_('bad', 'Choose who or which list it is for.');
  return locked_(function () {
    var n = Number(store_().getProperty('n')) || 0;
    var made = places.map(function (id) {
      var t = {
        n: ++n, 'for': id, text: what.text, due: what.due, days: what.days, done: '', doneBy: '',
        by: signature_(me), added: dayOf_(new Date(), me.cfg.tz)
      };
      t.id = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
      saveTodo_(t);
      return showTodo_(t);
    });
    store_().setProperty('n', String(n));
    tidyOldTodos_(me);
    return { todos: made };
  });
}

function checkTodo_(req, me) {
  return changeTodo_(req, me, function (t) {
    t.done = req.on ? dayOf_(new Date(), me.cfg.tz) : '';
    t.doneBy = req.on ? signature_(me) : '';
  });
}

function editTodo_(req, me) {
  var what = todoFields_(req);
  if (!isSection_(me.cfg, req['for'])) fail_('bad', 'Choose who or which list it is for.');
  return changeTodo_(req, me, function (t) {
    t.text = what.text;
    t.due = what.due;
    t.days = what.days;
    t['for'] = req['for'];
  });
}

function removeTodo_(req) {
  return locked_(function () {
    readTodo_(req.id);
    store_().deleteProperty('t:' + req.id);
    return {};
  });
}

function changeTodo_(req, me, change) {
  return locked_(function () {
    var t = readTodo_(req.id);
    change(t);
    saveTodo_(t);
    return { todo: showTodo_(t) };
  });
}

function readTodo_(id) {
  var text = typeof id === 'string' && /^[a-z0-9]{12}$/.test(id) ? store_().getProperty('t:' + id) : null;
  if (!text) fail_('gone', 'That to-do is no longer there. Someone may have removed it.');
  var t = JSON.parse(text);
  t.id = id;
  return t;
}

function saveTodo_(t) {
  var copy = {};
  Object.keys(t).forEach(function (k) { if (k !== 'id') copy[k] = t[k]; });
  save_('t:' + t.id, copy);
}

function todoFields_(req) {
  var text = clip_(req.text, 200);
  if (!text) fail_('bad', 'Write what needs doing first.');
  var due = req.due || '';
  if (due && !isDay_(due)) fail_('bad', 'That due date does not work.');
  var days = req.days || '';
  if (typeof days !== 'string' || !/^[0-6]*$/.test(days)) fail_('bad', 'Those repeat days do not work.');
  days = '0123456'.split('').filter(function (d) { return days.indexOf(d) >= 0; }).join('');
  return { text: text, due: days ? '' : due, days: days };
}

// Google gives this script a fixed amount of room. When it gets full, the oldest
// finished to-dos (done more than 60 days ago) make way.
function tidyOldTodos_(me) {
  var all = withPrefix_(me.props, 't:');
  if (all.length < 1200) return;
  var limit = addDays_(dayOf_(new Date(), me.cfg.tz), -60);
  Object.keys(me.props).forEach(function (k) {
    if (k.indexOf('t:') !== 0) return;
    var t = JSON.parse(me.props[k]);
    if (!t.days && t.done && t.done < limit) store_().deleteProperty(k);
  });
}

function isSection_(cfg, id) {
  return cfg.people.concat(cfg.lists).some(function (s) { return s.id === id; });
}

/* ------------------------------------------------------------------ */
/* Calendar                                                           */
/* ------------------------------------------------------------------ */

function readRange_(cfg, props, from, to) {
  var cache = CacheService.getScriptCache();
  var key = ['ev', props.gen || '0', from, to].join(':');
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  // One extra day on each side covers devices in another time zone.
  var start = Utilities.parseDate(addDays_(from, -1), cfg.tz, 'yyyy-MM-dd');
  var end = Utilities.parseDate(addDays_(to, 1), cfg.tz, 'yyyy-MM-dd');
  var list = [];
  cfg.calendars.forEach(function (id) {
    var cal = CalendarApp.getCalendarById(id);
    if (cal) cal.getEvents(start, end).forEach(function (ev) { list.push(readEvent_(ev, id)); });
  });
  list.sort(function (a, b) { return a.at - b.at; });
  try {
    cache.put(key, JSON.stringify(list), 120);
  } catch (err) {
    console.warn('Too much to keep for later: ' + list.length + ' events');
  }
  return list;
}

function readEvent_(ev, calId) {
  var out = {
    id: ev.getId(), cal: calId, title: ev.getTitle() || 'Busy', allDay: ev.isAllDayEvent(),
    at: ev.getStartTime().getTime(), end: ev.getEndTime().getTime(), day: '', last: '',
    where: ev.getLocation() || '', note: plain_(ev.getDescription()), rep: ev.isRecurringEvent(),
    secret: /PRIVATE|CONFIDENTIAL/.test(String(ev.getVisibility()))
  };
  if (out.allDay) {
    // Google returns all-day dates in the script's own time zone, and the end is the day after.
    var tz = Session.getScriptTimeZone();
    out.day = dayOf_(ev.getAllDayStartDate(), tz);
    out.last = addDays_(dayOf_(ev.getAllDayEndDate(), tz), -1);
    if (out.last < out.day) out.last = out.day;
  }
  return out;
}

function showEvents_(list, me) {
  return list.map(function (raw) {
    var mark = has_(me.props, 'm:' + raw.id) ? JSON.parse(me.props['m:' + raw.id]) : {};
    var who = mark.who ? mark.who.filter(function (id) { return personId_(me.cfg, id); }) : whoIsIn_(raw.title, me.cfg.people);
    var hide = typeof mark.hide === 'boolean' ? mark.hide : raw.secret || hasWord_(raw.title, me.cfg.words);
    var ev = {
      id: raw.id, cal: raw.cal, title: raw.title, allDay: raw.allDay, at: raw.at, end: raw.end, day: raw.day, last: raw.last,
      who: who, where: raw.where, note: raw.note, rep: raw.rep, hide: hide
    };
    if (me.role !== 'family') {
      ev.cal = '';
      ev.note = '';
      if (hide) {
        ev.id = '';
        ev.title = 'Busy';
        ev.where = '';
      }
    }
    return ev;
  });
}

function addEvent_(req, me) {
  var what = eventFields_(req);
  var who = Array.isArray(req.who) ? me.cfg.people.filter(function (p) { return req.who.indexOf(p.id) >= 0; }).map(function (p) { return p.id; }) : [];
  var title = withNames_(what.title, who, me.cfg.people);
  return changeCalendar_(me, function () {
    var cal = CalendarApp.getCalendarById(me.cfg.addTo);
    if (!cal) fail_('google', 'The calendar for new events is missing. Choose another one in Settings.');
    var opts = { location: what.where };
    var ev = what.allDay
      ? cal.createAllDayEvent(title, plainDate_(what.day), plainDate_(addDays_(what.last, 1)), opts)
      : cal.createEvent(title, new Date(what.start), new Date(what.end), opts);
    // If the title alone would point at someone else, remember who was chosen.
    if (whoIsIn_(title, me.cfg.people).join() !== who.join()) setMark_(me, ev.getId(), { who: who });
    return readEvent_(ev, me.cfg.addTo);
  });
}

function editEvent_(req, me) {
  var what = eventFields_(req);
  return changeCalendar_(me, function () {
    var ev = findEvent_(req, me), cal = CalendarApp.getCalendarById(req.cal);
    if (ev.getTitle() !== what.title) ev.setTitle(what.title);
    if ((ev.getLocation() || '') !== what.where) ev.setLocation(what.where);
    if (what.allDay) setDays_(cal, ev, what.day, what.last);
    else ev.setTime(new Date(what.start), new Date(what.end));
    return readEvent_(cal.getEventById(req.id) || ev, req.cal);
  });
}

// Google's guide does not say whether the second date below still belongs to the event.
// So this looks at what was really saved, and takes the extra day off if there is one.
function setDays_(cal, ev, day, last) {
  if (day === last) return ev.setAllDayDate(plainDate_(day));
  ev.setAllDayDates(plainDate_(day), plainDate_(addDays_(last, 1)));
  var end = (cal.getEventById(ev.getId()) || ev).getAllDayEndDate();
  if (dayOf_(end, Session.getScriptTimeZone()) === addDays_(last, 2)) ev.setAllDayDates(plainDate_(day), plainDate_(last));
}

function removeEvent_(req, me) {
  changeCalendar_(me, function () {
    findEvent_(req, me).deleteEvent();
    return null;
  });
  return {};
}

function markEvent_(req, me) {
  if (typeof req.id !== 'string' || !req.id || req.id.length > 400) fail_('bad', 'Choose an event first.');
  var change = {};
  if (req.who !== undefined) change.who = req.who === null ? null : (Array.isArray(req.who) ? req.who.filter(function (id) { return personId_(me.cfg, id); }) : null);
  if (req.hide !== undefined) change.hide = req.hide === null ? null : !!req.hide;
  locked_(function () { setMark_(me, req.id, change); });
  return {};
}

// Only call this inside locked_, so nobody else's choice for the same event gets lost.
function setMark_(me, id, change) {
  var key = 'm:' + id;
  var mark = JSON.parse(store_().getProperty(key) || '{}');
  Object.keys(change).forEach(function (k) {
    if (change[k] === null) delete mark[k];
    else mark[k] = change[k];
  });
  if (Object.keys(mark).length) {
    save_(key, mark);
    me.props[key] = JSON.stringify(mark);
  } else {
    store_().deleteProperty(key);
    delete me.props[key];
  }
}

// Every change to the calendar goes through here: one at a time, with Google's
// errors turned into plain words, and the short-term copy of events thrown out.
function changeCalendar_(me, change) {
  return locked_(function () {
    var raw;
    try {
      raw = change();
    } catch (err) {
      if (err && err.why) throw err;
      console.error(err);
      fail_('google', 'Google Calendar did not accept that. Try again in a minute, or do it in Google Calendar.');
    }
    forgetEvents_();
    return raw ? { event: showEvents_([raw], me)[0] } : {};
  });
}

// All screens share a short-term copy of the calendar. A new mark makes them read it afresh.
function forgetEvents_() { store_().setProperty('gen', Utilities.getUuid().slice(0, 8)); }

function findEvent_(req, me) {
  var at = Number(req.at);
  var cal = me.cfg.calendars.indexOf(req.cal) >= 0 ? CalendarApp.getCalendarById(req.cal) : null;
  var near = cal && isFinite(at) ? cal.getEvents(new Date(at - 2 * DAY_MS), new Date(at + 2 * DAY_MS)) : [];
  var ev = near.filter(function (x) { return x.getId() === req.id; })[0];
  if (!ev) fail_('gone', 'That event is no longer there. It may have been moved or deleted.');
  if (ev.isRecurringEvent()) fail_('bad', 'This one repeats, so change it in Google Calendar.');
  return ev;
}

function eventFields_(req) {
  var out = { title: clip_(req.title, 200), where: clip_(req.where, 200), allDay: !!req.allDay };
  if (!out.title) fail_('bad', 'Give the event a name first.');
  if (out.allDay) {
    out.day = req.day;
    out.last = req.last || req.day;
    if (!isDay_(out.day) || !isDay_(out.last)) fail_('bad', 'Choose a day for it.');
    if (out.last < out.day) fail_('bad', 'It ends before it starts. Check the days.');
    if (daysBetween_(out.day, out.last) > 60) fail_('bad', 'That is longer than two months. Add it in Google Calendar.');
  } else {
    out.start = req.start;
    out.end = req.end;
    if (typeof out.start !== 'number' || typeof out.end !== 'number' || !isFinite(out.start) || !isFinite(out.end)) fail_('bad', 'Choose a day and time for it.');
    if (out.end <= out.start) fail_('bad', 'It ends before it starts. Check the times.');
    if (out.end - out.start > 60 * DAY_MS) fail_('bad', 'That is longer than two months. Add it in Google Calendar.');
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Who an event is for                                                */
/* ------------------------------------------------------------------ */

// "Sam’s party" and "SAM/ann dentist" become " sam party " and " sam ann dentist ".
function words_(text) {
  return ' ' + String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/'s(?![\p{L}\p{N}])/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
}

function hasWord_(text, list) {
  var t = words_(text);
  return list.some(function (w) {
    var x = words_(w);
    return x.trim() !== '' && t.indexOf(x) >= 0;
  });
}

function whoIsIn_(title, people) {
  var kids = hasWord_(title, KIDS_WORDS);
  return people.filter(function (p) {
    return (kids && p.kid) || hasWord_(title, [p.name].concat(p.also));
  }).map(function (p) { return p.id; });
}

function withNames_(title, who, people) {
  var there = whoIsIn_(title, people);
  var missing = people.filter(function (p) { return who.indexOf(p.id) >= 0 && there.indexOf(p.id) < 0; });
  var kids = people.filter(function (p) { return p.kid; });
  var allKids = kids.length > 1 && kids.every(function (k) { return missing.indexOf(k) >= 0; });
  var names = missing.filter(function (p) { return !(allKids && p.kid); }).map(function (p) { return p.name; });
  if (allKids) names.push('Kids');
  if (!names.length) return title;
  var last = names.pop();
  return clip_((names.length ? names.join(', ') + ' and ' : '') + last + ' ' + title, 200);
}

/* ------------------------------------------------------------------ */
/* Settings                                                           */
/* ------------------------------------------------------------------ */

function config_(props) {
  if (props.cfg) return JSON.parse(props.cfg);
  var cal = google_(function () { return pickCalendar_(FIRST_RUN.calendar); });
  var cfg = {
    title: clip_(FIRST_RUN.title, 40) || 'Our family',
    tz: cal.getTimeZone(),
    people: cleanPeople_(FIRST_RUN.people || []),
    lists: cleanLists_(FIRST_RUN.lists || ['Family', 'Groceries']),
    place: cleanPlace_(FIRST_RUN.place),
    night: { from: '21:30', to: '06:00' },
    words: PRIVATE_WORDS,
    calendars: [cal.getId()],
    addTo: cal.getId()
  };
  save_('cfg', cfg);
  props.cfg = JSON.stringify(cfg);
  return cfg;
}

// The named calendar, or the busiest of your own with "family" in its name, or your main one.
function pickCalendar_(name) {
  var all = CalendarApp.getAllCalendars();
  var named = all.filter(function (c) { return name && c.getName() === name; })[0];
  if (named) return named;
  var now = new Date();
  var later = new Date(now.getTime() + 60 * DAY_MS);
  var best = all.filter(function (c) { return c.isOwnedByMe() && /family/i.test(c.getName()); })
    .map(function (c) { return { cal: c, count: c.getEvents(now, later).length }; })
    .sort(function (a, b) { return b.count - a.count; })[0];
  return best ? best.cal : CalendarApp.getDefaultCalendar();
}

function settingsFor_(cfg, role) {
  if (role === 'family') return cfg;
  return {
    title: cfg.title, tz: cfg.tz, lists: cfg.lists, place: cfg.place, night: cfg.night,
    people: cfg.people.map(function (p) { return { id: p.id, name: p.name, color: p.color }; })
  };
}

function saveSettings_(req) {
  var set = req.set;
  if (!set || typeof set !== 'object') fail_('bad', 'There was nothing to save.');
  return locked_(function () {
    // Read again now that it is this one's turn, so two people changing different things both count.
    var cfg = JSON.parse(store_().getProperty('cfg'));
    if (set.title !== undefined) cfg.title = clip_(set.title, 40) || cfg.title;
    if (set.people !== undefined) {
      cfg.people = cleanPeople_(set.people);
      if (!cfg.people.length) fail_('bad', 'Keep at least one person.');
    }
    if (set.lists !== undefined) {
      cfg.lists = cleanLists_(set.lists);
      if (!cfg.lists.length) fail_('bad', 'Keep at least one list.');
    }
    if (set.place !== undefined) cfg.place = cleanPlace_(set.place);
    if (set.night !== undefined) {
      if (!set.night || !isClock_(set.night.from) || !isClock_(set.night.to)) fail_('bad', 'Those night hours do not work.');
      cfg.night = { from: set.night.from, to: set.night.to };
    }
    if (set.words !== undefined) {
      cfg.words = (Array.isArray(set.words) ? set.words : []).map(function (w) { return clip_(w, 30).toLowerCase(); })
        .filter(function (w, i, all) { return w && all.indexOf(w) === i; }).slice(0, 80);
    }
    if (set.calendars !== undefined || set.addTo !== undefined) {
      var known = google_(function () { return CalendarApp.getAllCalendars().map(function (c) { return c.getId(); }); });
      if (Array.isArray(set.calendars)) cfg.calendars = known.filter(function (id) { return set.calendars.indexOf(id) >= 0; });
      if (!cfg.calendars.length) fail_('bad', 'Keep at least one calendar.');
      if (known.indexOf(set.addTo) >= 0) cfg.addTo = set.addTo;
      if (cfg.calendars.indexOf(cfg.addTo) < 0) cfg.addTo = cfg.calendars[0];
    }
    save_('cfg', cfg);
    forgetEvents_();
    return { set: cfg };
  });
}

function listCalendars_(req, me) {
  return google_(function () {
    return {
      calendars: CalendarApp.getAllCalendars().map(function (c) {
        return { id: c.getId(), name: c.getName(), on: me.cfg.calendars.indexOf(c.getId()) >= 0, main: me.cfg.addTo === c.getId() };
      })
    };
  });
}

function cleanPeople_(list) {
  var used = {};
  return (Array.isArray(list) ? list : []).map(function (p) {
    var name = clip_(p && p.name, 24);
    if (!name) return null;
    return {
      id: newId_(p.id, name, '', used), name: name,
      color: /^[a-z]{2,12}$/.test(p.color) ? p.color : 'blue',
      also: (Array.isArray(p.also) ? p.also : []).map(function (a) { return clip_(a, 24); }).filter(String).slice(0, 6),
      kid: !!p.kid
    };
  }).filter(Boolean).slice(0, 12);
}

function cleanLists_(list) {
  var used = {};
  return (Array.isArray(list) ? list : []).map(function (l) {
    var name = clip_(typeof l === 'string' ? l : l && l.name, 24);
    return name ? { id: newId_(l.id, name, 'list-', used), name: name } : null;
  }).filter(Boolean).slice(0, 12);
}

function cleanPlace_(p) {
  if (!p || typeof p.lat !== 'number' || typeof p.lon !== 'number' || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return null;
  return { name: clip_(p.name, 60), lat: p.lat, lon: p.lon };
}

// Keeps an id that is already in use so to-dos stay with their person, or makes a new one.
function newId_(id, name, prefix, used) {
  var base = typeof id === 'string' && /^[\p{L}\p{N}-]{1,40}$/u.test(id) && (id.indexOf('list-') === 0) === (prefix === 'list-')
    ? id : prefix + (words_(name).trim().replace(/ /g, '-').slice(0, 24) || 'one');
  var out = base;
  for (var i = 2; has_(used, out); i++) out = base + '-' + i;
  used[out] = true;
  return out;
}

function personId_(cfg, id) {
  return cfg.people.some(function (p) { return p.id === id; }) ? id : '';
}

/* ------------------------------------------------------------------ */
/* Small tools                                                        */
/* ------------------------------------------------------------------ */

function store_() { return PropertiesService.getScriptProperties(); }
function save_(key, value) { store_().setProperty(key, JSON.stringify(value)); }
function has_(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
function withPrefix_(props, prefix) {
  return Object.keys(props).filter(function (k) { return k.indexOf(prefix) === 0; }).map(function (k) { return JSON.parse(props[k]); });
}

function ok_(reply) {
  reply.ok = true;
  return reply;
}
function fail_(why, say) { throw { why: why, say: say }; }

function google_(ask) {
  try {
    return ask();
  } catch (err) {
    console.error(err);
    fail_('google', 'Google Calendar is not answering. Try again in a minute.');
  }
}

function locked_(work) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
  } catch (err) {
    fail_('server', 'Someone else is saving something right now. Try again.');
  }
  try {
    return work();
  } finally {
    lock.releaseLock();
  }
}

function hash_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)).replace(/=+$/, '');
}

function clip_(text, max) { return typeof text === 'string' ? Array.from(text.trim()).slice(0, max).join('') : ''; }

// Google keeps event notes as web text. This turns them back into what was typed.
var CODED = { nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' };
function plain_(html) {
  return clip_(String(html || '').replace(/<br\s*\/?>|<\/p>|<\/li>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d{1,6})|(nbsp|quot|apos|lt|gt|amp));/g, function (all, number, name) { return name ? CODED[name] : String.fromCodePoint(+number); }), 600);
}

function dayOf_(date, tz) { return Utilities.formatDate(date, tz, 'yyyy-MM-dd'); }
function dayMs_(key) { var p = key.split('-'); return Date.UTC(+p[0], p[1] - 1, +p[2]); }
function addDays_(key, n) { return new Date(dayMs_(key) + n * DAY_MS).toISOString().slice(0, 10); }
function daysBetween_(a, b) { return Math.round((dayMs_(b) - dayMs_(a)) / DAY_MS); }
function isDay_(key) { return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && !isNaN(dayMs_(key)) && addDays_(key, 0) === key; }
function isClock_(t) { return typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t); }
// Noon of that day in the script's own time zone, which is how Google reads all-day dates.
function plainDate_(key) { var p = key.split('-'); return new Date(+p[0], p[1] - 1, +p[2], 12); }
