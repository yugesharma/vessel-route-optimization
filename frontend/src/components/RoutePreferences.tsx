type RoutePreferencesProps = {
  fuelTimeWeight: number
  setFuelTimeWeight: (value: number) => void
  maxWaveHeight: number
  setMaxWaveHeight: (value: number) => void
}

export default function RoutePreferences({
  fuelTimeWeight,
  setFuelTimeWeight,
  maxWaveHeight,
  setMaxWaveHeight,
}: RoutePreferencesProps) {
  const priority =
    fuelTimeWeight === 0.5
      ? 'Balanced'
      : fuelTimeWeight < 0.5
        ? 'Fuel Priority'
        : 'Time Priority'
  const start = Math.min(50, fuelTimeWeight * 100)
  const end = Math.max(50, fuelTimeWeight * 100)

  return (
    <div className="route-preferences">
      <div className="form-group">
        <div className="slider-header">
          <label htmlFor="fuelTimeWeight">Optimization Priority</label>
          <span className="priority-value">{priority}</span>
        </div>
        <input
          className="priority-slider"
          type="range"
          id="fuelTimeWeight"
          name="fuelTimeWeight"
          min="0"
          max="1"
          step="0.1"
          value={fuelTimeWeight}
          aria-valuetext={priority}
          onChange={(e) => setFuelTimeWeight(Number(e.target.value))}
          style={{
            background: `linear-gradient(to right, var(--border) 0% ${start}%, #009688 ${start}% ${end}%, var(--border) ${end}% 100%)`,
          }}
        />
        <div className="fuel-time-labels">
          <span>Fuel efficiency</span>
          <span>Travel time</span>
        </div>
      </div>
      <div className="form-group">
        <div className="slider-header">
          <label htmlFor="maxWaveHeight">Max. Wave Height</label>
          <span className="weight-value">{maxWaveHeight.toFixed(1)} m</span>
        </div>
        <input
          type="range"
          id="maxWaveHeight"
          name="maxWaveHeight"
          min="0"
          max="8.0"
          step="0.5"
          value={maxWaveHeight}
          onChange={(e) => setMaxWaveHeight(Number(e.target.value))}
        />
      </div>
    </div>
  )
}
