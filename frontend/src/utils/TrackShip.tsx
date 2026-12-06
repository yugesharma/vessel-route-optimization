type OptimizedRouteLeg = {
    lat: number
    lon: number
    arrivalTime: number
    distNm: number
    headingDeg: number | null
    speedKn: number | null
    timeH: number
}

export type TrackPoint = { lat: number, lon: number, t: number }

// Ship position at departure, at every whole forecast hour, and at arrival.
// legs[i] is reached at legs[i].arrivalTime; between legs[i-1] and legs[i] the ship
// moves at constant speed, so position is a linear blend by time. Legs are one 0.25°
// grid step, so lerping lat/lon instead of following the great circle is negligible,
// and it keeps the route's continuous longitude frame (may run past ±180).
export function TrackShip(legs: OptimizedRouteLeg[]): TrackPoint[] {
    if (legs.length === 0) return []
    const first = legs[0]
    const last = legs[legs.length - 1]
    const track: TrackPoint[] = [{ lat: first.lat, lon: first.lon, t: first.arrivalTime }]
    let i = 1
    for (let h = Math.floor(first.arrivalTime) + 1; h < last.arrivalTime; h++) {
        while (legs[i].arrivalTime <= h) i++ // now legs[i-1].arrivalTime <= h < legs[i].arrivalTime
        const a = legs[i - 1]
        const b = legs[i]
        const f = (h - a.arrivalTime) / (b.arrivalTime - a.arrivalTime)
        track.push({ lat: a.lat + f * (b.lat - a.lat), lon: a.lon + f * (b.lon - a.lon), t: h })
    }
    if (legs.length > 1) track.push({ lat: last.lat, lon: last.lon, t: last.arrivalTime })
    return track
}
