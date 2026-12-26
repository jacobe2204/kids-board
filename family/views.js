// Draws the calendar and the to-dos.
(function () {
  'use strict';
  var Fam = window.Fam, C = window.FamCore, el = Fam.el;
  var phone = window.matchMedia('(max-width: 699.98px), (max-height: 480px)');
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function box(id) { return document.getElementById(id); }
  function each(node, css, act) { [].forEach.call(node.querySelectorAll(css), act); }
  function nameOf(n) { return n.tagName + ' ' + (n.getAttribute('aria-label') || n.value || n.textContent); }
  function alike(node, name) { return [].filter.call(node.querySelectorAll('button, input'), function (n) { return nameOf(n) === name; }); }
  // Replaces what is inside a box, and keeps scrolling and the keyboard's place where they were.
  Fam.swap = function (node, kids) {
    var places = {}, on = document.activeElement, name = on && node.contains(on) ? nameOf(on) : '', nth = name ? alike(node, name).indexOf(on) : -1;
    each(node, '[data-scroll]', function (n) { places[n.dataset.scroll] = [n.scrollLeft, n.scrollTop]; });
    node.textContent = '';
    node.appendChild(el('div', { class: 'inside', 'data-scroll': 'inside' }, kids));
    each(node, '[data-scroll]', function (n) {
      var was = places[n.dataset.scroll];
      if (was) { n.scrollLeft = was[0]; n.scrollTop = was[1]; }
    });
    var again = nth >= 0 && alike(node, name)[nth];
    if (again) again.focus({ preventScroll: true });
  };

  /* ---- People ---- */
  function personOf(set, id) { return set.people.filter(function (p) { return p.id === id; })[0]; }
  function forPerson(ev, only) { return !only || ev.who.indexOf(only) >= 0; }
  function personButton(p, st) {
    var on = st.only === p.id;
    return el('button', { type: 'button', class: 'who' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', 'aria-label': on ? 'Show everyone' : 'Only ' + p.name, onclick: function () { Fam.go({ only: on ? '' : p.id }); } },
      Fam.magnet(p.color, 'full'), el('span', { text: p.name }));
  }

  /* ---- One event ---- */
  function eventCard(ev, key, st) {
    var set = st.info.set, people = ev.who.map(function (id) { return personOf(set, id); }).filter(Boolean);
    var over = !ev.allDay && ev.end <= st.now, on = !ev.allDay && ev.at <= st.now && ev.end > st.now;
    var card = el('button', {
      type: 'button',
      class: 'ev m-' + (people.length === 1 ? people[0].color : 'none') + (over ? ' over' : '') + (on ? ' on' : '') + (ev.allDay ? ' whole' : ''),
      onclick: function () { Fam.forms.event(ev); }
    },
    people.length ? el('span', { class: 'mags' }, people.map(function (p) { return Fam.magnet(p.color, 'full'); }), el('span', { class: 'hush', text: 'For ' + people.map(function (p) { return p.name; }).join(', ') + '.' })) : null,
    ev.allDay ? null : [
      // Narrow week columns show the short one. The full one is always there for screen readers.
      el('span', { class: 'ev-time short', 'aria-hidden': 'true', text: on ? 'Now' : C.startText(ev, key) }),
      el('span', { class: 'ev-time long', text: on ? 'Now, until ' + C.timeText(ev.end) : C.spanText(ev, key) })],
    el('span', { class: 'ev-title', text: ev.title }),
    ev.where ? el('span', { class: 'ev-where', text: ev.where }) : null,
    ev.hide && st.info.role === 'family' ? el('span', { class: 'ev-lock', title: 'Shows as Busy on wall screens' }, Fam.icon('lock'), el('span', { class: 'hush', text: 'Private' })) : null);
    return card;
  }
  function cards(events, key, st) { return C.onDay(events, key).map(function (ev) { return eventCard(ev, key, st); }); }

  /* ---- Calendar ---- */
  function weekBoard(st, events) {
    // A phone already has today at the top of the page, so its list goes one day further instead.
    return el('div', { class: 'board week', 'data-scroll': 'week' + st.day }, (phone.matches && st.day === st.today ? [1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4, 5, 6]).map(function (i) {
      var key = C.addDays(st.day, i), list = cards(events, key, st);
      return el('section', { class: 'col' + (key === st.today ? ' today' : ''), 'data-day': key },
        el('header', { class: 'col-head' },
          el('button', { type: 'button', class: 'day-name', 'aria-label': 'Open ' + C.dayText(key, st.today), onclick: function () { Fam.go({ view: 'day', day: key }); } },
            el('span', { text: C.DAY_NAMES[C.dow(key)] }), el('b', { text: String(+key.slice(8)) })),
          Fam.weather.day(key)),
        list.length ? list : el('p', { class: 'none', text: 'Nothing planned' }));
    }));
  }
  function dayBoard(st, events) {
    var today = C.onDay(events, st.day), set = st.info.set;
    var columns = [{ id: '', name: 'Everyone', color: '' }].concat(set.people).filter(function (p) { return !st.only || p.id === st.only; });
    return el('div', { class: 'board day' + (today.length ? '' : ' empty'), 'data-scroll': 'day' + st.day }, columns.map(function (p) {
      var mine = today.filter(function (ev) { return p.id ? ev.who.indexOf(p.id) >= 0 : !ev.who.length; });
      return el('section', { class: 'col' + (mine.length ? '' : ' bare'), 'data-who': p.id },
        el('header', { class: 'col-head' }, p.id ? personButton(p, st) : el('span', { class: 'who' }, el('span', { text: p.name }))),
        mine.map(function (ev) { return eventCard(ev, st.day, st); }));
    }), el('p', { class: 'none', text: 'Nothing planned' }));
  }
  function monthBoard(st, events) {
    // As many lines per day as the screen has room for.
    var room = phone.matches ? 6 : Math.max(1, Math.min(6, Math.floor(((box('cal').clientHeight - 100) / 6 - 40) / 24)));
    var set = st.info.set, month = st.day.slice(0, 7);
    return el('div', { class: 'board month' }, C.DAY_NAMES.map(function (d) { return el('span', { class: 'dow', text: d }); }),
      C.monthGrid(st.day).map(function (key) {
        var list = C.onDay(events, key), shown = list.length > room ? list.slice(0, Math.max(1, room - 1)) : list;
        return el('button', {
          type: 'button', class: 'cell' + (key === st.today ? ' today' : '') + (key.slice(0, 7) === month ? '' : ' other'), 'data-day': key,
          'aria-label': C.dayText(key, st.today) + ', ' + (list.length === 1 ? '1 event' : list.length + ' events'), onclick: function () { Fam.go({ view: 'day', day: key }); }
        }, el('span', { class: 'num', text: String(+key.slice(8)) }), shown.map(function (ev) {
          var who = ev.who.map(function (id) { return personOf(set, id); }).filter(Boolean);
          return el('span', { class: 'mini m-' + (who.length === 1 ? who[0].color : 'none') + (who.length ? '' : ' plain') + (ev.end <= st.now && !ev.allDay ? ' over' : '') },
            who.length ? el('span', { class: 'mags' }, who.map(function (p) { return Fam.magnet(p.color, 'full'); })) : null, el('span', { class: 'mini-text', text: ev.title }));
        }), list.length > shown.length ? el('span', { class: 'more', text: '+' + (list.length - shown.length) + ' more' }) : null);
      }));
  }
  function period(st) {
    if (st.view === 'month') return MONTHS[+st.day.slice(5, 7) - 1] + ' ' + st.day.slice(0, 4);
    if (st.view === 'day') return C.dayText(st.day, st.today);
    return st.day === st.today ? 'Next 7 days' : C.dateText(st.day) + ' to ' + C.dateText(C.addDays(st.day, 6));
  }
  function shift(st, way) {
    if (st.view !== 'month') return C.addDays(st.day, way * (st.view === 'week' ? 7 : 1));
    var first = st.day.slice(0, 8) + '01';
    return way > 0 ? C.addDays(first, 32).slice(0, 8) + '01' : C.addDays(first, -1).slice(0, 8) + '01';
  }
  function drawCalendar(st) {
    var events = st.events.filter(function (ev) { return forPerson(ev, st.only); });
    var person = st.only && personOf(st.info.set, st.only);
    var away = st.view === 'month' ? st.day.slice(0, 7) !== st.today.slice(0, 7) : st.day !== st.today;
    var views = el('div', { class: 'views', role: 'radiogroup', 'aria-label': 'How much to show' }, ['Day', 'Week', 'Month'].map(function (name) {
      var id = name.toLowerCase();
      return el('label', { class: st.view === id ? 'on' : '' }, el('input', { type: 'radio', name: 'view', value: id, checked: st.view === id, onchange: function () { Fam.go({ view: id }); } }), el('span', { text: name }));
    }));
    Fam.swap(box('cal'), [
      el('header', { class: 'tools' },
        el('div', { class: 'steps-nav' },
          el('button', { type: 'button', class: 'round', 'aria-label': 'Earlier', onclick: function () { Fam.go({ day: shift(st, -1) }); } }, Fam.icon('left')),
          el('button', { type: 'button', class: 'round', 'aria-label': 'Later', onclick: function () { Fam.go({ day: shift(st, 1) }); } }, Fam.icon('right'))),
        el('h2', { text: period(st) }),
        el('button', { type: 'button', class: 'btn small', text: 'Today', 'aria-label': 'Go to today', hidden: !away, onclick: function () { Fam.go({ day: st.today }); } }),
        person ? el('button', { type: 'button', class: 'btn small only', 'aria-label': 'Show everyone', onclick: function () { Fam.go({ only: '' }); } }, Fam.magnet(person.color, 'full'), el('span', { text: 'Only ' + person.name }), Fam.icon('close')) : null,
        views,
        el('button', { type: 'button', class: 'btn main small add', onclick: function () { Fam.forms.add(st.day); } }, Fam.icon('plus'), el('span', { text: 'Add' }))),
      st.view === 'month' ? monthBoard(st, events) : st.view === 'day' ? dayBoard(st, events) : weekBoard(st, events)
    ]);
  }

  /* ---- To-dos ---- */
  function dueText(t, st) {
    if (t.days) return C.daysText(t.days);
    if (!t.due) return '';
    var day = C.dayText(t.due, st.familyDay);
    return (t.due < st.familyDay ? 'Was due ' : 'Due ') + (/^(Today|Tomorrow|Yesterday)$/.test(day) ? day.toLowerCase() : day);
  }
  function todoRow(item, group, st) {
    var t = item.todo, family = st.info.role === 'family';
    var toggle = function () { Fam.check(t, !item.done); };
    var notes = [item.done && t.doneBy ? 'Done by ' + t.doneBy : dueText(t, st)].filter(Boolean);
    return el('li', { class: 'todo m-' + (group.color || 'none') + (item.done ? ' done' : '') + (item.late ? ' late' : '') },
      el('button', { type: 'button', class: 'tick', role: 'checkbox', 'aria-checked': item.done ? 'true' : 'false', 'aria-label': t.text, onclick: toggle }, Fam.magnet(group.color, item.done ? 'done' : '')),
      el(family ? 'button' : 'div', { type: family ? 'button' : null, class: 'todo-body', onclick: family ? function () { Fam.forms.todo(t); } : toggle },
        el('span', { class: 'todo-text', text: t.text }), notes.map(function (n) { return el('span', { class: 'todo-note', text: n }); })));
  }
  function drawTodos(st) {
    var all = C.sections(st.info.set, st.info.todos, st.familyDay).filter(function (g) { return !st.only || g.id === st.only; });
    var busy = all.filter(function (g) { return g.items.length; }), free = all.filter(function (g) { return !g.items.length && g.kind === 'person'; });
    Fam.swap(box('todos'), [
      el('header', { class: 'tools' }, el('h2', { text: 'To-dos' }), st.only ? el('button', { type: 'button', class: 'btn small', text: 'Show everyone', onclick: function () { Fam.go({ only: '' }); } }) : null),
      el('div', { class: 'groups', 'data-scroll': 'todos' }, el('div', { class: 'flow' }, busy.map(function (g) {
        return el('section', { class: 'group' + (g.left ? '' : ' clear'), 'data-for': g.id },
          el('h3', null, g.kind === 'person' ? personButton(g, st) : el('span', { class: 'who' }, Fam.magnet('', 'full'), el('span', { text: g.name })), el('span', { class: 'left', text: g.left ? String(g.left) : 'All done' })),
          el('ul', null, g.items.map(function (i) { return todoRow(i, g, st); })));
      }),
      free.length ? el('section', { class: 'rest' }, el('h3', { text: busy.length ? 'Nothing to do' : 'Nothing to do today' }), el('div', { class: 'row' }, free.map(function (g) { return personButton(g, st); }))) : null))
    ]);
  }

  /* ---- Phone only: who to show, and what is next today ---- */
  function drawPhone(st) {
    Fam.swap(box('people'), st.info.set.people.map(function (p) { return personButton(p, st); }));
    var next = C.nextUp(st.events, st.now, st.today).filter(function (ev) { return forPerson(ev, st.only); });
    Fam.swap(box('today'), [el('header', { class: 'tools' }, el('h2', { text: 'Today' })), next.length ? next.map(function (ev) { return eventCard(ev, st.today, st); }) : el('p', { class: 'none', text: 'Nothing else today' })]);
  }

  Fam.views = {
    draw: function (st) {
      Fam.weather.draw(box('sky'), st.today, st.info.role === 'family' ? el('button', { type: 'button', class: 'round gear', 'aria-label': 'Settings', onclick: function () { Fam.forms.settings(); } }, Fam.icon('gear')) : null);
      if (phone.matches) drawPhone(st);
      drawCalendar(st);
      drawTodos(st);
    }
  };
  var redraw = function () { Fam.redraw(); };
  if (phone.addEventListener) phone.addEventListener('change', redraw);
  window.addEventListener('orientationchange', function () { setTimeout(redraw, 300); });
})();
