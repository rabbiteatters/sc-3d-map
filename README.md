# Star Citizen 3D map

Interactive map of the Stanton, Pyro, and Nyx star systems.

This is an unofficial fan site. It is not affiliated with Cloud Imperium Rights or Roberts Space Industries. Made by the community.

## What the map shows

- Stars, planets, moons, belts, cities, stations, outposts, and other catalogued locations
- A Hide locations control that collapses the left sidebar so the map can use that space, and shows the sidebar again
- Original marker icons for community types that match a public reference: points of interest use a diamond, space stations and `Manmade_VisibleOnInteraction` stations use a bracket frame with a short bar on each side, outposts and facilities use a partial hexagon, landing zones use a closed hexagon, and `Asteroid_ValidQT` locations use a simple dot. Outposts and facilities are listed by default. A base with no community position stays in the list and is marked position unavailable. Hidden community locations stay behind the hidden filter. The `Manmade` type mixes stations with comm arrays, gateways, and other structures, so those markers stay as spheres. This snapshot has no guild hall location type, so no guild hall icon is assigned. Icons are drawn in the app and are not copied game art.
- Orbit circles for planets and moons that have a community position and a positioned parent. Each circle is centered on the parent and passes through the body's current position. Bodies without a position get no circle.
- RSI Galactapedia lore and Ark Starmap fields where those sources publish them
- Community meter positions from the Star Citizen Wiki API, game version `4.10.3-LIVE.13165946`
- Facility floorplans only when a real reusable plan exists. None met that test, so each facility says the floorplan is unavailable.

RSI does not publish in-system meter coordinates, a current amenity catalog, or facility floorplans. Missing values are shown as unavailable. Official RSI images are linked from the source pages and are not copied into this app.

## Run

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

The production build uses the base path `/sc-3d-map/` so it can be served from the project GitHub Pages URL.

## Data

`public/data/map.json` is a static snapshot. The browser does not call RSI endpoints.

- RSI Galactapedia article pages, retrieved 23 December 2026
- Ark Starmap snapshot in `data/rsi-starmap-snapshot.json`
- Star Citizen Wiki API location and position endpoints

`python3 scripts/build_map_data.py` rebuilds the snapshot when the local wiki captures are present.

## Floorplans

RSI does not publish facility floorplans. Community maps were checked and not included: some files had no reusable license, and the wiki image titled as an Onyx research-wing floor plan is a level directory sign rather than a floor plan. The app says floorplans are unavailable instead of drawing plans.
