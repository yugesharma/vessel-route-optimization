import './App.css'
import MapView from './components/MapView'
import Sidebar from './components/Sidebar'
import ResultsSidebar from './components/ResultsSidebar'
import { useState, useEffect } from 'react'
import { getBaseRoute, getOverlayInfo } from './api'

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
  const [basicRoutePoints, setBasicRoutePoints] = useState<[number, number][]>([])
  const [optimizedRoutePoints, setOptimizedRoutePoints] = useState<[number, number][]>([])
  const [dateTime, setDateTime] = useState('')
  const [routeDistance, setRouteDistance] = useState<number | null>(null)
  const [duration, setDuration] = useState<number | null>(null)
  const [basicRouteFuel, setBasicRouteFuel] = useState<number | null>(null)
  const [basicRouteUnsafe, setBasicRouteUnsafe] = useState<number | null>(null)
  const [basicRouteUnfeasible, setBasicRouteUnfeasible] = useState<number | null>(null)
  const [basicRouteAvgSpeed, setBasicRouteAvgSpeed] = useState<number | null>(null)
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
  const [overlayHours, setOverlayHours] = useState<number[] | null>(null)
  const [currBestPath, setCurrBestPath] = useState<[number, number][] | null>(null)

  const [showResults, setShowResults] = useState(false)
  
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
        alert(data.message)
        setExploredBatches([])
        setGenerating(false)
      }
    }
  

  const handleStartLocationChange = async () => {
    const response = await fetch(
  `http://127.0.0.1:8000/geocode?location=${encodeURIComponent(startLocation)}`
  )
    const data = await response.json()
    setStartPoint(data.coordinates)
  }

  const handleEndLocationChange = async () => {
    const response = await fetch(
  `http://127.0.0.1:8000/geocode?location=${encodeURIComponent(endLocation)}`
  )
    const data = await response.json()
    setEndPoint(data.coordinates)
  }

  const generateRoute = () => {
    if (generating) return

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
    setExploredBatches([])
    setGenerating(true)

    const ws = new WebSocket('ws://localhost:8000/ws/route')
    ws.onopen = () => {
      ws.send(JSON.stringify({ startPoint, endPoint, dateTime, fuelTimeWeight, maxWaveHeight }))
    }
    ws.onmessage = (e)=>handleMessage(e)
    ws.onclose = () => {
      setFrontierNodes([])
      setCurrBestPath([])
      setGenerating(false)
    }
  }

  const onBack = () => {
    setShowResults(false)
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
              comparisonRouteUnsafe={comparisonRouteUnsafe} comparisonRouteUnfeasible={comparisonRouteUnfeasible}/>
      ) : (
        <Sidebar startPoint={startPoint} startLocation={startLocation} setStartLocation={setStartLocation} endPoint={endPoint} 
              endLocation={endLocation} setEndLocation={setEndLocation} setDateTime={setDateTime} dateTime={dateTime} 
              maxWaveHeight={maxWaveHeight} setMaxWaveHeight={setMaxWaveHeight}   handleStartLocationSearch={handleStartLocationChange} 
              handleEndLocationSearch={handleEndLocationChange} generateRoute={generateRoute} routeDistance={routeDistance} 
              duration={duration} fuelTimeWeight={fuelTimeWeight} setFuelTimeWeight={setFuelTimeWeight} generating={generating}/>
      )}
      <MapView showResults={showResults} startPoint={startPoint} setStartPoint={setStartPoint} 
              endPoint={endPoint} setEndPoint={setEndPoint} setStartLocation={setStartLocation} 
              setEndLocation={setEndLocation} basicRoutePoints={basicRoutePoints} optimizedRoutePoints={optimizedRoutePoints}
              comparisonRoutePoints={comparisonRoutePoints} comparisonRouteLabel={comparisonRouteLabel}
              comparisonRouteDistance={comparisonRouteDistance} comparisonRouteTime={comparisonRouteTime}
              comparisonRouteFuel={comparisonRouteFuel} comparisonRouteAvgSpeed={comparisonRouteAvgSpeed} 
              optimizedRouteDistance={optimizedRouteDistance} optimizedRouteTime={optimizedRouteTime} 
              optimizedRouteFuel={optimizedRouteFuel} optimizedRouteAvgSpeed={optimizedRouteAvgSpeed} 
              routeDistance={routeDistance} duration={duration} overlayReady={overlayReady} overlayDate={overlayDate} 
              overlayHours={overlayHours} exploredBatches={exploredBatches} frontierNodes={frontierNodes} 
              currBestPath={currBestPath} generating={generating} />
    </div>
  )
}


export default App
