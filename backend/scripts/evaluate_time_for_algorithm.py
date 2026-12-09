import cProfile, pstats
from services.routingService import RoutingService
from classes.vessel import vsl
from classes.route import Route
from datetime import date

start, end = (-74.2676, 36.9850), (-4.6582, 36.1734)
base = Route(start, end).getBaseRoute()

with cProfile.Profile() as pr:
    RoutingService(vsl).calculateOptimizedRoute(
        base, start, end, f"{date.today()}T00:00"
    )

stats = pstats.Stats(pr)
stats.sort_stats("cumulative").print_stats(25)
