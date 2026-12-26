'use strict';
// Stand-ins for the Google services the private script uses. Tests only.
// They follow Google's documented behavior: all-day end dates are exclusive,
// every repeat of an event shares one id, properties and cache have size limits.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCRIPT = path.join(__dirname, '..', 'google-script', 'Code.gs');

function wall(ms, tz) {
  const parts = {};
  new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(ms)).forEach((p) => { parts[p.type] = p.value; });
  return parts;
}
function offset(ms, tz) {
  const p = wall(ms, tz);
  return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
function midnight(key, tz) {
  const [y, m, d] = key.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let ms = guess - offset(guess, tz);
  ms = guess - offset(ms, tz);
  return ms;
}
function format(date, tz, pattern) {
  const p = wall(date.getTime(), tz);
  return pattern.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day)
    .replace('HH', p.hour).replace('mm', p.minute);
}

function makeScript(options) {
  const opt = Object.assign({ tz: 'America/Chicago', scriptTz: null, now: () => Date.now(), calendars: [], firstRun: null, source: null }, options);
  const scriptTz = opt.scriptTz || opt.tz;
  const now = typeof opt.now === 'function' ? opt.now : () => opt.now;
  const props = new Map();
  const cache = new Map();
  const locks = { held: 0, before: null };
  const calendars = opt.calendars.map((c) => Object.assign({ owned: true, primary: false, tz: opt.tz, events: [], broken: false }, c));
  let nextId = 1;

  class Clock extends Date {
    constructor(...a) { if (a.length) super(...a); else super(now()); }
    static now() { return now(); }
  }

  const event = (cal, e) => {
    const check = () => { if (cal.broken) throw new Error('Service error: Calendar'); };
    const allDay = () => { if (!e.from) throw new Error('The event is not an all-day event.'); };
    return {
      getId: () => e.id,
      getTitle: () => { check(); return e.title; },
      getLocation: () => e.where || '',
      getDescription: () => e.note || '',
      isAllDayEvent: () => !!e.from,
      isRecurringEvent: () => !!e.rep,
      getVisibility: () => ({ toString: () => e.visibility || 'DEFAULT' }),
      getStartTime: () => new Date(e.from ? midnight(e.from, cal.tz) : e.start),
      getEndTime: () => new Date(e.from ? midnight(e.to, cal.tz) : e.end),
      getAllDayStartDate: () => { allDay(); return new Date(midnight(e.from, scriptTz)); },
      getAllDayEndDate: () => { allDay(); return new Date(midnight(e.to, scriptTz)); },
      setTitle: (t) => { check(); e.title = t; },
      setLocation: (t) => { check(); e.where = t; },
      setTime: (a, b) => { check(); delete e.from; delete e.to; e.start = a.getTime(); e.end = b.getTime(); },
      setAllDayDate: (a) => { check(); delete e.start; delete e.end; e.from = format(a, scriptTz, 'yyyy-MM-dd'); e.to = format(new Date(a.getTime() + 864e5), scriptTz, 'yyyy-MM-dd'); },
      // Google's page does not say whether this end date counts, so tests try both.
      setAllDayDates: (a, b) => { check(); delete e.start; delete e.end; e.from = format(a, scriptTz, 'yyyy-MM-dd'); e.to = format(new Date(b.getTime() + (opt.endCounts ? 864e5 : 0)), scriptTz, 'yyyy-MM-dd'); },
      deleteEvent: () => { check(); cal.events.splice(cal.events.indexOf(e), 1); }
    };
  };
  const calendar = (cal) => ({
    getId: () => cal.id,
    getName: () => cal.name,
    getTimeZone: () => cal.tz,
    isOwnedByMe: () => cal.owned,
    isMyPrimaryCalendar: () => cal.primary,
    getEvents: (a, b) => {
      if (cal.broken) throw new Error('Service error: Calendar');
      cal.reads = (cal.reads || 0) + 1;
      return cal.events.filter((e) => {
        const s = e.from ? midnight(e.from, cal.tz) : e.start;
        const t = e.from ? midnight(e.to, cal.tz) : e.end;
        return s < b.getTime() && t > a.getTime();
      }).map((e) => event(cal, e));
    },
    getEventById: (id) => {
      if (cal.broken) throw new Error('Service error: Calendar');
      const e = cal.events.find((x) => x.id === id);
      return e ? event(cal, e) : null;
    },
    createEvent: (title, a, b, o) => {
      if (cal.broken) throw new Error('Service error: Calendar');
      const e = { id: 'new' + (nextId++) + '@google.com', title, start: a.getTime(), end: b.getTime(), where: (o && o.location) || '' };
      cal.events.push(e);
      return event(cal, e);
    },
    createAllDayEvent: (title, a, b, o) => {
      if (cal.broken) throw new Error('Service error: Calendar');
      const e = { id: 'new' + (nextId++) + '@google.com', title, from: format(a, scriptTz, 'yyyy-MM-dd'), to: format(b, scriptTz, 'yyyy-MM-dd'), where: (o && o.location) || '' };
      cal.events.push(e);
      return event(cal, e);
    }
  });

  const google = {
    Date: Clock,
    CalendarApp: {
      getAllCalendars: () => calendars.map(calendar),
      getCalendarById: (id) => { const c = calendars.find((x) => x.id === id); return c ? calendar(c) : null; },
      getDefaultCalendar: () => calendar(calendars.find((c) => c.primary) || calendars[0])
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        getProperties: () => Object.fromEntries(props),
        setProperty: (k, v) => {
          if (typeof v !== 'string') throw new Error('Property values must be text');
          if (Buffer.byteLength(v) > 9 * 1024) throw new Error('Argument too large: value');
          props.set(k, v);
        },
        deleteProperty: (k) => { props.delete(k); }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => { const hit = cache.get(k); return hit && hit.until > now() ? hit.v : null; },
        put: (k, v, s) => {
          if (k.length > 250) throw new Error('Argument too large: key');
          if (Buffer.byteLength(v) > 100 * 1024) throw new Error('Argument too large: value');
          cache.set(k, { v, until: now() + s * 1000 });
        }
      })
    },
    LockService: { getScriptLock: () => ({ waitLock: () => { if (locks.before) locks.before(); if (locks.held) throw new Error('Lock timeout'); locks.held++; }, releaseLock: () => { locks.held = Math.max(0, locks.held - 1); } }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (alg, text) => Array.from(new Int8Array(crypto.createHash(alg).update(text, 'utf8').digest())),
      base64EncodeWebSafe: (bytes) => Buffer.from(Int8Array.from(bytes).buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      formatDate: format,
      parseDate: (text, tz) => new Date(midnight(text, tz))
    },
    Session: { getScriptTimeZone: () => scriptTz },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => { const out = { text, setMimeType: (m) => { out.mime = m; return out; } }; return out; }
    },
    HtmlService: { createHtmlOutput: (html) => { const out = { html, setTitle: (t) => { out.title = t; return out; } }; return out; } },
    console: { log: () => {}, error: () => {}, warn: () => {} }
  };

  let source = opt.source || fs.readFileSync(SCRIPT, 'utf8');
  if (opt.firstRun) {
    const filled = source.replace(/var FIRST_RUN = \{\};/, () => 'var FIRST_RUN = ' + JSON.stringify(opt.firstRun) + ';');
    if (filled === source) throw new Error('FIRST_RUN block not found');
    source = filled;
  }
  const names = Object.keys(google);
  const built = new Function(...names, source + '\nreturn {doPost: doPost, doGet: doGet, allowOneMoreDevice: allowOneMoreDevice, checkUp: checkUp};')(...names.map((n) => google[n]));

  const postRaw = (text) => {
    const held = locks.held;
    const out = built.doPost({ postData: { contents: text, type: 'text/plain' } });
    if (out.mime !== 'application/json') throw new Error('Reply was not JSON');
    if (locks.held !== held) throw new Error('A lock was left on');
    return out.text;
  };
  return {
    post: (body) => JSON.parse(postRaw(JSON.stringify(body))),
    postRaw, props, calendars, locks,
    doGet: () => built.doGet({}),
    allowOneMoreDevice: built.allowOneMoreDevice,
    checkUp: built.checkUp
  };
}

module.exports = { makeScript, midnight, format };
