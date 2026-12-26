// Loads first. If any script breaks, it says so at the bottom of the screen,
// because an old iPad on the wall has no other way to show what went wrong.
(function () {
  'use strict';
  function show(message, err, source, line, column) {
    var box = document.getElementById('oops');
    if (!box) return;
    // Where it first went wrong, for example "app.js, line 12:5".
    var at = /([\w-]+\.js)[^\s:)]*:(\d+):(\d+)/.exec((err && err.stack) || '');
    if (!at && source) at = ['', String(source).split('/').pop().split('?')[0], line, column];
    box.textContent = 'Problem: ' + message + (at ? ' (' + at[1] + ', line ' + at[2] + ':' + at[3] + ')' : '');
    box.hidden = false;
  }
  window.onerror = function (message, source, line, column, err) { show(message, err, source, line, column); };
  window.addEventListener('unhandledrejection', function (e) { show((e.reason && e.reason.message) || String(e.reason), e.reason); });
})();
