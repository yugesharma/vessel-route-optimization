"""Weather-aware A* vs weather-blind baselines on a few voyages, for the poster.

Run from backend/:  uv run python -m scripts.make_comparison
Writes results/comparison.csv, results/comparison.md, results/comparison.png.

Three routes per voyage, all scored with the same vessel model in the same forecast:
  optimised      A* with the forecast (what the app returns)
  weather-blind  the same A* (same grid, endpoints, speeds) planned in calm water, then sailed
                 through the real forecast: the difference to "optimised" is due to weather alone
  searoute       the reference shipping-lane path at the optimised route's average speed

Voyages were picked against the 2026-12-06 00z forecast so that each storm is on the
reference path when the ship gets there. The script pins that forecast (FORECAST_DATE) so the
poster numbers stay reproducible. It reads its own copy in data/comparisonData/, because app
startup deletes older forecasts from data/weatherData/. To use another cycle, copy that cycle's
weather_<date>_7day.nc there, change FORECAST_DATE and DEPARTURE, and re-pick the voyages.
"""

import csv
import os
import matplotlib.pyplot as plt
import numpy as np
import services.environmentDataService as environmentDataService
import services.routingService as routingService
from services.routingService import RoutingService, legCost
from classes.route import Route
from classes.vessel import vsl

FORECAST_DATE = "20261206"
FORECAST_FILE = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "data",
    "comparisonData",
    f"weather_{FORECAST_DATE}_7day.nc",
)
if not os.path.exists(FORECAST_FILE):
    raise SystemExit(
        f"missing {FORECAST_FILE}: the comparison needs its own copy of that forecast"
    )
# otherwise the service loads (or downloads) today's cycle from data/weatherData/
environmentDataService.getWeatherForecast = lambda weatherDir: FORECAST_FILE
DEPARTURE = "2026-12-06T00:00"  # UTC, the cycle start
MAX_WAVE_HEIGHT = 6.0  # m, operating limit for every route
FUEL_TIME_WEIGHT = 0.5
PRICE_FUEL, PRICE_TIME = 600.0, 1700.0  # $/t, $/h: the app's defaults
routingService.SEARCH_TIMEOUT_SECONDS = 900  # offline script: allow longer than the API

# name: ((lat, lon) start, (lat, lon) end)
VOYAGES = {
    "Midway → Dutch Harbor\n(N. Pacific storm)": ((28.21, -177.38), (53.89, -166.54)),
    "St John's → Azores\n(N. Atlantic low)": ((47.56, -52.71), (37.74, -25.67)),
    "Bluff → Hobart\n(Southern Ocean)": ((-46.60, 168.35), (-42.88, 147.33)),
    "Hong Kong → Manila\n(calm control)": ((22.28, 114.17), (14.58, 120.97)),
}


class CalmWeather:
    """Stand-in forecast with no wind and no waves: the planner's only source of weather."""

    def weatherAt(self, node, t):
        return {"Hs": 0.0, "Tp": 0.0, "waveDir": 0.0, "windSpeed": 0.0, "windDir": 0.0}


def sailInForecast(parents, goalKey, env):
    """Score a planned route leg by leg in the real forecast, using the same rules as edgeCost.
    Keeps the planned speeds and timings. Returns (distNm, timeH, fuelT, nmAboveLimit, nmInfeasible)."""
    dist = timeH = fuelKg = unsafe = infeasible = 0.0
    key = goalKey
    while parents[key] is not None:
        prevKey, speed, heading, d, legT, arrival, _, _ = parents[key]
        wDep = env.weatherAt(prevKey[0], arrival - legT)
        wArr = env.weatherAt(key[0], arrival)
        if max(wDep["Hs"], wArr["Hs"]) >= MAX_WAVE_HEIGHT:
            unsafe += d
        fDep = vsl.legFuel(speed, heading, legT, wDep)
        fArr = vsl.legFuel(speed, heading, legT, wArr)
        if fDep is None or fArr is None:
            infeasible += d  # needs more than 90 % MCR: fuel for this leg is left out
        else:
            fuelKg += (fDep + fArr) / 2
        dist += d
        timeH += legT
        key = prevKey
    return dist, timeH, fuelKg / 1000, unsafe, infeasible


def runVoyage(start, end):
    s, e = (
        (start[1], start[0]),
        (end[1], end[0]),
    )  # searoute and snapToNode want (lon, lat)
    baseRoute = Route(s, e).getBaseRoute()
    svc = RoutingService(
        vsl,
        distanceWeight=1.0,
        fuelTimeWeight=FUEL_TIME_WEIGHT,
        priceFuel=PRICE_FUEL,
        priceTime=PRICE_TIME,
        maxWaveHeight=MAX_WAVE_HEIGHT,
    )
    startNode, endNode, t0 = svc.setup(baseRoute, s, e, DEPARTURE)
    env = svc.environmentDataService
    costMin = min(
        legCost(
            1,
            vsl.calmWaterFuelPerNM(v),
            1 / v,
            1.0,
            FUEL_TIME_WEIGHT,
            PRICE_FUEL,
            PRICE_TIME,
        )
        for v in vsl.speeds
    )

    optKey, _, optParents = svc.aStar(startNode, endNode, t0, vsl.speeds, costMin)
    if optKey is None:
        return None
    svc.environmentDataService = (
        CalmWeather()
    )  # same grid and endpoints, planner sees no weather
    blindKey, _, blindParents = svc.aStar(startNode, endNode, t0, vsl.speeds, costMin)
    svc.environmentDataService = env

    opt = sailInForecast(optParents, optKey, env)
    blind = sailInForecast(blindParents, blindKey, env)
    # self-check: re-scoring the optimised route must reproduce the search's own totals
    optRoute = Route(s, e, svc.reconstructPath(optParents, optKey, t0))
    assert (
        np.isclose(opt[2], optRoute.totalFuel / 1000)
        and np.isclose(opt[1], optRoute.totalTime)
        and opt[3] == 0
    )

    baseFuelKg, baseUnsafe, baseInfeasible, baseTime = svc.getBasicRouteFuel(
        baseRoute, optRoute.getAverageSpeed(), t0
    )
    sea = (
        baseRoute["properties"]["length"],
        baseTime,
        baseFuelKg / 1000,
        baseUnsafe,
        baseInfeasible,
    )
    return {"optimised": opt, "weather-blind": blind, "searoute": sea}


