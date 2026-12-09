import RoutePreferences from './RoutePreferences'
import { Compass, Route } from 'lucide-react'

type SidebarProps = {
  maxWaveHeight: number
  setMaxWaveHeight: (value: number) => void
  fuelTimeWeight: number
  setFuelTimeWeight: (value: number) => void
  startLocation: string
  endLocation: string
  setStartLocation: (value: string) => void
  setEndLocation: (value: string) => void
  handleStartLocationSearch: () => void
  handleEndLocationSearch: () => void
  generateRoute: () => void
  dateTime: string
  setDateTime: (value: string) => void
  generating: boolean
  geocoding: boolean
}

function Sidebar({
  maxWaveHeight,
  setMaxWaveHeight,
  fuelTimeWeight,
  setFuelTimeWeight,
  startLocation,
  endLocation,
  setStartLocation,
  setEndLocation,
  handleStartLocationSearch,
  handleEndLocationSearch,
  generateRoute,
  dateTime,
  setDateTime,
  generating,
  geocoding,
}: SidebarProps) {
  return (
    <div className="sidebar planner-sidebar">
      <header className="planner-header">
        <div className="planner-brand">
          <Compass size={32} aria-hidden="true" />
          <div>
            <h2>Voyage Planner</h2>
            <p className="planner-subtitle">Weather-optimized marine routing</p>
          </div>
        </div>
        <p className="planner-description">
          Plan efficient ocean voyages using weather forecasts and vessel
          performance.
        </p>
      </header>
      <h3 className="planner-section-title">Voyage Details</h3>
      <div className="form-group">
        <label htmlFor="start">Start Location:</label>
        <input
          type="text"
          id="start"
          name="start"
          placeholder="Enter start location"
          value={startLocation}
          onChange={(e) => setStartLocation(e.target.value)}
          onBlur={() => {
            if (startLocation.trim()) {
              handleStartLocationSearch()
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur()
            }
          }}
        />
      </div>
      <div className="form-group">
        <label htmlFor="end">End Location:</label>
        <input
          type="text"
          id="end"
          name="end"
          placeholder="Enter end location"
          value={endLocation}
          onChange={(e) => setEndLocation(e.target.value)}
          onBlur={() => {
            if (endLocation.trim()) {
              handleEndLocationSearch()
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur()
            }
          }}
        />
      </div>
      <div className="form-group">
        <label htmlFor="dateTime">Departure Date & Time (UTC):</label>
        <input
          type="datetime-local"
          id="dateTime"
          name="dateTime"
          value={dateTime}
          onChange={(e) => setDateTime(e.target.value)}
        />
      </div>

      <h3 className="planner-section-title">Route Preferences</h3>

      <RoutePreferences
        fuelTimeWeight={fuelTimeWeight}
        setFuelTimeWeight={setFuelTimeWeight}
        maxWaveHeight={maxWaveHeight}
        setMaxWaveHeight={setMaxWaveHeight}
      />
      <div className="results-actions">
        <button onClick={generateRoute} disabled={generating || geocoding}>
          <Route size={16} aria-hidden="true" />
          {generating
            ? 'Calculating...'
            : geocoding
              ? 'Finding Location...'
              : 'Calculate Route'}
        </button>
      </div>
    </div>
  )
}

export default Sidebar
