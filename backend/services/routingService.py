from classes.navGrid import NavGrid
from classes.route import Route
from services.environmentDataService import EnvironmentDataService
from services.geographicDataService import GeographicDataService
from resistance.waveAddedResistance import buildT
import numpy as np
from pyproj import Geod
from math import floor
import heapq
import time
from itertools import pairwise

geod = Geod(ellps="WGS84")
SEARCH_TIMEOUT_SECONDS = 240


class RouteSearchTimeout(Exception):
    pass


def legCost(
    distanceNm, fuelKg, timeH, distanceWeight, fuelTimeWeight, priceFuel, priceTime
):
    # priceFuel in $/tonne, priceTime in $/hour; shared by edgeCost and the heuristic so they can't drift apart
    return (
        distanceWeight * distanceNm
        + (1 - fuelTimeWeight) * fuelKg / 1000 * priceFuel
        + fuelTimeWeight * timeH * priceTime
    )


def timeBin(t0, t, binSize):
    return floor((t - t0) / binSize)


class RoutingService:
    def __init__(
        self,
        vessel,
        distanceWeight=1.0,
        fuelTimeWeight=0.5,
        priceFuel=600.0,
        priceTime=1700.0,
        maxWaveHeight=8.0,
    ):
        self.vessel = vessel
        self.distanceWeight = distanceWeight
        self.fuelTimeWeight = fuelTimeWeight
        self.priceFuel = priceFuel
        self.priceTime = priceTime
        self.maxWaveHeight = maxWaveHeight
        self.timeBinSize = 3
        self.navGrid = None
        self.environmentDataService = None

    def setup(self, baseRoute, startPoint, endPoint, dateTime):
        self.vessel.waveResistanceTable, self.vessel.ALPHA = buildT(self.vessel)
        self.navGrid = NavGrid()
        self.navGrid.buildCorridor(baseRoute)
        bbox = self.navGrid.getCorridorBoundingBox()

        # cropped weather data for the route corridor
        self.environmentDataService = EnvironmentDataService()
        self.environmentDataService.getWeatherData(bbox)

        # cropped land/water mask for the route corridor
        geographicDataService = GeographicDataService()
        geographicDataService.getSeaMask(bbox)

        # build valid navigation grid: nodes inside the corridor, over sea, with wave data
        self.navGrid.buildGrid(
            geographicDataService.seaMask, self.environmentDataService.weatherField
        )

        startNode = self.navGrid.snapToNode(startPoint)
        endNode = self.navGrid.snapToNode(endPoint)

        t0 = (
            np.datetime64(dateTime) - self.environmentDataService.getCycleStart()
        ) / np.timedelta64(1, "h")

        return startNode, endNode, t0

    def calculateOptimizedRoute(
        self, baseRoute, startPoint, endPoint, dateTime, onProgress=None
    ):
        speeds = self.vessel.speeds
        start_time = time.time()
        startNode, endNode, t0 = self.setup(baseRoute, startPoint, endPoint, dateTime)
        end_time = time.time()
        print(f"Time taken to setup: {end_time - start_time} seconds")

        # cheapest possible cost per nm: calm water (legFuel never goes below it), same formula as edgeCost
        costMin = min(
            legCost(
                1,
                self.vessel.calmWaterFuelPerNM(speed),
                1 / speed,
                self.distanceWeight,
                self.fuelTimeWeight,
                self.priceFuel,
                self.priceTime,
            )
            for speed in speeds
        )

        start_time = time.time()
        goalKey, g, parents = self.aStar(
            startNode, endNode, t0, speeds, costMin, onProgress=onProgress
        )
        end_time = time.time()
        print(f"Time taken to calculate route: {end_time - start_time} seconds")
        if goalKey is None:
            return None
        legs = self.reconstructPath(parents, goalKey, t0)
        route = Route(startPoint, endPoint, legs)
        avgSpeed = route.getAverageSpeed()
        basicRouteFuel, unsafe, unfeasible, basicRouteTime = self.getBasicRouteFuel(
            baseRoute, avgSpeed, t0
        )
        print(
            f"Basic route fuel: {basicRouteFuel}, unsafe: {unsafe}, unfeasible: {unfeasible}, basic route time: {basicRouteTime}"
        )
        return route, basicRouteFuel, unsafe, unfeasible, basicRouteTime

    def neighbors(self, node, departureTime, speeds):
        validNeighbors = self.navGrid.neighborCache.get(node)
        if validNeighbors is None:
            lat1, lon1 = self.navGrid.nodeToCoordinates(node)

            validNeighbors = []
            for dr, dc in (
                (-1, -1),
                (-1, 0),
                (-1, 1),
                (0, -1),
                (0, 1),
                (1, -1),
                (1, 0),
                (1, 1),
            ):
                idx = (node[0] + dr, node[1] + dc)
                if idx not in self.navGrid.validNodes:
                    continue
                # diagonal: both side cells must be valid, so the leg can't cut a land corner
                if (
                    dr
                    and dc
                    and (
                        (node[0] + dr, node[1]) not in self.navGrid.validNodes
                        or (node[0], node[1] + dc) not in self.navGrid.validNodes
                    )
                ):
                    continue
                lat2, lon2 = self.navGrid.nodeToCoordinates(idx)
                azimuth, _, distanceM = geod.inv(lon1, lat1, lon2, lat2)
                validNeighbors.append(
                    (idx, distanceM / 1852, azimuth)
                )  # distance in nm, heading in deg true
            self.navGrid.neighborCache[node] = validNeighbors

        legalMoves = []
        for neighbor, distance, heading in validNeighbors:
            for speed in speeds:
                timeH = distance / speed
                arrivalTime = departureTime + timeH
                legalMoves.append(
                    (neighbor, speed, heading, distance, timeH, arrivalTime)
                )

        return legalMoves

    def edgeCost(self, move, weatherDep):
        neighbor, speed, heading, distance, timeH, arrivalTime = move
        # weather at both ends of the leg: worst Hs decides safety, fuel is the mean of the two
        weatherArr = self.environmentDataService.weatherAt(neighbor, arrivalTime)
        if max(weatherDep["Hs"], weatherArr["Hs"]) >= self.maxWaveHeight:
            return None  # leg touches seas above the vessel's operating limit
        fuelDep = self.vessel.legFuel(speed, heading, timeH, weatherDep)
        fuelArr = self.vessel.legFuel(speed, heading, timeH, weatherArr)
        if fuelDep is None or fuelArr is None:
            return None  # speed not achievable in this weather (needs more than MCR)
        fuel = (fuelDep + fuelArr) / 2
        return legCost(
            distance,
            fuel,
            timeH,
            self.distanceWeight,
            self.fuelTimeWeight,
            self.priceFuel,
            self.priceTime,
        ), fuel

    def heuristic(self, node, goal, costMin):
        lat1, lon1 = self.navGrid.nodeToCoordinates(node)
        lat2, lon2 = self.navGrid.nodeToCoordinates(goal)
        _, _, distanceM = geod.inv(lon1, lat1, lon2, lat2)
        distanceNm = distanceM / 1852
        return distanceNm * costMin

    def aStar(self, start, goal, t0, speeds, costMin, onProgress=None):
        bestCost = {}
        bestCost[(start, 0)] = 0
        parents = {}
        parents[(start, 0)] = (
            None  # parent is a tuple (currKey,speed,heading,distance,timeH,arrivalTime,g2,fuel)
        )
        g = 0
        nodeHeuristicDict = {}
        h = self.heuristic(start, goal, costMin)
        nodeHeuristicDict[start] = h
        f = g + h
        print("start time:", t0)
        openList = [(f, 0, g, h, start, t0)]
        heapq.heapify(openList)
        exploredNodes = []
        sentCells = set()
        expanded = 0
        interval = 0.1
        lastSent = time.monotonic()
        searchStart = time.monotonic()

        while openList:
            if time.monotonic() - searchStart >= SEARCH_TIMEOUT_SECONDS:
                raise RouteSearchTimeout(
                    f"No feasible route found within {SEARCH_TIMEOUT_SECONDS} seconds"
                )

            f, counter, g, h, currentNode, depTime = heapq.heappop(openList)
            currKey = (currentNode, timeBin(t0, depTime, self.timeBinSize))

            if currKey in bestCost and g > bestCost[currKey]:
                continue

            if currentNode not in sentCells:
                sentCells.add(currentNode)
                exploredNodes.append(
                    [float(c) for c in self.navGrid.nodeToCoordinates(currentNode)]
                )
            expanded += 1
            now = time.monotonic()
            if onProgress and exploredNodes and now - lastSent >= interval:
                currBestPath = self.reconstructPath(parents, currKey, t0)
                onProgress(
                    {
                        "exploredNodes": exploredNodes,
                        "currBestPath": currBestPath,
                    }
                )
                exploredNodes = []
                lastSent = now

            if currentNode == goal:
                if onProgress and exploredNodes:
                    onProgress(
                        {
                            "exploredNodes": exploredNodes,
                            "currBestPath": self.reconstructPath(parents, currKey, t0),
                        }
                    )
                return currKey, g, parents
            moves = self.neighbors(currentNode, depTime, speeds)
            weatherDep = self.environmentDataService.weatherAt(currentNode, depTime)
            for move in moves:
                nextNode, speed, heading, distance, timeH, arrivalTime = move
                result = self.edgeCost(move, weatherDep)
                if result is None:
                    continue
                cost, fuel = result
                g2 = g + cost
                key2 = (nextNode, timeBin(t0, arrivalTime, self.timeBinSize))

                if key2 not in bestCost or g2 < bestCost[key2]:
                    bestCost[key2] = g2

                    parents[key2] = (
                        currKey,
                        speed,
                        heading,
                        distance,
                        timeH,
                        arrivalTime,
                        g2,
                        fuel,
                    )
                    if nextNode not in nodeHeuristicDict:
                        nodeHeuristicDict[nextNode] = self.heuristic(
                            nextNode, goal, costMin
                        )
                    h2 = nodeHeuristicDict[nextNode]
                    f2 = g2 + h2
                    heapq.heappush(
                        openList, (f2, counter + 1, g2, h2, nextNode, arrivalTime)
                    )
        return None, None, None

    def reconstructPath(self, parents, goalKey, t0):
        # walk parent records from the goal back to the start, then reverse
        legs = []
        key = goalKey
        while parents[key] is not None:
            prevKey, speed, heading, distance, timeH, arrivalTime, g, fuel = parents[
                key
            ]
            lat, lon = self.navGrid.nodeToCoordinates(key[0])
            legs.append(
                {
                    "lat": float(lat),
                    "lon": float(lon),
                    "speedKn": speed,
                    "headingDeg": heading,
                    "arrivalTime": arrivalTime,
                    "distNm": distance,
                    "timeH": timeH,
                    "fuelKg": fuel,
                }
            )
            key = prevKey
        # start point: no leg led here, so zero distance/time/fuel
        lat, lon = self.navGrid.nodeToCoordinates(key[0])
        legs.append(
            {
                "lat": float(lat),
                "lon": float(lon),
                "speedKn": None,
                "headingDeg": None,
                "arrivalTime": t0,
                "distNm": 0.0,
                "timeH": 0.0,
                "fuelKg": 0.0,
            }
        )
        legs.reverse()
        return legs

    def getBasicRouteFuel(self, baseRoute, speedKn, t0):
        coords = baseRoute["geometry"]["coordinates"]
        finerCoords = []
        for (lon1, lat1), (lon2, lat2) in pairwise(coords):
            _, _, dist = geod.inv(lon1, lat1, lon2, lat2)
            finerCoords.append((lon1, lat1))
            n = int(dist / 1852 / 30)
            if n > 0:
                finerCoords += geod.npts(lon1, lat1, lon2, lat2, n)
        finerCoords.append(tuple(coords[-1]))

        t, fuel, unsafe, unfeasible = t0, 0.0, 0.0, 0.0
        for (lon1, lat1), (lon2, lat2) in pairwise(finerCoords):
            hdg, _, dist = geod.inv(lon1, lat1, lon2, lat2)
            dist = dist / 1852
            timeH = dist / speedKn
            wDep = self.environmentDataService.weatherAt(
                self.navGrid.snapToNode((lon1, lat1)), t
            )
            wArr = self.environmentDataService.weatherAt(
                self.navGrid.snapToNode((lon2, lat2)), t + timeH
            )
            if max(wDep["Hs"], wArr["Hs"]) >= self.maxWaveHeight:
                unsafe += dist
            fuelDep = self.vessel.legFuel(speedKn, hdg, timeH, wDep)
            fuelArr = self.vessel.legFuel(speedKn, hdg, timeH, wArr)
            if fuelDep is None or fuelArr is None:
                unfeasible += dist
            else:
                fuel += (fuelDep + fuelArr) / 2
            t += timeH
        return fuel, unsafe, unfeasible, t - t0
