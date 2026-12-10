import RoutePreferences from './RoutePreferences'
import { useState } from 'react'
import { DownloadRoute } from '../utils/DownloadRoute'
import { formatCoordinates } from '../utils/formatCoordinates'

type ResultsSidebarProps = {
  startPoint: [number, number] | null
  endPoint: [number, number] | null
  dateTime: string
  optimizedRouteDistance: number | null
  optimizedRouteTime: number | null
  optimizedRouteFuel: number | null
  optimizedRouteAvgSpeed: number | null
  comparisonRouteLabel: string
  comparisonRouteDistance: number | null
  comparisonRouteTime: number | null
  comparisonRouteFuel: number | null
  comparisonRouteAvgSpeed: number | null
  fuelTimeWeight: number
  setFuelTimeWeight: (value: number) => void
  maxWaveHeight: number
  setMaxWaveHeight: (value: number) => void
  comparisonRoute: [number, number][]
  optimizedRoute: [number, number][]
  generating: boolean
  generateRoute: () => void
  onBack: () => void
  comparisonRouteFuelTimeWeight: number | null
  comparisonRouteMaxWaveHeight: number | null
  currentRouteFuelTimeWeight: number | null
  currentRouteMaxWaveHeight: number | null
  comparisonRouteUnsafe: number | null
  comparisonRouteUnfeasible: number | null
  routeWarning: string | null
}

