// Loads first. If any script breaks, it says so at the bottom of the screen,
// because an old iPad on the wall has no other way to show what went wrong.
(function () {
  'use strict';
  window.onerror = function (message, source, line, column) {
    var box = document.getElementById('oops');
    if (!box) return;
    box.textContent = 'Problem: ' + message + ' (' + String(source || '').split('/').pop().split('?')[0] + ', line ' + line + ':' + column + ')';
    box.hidden = false;
  };
})();
