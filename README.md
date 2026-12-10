# Vessel Route Optimization

A weather-routing web app for ships. Pick two points on the ocean and a departure time; it returns the route that minimises a blend of fuel cost, time cost and distance, using the current 7-day wave and wind forecast, and draws the search on the map as it runs.

## Team

- Henry Graves
- Yugesh Sharma

## What it does

- Finds a land-avoiding reference route between any two sea points, then searches a 300 nm corridor around it for a cheaper one.
- Runs a time-dependent A\* search over the 0.25° NOAA GEFS-Wave forecast grid (3-hourly, 7 days). Each move picks a heading and one of five speeds (6 to 14 kn), so the route can slow down, speed up or go around bad weather.
- Prices every leg with a vessel model: Holtrop-Mennen calm-water resistance, added resistance in waves (SNNM, ITTC 7.5-04-01-01.1) and wind resistance (Park et al. 2024), converted to engine power and fuel burned.
- Lets users adjust the fuel-versus-time cost weighting and maximum significant wave height (default 8 m). Rejects legs at or above the selected wave limit or requiring power above 90 % of engine MCR.
- Streams explored nodes and the current best path to the browser over a WebSocket, and shows the wave forecast as a map overlay with a forecast-hour slider and vessel position along the optimised route.
- Reports distance, time, fuel and average speed for the optimised route, comparing it with the reference route or the previous optimised route after recalculation.
- Exports reference and optimised route waypoints in RTZ 1.2 format.

The vessel is the KVLCC2 tanker (320 m), a standard published hull. Fuel prices and time-charter rates are defaults in the code.

## How it works

```
start, end, departure time
   -> reference sea route (searoute)
   -> corridor polygon (300 nm buffer) + bounding box
   -> crop the global forecast and sea mask to the box
   -> valid nodes: inside corridor AND sea AND wave data at every step
   -> A* over (grid node, 3 h time bin) states
        edge cost = distance + fuel cost + time cost, from the vessel model and the weather at both ends of the leg
        heuristic = geodesic distance x cheapest calm-water cost per nm
   -> backtrack -> legs with speed, heading, arrival time and fuel
```

The state includes arrival time because the cost of leaving a node depends on when the ship gets there. Wave and wind resistance are floored at zero, so no leg is cheaper than calm water and the heuristic never overestimates.

## Stack

| Part | Tools |
|---|---|
| Backend | Python, FastAPI, WebSockets, xarray, cfgrib, NumPy, shapely, pyproj, searoute |
| Frontend | React, TypeScript, Vite, Leaflet (react-leaflet) |
| Data | NOAA GEFS-Wave 0.25° (NOMADS), control member: wave height, period, direction, wind speed, wind direction |
| Tests | pytest, Vitest |

## Project structure

```text
vessel-route-optimization/
├── README.md
├── test_results.txt
├── backend/
│   ├── main.py                         # FastAPI and WebSocket endpoints
│   ├── pyproject.toml
│   ├── uv.lock
│   ├── PROJECT.md
│   ├── classes/
│   │   ├── navGrid.py
│   │   ├── route.py
│   │   └── vessel.py
│   ├── services/
│   │   ├── environmentDataService.py
│   │   ├── geographicDataService.py
│   │   └── routingService.py
│   ├── resistance/
│   │   ├── calmWaterResistance.py
│   │   ├── waveAddedResistance.py
│   │   └── windResistance.py
│   ├── scripts/
│   │   ├── evaluate_time_for_algorithm.py
│   │   └── seeWeatherData.py
│   ├── data/
│   │   └── geographicData/
│   │       └── sea_mask_0.25deg.nc
│   └── tests/
│       ├── conftest.py
│       ├── test_astar.py
│       ├── test_resistance.py
│       └── system/
│           ├── test_01_route_geometry.py
│           ├── test_02_environmental_data.py
│           └── test_03_route_optimization.py
└── frontend/
    ├── package.json
    ├── package-lock.json
    ├── vite.config.ts
    ├── public/
    ├── src/
    │   ├── main.tsx
    │   ├── App.tsx
    │   ├── api.ts
    │   ├── App.css
    │   ├── index.css
    │   ├── components/
    │   │   ├── AnimatedBoat.tsx
    │   │   ├── Legend.tsx
    │   │   ├── MapView.tsx
    │   │   ├── ResultsSidebar.tsx
    │   │   ├── RoutePreferences.tsx
    │   │   ├── Sidebar.tsx
    │   │   └── WeatherSlider.tsx
    │   └── utils/
    │       ├── DownloadRoute.ts
    │       └── TrackShip.ts
    └── tests/
        └── system/
            └── DownloadRoute.test.ts
```

## Run it

Requirements: Python 3.14+, uv, Node.js

**Backend**

Place the separately provided `.env` file in the `backend/` directory before starting the backend. This file contains the Geoapify API key used for place-name search and is not included in the repository.

```bash
cd backend
uv sync
uv run fastapi dev main.py                 # http://localhost:8000
```

