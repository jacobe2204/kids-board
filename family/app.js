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
      el('p', { text: 'Paste the setup link or code for this device.' }),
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

  /* ---- Running ---- */
  var info = null;
  function start() {
    if (!standalone) cleanAddress();
    info = link.saved();
    mode(info && info.role === 'wall' ? 'is-wall' : 'is-family');
    Fam.refresh();
  }
  function lockOut(message) {
    link.forget();
    info = null;
    home.textContent = '';
    cleanAddress();
    askForCode(message);
  }

  Fam.refresh = function () {
    return link.call('sync', C.nearWindow(C.dayKey(new Date()))).then(function (fresh) {
      info = fresh;
      link.keep(fresh);
    }).catch(function (err) {
      if (err.why === 'code') lockOut('This device was disconnected. Paste a new setup link to use it again.');
    });
  };

  // A setup link in the address wins, unless this device already used that same link.
  function begin() {
    var hash = location.hash, setup = C.readSetup(hash), have = link.state();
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
  begin();
})();
