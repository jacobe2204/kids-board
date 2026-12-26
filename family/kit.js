// Small building blocks: page elements, pictures, person magnets, messages, dialogs.
(function () {
  'use strict';
  var Fam = window.Fam = {};

  /* ---- Page elements. Text always goes in as text, never as markup. ---- */
  Fam.el = function (tag, props) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (key) {
      var v = props[key];
      if (v == null || v === false) return;
      if (key === 'class') node.className = v;
      else if (key === 'text') node.textContent = v;
      else if (key.slice(0, 2) === 'on') node.addEventListener(key.slice(2), v);
      else node.setAttribute(key, v === true ? '' : v);
    });
    (function add(kids) {
      kids.forEach(function (k) {
        if (Array.isArray(k)) add(k);
        else if (k != null && k !== false) node.appendChild(typeof k === 'object' ? k : document.createTextNode(k));
      });
    })([].slice.call(arguments, 2));
    return node;
  };

  // Pictures are fixed drawings from this file, so they are safe to read as markup.
  function drawing(box, inner, cls) {
    var holder = document.createElement('template');
    holder.innerHTML = '<svg viewBox="0 0 ' + box + ' ' + box + '" class="' + cls + '" aria-hidden="true" focusable="false">' + inner + '</svg>';
    return holder.content.firstChild;
  }

  /* ---- Person magnets: a color and a shape, so nobody has to rely on color alone. ---- */
  var SHAPES = {
    blue: ['drop', 'M12 2.4c3.6 4.4 7 8 7 12a7 7 0 0 1-14 0c0-4 3.4-7.6 7-12z', 2.4],
    purple: ['diamond', 'M12 2.2 21.8 12 12 21.8 2.2 12z', 0],
    red: ['heart', 'M12 20.6C6.2 16.4 2.6 12.8 2.6 8.7A5 5 0 0 1 12 6.6a5 5 0 0 1 9.4 2.1c0 4.1-3.6 7.7-9.4 11.9z', -0.6],
    green: ['leaf', 'M20.6 3.4C9.4 3.4 3.4 8.6 3.4 20.6c11.2 0 17.2-5.2 17.2-17.2z', 0],
    yellow: ['star', 'M12 2.5 14.94 8.65 21.7 9.55 16.76 14.25 18 20.95 12 17.7 6 20.95 7.24 14.25 2.3 9.55 9.06 8.65z', 0.6],
    teal: ['triangle', 'M12 3.4 21.6 20H2.4z', 2.2],
    pink: ['flower', 'M8.71 7.47A3.7 3.7 0 1 1 15.29 7.47 3.7 3.7 0 1 1 17.33 13.73 3.7 3.7 0 1 1 12 17.6 3.7 3.7 0 1 1 6.67 13.73 3.7 3.7 0 1 1 8.71 7.47z', 0],
    orange: ['circle', 'M12 2.6a9.4 9.4 0 1 0 0 18.8 9.4 9.4 0 0 0 0-18.8z', 0]
  };
  var SQUARE = ['square', 'M6.5 3.5h11a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3z', 0];
  Fam.COLORS = Object.keys(SHAPES);
  Fam.shapeOf = function (color) { return (SHAPES[color] || SQUARE)[0]; };
  Fam.magnet = function (color, cls) {
    var s = SHAPES[color] || SQUARE;
    return drawing(24, '<path class="mag-body" d="' + s[1] + '"/><path class="mag-tick" transform="translate(0 ' + s[2] + ')" d="M7.7 12.3l3 3 5.7-6.1"/>',
      'mag m-' + (SHAPES[color] ? color : 'none') + (cls ? ' ' + cls : ''));
  };

  /* ---- Icons ---- */
  var LINES = {
    plus: 'M12 5v14M5 12h14', left: 'M14.5 5.5 8 12l6.5 6.5', right: 'M9.5 5.5 16 12l-6.5 6.5', close: 'M6 6l12 12M18 6 6 18',
    lock: 'M7 11V8a5 5 0 0 1 10 0v3M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5v-6A1.5 1.5 0 0 1 6.5 11z',
    pin: 'M12 21c4-4.6 6.5-8 6.5-11a6.5 6.5 0 0 0-13 0c0 3 2.500 6.400 6.500 11zM12 12.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600z',
    clock: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 7.500V12l3 2',
    gear: 'M4 7.500h9M18.500 7.500H20M4 16.500h1.500M11 16.500h9M15.700 5.200a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600zM8.300 14.200a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600z',
    repeat: 'M5 11a7 7 0 0 1 12.200-3.600L19.500 9.500M19.500 5v4.500H15M19 13a7 7 0 0 1-12.200 3.600L4.500 14.500M4.500 19v-4.500H9',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400',
    list: 'M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.01M4.500 12h.01M4.500 17.500h.01',
    grid: 'M5.500 5h13A1.500 1.500 0 0 1 20 6.500v12a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 18.500v-12A1.500 1.500 0 0 1 5.500 5zM4 10h16M8.500 3v3.500M15.500 3v3.500'
  };
  Fam.icon = function (name) { return drawing(24, '<path d="' + LINES[name] + '"/>', 'ico'); };

  /* ---- Short messages at the bottom of the screen ---- */
  var hush;
  Fam.say = function (text) {
    var box = document.getElementById('say');
    box.textContent = text;
    box.classList.add('on');
    clearTimeout(hush);
    hush = setTimeout(function () { box.classList.remove('on'); }, Math.max(4000, text.length * 80));
  };

  var el = Fam.el;

  /* ---- A panel over the page, for forms and settings. It can hold several pages in turn. ---- */
  Fam.sheet = function () {
    var head = el('h2', { id: 'sheet-title', tabindex: '-1' }), back = el('button', { type: 'button', class: 'round', 'aria-label': 'Back', hidden: true }, Fam.icon('left'));
    var body = el('div', { class: 'sheet-body' });
    var box = el('dialog', { class: 'sheet', 'aria-labelledby': 'sheet-title' },
      el('header', { class: 'sheet-head' }, back, head, el('button', { type: 'button', class: 'round', 'aria-label': 'Close', onclick: function () { close(); } }, Fam.icon('close'))), body);
    var goBack = null, page = 0;
    function close() {
      if (box.open && box.close) box.close();
      box.remove();
    }
    back.addEventListener('click', function () { goBack(); });
    box.addEventListener('close', function () { box.remove(); });
    box.addEventListener('mousedown', function (e) { if (e.target === box) close(); });
    document.body.appendChild(box);
    if (box.showModal) box.showModal(); else box.setAttribute('open', '');
    return {
      // Returns a number for the page shown, so a slow answer can check that it is still wanted.
      show: function (title, kids, onback) {
        head.textContent = title;
        goBack = onback || null;
        back.hidden = !onback;
        body.textContent = '';
        body.appendChild(el('div', null, kids));
        body.scrollTop = 0;
        (body.querySelector('[data-first]') || head).focus();
        return ++page;
      },
      page: function () { return page; },
      close: close
    };
  };
  Fam.busy = function () { return !!document.querySelector('dialog[open]'); };
})();