The repository includes the precomputed 0.25° NetCDF sea mask at `backend/data/geographicData/sea_mask_0.25deg.nc`. It represents sea and land on the weather grid and uses Natural Earth 1:10m land data (https://www.naturalearthdata.com/). No separate sea mask download or generation is required. Place-name search uses Geoapify, configured through `backend/.env`.

On first start each day the backend downloads that day's 00z forecast (57 GRIB2 files), combines them into one NetCDF file and renders the wave overlays. This requires internet access and can take several minutes; later starts reuse the files. Wait for weather initialization to complete before generating routes. If the current day's forecast is not yet available from NOAA, retry once it is published.

**Frontend** (in a separate terminal, from the repository root)

```bash
cd frontend
npm ci
npm run dev                                # http://localhost:5173
```

Once both servers are running, open http://localhost:5173 in your browser. Click the map (or search by name) to set the start and end points, choose a departure time inside the forecast window, and press calculate.

## API

| Endpoint | Purpose |
|---|---|
| `GET /baseRoute` | Reference sea route between two points (GeoJSON) |
| `POST /optimizedRoute` | Optimised route as a list of legs |
| `WS /ws/route` | Same search, streaming progress then the result |
| `GET /geocode` | Place name to coordinates |
| `GET /overlays` | Forecast date and valid hours of the wave overlays |

## Tests

### Backend (pytest)

From the repository root, start the backend once and wait for the forecast download to finish. The system tests use controlled calm, moderate and storm weather fixtures generated from a saved forecast; generate them before running the suite:

```bash
cd backend
uv sync
PYTHONPATH=. uv run python tests/conftest.py
uv run pytest
```

To run only the backend system tests: `uv run pytest tests/system`.

Unit tests cover A* search, search timeout, route metric calculations, identical start and destination handling, leg cost, neighbor selection and distance, calm-water resistance, JONSWAP spectrum, SNNM transfer, wave added resistance and wind resistance.

- Calm-water resistance matches the published Holtrop-Mennen worked example within 1 %.
- Wave added resistance calculations match the ones in the research paper for correctness.
- A leg above 90 % MCR is rejected; negative added wave resistance is floored at zero.
- Wind resistance is positive in a head wind, negative in a following wind and symmetric port/starboard; a tailwind never makes a leg cheaper than calm water.
- A\* on a small grid goes straight in calm weather and routes around a block of high waves.

- Route distance, duration, fuel consumption and average speed are checked against reconstructed route legs, geodesic distance and selected speeds.
- A route with identical start and destination points returns zero distance, duration, fuel consumption and average speed.

Backend system tests cover:

| Test | Coverage |
|---|---|
| ST-01 | Route generation between ocean coordinates |
| ST-02 | Land avoidance at route points and sampled segments |
| ST-03 | Consistent weather retrieval from a saved forecast |
| ST-04 | Weather-dependent optimization and route metric totals |
| ST-05 | Fuel versus time preference recalculation |
| ST-06 | Maximum wave height preference recalculation |
| ST-07 | No feasible route handling |
| ST-08 | WebSocket search timeout handling |

The backend suite contains 22 tests (14 unit tests and 8 system tests).

### Frontend (Vitest)

From the repository root:

```bash
cd frontend
npm ci
npm test
npm run build
```

ST-09 (`frontend/tests/system/DownloadRoute.test.ts`) contains three automated cases: reference route RTZ export, optimised route RTZ export, and longitude normalization. The tests check XML structure, waypoint coordinates, filenames and browser download behavior using mocks. They do not require a running backend.

Final automated verification was completed on December 9, 2026. All 25 automated tests passed (14 backend unit tests, 8 backend system tests and 3 frontend test cases). The frontend production build also succeeded. The complete automated test report, including individual test results and dependency warnings, is available in [test_results.txt](./test_results.txt). An additional HTML report of the backend tests is available in [test_report.html](./backend/results/test_report.html).

### User acceptance testing

All 15 user acceptance tests passed following corrective changes and retesting. Manual testing covered application startup, location selection, departure time, route preferences, route generation, route comparison, recalculation, weather visualization, vessel tracking, RTZ export, invalid input handling, no feasible route handling and returning to the voyage planner. Detailed test procedures and results are documented in the project Test Plan.

## Limitations

- One generic hull and one forecast member; no currents.
- Weather is taken at the nearest forecast step, and voyages longer than 7 days reuse the last step.
- Very long or difficult voyages may exceed the 240-second search limit. A timeout does not establish that no feasible route exists.
- User-selected locations may be snapped to the nearest marine routing network endpoints. Inland locations may therefore be relocated to distant navigable waters.

## Future work

- Update dependencies to address reported npm security advisories and Python dependency warnings; review React state updates in the boat animation and weather slider (four remaining ESLint errors).
- Review concurrent request handling, isolate mutable vessel state where needed, and ensure resistance lookup tables can be safely shared across simultaneous requests.
- Extend routing to multiple vessel models, ocean currents and ensemble-based forecast uncertainty.
- Implement adaptive search termination to identify unproductive route searches earlier without prematurely terminating potentially feasible routes.
- Improve endpoint validation by limiting the allowable distance between user-selected locations and their corresponding marine routing network endpoints.

## References

- Holtrop, J. and Mennen, G.G.J. (1982). An approximate power prediction method.
- ITTC Recommended Procedure 7.5-04-01-01.1 (2024), Appendix G: SNNM added resistance in waves.
- Park et al. (2024). J. Mar. Sci. Eng. 12, 1694: wind resistance coefficients.
- SIMMAN 2014: KVLCC2 particulars.
