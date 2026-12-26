// Plain logic for the family dashboard: dates, to-do rules, setup codes, weather words.
// Nothing in here touches the screen, so it can be tested on its own.
(function (root) {
  'use strict';

  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var DAY_LONG = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY_MS = 864e5;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---- Days. A day is a key like "2026-12-28", so clock changes never shift it. ---- */
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // The day it is in another time zone, such as back home while traveling.
  function dayIn(zone, date) {
    try {
      var part = {};
      new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).forEach(function (p) { part[p.type] = p.value; });
      return part.year + '-' + part.month + '-' + part.day;
    } catch (e) { return dayKey(date); }
  }
  function utc(key) { var p = key.split('-'); return Date.UTC(+p[0], p[1] - 1, +p[2]); }
  function addDays(key, n) { return new Date(utc(key) + n * DAY_MS).toISOString().slice(0, 10); }
  function dow(key) { return new Date(utc(key)).getUTCDay(); }
  function run(from, count) {
    var out = [];
    for (var i = 0; i < count; i++) out.push(addDays(from, i));
    return out;
  }
  function weekOf(key) { return run(addDays(key, -dow(key)), 7); }
  function monthGrid(key) { return run(weekOf(key.slice(0, 8) + '01')[0], 42); }
  function monthWindow(key) { var g = monthGrid(key); return { from: g[0], to: addDays(g[41], 1) }; }
  function nearWindow(today) {
    var w = monthWindow(today);
    var ahead = addDays(today, 15);
    return { from: w.from, to: ahead > w.to ? ahead : w.to };
  }

  /* ---- Events ---- */
  function eventDays(ev) {
    var first = ev.allDay ? ev.day : dayKey(new Date(ev.at));
    var last = ev.allDay ? ev.last : dayKey(new Date(Math.max(ev.at, ev.end - 1)));
    var out = [first];
    while (out[out.length - 1] < last && out.length < 400) out.push(addDays(out[out.length - 1], 1));
    return out;
  }
  function onDay(events, key) {
    return events.filter(function (ev) { return eventDays(ev).indexOf(key) >= 0; }).sort(function (a, b) {
      return (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.at - b.at;
    });
  }
  function nextUp(events, now, today) {
    return onDay(events, today).filter(function (ev) { return ev.allDay || ev.end > now; });
  }

  function clock(ms) {
    var d = new Date(ms), h = d.getHours(), m = d.getMinutes();
    return { text: (h % 12 || 12) + (m ? ':' + pad(m) : ''), half: h < 12 ? 'AM' : 'PM', midnight: !h && !m };
  }
  function timeText(ms) { var c = clock(ms); return c.text + ' ' + c.half; }
  function spanText(ev, key) {
    if (ev.allDay) return 'All day';
    var days = eventDays(ev), a = clock(ev.at), b = clock(ev.end);
    var starts = days[0] === key, ends = days[days.length - 1] === key;
    if (!starts && !ends) return 'All day';
    if (!starts) return 'Until ' + timeText(ev.end);
    if (!ends) return 'From ' + timeText(ev.at);
    if (ev.end <= ev.at) return timeText(ev.at);
    if (b.midnight) return timeText(ev.at) + ' to midnight';
    return (a.half === b.half ? a.text : timeText(ev.at)) + ' to ' + timeText(ev.end);
  }
  // Just the start, for narrow columns.
  function startText(ev, key) {
    var days = ev.allDay ? [] : eventDays(ev);
    return days[0] === key ? timeText(ev.at) : spanText(ev, key);
  }
  function dateText(key) { var p = key.split('-'); return MONTHS[p[1] - 1] + ' ' + (+p[2]); }
  function dayText(key, today) {
    if (key === today) return 'Today';
    if (key === addDays(today, 1)) return 'Tomorrow';
    if (key === addDays(today, -1)) return 'Yesterday';
    return DAY_NAMES[dow(key)] + ', ' + dateText(key);
  }

  /* ---- To-dos ---- */
  function todoState(t, today) {
    var done = t.days ? t.done === today : !!t.done;
    return {
      show: t.days ? t.days.indexOf(String(dow(today))) >= 0 : !t.done || t.done >= today,
      done: done,
      late: !done && !!t.due && t.due < today
    };
  }
  function sections(set, todos, today) {
    var all = set.people.map(function (p) { return { id: p.id, name: p.name, color: p.color, kind: 'person', items: [], left: 0 }; })
      .concat(set.lists.map(function (l) { return { id: l.id, name: l.name, color: '', kind: 'list', items: [], left: 0 }; }));
    var spare = all.filter(function (s) { return s.kind === 'list'; })[0] || all[0];
    todos.forEach(function (t, i) {
      var st = todoState(t, today);
      if (!st.show || !spare) return;
      var home = all.filter(function (s) { return s.id === t['for']; })[0] || spare;
      home.items.push({ todo: t, done: st.done, late: st.late, order: i });
      if (!st.done) home.left++;
    });
    // Checking something off never moves it, so a second tap can't land on its neighbor.
    all.forEach(function (s) {
      s.items.sort(function (a, b) {
        var x = a.todo.due || '9999', y = b.todo.due || '9999';
        return x < y ? -1 : x > y ? 1 : a.order - b.order;
      });
    });
    return all;
  }
  function daysText(days) {
    if (days === '0123456') return 'Every day';
    if (days === '12345') return 'Weekdays';
    if (days === '06') return 'Weekends';
    if (days.length === 1) return DAY_LONG[+days];
    return days.split('').map(function (d) { return DAY_NAMES[+d]; }).join(', ');
  }

  /* ---- Setup codes: which Google script to talk to, and this device's own code ---- */
  function makeSetup(base, app, code) { return base + '#c=' + app + '~' + code; }
  function readSetup(text) {
    var t = String(text == null ? '' : text).trim();
    var web = t.match(/^https:\/\/script\.google\.com\/(?:a\/(?:macros\/)?[^\/]+\/)?(?:macros\/)?(?:u\/\d+\/)?s\/([A-Za-z0-9_-]{20,200})\/exec(?:[?#].*)?$/);
    if (web) return { app: web[1], code: null };
    // Google shows the same thing without the address around it, as the "Deployment ID".
    if (/^AKfycb[A-Za-z0-9_-]{20,190}$/.test(t)) return { app: t, code: null };
    var hash = t.indexOf('#');
    if (hash >= 0) t = t.slice(hash + 1);
    if (t.slice(0, 2) === 'c=') t = t.slice(2);
    var own = t.match(/^([A-Za-z0-9_-]{20,200})~([a-z0-9]{8}\.[A-Za-z0-9_-]{20,100})$/);
    return own ? { app: own[1], code: own[2] } : null;
  }

  /* ---- Weather ---- */
  var SKY = {
    0: ['sun', 'Sunny', 'sun'], 1: ['sun', 'Mostly sunny', 'sun'], 2: ['partly', 'Partly cloudy', 'part'], 3: ['cloud', 'Cloudy', 'cloud'],
    45: ['fog', 'Foggy', 'cloud'], 48: ['fog', 'Freezing fog', 'cloud'],
    51: ['drizzle', 'Light drizzle', 'rain'], 53: ['drizzle', 'Drizzle', 'rain'], 55: ['drizzle', 'Heavy drizzle', 'rain'],
    56: ['sleet', 'Freezing drizzle', 'snow'], 57: ['sleet', 'Freezing drizzle', 'snow'],
    61: ['rain', 'Light rain', 'rain'], 63: ['rain', 'Rain', 'rain'], 65: ['rain', 'Heavy rain', 'rain'],
    66: ['sleet', 'Freezing rain', 'snow'], 67: ['sleet', 'Freezing rain', 'snow'],
    71: ['snow', 'Light snow', 'snow'], 73: ['snow', 'Snow', 'snow'], 75: ['snow', 'Heavy snow', 'snow'], 77: ['snow', 'Snow grains', 'snow'],
    80: ['rain', 'Rain showers', 'rain'], 81: ['rain', 'Rain showers', 'rain'], 82: ['rain', 'Heavy showers', 'rain'],
    85: ['snow', 'Snow showers', 'snow'], 86: ['snow', 'Heavy snow showers', 'snow'],
    95: ['storm', 'Thunderstorms', 'storm'], 96: ['storm', 'Thunderstorms and hail', 'storm'], 99: ['storm', 'Thunderstorms and hail', 'storm']
  };
  var AT_NIGHT = { 0: ['moon', 'Clear'], 1: ['moon', 'Mostly clear'], 2: ['partly-night', 'Partly cloudy'] };
  function skyOf(code, isDay) {
    var s = SKY[code] || ['cloud', '', 'cloud'];
    if (!isDay && AT_NIGHT[code]) s = [AT_NIGHT[code][0], AT_NIGHT[code][1], 'night'];
    return { icon: s[0], words: s[1], tone: s[2] };
  }
  function num(list, i) { var v = list && list[i]; return typeof v === 'number' ? Math.round(v) : null; }
  function readForecast(json) {
    var j = json || {}, c = j.current || {}, h = j.hourly || {}, d = j.daily || {};
    var out = { now: null, hours: [], days: {} };
    if (typeof c.temperature_2m === 'number') {
      out.now = {
        temp: Math.round(c.temperature_2m),
        feels: typeof c.apparent_temperature === 'number' ? Math.round(c.apparent_temperature) : Math.round(c.temperature_2m),
        code: c.weather_code, isDay: c.is_day !== 0, wind: Math.round(c.wind_speed_10m || 0), gust: Math.round(c.wind_gusts_10m || 0)
      };
    }
    var from = String(c.time || '').slice(0, 13);
    (h.time || []).forEach(function (t, i) {
      var temp = num(h.temperature_2m, i);
      if (temp === null || t.slice(0, 13) < from) return;
      out.hours.push({ hour: +t.slice(11, 13), temp: temp, rain: num(h.precipitation_probability, i) || 0, code: (h.weather_code || [])[i], isDay: (h.is_day || [])[i] !== 0 });
    });
    (d.time || []).forEach(function (t, i) {
      var hi = num(d.temperature_2m_max, i), lo = num(d.temperature_2m_min, i);
      if (hi === null || lo === null) return;
      out.days[t] = { hi: hi, lo: lo, rain: num(d.precipitation_probability_max, i) || 0, code: (d.weather_code || [])[i] };
    });
    return out;
  }

  /* ---- Odds and ends ---- */
  function minutes(clockText) { var p = clockText.split(':'); return p[0] * 60 + +p[1]; }
  function isNight(now, from, to) {
    var a = minutes(from), b = minutes(to);
    return a <= b ? now >= a && now < b : now >= a || now < b;
  }
  // Cells that begin like a formula get a leading ' so a spreadsheet shows them as text.
  function csv(rows) {
    return rows.map(function (row) {
      return row.map(function (cell) {
        var t = String(cell == null ? '' : cell);
        if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
        return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
      }).join(',') + '\r\n';
    }).join('');
  }

  var api = {
    DAY_NAMES: DAY_NAMES, dayKey: dayKey, dayIn: dayIn, addDays: addDays, dow: dow, weekOf: weekOf, monthGrid: monthGrid, monthWindow: monthWindow, nearWindow: nearWindow,
    eventDays: eventDays, onDay: onDay, nextUp: nextUp, timeText: timeText, spanText: spanText, startText: startText, dateText: dateText, dayText: dayText,
    todoState: todoState, sections: sections, daysText: daysText, makeSetup: makeSetup, readSetup: readSetup,
    skyOf: skyOf, readForecast: readForecast, isNight: isNight, csv: csv
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FamCore = api;
})(typeof self !== 'undefined' ? self : this);
