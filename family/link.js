// Talks to the family's private Google script, and keeps this device's code and
// the last information it received.
(function () {
  'use strict';
  var Fam = window.Fam, C = window.FamCore;
  var LINK = 'famdash.link', INFO = 'famdash.info', PREFS = 'famdash.prefs', USED = 'famdash.used';

  // Saved data can be missing or blocked in private windows. The page then works until it is closed.
  var spare = {};
  function read(key) {
    var text = null;
    try { text = localStorage.getItem(key); } catch (e) { /* blocked */ }
    if (text == null) text = spare[key];
    try { return text ? JSON.parse(text) : null; } catch (e) { return null; }
  }
  function write(key, value) {
    spare[key] = JSON.stringify(value);
    try { localStorage.setItem(key, spare[key]); } catch (e) { /* blocked or full */ }
  }
  function drop(key) {
    delete spare[key];
    try { localStorage.removeItem(key); } catch (e) { /* blocked */ }
  }

  function problem(why, say) {
    var e = new Error(say);
    e.why = why;
    return e;
  }

  // Google's script servers only take plain-text requests from other web pages.
  function ask(app, body) {
    var stop = new AbortController();
    var timer = setTimeout(function () { stop.abort(); }, 40000);
    return fetch('https://script.google.com/macros/s/' + app + '/exec', {
      method: 'POST', redirect: 'follow', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: stop.signal
    }).then(function (r) { return r.text(); }).then(function (text) {
      clearTimeout(timer);
      var reply = JSON.parse(text);
      if (!reply || typeof reply !== 'object') throw new Error('Not an answer');
      return reply;
    }).catch(function () {
      clearTimeout(timer);
      throw problem('offline', "Can't reach your family's Google script. Check the internet and try again.");
    }).then(function (reply) {
      if (!reply.ok) throw problem(reply.why || 'server', reply.say || 'Something went wrong. Try again in a minute.');
      return reply;
    });
  }

  Fam.link = {
    state: function () { return read(LINK); },
    call: function (action, args) {
      var link = read(LINK);
      if (!link) return Promise.reject(problem('code', 'This device has no code yet.'));
      return ask(link.app, Object.assign({ v: 1, code: link.code, 'do': action }, args));
    },

    // Takes a setup link, a bare code, or (for the very first device) the script's web address.
    connect: function (text, name) {
      var setup = C.readSetup(text);
      if (!setup) {
        return Promise.reject(problem('junk', /\/dev\b/.test(text) ? "That's the test address. Use the one that ends in /exec."
          : "That doesn't look like a family code. Copy the whole link or code and paste it again."));
      }
      var first = !setup.code, kept = read(LINK);
      var enter = function (code) {
        return ask(setup.app, Object.assign({ v: 1, code: code, 'do': 'sync' }, C.nearWindow(C.dayKey(new Date())))).then(function (info) {
          write(LINK, { app: setup.app, code: code });
          Fam.link.keep(info);
          return { first: first, info: info };
        });
      };
      var claim = function () {
        return ask(setup.app, { v: 1, 'do': 'claim', name: name }).then(function (r) {
          // This code is only handed out once, so keep it before anything else can go wrong.
          write(LINK, { app: setup.app, code: r.code });
          return enter(r.code);
        }, function (err) {
          // Google does not tell a web page why it was turned away, so name the likely reasons.
          throw err.why !== 'offline' ? err : problem('offline', 'Can\'t reach that Google script. If the internet is fine, open the script and look at its Deploy window: "Who has access" is set to Anyone, and you allowed it to use your calendar.');
        });
      };
      if (!first) return enter(setup.code);
      // An earlier try may have received its code and then lost the next answer. That code still works.
      return kept && kept.app === setup.app ? enter(kept.code).catch(function (err) {
        if (err.why !== 'code') throw err;
        return claim();
      }) : claim();
    },
    setupLink: function (code) {
      var link = read(LINK);
      return C.makeSetup(location.href.split('#')[0], link.app, code || link.code);
    },
    forget: function () { drop(LINK); drop(INFO); },
    saved: function () { return read(INFO); },
    keep: function (info) { write(INFO, Object.assign({}, info, { at: Date.now() })); },

    // The icon on an iPad's Home Screen keeps the setup link it was made with. Remembering
    // whose link was used (never the code itself) stops an old icon from replacing a newer code.
    used: function (code) {
      var id = code ? code.split('.')[0] : null;
      if (id) write(USED, id);
      return read(USED);
    },
    prefs: function (change) {
      var p = read(PREFS) || {};
      if (change) write(PREFS, Object.assign(p, change));
      return p;
    }
  };
})();
