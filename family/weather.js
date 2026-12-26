// The weather band across the top, and the small forecast on each day.
// Weather comes straight from Open-Meteo, a free service that needs no account.
(function () {
  'use strict';
  var Fam = window.Fam, C = window.FamCore, el = Fam.el;
  var EVERY = 15 * 60 * 1000;
  var place = null, sky = C.readForecast(null), at = 0, failed = false, timer = null, busy = false;

  var CLOUD = '<path class="wx-cloud" d="M14.500 37h20.700a8 8 0 0 0 1.200-15.900A12.300 12.300 0 0 0 12.900 19.600 8.800 8.800 0 0 0 14.500 37z"/>';
  var HIGH_CLOUD = '<path class="wx-cloud" d="M14.500 31h20.700a8 8 0 0 0 1.200-15.900A12.300 12.300 0 0 0 12.900 13.600 8.800 8.800 0 0 0 14.500 31z"/>';
  var ART = {
    sun: '<circle class="wx-sun" cx="24" cy="24" r="9.500"/><path class="wx-ray" d="M24 4.500v5M24 38.500v5M4.500 24h5M38.500 24h5M10.200 10.200l3.500 3.500M34.300 34.300l3.500 3.500M10.200 37.800l3.500-3.500M34.300 13.700l3.500-3.500"/>',
    moon: '<path class="wx-moon" d="M29 6.500A18 18 0 1 0 41.500 30 14.500 14.500 0 0 1 29 6.500z"/>',
    partly: '<circle class="wx-sun" cx="17" cy="16" r="7"/><path class="wx-ray" d="M17 2.500v3M3.500 16h3M7.500 6.500l2.100 2.100M26.500 6.500l-2.100 2.100"/><g transform="translate(5 5)">' + CLOUD.replace('M14.500 37', 'M14.500 35') + '</g>',
    'partly-night': '<path class="wx-moon" d="M19 3.500A11 11 0 1 0 27 17 9 9 0 0 1 19 3.500z"/><g transform="translate(5 5)">' + CLOUD.replace('M14.500 37', 'M14.500 35') + '</g>',
    cloud: CLOUD,
    fog: HIGH_CLOUD + '<path class="wx-line" d="M9 37h30M14 43h20"/>',
    drizzle: HIGH_CLOUD + '<path class="wx-drop" d="M16 37v2.500M24 37v2.500M32 37v2.500"/>',
    rain: HIGH_CLOUD + '<path class="wx-drop" d="M17 36l-2.500 7M25 36l-2.500 7M33 36l-2.500 7"/>',
    sleet: HIGH_CLOUD + '<path class="wx-drop" d="M16.500 36l-2 6M32.500 36l-2 6"/><circle class="wx-flake" cx="24" cy="39.500" r="2.300"/>',
    snow: HIGH_CLOUD + '<g class="wx-flake"><circle cx="15.500" cy="37.500" r="2.200"/><circle cx="24" cy="41.500" r="2.200"/><circle cx="32.500" cy="37.500" r="2.200"/></g>',
    storm: HIGH_CLOUD + '<path class="wx-bolt" d="M26 29l-8.500 10h6L21 46.500l9.500-11h-6L28 29z"/>'
  };
  function picture(name) {
    var holder = document.createElement('template');
    holder.innerHTML = '<svg viewBox="0 0 48 48" class="wx" aria-hidden="true" focusable="false">' + ART[name] + '</svg>';
    return holder.content.firstChild;
  }

  function load() {
    if (!place || busy || document.hidden) return;
    busy = true;
    var stop = new AbortController(), limit = setTimeout(function () { stop.abort(); }, 20000);
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + place.lat + '&longitude=' + place.lon +
      '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_gusts_10m' +
      '&hourly=temperature_2m,precipitation_probability,weather_code,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=8';
    fetch(url, { cache: 'no-store', signal: stop.signal }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (json) {
      var fresh = C.readForecast(json);
      if (!fresh.now) throw new Error('No weather in the answer');
      sky = fresh;
      at = Date.now();
      failed = false;
    }).catch(function () { failed = true; }).then(function () {
      clearTimeout(limit);
      busy = false;
      Fam.redraw();
    });
  }

  function hourText(h) { return (h % 12 || 12) + (h < 12 ? ' AM' : ' PM'); }

  Fam.weather = {
    // Called after every refresh. Only fetches when the place changed or the weather is old.
    start: function (where) {
      var moved = JSON.stringify(where) !== JSON.stringify(place);
      place = where;
      if (moved) { sky = C.readForecast(null); at = 0; }
      if (moved || Date.now() - at >= EVERY) load();
      if (!timer) timer = setInterval(function () { if (Date.now() - at >= EVERY - 5000) load(); }, 60000);
    },
    stop: function () {
      clearInterval(timer);
      timer = place = null;
      sky = C.readForecast(null);
    },
    day: function (key) {
      var d = sky.days[key];
      if (!d) return null;
      var s = C.skyOf(d.code, true);
      return el('div', { class: 'day-sky', title: s.words }, picture(s.icon), el('b', { text: d.hi + '°' }), el('span', { text: d.lo + '°' }));
    },
    draw: function (box, today, corner) {
      var now = sky.now, d = sky.days[today], s = now ? C.skyOf(now.code, now.isDay) : null, clock = new Date();
      var kids = [el('div', { class: 'when' },
        el('p', { class: 'clock', text: C.timeText(clock.getTime()).replace(/^(\d+) /, '$1:00 ') }),
        el('p', { class: 'date', text: clock.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) }))];
      if (now) {
        kids.push(el('div', { class: 'now' }, picture(s.icon), el('p', { class: 'temp', text: now.temp + '°' }),
          el('div', { class: 'facts' }, el('p', { class: 'words', text: s.words }),
            el('p', { class: 'nums' }, el('span', { text: 'Feels like ' + now.feels + '°' }), d ? [el('span', { text: 'High ' + d.hi + '°' }), el('span', { text: 'Low ' + d.lo + '°' }), el('span', { text: 'Rain ' + d.rain + '%' })] : null,
              el('span', { text: 'Wind ' + now.wind + ' mph' })),
            Date.now() - at > 2 * 3600000 ? el('p', { class: 'old', text: 'Weather from ' + C.timeText(at) }) : null)));
        kids.push(el('ol', { class: 'hours', 'aria-label': 'Coming hours', 'data-scroll': 'hours' }, sky.hours.slice(1, 13).map(function (h) {
          return el('li', null, el('span', { class: 'hr', text: hourText(h.hour) }), picture(C.skyOf(h.code, h.isDay).icon), el('b', { text: h.temp + '°' }), el('span', { class: 'wet', text: h.rain >= 20 ? h.rain + '%' : '' }));
        })));
      } else {
        kids.push(el('p', { class: 'facts', text: !place ? 'Choose a town in Settings to see the weather.' : failed ? "The weather isn't loading. It will keep trying." : 'Getting the weather' }));
      }
      kids.push(corner);
      box.className = 'sky tone-' + (s ? s.tone : 'sun');
      Fam.swap(box, kids);
    }
  };
})();
