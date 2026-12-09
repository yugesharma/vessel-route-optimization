type WeatherSliderProps = {
  overlayReady: boolean
  overlayDate: string | null
  overlayHours: string[] | null
  selectedOverlayHour: number
  setSelectedOverlayHour: (hour: number) => void
  overlayIdx: number
  shipTime: number | null
  trackLength: number
}

function WeatherSlider({
  overlayReady,
  overlayDate,
  overlayHours,
  selectedOverlayHour,
  setSelectedOverlayHour,
  overlayIdx,
  shipTime,
  trackLength,
}: WeatherSliderProps) {
  return (
    <div className="weather-slider-wrapper">
      {overlayReady && overlayHours && (
        <div className="weather-slider-container">
          <div className="weather-slider-info">
            <p>Forecast Date: {overlayDate}</p>
            <p>
              Overlay datetime:{' '}
              {overlayHours[overlayIdx] ?? 'none (past forecast)'}
            </p>
            {shipTime !== null && (
              <p>
                Ship time:{' '}
                {new Date(Date.parse(overlayHours[0]) + shipTime * 3.6e6)
                  .toISOString()
                  .slice(0, 16)}
                Z
              </p>
            )}
          </div>
          <div className="weather-slider-input">
            <input
              type="range"
              min={0}
              max={trackLength > 0 ? trackLength - 1 : overlayHours.length - 1}
              value={selectedOverlayHour}
              onChange={(e) => setSelectedOverlayHour(parseInt(e.target.value))}
            />
          </div>
        </div>
      )}
    </div>
  )
}

export default WeatherSlider
