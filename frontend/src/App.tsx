import './App.css'
import MapView from './components/MapView'
import Sidebar from './components/Sidebar'
import ResultsSidebar from './components/ResultsSidebar'
import { useState, useEffect, useRef } from 'react'
import { getBaseRoute, getOverlayInfo } from './api'
import {TrackShip, type TrackPoint} from './utils/TrackShip'

type RouteResult = {
  points: [number, number][]
  distance: number
  time: number
  fuel: number
  avgSpeed: number
  fuelTimeWeight: number
  maxWaveHeight: number
}


function App() {
  const [startPoint, setStartPoint] = useState<[number, number] | null>(null)
  const [endPoint, setEndPoint] = useState<[number, number] | null>(null)
  const [fuelTimeWeight, setFuelTimeWeight] = useState(0.5)
  const [maxWaveHeight, setMaxWaveHeight] = useState(8.0)
  const [startLocation, setStartLocation] = useState('')
  const [endLocation, setEndLocation] = useState('')
  const [geocodingStart, setGeocodingStart] = useState(false)
  const [geocodingEnd, setGeocodingEnd] = useState(false)
  const startGeocodeController = useRef<AbortController | null>(null)
  const endGeocodeController = useRef<AbortController | null>(null)
  const [basicRoutePoints, setBasicRoutePoints] = useState<[number, number][]>([])
  const [optimizedRoutePoints, setOptimizedRoutePoints] = useState<[number, number][]>([])
  const [dateTime, setDateTime] = useState('')
  const [routeDistance, setRouteDistance] = useState<number | null>(null)
  const [duration, setDuration] = useState<number | null>(null)
  const [basicRouteFuel, setBasicRouteFuel] = useState<number | null>(null)
  const [basicRouteUnsafe, setBasicRouteUnsafe] = useState<number | null>(null)
  const [basicRouteUnfeasible, setBasicRouteUnfeasible] = useState<number | null>(null)
  const [basicRouteAvgSpeed, setBasicRouteAvgSpeed] = useState<number | null>(null)
  const [trackShipPoints, setTrackShipPoints] = useState<TrackPoint[]>([])
  const [optimizedRouteDistance, setOptimizedRouteDistance] = useState<number | null>(null)
  const [optimizedRouteTime, setOptimizedRouteTime] = useState<number | null>(null)
  const [optimizedRouteFuel, setOptimizedRouteFuel] = useState<number | null>(null)
  const [optimizedRouteAvgSpeed, setOptimizedRouteAvgSpeed] = useState<number | null>(null)
  const [currentRoute, setCurrentRoute] = useState<RouteResult | null>(null)
  const [previousRoute, setPreviousRoute] = useState<RouteResult | null>(null)

  const [exploredBatches, setExploredBatches] = useState<[number, number][][]>([])
  const [frontierNodes, setFrontierNodes] = useState<[number, number][]>([])
  const [generating, setGenerating] = useState(false)
  const [overlayReady, setOverlayReady] = useState(false)
  const [overlayDate, setOverlayDate] = useState<string | null>(null)
  const [overlayHours, setOverlayHours] = useState<string[] | null>(null)
  const [currBestPath, setCurrBestPath] = useState<[number, number][] | null>(null)
  
  const [showResults, setShowResults] = useState(false)
  const [routeWarning, setRouteWarning] = useState<string | null>(null)
  
  useEffect(() => {
    const fetchOverlayInfo = async () => {
      try {
        const response = await getOverlayInfo()
        if (response.status === 200) {
          const data = response.data
          if (data.done) {
            setOverlayReady(true)
            setOverlayDate(data.date)
            setOverlayHours(data.hours)
            clearInterval(interval)
          }
        }
      } catch (error) {
        console.error('Error fetching overlay info:', error)
      }
    }
    const interval = setInterval(fetchOverlayInfo, 2000)   
    return () => clearInterval(interval)
  }, [])

  const fetchBaseRoute = async (startPoint: [number, number], endPoint: [number, number]) => {
    console.log(startPoint, endPoint)
    const response = await getBaseRoute(startPoint, endPoint)
    if (response.status === 200) {
      const data = response.data
      const points = data.baseRoute.geometry.coordinates.map(
        (point: [number, number]) => [point[1], point[0]] as [number, number])
      setBasicRoutePoints(points)
      setRouteDistance(data.baseRoute.properties.length)
    }
  }

  const handleMessage = (message: MessageEvent) => {
    const data=JSON.parse(message.data)
      if(data.type==='result'){
        
        const legs = data.optimizedRouteLegs ?? []
        if (legs.length>0){
          setTrackShipPoints(TrackShip(legs))
        }
        const optimizedDistance = legs.reduce((sum: number, leg: any) => { return sum + leg.distNm},0)
        const optimizedTime = legs.reduce((sum: number, leg: any) => { return sum + leg.timeH},0)
        const optimizedFuel = legs.reduce((sum: number, leg: any) => { return sum + leg.fuelKg},0)
        const optimizedAvgSpeed = optimizedDistance / optimizedTime
        setCurrBestPath([])
        setOptimizedRouteAvgSpeed(optimizedAvgSpeed)
        setOptimizedRouteDistance(optimizedDistance)
        setOptimizedRouteTime(optimizedTime)
        setOptimizedRouteFuel(optimizedFuel)
        
   
        const optimizedPoints = legs.map(
          (leg: any) => [leg.lat, leg.lon] as [number, number])

        const newRoute: RouteResult = {
          points: optimizedPoints,
          distance: optimizedDistance,
          time: optimizedTime,
          fuel: optimizedFuel,
          avgSpeed: optimizedAvgSpeed,
          fuelTimeWeight: fuelTimeWeight,
          maxWaveHeight: maxWaveHeight
        }

        setPreviousRoute(currentRoute)
        setCurrentRoute(newRoute)
        
        setOptimizedRoutePoints(optimizedPoints)
        setDuration(data.basicRouteTime)
        setBasicRouteFuel(data.basicRouteFuel)
        setBasicRouteUnsafe(data.basicRouteUnsafe)
        setBasicRouteUnfeasible(data.basicRouteUnfeasible)
        setBasicRouteAvgSpeed(optimizedAvgSpeed)
      }
      else if(data.type === 'progress') {
        
        // setFrontierNodes(data.open)
        setExploredBatches((batches) => [...batches, data.exploredNodes])
        if(data.currBestPath){
          setCurrBestPath(data.currBestPath)
        }
      }
      else if (data.type === 'error') {
        if (data.code === 'SEARCH_TIMEOUT') {
          setRouteWarning (
            `No feasible route was found within the search time limit using a maximum wave height of ${maxWaveHeight.toFixed(1)} m. Consider adjusting your maximum wave height and recalculating.`)
        } else if (data.code === 'NO_FEASIBLE_ROUTE') {
          setRouteWarning(
            `No feasible route could be generated with the selected constraints. Consider adjusting your maximum wave height of ${maxWaveHeight.toFixed(1)} m and recalculating.`)
        } else {
          setRouteWarning(data.message || 'An unexpected error occurred while calculating the route.')
        }
        setExploredBatches([])
        setFrontierNodes([])
        setCurrBestPath([])
      }
    }

  const updateStartLocation = (value: string) => {
    startGeocodeController.current?.abort()
    startGeocodeController.current = null
    setGeocodingStart(false)
    setStartLocation(value)
    setStartPoint(null)
  }

  const updateEndLocation = (value: string) => {
      endGeocodeController.current?.abort()
      endGeocodeController.current = null
      setGeocodingEnd(false)
      setEndLocation(value)
      setEndPoint(null)
  }

  const updateStartPointFromMap = (point: [number, number] | null) => {
    startGeocodeController.current?.abort()
    startGeocodeController.current = null
    setGeocodingStart(false)
    setStartPoint(point)
  }

  const updateEndPointFromMap = (point: [number, number] | null) => {
    endGeocodeController.current?.abort()
    endGeocodeController.current = null
    setGeocodingEnd(false)
    setEndPoint(point)  
  }
  
  const handleStartLocationChange = async () => {
    if (startPoint || !startLocation.trim() || startGeocodeController.current) return

    const controller = new AbortController()
    startGeocodeController.current = controller

    setGeocodingStart(true)

    try {
        const response = await fetch(
            `http://127.0.0.1:8000/geocode?location=${encodeURIComponent(startLocation)}`,
            { signal: controller.signal }
        )

        if (!response.ok) {
            throw new Error('Unable to find start location')
        }

        const data = await response.json()

        if (!controller.signal.aborted) {
            setStartPoint(data.coordinates)
        }

    } catch (error) {
        if (!controller.signal.aborted) {
            console.error('Start location geocoding failed:', error)
            alert('Unable to find start location. Please try again.')
        }

    } finally {
        if (startGeocodeController.current === controller) {
            startGeocodeController.current = null
            setGeocodingStart(false)
        }
    }
}

  const handleEndLocationChange = async () => {
    if (endPoint || !endLocation.trim() || endGeocodeController.current) return

    const controller = new AbortController()
    endGeocodeController.current = controller

    setGeocodingEnd(true)

    try {
        const response = await fetch(
            `http://127.0.0.1:8000/geocode?location=${encodeURIComponent(endLocation)}`,
            { signal: controller.signal }
        )

        if (!response.ok) {
            throw new Error('Unable to find end location')
        }

        const data = await response.json()

        if (!controller.signal.aborted) {
            setEndPoint(data.coordinates)
        }

    } catch (error) {
        if (!controller.signal.aborted) {
            console.error('End location geocoding failed:', error)
            alert('Unable to find end location. Please try again.')
        }

    } finally {
        if (endGeocodeController.current === controller) {
            endGeocodeController.current = null
            setGeocodingEnd(false)
        }
    }
}

  const generateRoute = () => {
    if (generating || startGeocodeController.current || endGeocodeController.current) return

    if(!startPoint || !endPoint || !dateTime){
      alert('Please select start, end points and date time')
      return
    }
    if (!currentRoute) {
      setBasicRoutePoints([])
      setOptimizedRoutePoints([])
      fetchBaseRoute(startPoint, endPoint)
    }

    setShowResults(true)
    setRouteWarning(null)
    setExploredBatches([])
    setGenerating(true)

    const ws = new WebSocket('ws://localhost:8000/ws/route')
    let receivedFinalMessage = false
    ws.onopen = () => {
      ws.send(JSON.stringify({ startPoint, endPoint, dateTime, fuelTimeWeight, maxWaveHeight }))
    }
    ws.onmessage = (e) => {
        const data = JSON.parse(e.data)

        if (data.type === 'result' || data.type === 'error') {
            receivedFinalMessage = true
        }
        handleMessage(e)
    }

    ws.onclose = () => {
        if (!receivedFinalMessage) {
            setRouteWarning(
                'The connection to the routing server closed before the calculation completed. Please try again.'
            )
            setExploredBatches([])
        }
        setFrontierNodes([])
        setCurrBestPath([])
        setGenerating(false)
    }
  }

  const onBack = () => {
    setShowResults(false)
    setRouteWarning(null)
    setExploredBatches([])
    setBasicRoutePoints([])
    setOptimizedRoutePoints([])
    setOptimizedRouteDistance(null)
    setOptimizedRouteTime(null)
    setOptimizedRouteFuel(null)
    setOptimizedRouteAvgSpeed(null)
    setCurrentRoute(null)
    setPreviousRoute(null)
    setBasicRouteFuel(null)
    setBasicRouteUnsafe(null)
    setBasicRouteUnfeasible(null)
    setBasicRouteAvgSpeed(null)
    setRouteDistance(null)
    setDuration(null)
    
  }

  const comparisonRoutePoints = previousRoute?.points ?? basicRoutePoints
  const comparisonRouteLabel = previousRoute ? "Previous Optimized Route" : "Basic Route"
  const comparisonRouteDistance = previousRoute?.distance ?? routeDistance
  const comparisonRouteTime = previousRoute?.time ?? duration
  const comparisonRouteFuel = previousRoute?.fuel ?? (basicRouteUnfeasible === 0 ? basicRouteFuel : null)
  const comparisonRouteAvgSpeed = previousRoute?.avgSpeed ?? basicRouteAvgSpeed

  const comparisonRouteFuelTimeWeight = previousRoute?.fuelTimeWeight ?? null
  const comparisonRouteMaxWaveHeight = previousRoute?.maxWaveHeight ?? null

  const currentRouteFuelTimeWeight = currentRoute?.fuelTimeWeight ?? null
  const currentRouteMaxWaveHeight = currentRoute?.maxWaveHeight ?? null

  const comparisonRouteUnsafe = previousRoute ? null : basicRouteUnsafe
  const comparisonRouteUnfeasible = previousRoute ? null : basicRouteUnfeasible

  return (
    <div className="app-layout">
      {showResults ? (
        <ResultsSidebar startPoint={startPoint} endPoint={endPoint} startLocation={startLocation} endLocation={endLocation} 
              dateTime={dateTime} optimizedRouteDistance={optimizedRouteDistance} optimizedRouteTime={optimizedRouteTime} 
              optimizedRouteFuel={optimizedRouteFuel} optimizedRouteAvgSpeed={optimizedRouteAvgSpeed} 
              comparisonRouteLabel={comparisonRouteLabel} comparisonRouteDistance={comparisonRouteDistance} 
              comparisonRouteTime={comparisonRouteTime} comparisonRouteFuel={comparisonRouteFuel} 
              comparisonRouteAvgSpeed={comparisonRouteAvgSpeed} comparisonRouteFuelTimeWeight={comparisonRouteFuelTimeWeight} 
              comparisonRouteMaxWaveHeight={comparisonRouteMaxWaveHeight} currentRouteFuelTimeWeight={currentRouteFuelTimeWeight} 
              currentRouteMaxWaveHeight={currentRouteMaxWaveHeight} fuelTimeWeight={fuelTimeWeight} setFuelTimeWeight={setFuelTimeWeight} 
              maxWaveHeight={maxWaveHeight} setMaxWaveHeight={setMaxWaveHeight} comparisonRoute={comparisonRoutePoints}
              optimizedRoute={optimizedRoutePoints} generating={generating} generateRoute={generateRoute} onBack={onBack}
              comparisonRouteUnsafe={comparisonRouteUnsafe} comparisonRouteUnfeasible={comparisonRouteUnfeasible} routeWarning={routeWarning}/>
      ) : (
        <Sidebar startPoint={startPoint} startLocation={startLocation} setStartLocation={updateStartLocation} endPoint={endPoint} 
              endLocation={endLocation} setEndLocation={updateEndLocation} setDateTime={setDateTime} dateTime={dateTime} 
              maxWaveHeight={maxWaveHeight} setMaxWaveHeight={setMaxWaveHeight}   handleStartLocationSearch={handleStartLocationChange} 
              handleEndLocationSearch={handleEndLocationChange} generateRoute={generateRoute} routeDistance={routeDistance} 
              duration={duration} fuelTimeWeight={fuelTimeWeight} setFuelTimeWeight={setFuelTimeWeight} generating={generating} geocoding={geocodingStart || geocodingEnd}/>
      )}
      <MapView showResults={showResults} startPoint={startPoint} setStartPoint={updateStartPointFromMap} 
              endPoint={endPoint} setEndPoint={updateEndPointFromMap} setStartLocation={setStartLocation} 
              setEndLocation={setEndLocation} basicRoutePoints={basicRoutePoints} optimizedRoutePoints={optimizedRoutePoints}
              comparisonRoutePoints={comparisonRoutePoints} comparisonRouteLabel={comparisonRouteLabel}
              comparisonRouteDistance={comparisonRouteDistance} comparisonRouteTime={comparisonRouteTime}
              comparisonRouteFuel={comparisonRouteFuel} comparisonRouteAvgSpeed={comparisonRouteAvgSpeed} 
              optimizedRouteDistance={optimizedRouteDistance} optimizedRouteTime={optimizedRouteTime} 
              optimizedRouteFuel={optimizedRouteFuel} optimizedRouteAvgSpeed={optimizedRouteAvgSpeed} 
              routeDistance={routeDistance} duration={duration} overlayReady={overlayReady} overlayDate={overlayDate} 
              overlayHours={overlayHours} exploredBatches={exploredBatches} frontierNodes={frontierNodes} 
              currBestPath={currBestPath} generating={generating} trackShipPoints={trackShipPoints}/>
    </div>
  )
}


export default App
