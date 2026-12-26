// A made-up family for trying the dashboard without a code: add #demo to the address,
// or #demo-wall for the wall screen version. It never contacts the Google script and
// never saves anything on the device.
(function () {
  'use strict';
  var Fam = window.Fam, C = window.FamCore;

  Fam.demo = function (role) {
    var today = C.dayKey(new Date()), n = 0;
    var day = function (k) { return C.addDays(today, k); };
    var when = function (k, h, m) { var p = day(k).split('-'); return new Date(+p[0], p[1] - 1, +p[2], h, m || 0).getTime(); };
    var set = {
      title: 'Sample family', tz: Intl.DateTimeFormat().resolvedOptions().timeZone, place: { name: 'Chicago, Illinois', lat: 41.88, lon: -87.63 },
      people: [
        { id: 'avery', name: 'Avery', color: 'blue', also: [], kid: false }, { id: 'blake', name: 'Blake', color: 'purple', also: [], kid: false },
        { id: 'casey', name: 'Casey', color: 'red', also: [], kid: true }, { id: 'drew', name: 'Drew', color: 'green', also: [], kid: true },
        { id: 'emery', name: 'Emery', color: 'yellow', also: [], kid: true }, { id: 'finley', name: 'Finley', color: 'teal', also: ['Fin'], kid: true }
      ],
      lists: [{ id: 'list-family', name: 'Family' }, { id: 'list-groceries', name: 'Groceries' }],
      night: { from: '21:30', to: '06:00' }, words: ['dentist', 'doctor'], calendars: ['demo'], addTo: 'demo'
    };
    var kids = ['casey', 'drew', 'emery', 'finley'];
    var timed = function (title, who, k, h1, m1, h2, m2, more) { return Object.assign({ id: 'd' + (++n), cal: 'demo', title: title, allDay: false, at: when(k, h1, m1), end: when(k, h2, m2), day: '', last: '', who: who, where: '', note: '', rep: false, hide: false }, more); };
    var whole = function (title, k1, k2, more) { return Object.assign({ id: 'd' + (++n), cal: 'demo', title: title, allDay: true, at: when(k1, 0), end: when(k2 + 1, 0), day: day(k1), last: day(k2), who: [], where: '', note: '', rep: false, hide: false }, more); };
    var events = [
      timed('Casey and Emery swim', ['casey', 'emery'], 0, 7, 30, 8, 30, { where: 'Rec center' }), timed('Blake team call', ['blake'], 0, 10, 0, 11, 0), timed('Drew piano', ['drew'], 0, 16, 0, 16, 45, { rep: true }),
      timed('Taco night', [], 0, 18, 0, 19, 0), timed('Kids dentist', kids, 1, 9, 30, 11, 0, { hide: true, where: 'Bright Smiles' }), timed('Finley soccer', ['finley'], 1, 17, 0, 18, 0, { where: 'North field', note: 'Bring orange slices' }),
      timed('Avery night shift', ['avery'], 2, 22, 0, 23, 59), timed('Emery book fair', ['emery'], 2, 8, 15, 9, 0), whole('Grandparents visit', 3, 5), timed('Drew robotics', ['drew'], 4, 9, 0, 11, 30),
      timed('Avery and Blake dinner out', ['avery', 'blake'], 4, 18, 30, 21, 0), timed('Family hike', [], 5, 10, 0, 13, 0, { where: 'River trail' }), timed('Casey recital', ['casey'], 6, 18, 0, 19, 30, { where: 'School gym' }),
      timed('Finley party', ['finley'], 9, 14, 0, 16, 0), timed('Oil change', ['avery'], 12, 8, 0, 9, 0), whole('No school', 14, 14)
    ];
    var todo = function (text, place, more) { return Object.assign({ id: 't' + (++n), 'for': place, text: text, due: '', days: '', done: '', by: 'Avery', doneBy: '', added: today }, more); };
    var todos = [
      todo('Feed the dog', 'casey', { days: '0123456' }), todo('Practice violin', 'casey', { days: '0123456' }), todo('Empty the dishwasher', 'drew', { days: '0123456', done: today, doneBy: 'Drew' }), todo('Library books', 'drew', { due: day(-1) }),
      todo('Pack swim bag', 'emery', { due: day(1) }), todo('Make bed', 'finley', { days: '0123456', done: today, doneBy: 'Finley' }), todo('Call the plumber', 'blake', { due: today }),
      todo('Return the package', 'list-family', { due: day(2) }), todo('Milk', 'list-groceries'), todo('Apples', 'list-groceries'), todo('Dog food', 'list-groceries')
    ];
    var me = { id: 'demo', name: role === 'wall' ? 'Demo wall' : 'Demo', who: '' };
    var devices = [{ id: 'demo', name: me.name, role: role, who: '', added: today, seen: today, me: true }, { id: 'kitchen', name: 'Kitchen iPad', role: 'wall', who: '', added: today, seen: today, me: false }];

    function find(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
    function seen(ev) { return role === 'wall' && ev.hide ? Object.assign({}, ev, { id: '', title: 'Busy', where: '', note: '' }) : Object.assign({}, ev); }
    function eventFrom(a, old) {
      return Object.assign({}, old, { title: a.title, where: a.where, allDay: a.allDay, at: a.allDay ? new Date(a.day + 'T00:00').getTime() : a.start, end: a.allDay ? new Date(a.last + 'T23:59').getTime() : a.end, day: a.day || '', last: a.last || '' });
    }
    var answers = {
      sync: function (a) { return { role: role, device: me, today: today, set: set, todos: todos, events: events.filter(function (ev) { return C.eventDays(ev).some(function (d) { return d >= a.from && d < a.to; }); }).map(seen) }; },
      'todo.add': function (a) { var made = a['for'].map(function (p) { return todo(a.text, p, { due: a.due, days: a.days, by: me.name }); }); todos = todos.concat(made); return { todos: made }; },
      'todo.check': function (a) { return { todo: Object.assign(find(todos, a.id), { done: a.on ? today : '', doneBy: a.on ? me.name : '' }) }; },
      'todo.edit': function (a) { return { todo: Object.assign(find(todos, a.id), { text: a.text, 'for': a['for'], due: a.due, days: a.days }) }; },
      'todo.remove': function (a) { todos = todos.filter(function (t) { return t.id !== a.id; }); return {}; },
      'todo.all': function () { return { todos: todos }; },
      'event.add': function (a) { var ev = eventFrom(a, { id: 'd' + (++n), cal: 'demo', who: a.who, note: '', rep: false, hide: false }); events.push(ev); return { event: seen(ev) }; },
      'event.edit': function (a) { var ev = eventFrom(a, find(events, a.id)); events = events.map(function (x) { return x.id === a.id ? ev : x; }); return { event: seen(ev) }; },
      'event.remove': function (a) { events = events.filter(function (x) { return x.id !== a.id; }); return {}; },
      'event.mark': function (a) { var ev = find(events, a.id); if (a.who) ev.who = a.who; if (typeof a.hide === 'boolean') ev.hide = a.hide; return {}; },
      'settings.save': function (a) {
        set = Object.assign({}, set, a.set);
        set.people = set.people.map(function (p) { return Object.assign({ id: 'p' + (++n) }, p, p.id ? null : { id: 'p' + n }); });
        set.lists = set.lists.map(function (l) { return { id: l.id || 'list-' + (++n), name: l.name }; });
        return { set: set };
      },
      calendars: function () { return { calendars: [{ id: 'demo', name: 'Family calendar', on: true, main: true }] }; },
      devices: function () { return { devices: devices }; },
      'device.add': function (a) { devices.push({ id: 'x' + (++n), name: a.name, role: a.role, who: a.me, added: today, seen: '', me: false }); return { id: 'x' + n, code: 'demo' }; },
      'device.remove': function (a) { devices = devices.filter(function (d) { return d.id !== a.id; }); return {}; },
      'device.me': function (a) { me = Object.assign({}, me, { name: a.name || me.name, who: a.me }); devices[0].name = me.name; return { device: me }; }
    };

    var prefs = {};
    Object.assign(Fam.link, {
      state: function () { return { app: 'demo', code: 'demo' }; },
      call: function (action, args) {
        // Copies in and out, like the real thing, so the page can't change this data by accident.
        return new Promise(function (done) { setTimeout(function () { done(JSON.parse(JSON.stringify(Object.assign({ ok: true }, answers[action](JSON.parse(JSON.stringify(args || {}))))))); }, 120); });
      },
      setupLink: function () { return location.href.split('#')[0] + '#demo-wall'; },
      saved: function () { return null; },
      keep: function () {},
      forget: function () {},
      prefs: function (change) { return Object.assign(prefs, change); }
    });
  };
})();
