from pydantic import BaseModel


class RouteRequest(BaseModel):
    startPoint: tuple[float, float]
    endPoint: tuple[float, float]
    dateTime: str
    fuelTimeWeight: float
    maxWaveHeight: float
