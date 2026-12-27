# Ridge Loop

## Play
- Quickest: open `ridge-loop.html` (the single-file version) in a current Chrome, Edge or Firefox. It needs internet for Three.js.
- This folder: it must be served, not double-clicked. Run `python3 -m http.server 8000` here, then open http://localhost:8000
- Deploy: upload the folder to any static host (GitHub Pages, Netlify, itch.io).

## Controls
| | Keyboard | Xbox controller |
|---|---|---|
| Drive | WASD or arrows, Space handbrake | RT, LT, left stick, A |
| Change car | G, then arrows and Enter | D-pad left/right, then D-pad and A |
| Full map | M, or click the minimap | View |
| Camera, reset, menu | C, R, Esc | Y, B, Menu |

## Files
| File | What it does |
|---|---|
| `index.html` | World, driving physics, menus |
| `cars.js`, `cars/` | 22 cars; `cars/cars.json` holds names, top speeds and 0-60 times |
| `traffic.js` | Mountain and city traffic, traffic lights |
| `map.js` | Minimap and full map |
| `city/city.js` | City loading and unloading, drawing, collisions |
| `city/map.json`, `city/registry.json`, `city/chunks/` | City layout (written by `gen.py`) |
| `gen.py` | Rebuilds the city layout; it overwrites hand edits to those JSON files |

## Tuning
- A car's top speed: change `mph` in `cars/cars.json` (folder version only).
- Traffic amount: `HILL` and `CITY` in `traffic.js`.
- Airtime: the `9.81*1.25` in `step()` in `index.html`.

## Add buildings
1. Put the `.glb` in `city/assets`. Keep it low-poly: far away it is drawn in full.
2. Add a line to `EXTRA` in `gen.py`.
3. Run `python3 gen.py` in this folder.

## Not done or not tested
- Hyundai Kona Limited is not in the game: its file was not attached.
- Frame rate on real hardware and a physical controller are untested (tests used headless software rendering).
- 0-60 times are estimates. Where the speed chart gave a range, the stock figure is used (Cybertruck 112, Model S Plaid 163).
- Traffic does not change lanes, so it queues behind a car stopped in its lane.
- Keep it non-commercial: several cars are CC NC. Some models are under Sketchfab Standard or "Free Standard" licences, and their files can be extracted from a web game. Check those licences before publishing.