ROUTES = ["optimised", "weather-blind", "searoute"]
FIELDS = ["distNm", "timeH", "fuelT", "nmAboveLimit", "nmInfeasible"]


def costK(r):
    """Operating cost in $k: what the search trades off (fuel and time, both priced)."""
    return (r[2] * PRICE_FUEL + r[1] * PRICE_TIME) / 1000


COLORS = {"optimised": "#2e9e5b", "weather-blind": "#e08a2c", "searoute": "#3b6fb6"}


def main():
    results = {}
    for name, (start, end) in VOYAGES.items():
        print(f"--- {name.replace(chr(10), ' ')}")
        r = runVoyage(start, end)
        if r is None:
            print("    no feasible route, skipped")
            continue
        results[name] = r

    os.makedirs("results", exist_ok=True)
    with open("results/comparison.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["voyage", "route"] + FIELDS)
        for name, r in results.items():
            for route in ROUTES:
                w.writerow(
                    [name.replace("\n", " "), route] + [f"{v:.2f}" for v in r[route]]
                )

    md = [
        f"| Voyage | Route | Distance (nm) | Time (h) | Fuel (t) | Cost ($k) | Cost vs optimised | nm in Hs ≥ {MAX_WAVE_HEIGHT:g} m | nm > 90 % MCR |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for name, r in results.items():
        optCost = costK(r["optimised"])
        for route in ROUTES:
            d, t, fuel, unsafe, infeasible = r[route]
            lb = (
                "≥ " if infeasible > 0 else ""
            )  # infeasible legs burn no fuel in the sum: a lower bound
            delta = (
                "—"
                if route == "optimised"
                else f"{lb}{100 * (costK(r[route]) - optCost) / optCost:+.1f} %"
            )
            md.append(
                f"| {name.replace(chr(10), ' ') if route == 'optimised' else ''} | {route} | {d:.0f} | {t:.1f} | "
                f"{lb}{fuel:.1f} | {lb}{costK(r[route]):.0f} | {delta} | {unsafe:.0f} | {infeasible:.0f} |"
            )
    md.append(
        f"\nDeparture {DEPARTURE} UTC, operating limit Hs < {MAX_WAVE_HEIGHT:g} m, fuel/time weight "
        f"{FUEL_TIME_WEIGHT}, fuel ${PRICE_FUEL:.0f}/t, time ${PRICE_TIME:.0f}/h. All routes scored with the same "
        "vessel model and GEFS-Wave forecast. Weather-blind = the same A* planned in calm water. "
        "Searoute = reference lane path at the optimised route's average speed. "
        "≥: some legs need more than 90 % MCR, so the plan cannot be sailed as given; their fuel is left out "
        "and the figure is a lower bound."
    )
    open("results/comparison.md", "w").write("\n".join(md) + "\n")
    print("\n".join(md))
    plot(results)


def plot(results):
    names = list(results)
    x = np.arange(len(names))
    w = 0.26
    panels = [
        ("Operating cost ($k): fuel + time", costK),
        ("Fuel (t)", lambda r: r[2]),
        (f"Distance in Hs ≥ {MAX_WAVE_HEIGHT:g} m (nm)", lambda r: r[3]),
        ("Distance needing > 90 % MCR (nm)", lambda r: r[4]),
    ]
    fig, axes = plt.subplots(2, 2, figsize=(16, 11), constrained_layout=True)
    axes = axes.ravel()
    for p, (ax, (title, value)) in enumerate(zip(axes, panels)):
        for i, route in enumerate(ROUTES):
            for j, n in enumerate(names):
                r = results[n][route]
                lowerBound = p < 2 and r[4] > 0  # fuel/cost leave out infeasible legs
                ax.bar(
                    j + (i - 1) * w,
                    value(r),
                    w,
                    color=COLORS[route],
                    label=route if j == 0 else None,
                    hatch="//" if lowerBound else None,
                    edgecolor="white" if lowerBound else None,
                )
        ax.set_title(title, fontsize=14)
        ax.set_xticks(x, names, fontsize=9)
        ax.spines[["top", "right"]].set_visible(False)
        ax.grid(axis="y", alpha=0.3)
    axes[0].legend(frameon=False, fontsize=11)
    fig.text(
        0.5,
        -0.01,
        "Hatched: plan needs > 90 % MCR on some legs; value is a lower bound.",
        ha="center",
        fontsize=10,
    )
    fig.savefig("results/comparison.png", dpi=200, bbox_inches="tight")
    print("saved results/comparison.png")


if __name__ == "__main__":
    main()
