import numpy as np
import pytest
import services.routingService as RouteCalculation
from classes.navGrid import NavGrid
from services.routingService import legCost, RoutingService, RouteSearchTimeout
from classes.vessel import Vessel, SternShape
from classes.route import Route
from services.routingService import geod


class FakeWeather:
    def __init__(self, badWeatherNodes):
        self.badWeatherNodes = badWeatherNodes

    def weatherAt(self, node, time):
        if node in self.badWeatherNodes:
            return {"Hs": 15, "Tp": 10, "waveDir": 90, "windSpeed": 0, "windDir": 0}
        return {"Hs": 0, "Tp": 0, "waveDir": 0, "windSpeed": 0, "windDir": 0}


def run_astar(start, goal, badWeatherNodes, n=7, returnSearch=False):
    navGrid = NavGrid()
    navGrid.latitudes = 1 - np.arange(n) * 0.25
    navGrid.longitudes = np.arange(n) * 0.25
    navGrid.validNodes = set(map(tuple, np.argwhere(np.ones((n, n))).tolist()))

    speeds = [6, 8, 12]
    weather = FakeWeather(badWeatherNodes)
    testVessel = Vessel(
        L=205.0,
        B=32.0,
        draft=10,
        TF=10,
        TA=10,
        CB=37500 / 205 / 32 / 10,
        CM=0.980,
        lcb=-0.75,
        CWP=0.750,
        ABT=20,
        hB=4,
        AT=16,
        Cstern=SternShape.U_SHAPED_HOGNER,
        # below values not in the original paper, but are needed for the calculation
        kyy=0.25,
        LE=60.0,
        eta=0.70,
        sfoc=175.0,
        mcrKw=27000.0,
        speeds=[6, 8, 10, 12, 14],
    )

    costMin = min(
        legCost(
            1, testVessel.calmWaterFuelPerNM(speed), 1 / speed, 1, 0.5, 600.0, 1700.0
        )
        for speed in speeds
    )

    service = RoutingService(testVessel)
    service.navGrid = navGrid
    service.environmentDataService = weather
    service.timeBinSize = 1
    key, _, parents = service.aStar(start, goal, 0, speeds, costMin)
    if returnSearch:
        return key, parents, service
    path = []
    while key is not None:
        path.append(key[0])
        key = parents[key] and parents[key][0]

    return path[::-1]


def test_astar_avoids_bad_weather_and_goes_straight_in_calm():
    badWeatherNodes = {
        (2, 2),
        (2, 3),
        (2, 4),
        (3, 2),
        (3, 3),
        (3, 4),
        (3, 5),
        (4, 2),
        (4, 3),
        (4, 4),
    }
    badWeatherPath = run_astar((3, 0), (3, 6), badWeatherNodes)
    print("badWeatherPath:", badWeatherPath)
    assert not set(badWeatherPath) & badWeatherNodes
    calmWeatherPath = run_astar((3, 0), (3, 6), set())
    print("calmWeatherPath:", calmWeatherPath)
    assert all(i == 3 for (i, _) in calmWeatherPath)
    assert calmWeatherPath[0] == (3, 0)
    assert calmWeatherPath[-1] == (3, 6)
    assert badWeatherPath[0] == (3, 0)
    assert badWeatherPath[-1] == (3, 6)


def test_astar_raises_timeout_when_time_limit_exceeded(monkeypatch):
    monkeypatch.setattr(RouteCalculation, "SEARCH_TIMEOUT_SECONDS", 0)

    with pytest.raises(RouteSearchTimeout):
        run_astar((3, 0), (3, 6), set())


def test_route_totals_match_legs_and_geodesic_distance():
    key, parents, service = run_astar(
        (3, 0), (3, 6), {(2, 2), (3, 2), (3, 3), (4, 3)}, returnSearch=True
    )
    legs = service.reconstructPath(parents, key, 0)
    route = Route(None, None, legs)

    assert route.totalTime == pytest.approx(legs[-1]["arrivalTime"])
    geodNm = sum(
        geod.inv(a["lon"], a["lat"], b["lon"], b["lat"])[2] / 1852
        for a, b in zip(legs, legs[1:])
    )
    assert route.totalDistance == pytest.approx(geodNm)
    assert (
        route.totalFuel == pytest.approx(sum(l["fuelKg"] for l in legs[1:]))
        and route.totalFuel > 0
    )
    used = [l["speedKn"] for l in legs[1:]]
    assert min(used) - 1e-9 <= route.getAverageSpeed() <= max(used) + 1e-9


def test_route_totals_are_zero_when_start_is_goal():
    start = [
        {
            "lat": 0,
            "lon": 0,
            "speedKn": None,
            "headingDeg": None,
            "arrivalTime": 5,
            "distNm": 0.0,
            "timeH": 0.0,
            "fuelKg": 0.0,
        }
    ]
    route = Route(None, None, start)
    assert (
        route.totalDistance,
        route.totalTime,
        route.totalFuel,
        route.getAverageSpeed(),
    ) == (0.0, 0.0, 0.0, 0.0)


def test_leg_cost_weights_priced_fuel_and_time():
    distanceNm = 100
    fuelKg = 2000
    timeH = 10
    distanceWeight = 1.0
    priceFuel = 600.0
    priceTime = 1700.0

    assert legCost(
        distanceNm, fuelKg, timeH, distanceWeight, 0.0, priceFuel, priceTime
    ) == pytest.approx(1300.0)
    assert legCost(
        distanceNm, fuelKg, timeH, distanceWeight, 1.0, priceFuel, priceTime
    ) == pytest.approx(17100.0)
    assert legCost(
        distanceNm, fuelKg, timeH, distanceWeight, 0.5, priceFuel, priceTime
    ) == pytest.approx(9200.0)


def test_neighbors_center_has_8_and_corner_has_3():
    navGrid = NavGrid()
    navGrid.latitudes = np.array([1.0, 0.5, 0.0])
    navGrid.longitudes = np.array([0.0, 0.5, 1.0])

    navGrid.validNodes = {(i, j) for i in range(3) for j in range(3)}

    speeds = [10]

    # center node should have 8 neighbors
    service = RoutingService(None)
    service.navGrid = navGrid
    moves = service.neighbors((1, 1), 0, speeds)
    assert len(moves) == 8

    # corner node should have 3 neighbors
    moves = service.neighbors((0, 0), 0, speeds)
    assert len(moves) == 3


def test_neighbor_move_distance_heading_and_time():
    navGrid = NavGrid()
    navGrid.latitudes = np.array([0.0])
    navGrid.longitudes = np.array([0.0, 1.0])
    navGrid.validNodes = {(0, 0), (0, 1)}

    service = RoutingService(None)
    service.navGrid = navGrid
    moves = service.neighbors((0, 0), 0, [10])

    assert len(moves) == 1

    node, speed, heading, distance, timeH, arrivalTime = moves[0]

    assert node == (0, 1)
    assert speed == 10
    assert distance == pytest.approx(60.108, rel=0.001)
    assert heading == pytest.approx(90)
    assert timeH == pytest.approx(6.0108, rel=0.001)
    assert arrivalTime == pytest.approx(timeH)


if __name__ == "__main__":
    test_astar_avoids_bad_weather_and_goes_straight_in_calm()
    test_astar_raises_timeout_when_time_limit_exceeded(pytest.MonkeyPatch())
    test_leg_cost_weights_priced_fuel_and_time()
    test_neighbors_center_has_8_and_corner_has_3()
    test_neighbor_move_distance_heading_and_time()
