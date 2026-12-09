# main.py

import asyncio
from services.environmentDataService import (
    initializeWeatherData,
    DATE_STRING,
    VALID_HOURS,
)
from classes.route import Route
from services.routingService import RoutingService, RouteSearchTimeout
from classes.vessel import vsl
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
import os
import requests
from fastapi.staticfiles import StaticFiles
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from starlette.websockets import WebSocketState
from contextlib import asynccontextmanager
from fastapi import HTTPException


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.weather = asyncio.create_task(asyncio.to_thread(initializeWeatherData))
    yield


app = FastAPI(lifespan=lifespan)

baseOverlayDir = os.path.join(os.path.dirname(__file__), "data", "waveOverlays")
waveOverlayDir = os.path.join(baseOverlayDir, DATE_STRING)
os.makedirs(waveOverlayDir, exist_ok=True)
app.mount("/wave-overlays", StaticFiles(directory=baseOverlayDir), name="wave-overlays")

load_dotenv()
geoapify_api_key = os.getenv("GEOAPIFY_API_KEY")


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def geocode_location(location: str):
    url = "https://api.geoapify.com/v1/geocode/search"
    params = {"text": location, "apiKey": geoapify_api_key}
    response = requests.get(url, params=params)
    data = response.json()

    lat = data["features"][0]["properties"]["lat"]
    lon = data["features"][0]["properties"]["lon"]

    return (lat, lon)


class RouteRequest(BaseModel):
    startPoint: tuple[float, float]
    endPoint: tuple[float, float]
    dateTime: str
    fuelTimeWeight: float
    maxWaveHeight: float


@app.get("/geocode")
async def geocode(location: str):
    coordinates = geocode_location(location)
    return {"coordinates": coordinates}


class NoFeasibleRoute(Exception):
    pass


class InvalidBaseRoute(Exception):
    pass


def runRoute(request: RouteRequest, onProgress=None):
    print(request)
    startPoint = (request.startPoint[1], request.startPoint[0])
    endPoint = (request.endPoint[1], request.endPoint[0])
    baseRoute = Route(startPoint, endPoint).getBaseRoute()

    if len(baseRoute["geometry"]["coordinates"]) < 2:
        raise InvalidBaseRoute(
            "Unable to find a marine route between the selected locations."
            "Please select valid coastal or ocean locations."
        )

    routingService = RoutingService(
        vsl, fuelTimeWeight=request.fuelTimeWeight, maxWaveHeight=request.maxWaveHeight
    )
    result = routingService.calculateOptimizedRoute(
        baseRoute, startPoint, endPoint, request.dateTime, onProgress=onProgress
    )

    if result is None:
        raise NoFeasibleRoute("No valid route found with the selected constraints")
    route, basicRouteFuel, unsafe, unfeasible, basicRouteTime = result

    return {
        "optimizedRouteLegs": route.routePoints,
        "optimizedRouteDistance": route.totalDistance,
        "optimizedRouteTime": route.totalTime,
        "optimizedRouteFuel": route.totalFuel,
        "basicRouteFuel": basicRouteFuel,
        "basicRouteUnsafe": unsafe,
        "basicRouteUnfeasible": unfeasible,
        "basicRouteTime": basicRouteTime,
    }


@app.get("/baseRoute")
async def baseRoute(
    startPointLat: float, startPointLon: float, endPointLat: float, endPointLon: float
):
    startPoint = (startPointLon, startPointLat)
    endPoint = (endPointLon, endPointLat)
    baseRoute = Route(startPoint, endPoint).getBaseRoute()

    if len(baseRoute["geometry"]["coordinates"]) < 2:
        raise HTTPException(
            status_code=422,
            detail=(
                "Unable to find a marine route between the selected locations."
                "Please select valid coastal or ocean locations."
            ),
        )
    return {"baseRoute": baseRoute}


@app.post("/optimizedRoute")
async def calculate_route(request: RouteRequest):
    try:
        return await asyncio.to_thread(runRoute, request)

    except RouteSearchTimeout as e:
        raise HTTPException(status_code=503, detail=str(e))

    except (NoFeasibleRoute, InvalidBaseRoute) as e:
        raise HTTPException(status_code=422, detail=str(e))


@app.websocket("/ws/route")
async def route_websocket(websocket: WebSocket):
    await websocket.accept()

    request = RouteRequest(**await websocket.receive_json())

    print("WebSocket received route request", flush=True)

    loop = asyncio.get_running_loop()

    # A* runs in a worker thread
    def onProgress(snapshot):
        asyncio.run_coroutine_threadsafe(
            websocket.send_json({"type": "progress", **snapshot}), loop
        ).result()

    try:
        result = await asyncio.to_thread(runRoute, request, onProgress)
        await websocket.send_json({"type": "result", **result})

    except RouteSearchTimeout as e:
        await websocket.send_json(
            {"type": "error", "code": "SEARCH_TIMEOUT", "message": str(e)}
        )

    except InvalidBaseRoute as e:
        await websocket.send_json(
            {"type": "error", "code": "INVALID_BASE_ROUTE", "message": str(e)}
        )

    except NoFeasibleRoute as e:
        await websocket.send_json(
            {"type": "error", "code": "NO_FEASIBLE_ROUTE", "message": str(e)}
        )

    except ValueError as e:
        await websocket.send_json({"type": "error", "message": str(e)})

    except WebSocketDisconnect:
        print("WebSocket client disconnected")

    finally:
        if websocket.application_state == WebSocketState.CONNECTED:
            try:
                await websocket.close()
            except WebSocketDisconnect, OSError:
                pass


@app.get("/overlays")
def overlays():
    done = os.path.join(waveOverlayDir, "done")
    return {"done": os.path.exists(done), "date": DATE_STRING, "hours": VALID_HOURS}
