export function formatCoordinates(lat: number, lon: number): string {
  const latitude = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`
  const longitude = `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`

  return `${latitude}, ${longitude}`
}