function ResultsSidebar({
  startPoint,
  endPoint,
  dateTime,
  optimizedRouteDistance,
  optimizedRouteTime,
  optimizedRouteFuel,
  optimizedRouteAvgSpeed,
  comparisonRouteLabel,
  comparisonRouteDistance,
  comparisonRouteTime,
  comparisonRouteFuel,
  comparisonRouteAvgSpeed,
  fuelTimeWeight,
  setFuelTimeWeight,
  maxWaveHeight,
  setMaxWaveHeight,
  comparisonRoute,
  optimizedRoute,
  generating,
  generateRoute,
  onBack,
  comparisonRouteFuelTimeWeight,
  comparisonRouteMaxWaveHeight,
  currentRouteFuelTimeWeight,
  currentRouteMaxWaveHeight,
  comparisonRouteUnsafe,
  comparisonRouteUnfeasible,
  routeWarning,
}: ResultsSidebarProps) {
  const departureDate = new Date(`${dateTime}Z`)
  const arrivalDate =
    optimizedRouteTime !== null
      ? new Date(departureDate.getTime() + optimizedRouteTime * 3.6e6)
      : null
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false)
  const distanceChange =
    comparisonRouteDistance !== null && optimizedRouteDistance !== null
      ? optimizedRouteDistance - comparisonRouteDistance
      : null

  const timeChange =
    comparisonRouteTime !== null && optimizedRouteTime !== null
      ? optimizedRouteTime - comparisonRouteTime
      : null

  const fuelChange =
    comparisonRouteFuel !== null && optimizedRouteFuel !== null
      ? optimizedRouteFuel - comparisonRouteFuel
      : null

  function formatChange(value: number | null, unit: string): string {
    if (value === null) return 'N/A'
    const prefix = value > 0 ? '+' : ''

    return `${prefix}${value.toFixed(2)} ${unit}`
  }

  function formatPercentChange(
    change: number | null,
    original: number | null,
  ): string {
    if (change === null || original === null || original === 0) return 'N/A'
    const percentChange = (change / original) * 100
    const prefix = percentChange > 0 ? '+' : ''
    return `${prefix}${percentChange.toFixed(2)}%`
  }

  function getChangeClass(value: number | null): string {
    if (value == null || value === 0) return 'change-neutral'
    return value < 0 ? 'change-reduction' : 'change-increase'
  }

  function formatPreference(value: number | null): string {
    if (value === null) return 'N/A'

    const fuelPercent = Math.round((1 - value) * 100)
    const timePercent = Math.round(value * 100)

    return `${fuelPercent}% / ${timePercent}%`
  }

  function downloadRoute(e: string): void {
    let res = ''

    if (e === 'comparison') {
      const routeType =
        comparisonRouteLabel === 'Basic Route' ? 'basic' : 'previousOptimized'

      res = DownloadRoute({
        routePoints: comparisonRoute,
        routeType: routeType,
      })
    }

    if (e === 'optimized') {
      res = DownloadRoute({
        routePoints: optimizedRoute,
        routeType: e,
      })
    }

    if (res === 'done') setDownloadMenuOpen(false)
  }

  return (
    <div className="sidebar results-sidebar">
      <h2>Route Results</h2>
      <div className="route-location">
        <h3>Departure</h3>
        <p>{startPoint ? formatCoordinates(...startPoint) : null}</p>
        <p>
          {departureDate.toLocaleString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
            timeZone: 'UTC',
            timeZoneName: 'short',
          })}
        </p>
      </div>
      <div className="route-location">
        <h3>Arrival</h3>
        <p>{endPoint ? formatCoordinates(...endPoint) : null}</p>
        <p>
          {arrivalDate
            ? arrivalDate.toLocaleString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
                hour12: true,
                timeZone: 'UTC',
                timeZoneName: 'short',
              })
            : generating
              ? 'Calculating ETA...'
              : 'N/A'}
        </p>
      </div>
      {!generating && routeWarning && (
        <div className="route-warning" role="alert">
          <strong>Route Calculation Unsuccessful</strong>
          <p>{routeWarning}</p>
          {optimizedRoute.length > 0 && (
            <p>The last successful route is still displayed.</p>
          )}
        </div>
      )}
      {generating ? (
        <div className="route-details calculating-state">
          <div className="boat-scene">
            <svg
              viewBox="0 0 280 110"
              className="boat-svg"
              role="img"
              aria-label="Boat gently rocking on waves"
            >
              <g className="rocking-boat">
                <path
                  d="M 105 56 L 175 56 L 163 77 L 117 77 Z"
                  fill="#3b82f6"
                />
                <rect x="125" y="39" width="30" height="17" fill="#f8fafc" />
                <rect
                  x="131"
                  y="44"
                  width="18"
                  height="8"
                  rx="2"
                  fill="#93c5fd"
                />
              </g>
              <path
                className="boat-wave wave-one"
                d="M 20 78 Q 50 65 80 78 T 140 78 T 200 78 T 260 78"
                fill="none"
                stroke="#60a5fa"
                strokeWidth="3"
                strokeLinecap="round"
              />

              <path
                className="boat-wave wave-two"
                d="M 20 93 Q 50 80 80 93 T 140 93 T 200 93 T 260 93"
                fill="none"
                stroke="#60a5fa"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.5"
              />
            </svg>
          </div>
          <h3>Optimizing Your Route...</h3>
          <p>
            Analyzing weather conditions, vessel performance, and possible
            routes...
          </p>
        </div>
      ) : optimizedRoute.length > 0 ? (
        <div className="route-details">
          <h3>Route Comparison</h3>

          <table className="route-comparison-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th title={comparisonRouteLabel}>
                  {comparisonRouteLabel === 'Basic Route'
                    ? 'Basic'
                    : 'Previous'}
                </th>
                <th title="Current Optimized Route">Optimized</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Distance (NM)</td>
                <td>
                  {comparisonRouteDistance?.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) ?? 'N/A'}
                </td>
                <td>
                  {optimizedRouteDistance?.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) ?? 'N/A'}
                </td>
              </tr>
              <tr>
                <td>Duration (hrs)</td>
                <td>
                  {comparisonRouteTime?.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) ?? 'N/A'}
                </td>
                <td>
                  {optimizedRouteTime?.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) ?? 'N/A'}
                </td>
              </tr>
              <tr>
                <td>Fuel (kg)</td>
                <td>
                  {comparisonRouteFuel?.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) ?? 'N/A'}
                </td>
                <td>
                  {optimizedRouteFuel?.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) ?? 'N/A'}
                </td>
              </tr>
              <tr>
                <td>Speed (kn)</td>
                <td>
                  {comparisonRouteAvgSpeed?.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) ?? 'N/A'}
                </td>
                <td>
                  {optimizedRouteAvgSpeed?.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }) ?? 'N/A'}
                </td>
              </tr>
              <tr>
                <td>Fuel / Time</td>
                <td>{formatPreference(comparisonRouteFuelTimeWeight)}</td>
                <td>{formatPreference(currentRouteFuelTimeWeight)}</td>
              </tr>
              <tr>
                <td>Max. Wave (m)</td>
                <td>{comparisonRouteMaxWaveHeight?.toFixed(1) ?? 'N/A'}</td>
                <td>{currentRouteMaxWaveHeight?.toFixed(1) ?? 'N/A'}</td>
              </tr>
            </tbody>
          </table>
          {comparisonRouteUnsafe !== null && comparisonRouteUnsafe > 0 && (
            <div className="route-warning">
              <strong>Wave Height Warning</strong>
              <p>
                {comparisonRouteUnsafe.toFixed(2)} NM of the basic route meets
                or exceeds the selected wave height limit.
              </p>
            </div>
          )}

          {comparisonRouteUnfeasible !== null &&
            comparisonRouteUnfeasible > 0 && (
              <div className="route-warning">
                <strong>Unfeasible Route Segments</strong>
                <p>
                  {comparisonRouteUnfeasible.toFixed(2)} NM of the basic route
                  cannot be traveled at the evaluated speed according to the
                  vessel model. Duration and speed are nominal estimates, and
                  total fuel consumption is unavailable.
                </p>
              </div>
            )}
          <div className="route-comparison-changes">
            <h4>Changes from {comparisonRouteLabel}</h4>

            <div className="change-cards">
              <div className="change-card">
                <span>Distance</span>
                <strong className={getChangeClass(distanceChange)}>
                  {formatPercentChange(distanceChange, comparisonRouteDistance)}
                </strong>
                <small>{formatChange(distanceChange, 'NM')}</small>
              </div>

              <div className="change-card">
                <span>Duration</span>
                <strong className={getChangeClass(timeChange)}>
                  {formatPercentChange(timeChange, comparisonRouteTime)}
                </strong>
                <small>{formatChange(timeChange, 'hrs')}</small>
              </div>

              <div className="change-card">
                <span>Fuel</span>
                <strong className={getChangeClass(fuelChange)}>
                  {formatPercentChange(fuelChange, comparisonRouteFuel)}
                </strong>
                <small>{formatChange(fuelChange, 'kg')}</small>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      <div className="optimization-controls">
        <h3>Optimization Controls</h3>
        <RoutePreferences
          fuelTimeWeight={fuelTimeWeight}
          setFuelTimeWeight={setFuelTimeWeight}
          maxWaveHeight={maxWaveHeight}
          setMaxWaveHeight={setMaxWaveHeight}
        />
      </div>

      <div className="results-actions">
        <div className="route-buttons">
          <button onClick={generateRoute} disabled={generating}>
            {generating ? 'Recalculating...' : 'Recalculate Route'}
          </button>
          <button onClick={onBack} disabled={generating}>
            Back
          </button>
        </div>
        <div className="download-menu">
          <button
            onClick={() => setDownloadMenuOpen(!downloadMenuOpen)}
            disabled={
              generating ||
              (optimizedRoute.length === 0 && comparisonRoute.length === 0)
            }
          >
            Download Route
          </button>
          {downloadMenuOpen && (
            <div className="download-options">
              <button
                onClick={() => downloadRoute('optimized')}
                disabled={generating || optimizedRoute.length === 0}
              >
                Current Optimized Route
              </button>

              <button
                onClick={() => downloadRoute('comparison')}
                disabled={generating || comparisonRoute.length === 0}
              >
                {comparisonRouteLabel}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
export default ResultsSidebar
