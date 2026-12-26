// Everything that opens in a panel: adding, details, changes, settings, devices.
(function () {
  'use strict';
  var Fam = window.Fam, C = window.FamCore, el = Fam.el;
  var LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var count = 0;

  /* ------------------------------------------------------------ */
  /* Pieces every form is made of                                  */
  /* ------------------------------------------------------------ */
  function wrong(text) { return Promise.reject(new Error(text)); }
  function cap(text) { return text.charAt(0).toUpperCase() + text.slice(1); }

  // A label with its box. .node goes on the page, .input is the box itself.
  function field(label, type, value, more) {
    var id = 'f' + (++count), hint = more && more.hint;
    var props = Object.assign({ id: id, type: type, autocomplete: 'off' }, more);
    delete props.hint;
    var input = el(type === 'textarea' ? 'textarea' : 'input', props);
    input.value = value == null ? '' : value;
    return { input: input, node: el('div', { class: 'field' }, el('label', { 'for': id, text: label }), input, hint ? el('p', { class: 'hint', text: hint }) : null) };
  }
  // Round buttons to pick one (radio) or several (checkbox) from. Items: {id, name, color?, on?, say?}
  function picks(type, label, items, onchange) {
    var name = 'p' + (++count);
    var box = el('div', { class: 'picks', role: type === 'radio' ? 'radiogroup' : 'group', 'aria-label': label }, items.map(function (i) {
      return el('label', { class: 'pick' + (i.color === undefined ? ' plain' : '') }, el('input', { type: type, name: name, value: i.id, checked: !!i.on, 'aria-label': i.say || i.name }),
        i.color === undefined ? null : Fam.magnet(i.color, 'full'), el('span', { text: i.name }));
    }));
    Fam.showPicked(box);
    if (onchange) box.addEventListener('change', onchange);
    var all = function () { return [].slice.call(box.querySelectorAll('input')); };
    var chosen = function () { return all().filter(function (i) { return i.checked; }).map(function (i) { return i.value; }); };
    return {
      node: el('div', { class: 'field' }, el('p', { class: 'label', 'aria-hidden': 'true', text: label }), box),
      values: chosen,
      value: function () { return chosen()[0] || ''; },
      set: function (ids) {
        all().forEach(function (i) { i.checked = ids.indexOf(i.value) >= 0; });
        box.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };
  }
  function toggle(label, on, onchange, hint) {
    var input = el('input', { type: 'checkbox', checked: !!on, onchange: onchange ? function () { onchange(input.checked); } : null });
    return { input: input, node: el('div', { class: 'field' }, el('label', { class: 'switch' }, input, el('span', { text: label })), hint ? el('p', { class: 'hint', text: hint }) : null) };
  }
  // A form with one main button. If saving fails, everything typed stays and the reason shows.
  function form(kids, saveText, onsave, others) {
    var note = el('p', { class: 'note-bad', role: 'alert' });
    var go = el('button', { type: 'submit', class: 'btn main', text: saveText });
    return el('form', {
      novalidate: true,
      onsubmit: function (e) {
        e.preventDefault();
        note.textContent = '';
        go.disabled = true;
        Promise.resolve().then(onsave).catch(function (err) { note.textContent = err.message; }).then(function () { go.disabled = false; });
      }
    }, kids, note, el('div', { class: 'row end' }, others, go));
  }
  // Deleting always takes a second tap.
  function deleter(first, question, yes, ondelete) {
    var box = el('div', { class: 'row' });
    var start = function () {
      box.textContent = '';
      box.appendChild(el('button', { type: 'button', class: 'btn bad', text: first.text || first, 'aria-label': first.say, onclick: ask }));
    };
    var ask = function () {
      var note = el('p', { class: 'note-bad', role: 'alert' });
      var go = el('button', {
        type: 'button', class: 'btn main bad', text: yes, onclick: function () {
          go.disabled = true;
          ondelete().catch(function (err) { note.textContent = err.message; go.disabled = false; });
        }
      });
      box.textContent = '';
      box.appendChild(el('div', { class: 'ask' }, el('p', { text: question }), note, el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', text: 'Keep it', onclick: start }), go)));
      go.focus();
    };
    start();
    return box;
  }

  function family() { return Fam.info().role === 'family'; }
  function set() { return Fam.info().set; }
  function peopleItems(on) { return set().people.map(function (p) { return { id: p.id, name: p.name, color: p.color, on: on.indexOf(p.id) >= 0 }; }); }
  function placeItems(on) { return peopleItems(on).concat(set().lists.map(function (l) { return { id: l.id, name: l.name, color: '', on: on.indexOf(l.id) >= 0 }; })); }
  function deviceDay() { return C.dayKey(new Date()); }

  /* ------------------------------------------------------------ */
  /* To-dos                                                        */
  /* ------------------------------------------------------------ */
  function todoFields(t, first) {
    var today = deviceDay(), tomorrow = C.addDays(today, 1);
    var text = field('What needs doing?', 'text', t.text, { maxlength: 200, 'data-first': true });
    var who = picks(first ? 'checkbox' : 'radio', 'Who or which list?', placeItems([].concat(t['for'] || [])));
    var start = t.days ? 'repeat' : !t.due ? 'any' : t.due === today ? 'today' : t.due === tomorrow ? 'tomorrow' : 'day';
    var when = picks('radio', 'When?', [['any', 'Any time'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['day', 'Pick a day'], ['repeat', 'Repeats']].map(function (o) { return { id: o[0], name: o[1], on: o[0] === start }; }), show);
    var due = field('Due day', 'date', t.due || today);
    var days = picks('checkbox', 'On which days?', LONG_DAYS.map(function (d, i) { return { id: String(i), name: d.slice(0, 3), say: d, on: (t.days || '').indexOf(String(i)) >= 0 }; }));
    var quick = el('div', { class: 'row' }, [['Every day', '0123456'], ['Weekdays', '12345']].map(function (q) {
      return el('button', { type: 'button', class: 'btn small', text: q[0], onclick: function () { days.set(q[1].split('')); } });
    }));
    function show() {
      due.node.hidden = when.value() !== 'day';
      days.node.hidden = quick.hidden = when.value() !== 'repeat';
    }
    show();
    return {
      kids: [text.node, who.node, when.node, due.node, days.node, quick],
      read: function () {
        var w = when.value(), out = { text: text.input.value.trim(), 'for': first ? who.values() : who.value(), due: '', days: '' };
        if (!out.text) throw new Error('Write what needs doing first.');
        if (!out['for'].length) throw new Error('Choose who or which list it is for.');
        if (w === 'today') out.due = today;
        if (w === 'tomorrow') out.due = tomorrow;
        if (w === 'day' && !(out.due = due.input.value)) throw new Error('Pick the day it is due.');
        if (w === 'repeat' && !(out.days = days.values().join(''))) throw new Error('Choose at least one day.');
        return out;
      }
    };
  }
  function addTodo(s, only) {
    var f = todoFields({ 'for': only || '' }, true);
    return form(f.kids, 'Save', function () {
      return Fam.save('todo.add', f.read(), function (r, info) { info.todos = info.todos.concat(r.todos); }).then(function () {
        s.close();
        Fam.say('Added');
      });
    });
  }
  function editTodo(t) {
    var s = Fam.sheet(), f = todoFields(t, false);
    s.show('Change to-do', [
      form(f.kids, 'Save', function () {
        return Fam.save('todo.edit', Object.assign({ id: t.id }, f.read()), function (r, info) {
          info.todos = info.todos.map(function (x) { return x.id === t.id ? r.todo : x; });
        }).then(s.close);
      }, deleter('Delete', 'Delete this to-do for everyone?', 'Delete to-do', function () {
        return Fam.save('todo.remove', { id: t.id }, function (r, info) { info.todos = info.todos.filter(function (x) { return x.id !== t.id; }); }).then(s.close);
      })),
      t.by ? el('p', { class: 'hint', text: 'Added by ' + t.by + (t.added ? ', ' + C.dateText(t.added) : '') }) : null
    ]);
  }

  /* ------------------------------------------------------------ */
  /* Events                                                        */
  /* ------------------------------------------------------------ */
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function clockOf(ms) { var d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()); }
  function moment(day, clock) { var p = day.split('-'), c = clock.split(':'); return new Date(+p[0], p[1] - 1, +p[2], +c[0], +c[1]).getTime(); }
  function minutes(clock) { return clock.slice(0, 2) * 60 + +clock.slice(3, 5); }
  function daysApart(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }

  function eventFields(ev, day) {
    var fresh = !ev, today = deviceDay();
    if (fresh) {
      var hour = day === today ? Math.min(new Date().getHours() + 1, 22) : 9;
      ev = { title: '', where: '', allDay: false, at: moment(day, two(hour) + ':00'), end: moment(day, two(hour + 1) + ':00') };
    }
    var from = ev.allDay ? ev.day : C.dayKey(new Date(ev.at)), to = ev.allDay ? ev.last : C.dayKey(new Date(ev.end));
    var span = ev.allDay ? 0 : daysApart(from, to);
    var title = field('What is it?', 'text', ev.title, { maxlength: 200, 'data-first': true });
    var who = fresh ? picks('checkbox', 'Who is it for?', peopleItems([].concat(ev.who || []))) : null;
    var whole = toggle('All day', ev.allDay, show);
    var first = field('Day', 'date', from), last = field('Last day', 'date', to);
    var starts = field('Starts', 'time', ev.allDay ? '09:00' : clockOf(ev.at)), ends = field('Ends', 'time', ev.allDay ? '10:00' : clockOf(ev.end));
    var where = field('Where', 'text', ev.where, { maxlength: 200 });
    var before = starts.input.value;
    starts.input.addEventListener('change', function () { // Moving the start keeps the length.
      if (!starts.input.value || !ends.input.value) return;
      var m = (minutes(ends.input.value) + minutes(starts.input.value) - minutes(before) + 2880) % 1440;
      ends.input.value = two(Math.floor(m / 60)) + ':' + two(m % 60);
      before = starts.input.value;
    });
    first.input.addEventListener('change', function () { if (last.input.value < first.input.value) last.input.value = first.input.value; });
    function show() {
      var on = whole.input.checked;
      first.node.querySelector('label').textContent = on ? 'First day' : 'Day';
      last.node.hidden = !on;
      starts.node.hidden = ends.node.hidden = on;
    }
    show();
    return {
      kids: [title.node, who && who.node, whole.node, el('div', { class: 'pair' }, first.node, last.node), el('div', { class: 'pair' }, starts.node, ends.node), where.node],
      who: who,
      read: function () {
        var out = { title: title.input.value.trim(), where: where.input.value.trim(), allDay: whole.input.checked };
        if (!out.title) throw new Error('Give the event a name first.');
        if (!first.input.value) throw new Error('Choose a day for it.');
        if (out.allDay) {
          out.day = first.input.value;
          out.last = last.input.value || out.day;
          if (out.last < out.day) throw new Error('It ends before it starts. Check the days.');
          return out;
        }
        if (!starts.input.value || !ends.input.value) throw new Error('Choose when it starts and ends.');
        out.start = moment(first.input.value, starts.input.value);
        // An evening event that ends in the morning runs past midnight. Anything else backwards is a mistake.
        var over = ends.input.value <= starts.input.value, late = starts.input.value >= '17:00' && ends.input.value <= '12:00';
        if (over && !late && span < 2) throw new Error('It ends before it starts. Check the times.');
        out.end = moment(C.addDays(first.input.value, span > 1 ? span : over ? 1 : 0), ends.input.value);
        return out;
      }
    };
  }
  function addEvent(s, day, only) {
    var f = eventFields(null, day);
    if (only) f.who.set([only]);
    return form(f.kids.concat(el('p', { class: 'hint', text: 'For something that repeats, add it in Google Calendar. It will show up here.' })), 'Save', function () {
      return Fam.save('event.add', Object.assign(f.read(), { who: f.who.values() }), function (r, info) { info.events = info.events.concat(r.event); }).then(function () {
        s.close();
        Fam.say('Added to Google Calendar');
      });
    });
  }
  function editEvent(ev) {
    var s = Fam.sheet(), f = eventFields(ev);
    s.show('Change event', form(f.kids, 'Save', function () {
      return Fam.save('event.edit', Object.assign({ id: ev.id, cal: ev.cal, at: ev.at }, f.read()), function (r) {
        Fam.eventLists(function (list) { return list.map(function (x) { return x.id === ev.id ? r.event : x; }); });
      }).then(s.close);
    }));
  }
  function whenText(ev) {
    var days = C.eventDays(ev), today = deviceDay();
    if (days.length === 1) return C.dayText(days[0], today) + ', ' + (ev.allDay ? 'all day' : C.spanText(ev, days[0]));
    var end = days[days.length - 1];
    return ev.allDay ? C.dayText(days[0], today) + ' to ' + C.dayText(end, today)
      : C.dayText(days[0], today) + ' ' + C.timeText(ev.at) + ' to ' + C.dayText(C.dayKey(new Date(ev.end)), today) + ' ' + C.timeText(ev.end);
  }
  function openEvent(ev) {
    if (!ev.id) return; // "Busy" on a wall screen has nothing more to show.
    var s = Fam.sheet(), note = el('p', { class: 'note-bad', role: 'alert' });
    var mark = function (change) {
      note.textContent = '';
      Fam.save('event.mark', Object.assign({ id: ev.id }, change), function () {
        Fam.eventLists(function (list) { return list.map(function (x) { return x.id === ev.id ? Object.assign(x, change) : x; }); });
      }).catch(function (err) { note.textContent = err.message; });
    };
    var kids = [
      el('p', { class: 'fact' }, Fam.icon('clock'), el('span', { text: whenText(ev) })),
      ev.where ? el('p', { class: 'fact' }, Fam.icon('pin'), el('span', { text: ev.where })) : null,
      ev.note ? el('p', { class: 'words-note', text: ev.note }) : null
    ];
    if (family()) {
      var who = picks('checkbox', 'Who is it for?', peopleItems(ev.who), function () { mark({ who: who.values() }); });
      kids.push(who.node, toggle('Show as Busy on wall screens', ev.hide, function (on) { mark({ hide: on }); }).node, note);
      if (ev.rep) {
        kids.push(el('p', { text: 'This one repeats, so its name and times are changed in Google Calendar. The choices above count for every repeat.' }));
        kids.push(el('div', { class: 'row end' }, el('a', { class: 'btn main', href: 'https://calendar.google.com/calendar/r/day/' + C.eventDays(ev)[0].replace(/-0?/g, '/'), target: '_blank', rel: 'noopener noreferrer', text: 'Open Google Calendar' })));
      } else {
        kids.push(el('div', { class: 'row end' }, deleter('Delete', 'Delete this from Google Calendar for everyone?', 'Delete event', function () {
          return Fam.save('event.remove', { id: ev.id, cal: ev.cal, at: ev.at }, function () {
            Fam.eventLists(function (list) { return list.filter(function (x) { return x.id !== ev.id; }); });
          }).then(s.close);
        }), el('button', { type: 'button', class: 'btn main', text: 'Edit', onclick: function () { s.close(); editEvent(ev); } })));
      }
    }
    s.show(ev.title, kids);
  }

  /* ------------------------------------------------------------ */
  /* Add: one panel for both kinds                                 */
  /* ------------------------------------------------------------ */
  function add(day) {
    var s = Fam.sheet(), body = el('div'), only = Fam.only();
    var draw = function () {
      body.textContent = '';
      body.appendChild(kind.value() === 'event' ? addEvent(s, day || deviceDay(), only) : addTodo(s, only));
    };
    var kind = picks('radio', 'What to add', [{ id: 'event', name: 'Event', on: true }, { id: 'todo', name: 'To-do' }], draw);
    draw();
    s.show('Add', [el('div', { class: 'kind' }, kind.node), body]);
  }

  /* ------------------------------------------------------------ */
  /* Settings                                                      */
  /* ------------------------------------------------------------ */
  function saveSettings(change) {
    return Fam.save('settings.save', { set: change }, function (r, info) { info.set = r.set; }).then(function () { Fam.say('Saved'); return Fam.refresh(); });
  }
  function settings() {
    var s = Fam.sheet();
    var pages = [['This device', thisDevice], ['People', people], ['Lists', lists], ['Calendars', calendars], ['Private entries', words], ['Wall screens', night], ['Town for the weather', town], ['Devices', devices]];
    function menu() {
      s.show('Settings', [
        el('div', { class: 'menu' }, pages.map(function (p) {
          return el('button', { type: 'button', class: 'menu-row', onclick: function () { p[1](); } }, el('span', { text: p[0] }), Fam.icon('right'));
        }), el('button', { type: 'button', class: 'menu-row', text: 'Download all to-dos', onclick: download })),
        el('p', { class: 'hint' }, 'Weather by ', el('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener noreferrer', text: 'Open-Meteo.com' }), '. Version ' + document.documentElement.getAttribute('data-version') + '.')
      ]);
    }
    // Shows a page once its answer is in, unless someone has moved on by then.
    function fetched(title, action, show) {
      var page = s.show(title, el('p', { class: 'soft', text: 'One moment' }), menu);
      return Fam.link.call(action).then(function (r) { if (s.page() === page) show(r); }).catch(function (err) { if (s.page() === page) failed(title)(err); });
    }
    function failed(title) { return function (err) { s.show(title, el('p', { class: 'note-bad', role: 'alert', text: err.message }), menu); }; }

    function thisDevice() {
      var me = Fam.info().device, look = Fam.link.prefs().theme || '';
      var name = field('Name for this device', 'text', me.name, { maxlength: 40 });
      var who = picks('radio', 'Who uses it?', [{ id: '', name: 'Everyone', color: '', on: !me.who }].concat(peopleItems([me.who])));
      var theme = picks('radio', 'Look', [['', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(function (o) { return { id: o[0], name: o[1], on: o[0] === look }; }));
      s.show('This device', form([name.node, who.node, theme.node], 'Save', function () {
        return Fam.save('device.me', { name: name.input.value, me: who.value() }, function (r, info) { info.device = r.device; }).then(function () {
          Fam.link.prefs({ theme: theme.value() });
          Fam.theme(theme.value());
          menu();
          Fam.say('Saved');
        });
      }), menu);
    }

    function people() {
      s.show('People', [
        el('div', { class: 'menu' }, set().people.map(function (p) {
          return el('button', { type: 'button', class: 'menu-row', onclick: function () { person(p); } }, Fam.magnet(p.color, 'full'), el('span', { text: p.name }), Fam.icon('right'));
        })),
        el('div', { class: 'row end' }, el('button', { type: 'button', class: 'btn main', text: 'Add a person', onclick: function () { person(null); } }))
      ], menu);
    }
    function person(p) {
      var all = set().people, taken = all.map(function (x) { return x.color; });
      var free = Fam.COLORS.filter(function (c) { return taken.indexOf(c) < 0; })[0] || 'blue';
      var name = field('Name', 'text', p && p.name, { maxlength: 24, 'data-first': !p });
      var also = field('Nicknames', 'text', p && p.also.join(', '), { hint: 'Other ways this name is written in event titles, with commas between.' });
      var color = picks('radio', 'Magnet', Fam.COLORS.map(function (c) { return { id: c, name: cap(Fam.shapeOf(c)), say: cap(c) + ' ' + Fam.shapeOf(c), color: c, on: c === (p ? p.color : free) }; }));
      var kid = toggle('One of the kids', p && p.kid, null, 'Events that say "kids" show up for everyone marked this way.');
      s.show(p ? p.name : 'Add a person', form([name.node, also.node, color.node, kid.node], 'Save', function () {
        if (!name.input.value.trim()) return wrong('Write a name first.');
        var next = { id: p ? p.id : undefined, name: name.input.value, color: color.value(), kid: kid.input.checked, also: also.input.value.split(',') };
        return saveSettings({ people: p ? all.map(function (x) { return x.id === p.id ? next : x; }) : all.concat(next) }).then(people);
      }, p && all.length > 1 ? deleter('Remove', 'Remove ' + p.name + '? Their to-dos move to the first list.', 'Remove person', function () {
        return saveSettings({ people: all.filter(function (x) { return x.id !== p.id; }) }).then(people);
      }) : null), people);
    }

    function lists() {
      var rows = set().lists.map(function (l) { return { id: l.id, name: l.name }; }), body = el('div');
      function draw() {
        body.textContent = '';
        rows.forEach(function (r, i) {
          var f = field('List ' + (i + 1), 'text', r.name, { maxlength: 24 });
          f.input.addEventListener('input', function () { r.name = f.input.value; });
          body.appendChild(el('div', { class: 'with-x' }, f.node, rows.length > 1 ? el('button', { type: 'button', class: 'round', 'aria-label': 'Remove list ' + (i + 1), onclick: function () { rows.splice(i, 1); draw(); } }, Fam.icon('close')) : null));
        });
      }
      draw();
      s.show('Lists', form([body, el('button', { type: 'button', class: 'btn', text: 'Add a list', onclick: function () { rows.push({ name: '' }); draw(); body.querySelector('.with-x:last-child input').focus(); } }),
        el('p', { class: 'hint', text: 'To-dos on a list you remove move to the first one.' })], 'Save', function () { return saveSettings({ lists: rows }).then(menu); }), menu);
    }

    function calendars() {
      fetched('Calendars', 'calendars', function (r) {
        var show = picks('checkbox', 'Show events from', r.calendars.map(function (c) { return { id: c.id, name: c.name, on: c.on }; }));
        var main = picks('radio', 'Put new events in', r.calendars.map(function (c) { return { id: c.id, name: c.name, on: c.main }; }));
        s.show('Calendars', form([show.node, main.node], 'Save', function () {
          if (!show.values().length) return wrong('Keep at least one calendar.');
          if (show.values().indexOf(main.value()) < 0) return wrong('New events need to go in a calendar that is shown.');
          return saveSettings({ calendars: show.values(), addTo: main.value() }).then(menu);
        }), menu);
      });
    }

    function words() {
      var f = field('Words that make an entry private', 'textarea', set().words.join(', '), { rows: 6, hint: 'Put commas between them. Entries with one of these words show as "Busy" on wall screens. You can also switch any single entry by opening it.' });
      s.show('Private entries', form([f.node], 'Save', function () { return saveSettings({ words: f.input.value.split(',') }).then(menu); }), menu);
    }

    function night() {
      var from = field('Darken at', 'time', set().night.from), to = field('Brighten at', 'time', set().night.to);
      s.show('Wall screens', form([el('p', { text: 'Wall screens go dark at night and show only the time. A tap wakes them for a minute.' }), el('div', { class: 'pair' }, from.node, to.node), el('p', { class: 'hint', text: 'Set both to the same time to keep them on.' })], 'Save', function () {
        if (!from.input.value || !to.input.value) return wrong('Choose both times.');
        return saveSettings({ night: { from: from.input.value, to: to.input.value } }).then(menu);
      }), menu);
    }

    function town() {
      var now = set().place, results = el('div', { class: 'menu' });
      var f = field('Town', 'text', now && now.name);
      s.show('Town for the weather', [form([f.node], 'Search', function () {
        results.textContent = '';
        return fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' + encodeURIComponent(f.input.value.split(',')[0].trim())).then(function (r) { return r.json(); })
          .catch(function () { throw new Error("Can't look up towns right now. Check the internet and try again."); })
          .then(function (j) {
            if (!j.results || !j.results.length) throw new Error('No town by that name. Check the spelling.');
            j.results.forEach(function (t) {
              var name = t.name + (t.admin1 ? ', ' + t.admin1 : '') + (t.country_code !== 'US' && t.country ? ', ' + t.country : '');
              results.appendChild(el('button', { type: 'button', class: 'menu-row', text: name, onclick: function () {
                saveSettings({ place: { name: name, lat: t.latitude, lon: t.longitude } }).then(menu, failed('Town for the weather'));
              } }));
            });
          });
      }), results], menu);
    }

    function devices() {
      return fetched('Devices', 'devices', function (r) {
        s.show('Devices', [
          el('ul', { class: 'devices' }, r.devices.map(function (d) {
            return el('li', null, el('p', null, el('b', { text: d.name }), el('span', { class: 'soft', text: (d.role === 'wall' ? 'Wall screen' : 'Phone or computer') + (d.me ? ', this one' : d.seen ? ', last used ' + C.dayText(d.seen, deviceDay()).toLowerCase().replace(/^(\w{3}), (\w)/, function (a, w, m) { return cap(w) + ', ' + m.toUpperCase(); }) : ', not used yet') })),
              d.me ? null : deleter({ text: 'Remove', say: 'Remove ' + d.name }, 'Remove ' + d.name + '? It stops working right away.', 'Remove it', function () {
                return Fam.save('device.remove', { id: d.id }).then(devices);
              }));
          })),
          el('div', { class: 'row end' }, el('button', { type: 'button', class: 'btn main', text: 'Add a device', onclick: newDevice }))
        ], menu);
      });
    }
    function newDevice() {
      var name = field('Name for the device', 'text', '', { maxlength: 40, 'data-first': true, placeholder: 'Kitchen iPad' });
      var role = picks('radio', 'What kind?', [{ id: 'family', name: 'Phone or computer', on: true }, { id: 'wall', name: 'Wall screen' }], function () { who.node.hidden = role.value() === 'wall'; });
      var who = picks('radio', 'Who uses it?', [{ id: '', name: 'Everyone', color: '', on: true }].concat(peopleItems([])));
      s.show('Add a device', form([name.node, role.node, el('p', { class: 'hint', text: 'A wall screen can look, add and check off. It never sees private entries and cannot change or delete anything.' }), who.node], 'Make the code', function () {
        if (!name.input.value.trim()) return wrong('Give the device a name first.');
        return Fam.save('device.add', { name: name.input.value, role: role.value(), me: role.value() === 'wall' ? '' : who.value() }).then(function (r) { return showCode(name.input.value.trim(), Fam.link.setupLink(r.code)); });
      }), devices);
    }
    function showCode(name, link) {
      var copied = el('span', { class: 'soft', role: 'status' });
      var page = s.page();
      return loadOnce('qr.js').then(function () {
        if (s.page() !== page) return;
        var qr = window.qrcode(0, 'L'), path = '';
        qr.addData(link);
        qr.make();
        for (var y = 0; y < qr.getModuleCount(); y++) for (var x = 0; x < qr.getModuleCount(); x++) if (qr.isDark(y, x)) path += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
        var size = qr.getModuleCount() + 8, NS = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(NS, 'svg'), dots = document.createElementNS(NS, 'path');
        svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
        svg.setAttribute('class', 'qr');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', 'Code to scan with ' + name);
        dots.setAttribute('d', path);
        svg.appendChild(dots);
        s.show('Connect ' + name, [
          el('p', { text: 'Open the Camera on ' + name + ', point it at this code, and tap the link.' }), svg,
          el('p', { text: 'No camera? Copy the link and send it to the device.' }),
          el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', text: 'Copy link', onclick: function () { Fam.copy(link).then(function (ok) { copied.textContent = ok ? 'Copied' : 'Copying is blocked here. Scan the code instead.'; }); } }), copied),
          el('p', { class: 'hint', text: 'Only share this with family. It works until you remove ' + name + ' under Devices.' })
        ], devices);
      });
    }

    function download() {
      Fam.link.call('todo.all').then(function (r) {
        var names = {};
        set().people.concat(set().lists).forEach(function (x) { names[x.id] = x.name; });
        var rows = [['To-do', 'For', 'Due', 'Repeats', 'Done on', 'Done by', 'Added by', 'Added on']].concat(r.todos.map(function (t) {
          return [t.text, names[t['for']] || '', t.due, t.days ? C.daysText(t.days) : '', t.done, t.doneBy, t.by, t.added];
        }));
        var file = new File(['\ufeff' + C.csv(rows)], 'Family to-dos ' + deviceDay() + '.csv', { type: 'text/csv' });
        // Home Screen apps on iPhone and iPad can't save files directly, so they get the share sheet.
        if (navigator.standalone && /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file] }).catch(function () { /* closed without saving */ });
        var url = URL.createObjectURL(file), a = el('a', { href: url, download: file.name, hidden: true });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      }).catch(function (err) { Fam.say(err.message); });
    }
    menu();
  }

  var loaded = {};
  function loadOnce(file) {
    if (!loaded[file]) {
      loaded[file] = new Promise(function (done, fail) {
        document.head.appendChild(el('script', { src: file + '?v=' + document.documentElement.getAttribute('data-version'), onload: done, onerror: function () { loaded[file] = null; fail(new Error("Couldn't load part of the page. Check the internet and try again.")); } }));
      });
    }
    return loaded[file];
  }
  Fam.loadOnce = loadOnce;

  Fam.forms = { add: add, event: openEvent, todo: editTodo, settings: settings };
})();
