# Family dashboard

Weather, the family calendar and to-dos on one screen, for iPhone, iPad and Mac.

This folder is the public half. It holds no names, events, to-dos, codes or addresses. All of that lives in a small Google script in the owner's own Google account, which answers only to devices with a working code.

Add `#demo` to the address to see it with a made-up family, or `#demo-wall` for the wall screen version.

| File | Job |
|---|---|
| `index.html`, `style.css` | The page and its look |
| `core.js` | Dates, to-do rules, setup codes, weather words |
| `kit.js` | Page elements, person magnets, icons, panels |
| `link.js` | Talks to the private script and keeps this device's code |
| `weather.js`, `views.js`, `forms.js` | The weather band, the calendar and to-dos, everything that opens in a panel |
| `app.js` | Start-up, connecting, refreshing, wall screens |
| `google-script/Code.gs` | The private half, without anyone's details filled in |
| `demo.js`, `qr.js`, `oops.js` | The demo, the QR code maker, the line that shows a broken script |

## Changing it

- It has to run on an iPad stuck on iPadOS 15 (Safari 15). No newer CSS or JavaScript, no big libraries.
- After any change to the page, raise the number in three places: `data-version` and every `?v=` in `index.html`, and `version.json`. Screens that are left on then reload themselves within an hour or so.
- After any change to `Code.gs`, the owner pastes it over the old one in Google and publishes a new version of the same deployment, which keeps the address.
- Never put family details in this folder, sample data included.

## Tests

    npm install --prefix /tmp/tools playwright pngjs jsqr
    TEST_MODULES=/tmp/tools/node_modules node --test family/tests/*.test.js

The browser tests run the real `Code.gs` against stand-ins for Google Calendar and the weather service. Nothing leaves the machine.

Lettering: Fredoka, SIL Open Font License (`fonts/OFL.txt`). Weather: Open-Meteo.com.
