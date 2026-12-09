import searoute as sr


class Route:
    def __init__(self, startPoint, endPoint, routePoints=None):
        self.startPoint = startPoint
        self.endPoint = endPoint
        self.routePoints = [] if routePoints is None else routePoints
        self.totalDistance = sum(point["distNm"] for point in self.routePoints)
        self.totalTime = sum(point["timeH"] for point in self.routePoints)
        self.totalFuel = sum(point["fuelKg"] for point in self.routePoints)

    def getAverageSpeed(self):
        return self.totalDistance / self.totalTime if self.totalTime else 0.0

    def getBaseRoute(self):
        return sr.searoute(
            self.startPoint, self.endPoint, speed_knot=12.5, units="naut"
        )
