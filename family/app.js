// Starts the page, connects the device, and keeps everything up to date.
(function () {
  'use strict';
  var Fam = window.Fam, C = window.FamCore, el = Fam.el, link = Fam.link;
  var door = document.getElementById('door'), home = document.getElementById('home');

  /* ---- What kind of device is this? ---- */
  var touch = navigator.maxTouchPoints > 1;
  var ua = navigator.userAgent;
  var kind = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch) ? 'iPad' : /Macintosh/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : 'Computer';
  var standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);

  Fam.theme = function (name) {
    if (name === 'light' || name === 'dark') document.documentElement.setAttribute('data-theme', name);
    else document.documentElement.removeAttribute('data-theme');
  };
  Fam.theme(link.prefs().theme);

  function mode(name) {
    document.body.className = name;
    door.hidden = name !== 'is-code';
    home.hidden = name === 'is-code';
  }
  function cleanAddress() { if (location.hash) history.replaceState(null, '', location.pathname + location.search); }

  /* ---- The code box: all anyone sees without a code ---- */
  function showDoor(kids) {
    mode('is-code');
    door.textContent = '';
    door.appendChild(el('div', { class: 'door-magnets' }, Fam.COLORS.map(function (c) { return Fam.magnet(c, 'full'); })));
    door.appendChild(el('div', { class: 'door-box' }, kids));
  }
  function askForCode(message) {
    var note = el('p', { class: 'note-bad', role: 'alert', text: message || '' });
    var box = el('input', { id: 'code', type: 'text', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
    var go = el('button', { type: 'submit', class: 'btn main', text: 'Connect' });
    showDoor([
      el('h1', { text: 'Enter your family code' }),
      el('p', { text: 'Paste the setup link or code for this device. Setting up the very first one? Paste the web address of your Google script.' }),
      el('form', {
        onsubmit: function (e) {
          e.preventDefault();
          note.textContent = '';
          go.disabled = true;
          go.textContent = 'Connecting';
          link.connect(box.value, kind).then(function (r) { return r.first ? askWho(r.info) : showSaveTip(); }).catch(function (err) {
            note.textContent = err.message;
            go.disabled = false;
            go.textContent = 'Connect';
          });
        }
      }, el('label', { 'for': 'code', text: 'Family code' }), box, note, go)
    ]);
    if (!touch) box.focus();
  }

  function askWho(info) {
    var name = el('input', { id: 'device-name', type: 'text', maxlength: 40, value: info.device.name, autocomplete: 'off' });
    var note = el('p', { class: 'note-bad', role: 'alert' });
    var go = el('button', { type: 'submit', class: 'btn main', text: 'Next' });
    var form = el('form', {
      onsubmit: function (e) {
        e.preventDefault();
        go.disabled = true;
        link.call('device.me', { name: name.value, me: form.elements.who.value }).then(showSaveTip).catch(function (err) {
          note.textContent = err.message;
          go.disabled = false;
        });
      }
    }, Fam.whoPicker('who', info.set.people, 'Everyone'), el('label', { 'for': 'device-name', text: 'Name for this device' }), name, note, go);
    showDoor([el('h1', { text: 'Who uses this device?' }), el('p', { text: 'To-dos added or checked off here will show this name.' }), form]);
  }

  // One round button per person, with their magnet.
  Fam.whoPicker = function (name, people, everyone) {
    var choice = function (id, label, color, on) {
      return el('label', { class: 'pick' }, el('input', { type: 'radio', name: name, value: id, checked: on }), Fam.magnet(color, 'full'), el('span', { text: label }));
    };
    var box = el('div', { class: 'picks', role: 'radiogroup', 'aria-label': 'Person' },
      everyone ? choice('', everyone, '', true) : null, people.map(function (p) { return choice(p.id, p.name, p.color, false); }));
    Fam.showPicked(box);
    return box;
  };

  // Older iPads can't style a button by the box inside it, so mark the chosen ones by hand.
  Fam.showPicked = function (box) {
    var mark = function () {
      [].forEach.call(box.querySelectorAll('.pick'), function (p) { p.classList.toggle('on', p.querySelector('input').checked); });
    };
    box.addEventListener('change', mark);
    mark();
  };

  var TIPS = {
    iPhone: ['Tap the Share button at the bottom of Safari.', 'Choose Add to Home Screen, then Add.', 'Open it from the Home Screen from now on.'],
    iPad: ['Tap the Share button at the top of Safari.', 'Choose Add to Home Screen, then Add.', 'Open it from the Home Screen from now on.'],
    Mac: ['In Safari, choose File, then Add to Dock.', 'In Chrome, open the menu and choose Cast, save, and share, then Install page as app.'],
    Android: ['Open the browser menu.', 'Choose Add to Home screen.'],
    Computer: ['Bookmark this page, or install it from the browser menu.']
  };
  function showSaveTip() {
    if (standalone) return start();
    // The address holds this device's code for now, so the new icon starts out connected.
    history.replaceState(null, '', link.setupLink());
    var copied = el('span', { class: 'soft', role: 'status' });
    showDoor([
      el('h1', { text: 'Save it like an app' }),
      TIPS[kind].length > 1 ? el('ol', { class: 'steps' }, TIPS[kind].map(function (t) { return el('li', { text: t }); })) : el('p', { text: TIPS[kind][0] }),
      el('p', { text: 'If it asks for a code when you open it, paste this one.' }),
      el('div', { class: 'row' }, el('button', {
        type: 'button', class: 'btn', text: 'Copy code', onclick: function () {
          Fam.copy(link.setupLink()).then(function (ok) { copied.textContent = ok ? 'Copied' : 'Copy the address of this page instead.'; });
        }
      }), copied),
      el('button', { type: 'button', class: 'btn main', text: 'Done', onclick: start })
    ]);
  }
  Fam.copy = function (text) {
    if (!navigator.clipboard) return Promise.resolve(false);
    return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
  };

  /* ---- Phones: a bar at the bottom that jumps to each part ---- */
  function jump(id) {
    return function () {
      var y = id ? document.getElementById(id).getBoundingClientRect().top + window.pageYOffset - 8 : 0;
      window.scrollTo({ top: y, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
  }
  [['Today', 'sun', ''], ['To-dos', 'list', 'todos'], ['Calendar', 'grid', 'cal']].forEach(function (b) {
    document.getElementById('bar').appendChild(el('button', { type: 'button', onclick: jump(b[2]) }, Fam.icon(b[1]), el('span', { text: b[0] })));
  });
  document.getElementById('bar').appendChild(el('button', { type: 'button', class: 'add', onclick: function () { Fam.forms.add(); } }, Fam.icon('plus'), el('span', { text: 'Add' })));

  /* ---- Running ---- */
  var PARTS = ['sky', 'people', 'today', 'todos', 'cal'];
  var demo = false;
  var info = null;            // the last answer from the script
  var far = null;             // events from a month someone paged to
  var changes = 0, saving = 0; // so an older answer never undoes something just changed here
  var at = { view: link.prefs().view || 'week', day: '', today: '', only: '' };
  var lastOk = 0, asked = 0, turns = 0, missed = false; // when the script last answered, and was last asked
  var waiting = false;        // connected, but nothing to show yet
  var touched = 0, wokeAt = 0, drawnAt = '', loadedAt = Date.now(), versionAt = Date.now();

  function deviceDay() { return C.dayKey(new Date()); }
  // To-dos follow the family's own day, even on a phone that is away in another time zone.
  function familyDay() { return C.dayIn(info.set.tz, new Date()); }
  function allEvents() {
    var seen = {};
    return info.events.concat(far ? far.events : []).filter(function (ev) {
      var id = [ev.id, ev.at, ev.day, ev.title, ev.end].join('|');
      return seen[id] ? false : (seen[id] = true);
    });
  }

  // Trouble with the internet or the script comes with a reason. Anything else is a mistake in
  // this page, so it goes to the red line at the bottom instead of being called a bad connection.
  function broke(err) { window.onerror(String(err), '', 0, 0, err); }

  Fam.info = function () { return info; };
  Fam.only = function () { return at.only; };
  // Sends a change, then applies what came back to what is on screen.
  Fam.save = function (action, args, apply) {
    changes++;
    saving++;
    return link.call(action, args).then(function (r) {
      saving--;
      changes++;
      if (!info) return r; // this device was disconnected in the meantime
      if (apply) apply(r, info);
      link.keep(info);
      Fam.redraw();
      return r;
    }, function (err) {
      saving--;
      if (err.why === 'code') lockOut(GONE);
      throw err;
    });
  };
  // Every loaded copy of the events, for changes that touch them.
  Fam.eventLists = function (change) {
    info.events = change(info.events);
    if (far) far.events = change(far.events);
  };

  Fam.redraw = function () {
    if (!info || home.hidden) return;
    Fam.views.draw({ info: info, view: at.view, day: at.day, only: at.only, today: deviceDay(), familyDay: familyDay(), now: Date.now(), events: allEvents() });
  };
  Fam.go = function (change) {
    Object.assign(at, change);
    if (change.view) link.prefs({ view: change.view });
    Fam.redraw();
    if (outOfReach()) loadFar();
  };

  // The days on screen, if they are not among the ones already here.
  function outOfReach(again) {
    var m = C.monthWindow(at.day), w = at.view === 'month' ? m : { from: at.day, to: C.addDays(at.day, at.view === 'week' ? 8 : 1) };
    var inside = function (r) { return r && r.from <= w.from && r.to >= w.to; };
    return inside(info) || (!again && inside(far)) ? null : { from: m.from, to: w.to > m.to ? w.to : m.to };
  }
  function loadFar(again) {
    var want = outOfReach(again);
    if (!want) return Promise.resolve();
    return link.call('sync', want).then(function (r) {
      if (!info || !r.events) return;
      far = { from: want.from, to: want.to, events: r.events };
      Fam.redraw();
    }).catch(function (err) {
      if (err.why === 'code') return lockOut(GONE);
      if (!err.why) return broke(err);
      if (!again) Fam.say(err.message);
    });
  }

  function start() {
    if (!standalone && !demo) cleanAddress();
    at.day = at.today = deviceDay();
    var saved = link.saved();
    if (saved) lastOk = saved.at || 0;
    take(saved);
    if (info) showHome(); else showWaiting('This takes a few seconds.');
    Fam.redraw();
    drawNight();
    Fam.refresh();
  }
  function showHome() {
    waiting = false;
    mode(info.role === 'wall' ? 'is-wall' : 'is-family');
  }
  function showWaiting(text) {
    waiting = true;
    showDoor([el('h1', { text: 'Connecting' }), el('p', { role: 'status', text: text })]);
  }
  function take(fresh) {
    if (!fresh) return;
    // When Google Calendar is down the script sends to-dos only. Keep the events from before.
    if (!fresh.events) fresh = Object.assign({}, fresh, { events: info ? info.events : [], from: info ? info.from : '', to: info ? info.to : '' });
    info = fresh;
    Fam.weather.start(info.set.place);
  }

  var GONE = 'This device was disconnected. Paste a new setup link to use it again.';
  function lockOut(message) {
    link.forget();
    info = far = null;
    waiting = false;
    Fam.weather.stop();
    document.getElementById('night').hidden = document.getElementById('stale').hidden = true;
    [].forEach.call(document.querySelectorAll('dialog'), function (d) { d.remove(); });
    PARTS.forEach(function (id) { document.getElementById(id).textContent = ''; });
    cleanAddress();
    askForCode(message);
  }

  Fam.refresh = function () {
    var before = changes, turn = ++turns, want = C.nearWindow(deviceDay());
    asked = Date.now();
    return link.call('sync', want).then(function (fresh) {
      if (!link.state()) return; // this device was disconnected in the meantime
      lastOk = Date.now();
      missed = false;
      // An answer that is older than something changed here, or than a newer request, is out of date.
      if (before !== changes || saving || turn !== turns) return showStale();
      fresh.from = want.from;
      fresh.to = want.to;
      var was = JSON.stringify([info && info.todos, info && info.events, info && info.set]);
      take(fresh);
      link.keep(info);
      showHome();
      if (was !== JSON.stringify([info.todos, info.events, info.set])) Fam.redraw();
      showStale();
      return loadFar(true);
    }).catch(function (err) {
      if (err.why === 'code') return lockOut(GONE);
      if (!err.why) return broke(err);
      missed = true;
      if (waiting) showWaiting((err.why === 'offline' ? "Can't reach your family's Google script right now. Check the internet." : err.message) + ' This page keeps trying by itself.');
      showStale();
    });
  };

  // After a few minutes without an answer, say so instead of quietly showing old plans.
  function showStale() {
    var old = missed && lastOk && Date.now() - lastOk > 5 * 60000, note = document.getElementById('stale');
    note.hidden = !old;
    if (old) note.textContent = 'Not updating. Last updated ' + (C.dayKey(new Date(lastOk)) === deviceDay() ? '' : C.dayText(C.dayKey(new Date(lastOk)), deviceDay()) + ' at ') + C.timeText(lastOk) + '. Check the Wi-Fi.';
  }

  /* ---- The heartbeat: clock, new day, fresh info, night, and finding the way back ---- */
  function wall() { return info && info.role === 'wall'; }
  function idle() { return Date.now() - touched; }
  function drawNight() {
    var d = new Date(), box = document.getElementById('night');
    var dark = wall() && C.isNight(d.getHours() * 60 + d.getMinutes(), info.set.night.from, info.set.night.to) && Date.now() - Math.max(wokeAt, touched) > 60000;
    box.hidden = !dark;
    if (dark) box.firstElementChild.textContent = C.timeText(d.getTime()).replace(/^(\d+) /, '$1:00 ');
  }
  document.getElementById('night').addEventListener('click', function () {
    wokeAt = Date.now();
    drawNight();
  });

  Fam.tick = function () {
    if (document.hidden) return;
    if (waiting && Date.now() - asked >= 20000) Fam.refresh();
    if (!info) return;
    var today = deviceDay();
    if (at.today !== today && at.day === at.today) at.day = today; // a new day has begun
    at.today = today;
    if (wall() && idle() > 4 * 60000 && !Fam.busy()) { at.day = today; at.only = ''; }
    drawNight();
    var look = [new Date().getHours(), new Date().getMinutes(), at.day, at.only].join();
    if (look !== drawnAt && idle() > 3000) { // never swap a button out from under a finger
      drawnAt = look;
      Fam.redraw();
    }
    showStale();
    if (Date.now() - asked >= 60000) Fam.refresh();
    if (Date.now() - versionAt > 3600000) Fam.checkVersion();
    if (wall() && new Date().getHours() === 3 && Date.now() - loadedAt > 2 * 3600000 && idle() > 180000) freshStart();
  };
  // Once a night a wall screen starts over, so nothing builds up over months of running. It first
  // makes sure the page can be reached. Without internet it would sit on an error until morning.
  function freshStart() {
    fetch('version.json', { cache: 'no-store' }).then(function (r) { if (r.ok) location.reload(); }).catch(function () { /* the next try is in a few seconds */ });
  }

  // When a new version is published, an unused screen reloads itself. It tries once per version.
  Fam.checkVersion = function () {
    versionAt = Date.now();
    return fetch('version.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      var mine = document.documentElement.getAttribute('data-version');
      if (!j.version || j.version === mine || link.prefs().tried === j.version) return;
      if (Fam.busy() || idle() < 180000) { versionAt -= 3300000; return; } // look again in five minutes
      link.prefs({ tried: j.version });
      location.reload();
    }).catch(function () { /* offline, or not there: try again next hour */ });
  };

  ['pointerdown', 'keydown'].forEach(function (name) { document.addEventListener(name, function () { touched = Date.now(); }, true); });
  function wake() {
    if (document.hidden) return;
    if (info && Date.now() - asked >= 20000) Fam.refresh();
    Fam.tick();
  }
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  setInterval(function () { Fam.tick(); }, 10000);

  /* ---- Checking something off shows at once. If saving fails, it goes back. ---- */
  function patch(id, fields) {
    if (!info) return; // this device was disconnected in the meantime
    info.todos.forEach(function (t) { if (t.id === id) Object.assign(t, fields); });
    Fam.redraw();
  }
  Fam.check = function (todo, on) {
    var id = todo.id, was = { done: todo.done, doneBy: todo.doneBy };
    changes++;
    saving++;
    patch(id, { done: on ? familyDay() : '', doneBy: '' });
    return link.call('todo.check', { id: id, on: on }).then(function (r) {
      saving--;
      patch(id, r.todo);
      if (info) link.keep(info);
    }, function (err) {
      saving--;
      if (err.why === 'code') return lockOut(GONE);
      patch(id, was);
      Fam.say(err.message);
    });
  };

  // A setup link in the address wins, unless this device already used that same link.
  function begin() {
    var hash = location.hash;
    if (hash === '#demo' || hash === '#demo-wall') {
      demo = true;
      return Fam.loadOnce('demo.js').then(function () {
        Fam.demo(hash === '#demo' ? 'family' : 'wall');
        at.view = 'week';
        document.body.appendChild(el('p', { class: 'demo-note', text: 'Demo with a made-up family' }));
        start();
      });
    }
    var setup = C.readSetup(hash), have = link.state();
    if (!setup || !setup.code) return have ? start() : askForCode('');
    if (have && link.used() === setup.code.split('.')[0]) return start();
    if (have && have.code === setup.code) return showSaveTip();
    showDoor([el('h1', { text: 'Connecting' }), el('p', { text: 'This takes a few seconds.' })]);
    link.connect(hash, kind).then(function () {
      link.used(setup.code);
      showSaveTip();
    }).catch(function (err) {
      if (have) return start();
      askForCode(err.message);
    });
  }
  // Pasting a link over the address of an open page changes only the part after the "#", and
  // browsers don't load the page again for that.
  window.addEventListener('hashchange', function () { if (location.hash) location.reload(); });
  begin();
})();
