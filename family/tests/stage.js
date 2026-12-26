'use strict';
// A stand-in for the outside world, for browser tests: the web host, Google's
// script servers (with their real redirect and cross-site rules) and the weather
// service, all on one local HTTPS server. The script behind it is the real Code.gs.
process.env.TZ = 'America/Chicago';
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const https = require('https');
const { execFileSync } = require('child_process');
const { makeScript, midnight } = require('./google-fake.js');

// The tests borrow three packages that the site itself never uses: playwright, pngjs, jsqr.
// Install them anywhere and list their node_modules folders in TEST_MODULES.
function borrow(name) {
  for (const dir of [''].concat((process.env.TEST_MODULES || '').split(path.delimiter).filter(Boolean))) {
    try { return require(dir ? path.join(dir, name) : name); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  }
  throw new Error('Install ' + name + ' and list its node_modules folder in TEST_MODULES to run the browser tests');
}

const APP = 'AKfycbTESTONLY_0123456789-abcdefghij';
const PAGE = 'https://board.test/kids-board/family/';
const EXEC = 'https://script.google.com/macros/s/' + APP + '/exec';
const TZ = 'America/Chicago';
const at = (key, hour, min) => midnight(key, TZ) + (hour * 60 + (min || 0)) * 60000;

// A made-up family. No real names belong in this repo.
const FAMILY = {
  title: 'The Sample House',
  calendar: 'Sample Family',
  place: { name: 'Sampleton', lat: 40, lon: -100 },
  people: [
    { name: 'Alex', color: 'blue' }, { name: 'Jo', color: 'purple' },
    { name: 'Sam', color: 'red', kid: true }, { name: 'Max', color: 'green', kid: true },
    { name: 'Ann', color: 'yellow', kid: true }, { name: 'Lee', color: 'teal', kid: true }
  ],
  lists: ['Family', 'Groceries']
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.gs': 'text/plain', '.md': 'text/plain', '.txt': 'text/plain' };

function forecast(now) {
  const day = 864e5, hour = 36e5;
  const start = midnight(new Date(now).toLocaleDateString('en-CA', { timeZone: TZ }), TZ);
  const key = (ms) => new Date(ms + 12 * hour).toLocaleDateString('en-CA', { timeZone: TZ });
  const stamp = (ms) => new Date(ms).toLocaleString('sv-SE', { timeZone: TZ }).replace(' ', 'T').slice(0, 16);
  const hours = Array.from({ length: 48 }, (_, i) => start + i * hour);
  const h = (ms) => new Date(ms).getHours();
  return {
    current: { time: stamp(now), temperature_2m: 54.3, apparent_temperature: 49.8, weather_code: 0, is_day: h(now) >= 7 && h(now) < 18 ? 1 : 0, wind_speed_10m: 11.2, wind_gusts_10m: 19 },
    hourly: { time: hours.map(stamp), temperature_2m: hours.map((m) => 45 + 14 * Math.sin((h(m) - 8) / 24 * 2 * Math.PI)), precipitation_probability: hours.map((m) => (h(m) > 18 ? 45 : 0)), weather_code: hours.map((m) => (h(m) > 18 ? 61 : 1)), is_day: hours.map((m) => (h(m) >= 7 && h(m) < 18 ? 1 : 0)) },
    daily: { time: Array.from({ length: 8 }, (_, i) => key(start + i * day)), weather_code: [0, 2, 61, 3, 73, 0, 45, 95], temperature_2m_max: [61, 58, 49, 44, 31, 40, 47, 60], temperature_2m_min: [38, 41, 36, 29, 18, 20, 31, 42], precipitation_probability_max: [0, 5, 80, 20, 70, 0, 10, 60] }
  };
}

async function openStage(options) {
  const opt = Object.assign({ now: at('2026-12-28', 9), events: [], family: FAMILY }, options);
  const world = { now: opt.now, site: true, script: true, lose: '', weather: true, delay: 0, log: [], files: {} };
  const script = makeScript({
    now: () => world.now, firstRun: opt.family,
    calendars: [{ id: 'me@x', name: 'me@x', primary: true }, { id: 'fam@x', name: 'Sample Family', events: opt.events }]
  });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-stage-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=stage', '-keyout', dir + '/k.pem', '-out', dir + '/c.pem'], { stdio: 'ignore' });
  const root = path.join(__dirname, '..');
  const answers = new Map();
  const server = https.createServer({ key: fs.readFileSync(dir + '/k.pem'), cert: fs.readFileSync(dir + '/c.pem') }, (req, res) => {
    const host = req.headers.host.split(':')[0];
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const url = new URL(req.url, 'https://' + host);
      world.log.push({ host, method: req.method, path: url.pathname + url.search, type: req.headers['content-type'] || '', body, cookie: req.headers.cookie || '' });
      const open = { 'access-control-allow-origin': '*' };
      const send = (code, headers, text) => { res.writeHead(code, headers); res.end(text); };
      if (host === 'board.test') {
        if (!world.site) return req.socket.destroy();
        const rel = url.pathname.replace('/kids-board/family/', '') || 'index.html';
        if (rel in world.files) return send(200, { 'content-type': TYPES[path.extname(rel)] }, world.files[rel]);
        const file = path.join(root, rel);
        if (!url.pathname.startsWith('/kids-board/family/') || !file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, {}, 'Not found');
        return send(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }, fs.readFileSync(file));
      }
      if (host === 'script.google.com') {
        if (!world.script) return send(500, { 'content-type': 'text/html' }, '<html>Sorry, unable to open the file at this time.</html>');
        if (url.pathname !== '/macros/s/' + APP + '/exec') return send(404, { 'content-type': 'text/html' }, '<html>Not found</html>');
        if (req.method !== 'POST') return send(405, {}, ''); // Google answers no cross-site permission questions.
        const id = 'r' + answers.size;
        answers.set(id, script.postRaw(body));
        if (world.lose === JSON.parse(body).do) { // done, but the answer never arrives
          world.lose = '';
          return send(500, { 'content-type': 'text/html' }, '<html>Sorry, unable to open the file at this time.</html>');
        }
        return setTimeout(() => send(302, Object.assign({ location: 'https://script.googleusercontent.com/macros/echo?user_content_key=' + id }, open), ''), world.delay);
      }
      if (host === 'script.googleusercontent.com') return send(200, Object.assign({ 'content-type': 'application/json; charset=utf-8' }, open), answers.get(url.searchParams.get('user_content_key')));
      if (host === 'api.open-meteo.com' && world.weather === 'slow') return; // no answer yet
      if (host === 'api.open-meteo.com') return world.weather ? send(200, Object.assign({ 'content-type': 'application/json' }, open), JSON.stringify(forecast(world.now))) : send(500, open, '{"error":true}');
      if (host === 'geocoding-api.open-meteo.com') return send(200, Object.assign({ 'content-type': 'application/json' }, open), JSON.stringify({ results: [{ name: 'Exampleville', admin1: 'Kansas', country_code: 'US', latitude: 38.5, longitude: -98.1 }, { name: 'Exampleville', admin1: 'Ohio', country_code: 'US', latitude: 40.1, longitude: -82.9 }] }));
      return send(404, {}, '');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  // Every address the browser asks for leads to the server above. Nothing leaves this machine.
  const doorman = http.createServer((req, res) => { res.writeHead(502); res.end(); });
  doorman.on('connect', (req, socket) => {
    const inside = net.connect(server.address().port, '127.0.0.1', () => { socket.write('HTTP/1.1 200 OK\r\n\r\n'); inside.pipe(socket); socket.pipe(inside); });
    inside.on('error', () => socket.destroy());
    socket.on('error', () => inside.destroy());
  });
  await new Promise((r) => doorman.listen(0, '127.0.0.1', r));
  const browser = await borrow('playwright').chromium.launch({ proxy: { server: 'http://127.0.0.1:' + doorman.address().port }, args: ['--ignore-certificate-errors'] });

  // A family code made the way the owner would: the first device, then more from it.
  const first = script.post({ v: 1, do: 'claim', name: 'Test bench' });
  const ask = (action, args) => script.post(Object.assign({ v: 1, code: first.code, do: action }, args));
  ask('sync', { from: '2026-12-28', to: '2026-12-29' });
  if (opt.unclaimed) [...script.props.keys()].filter((k) => k.startsWith('d:')).forEach((k) => script.props.delete(k));
  world.log.length = 0;

  const contexts = [];
  return {
    world, script, ask, APP, PAGE, EXEC, at,
    fam: script.calendars[1],
    async page(o) {
      const p = Object.assign({ width: 1024, height: 768, dark: false, touch: true, url: PAGE, zone: TZ, init: null }, o);
      const context = p.context || await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: p.width, height: p.height }, colorScheme: p.dark ? 'dark' : 'light', hasTouch: p.touch, timezoneId: p.zone, locale: 'en-US', reducedMotion: 'reduce', deviceScaleFactor: p.scale || 1 });
      if (!p.context) { contexts.push(context); await context.clock.setFixedTime(world.now); }
      context.setDefaultTimeout(6000);
      const page = await context.newPage();
      if (p.init) await page.addInitScript(p.init);
      page.problems = [];
      page.on('pageerror', (e) => page.problems.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) && !/blocked by CORS policy/.test(m.text())) page.problems.push(m.text()); });
      await page.goto(p.url);
      return page;
    },
    async setNow(ms) { world.now = ms; for (const c of contexts) await c.clock.setFixedTime(ms); },
    link(role, more) { const d = ask('device.add', Object.assign({ name: role === 'wall' ? 'Kitchen' : 'Phone', role }, more)); return PAGE + '#c=' + APP + '~' + d.code; },
    calls() { return world.log.filter((r) => r.host === 'script.google.com').map((r) => JSON.parse(r.body)); },
    async close() { await browser.close(); doorman.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); }
  };
}

module.exports = { openStage, borrow, at, FAMILY, PAGE, APP, EXEC };
