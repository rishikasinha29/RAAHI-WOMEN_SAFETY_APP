import { useEffect } from "react"
import { useMap } from "react-leaflet"

function MapController({
  selectedRoute,
  navigationActive,
  liveLocation,
  initialLocation,
  followUser,
  onUserInteraction,
}) {
  const map = useMap()
  /*
   * Initial GPS position:
   * centre the map once when the location arrives.
   */
  useEffect(() => {
    if (
      navigationActive ||
      selectedRoute ||
      !initialLocation
    ) {
      return
    }

    const lat = Number(initialLocation.lat)
    const lon = Number(initialLocation.lon)

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon)
    ) {
      return
    }

    map.setView([lat, lon], 15, {
      animate: true,
      duration: 0.8,
    })
  }, [
    initialLocation,
    navigationActive,
    selectedRoute,
    map,
  ])

  /*
   * Normal route-planning mode:
   * fit only the selected route coordinates.
   */
  useEffect(() => {
    if (
      navigationActive ||
      !selectedRoute ||
      !Array.isArray(selectedRoute.coordinates)
    ) {
      return
    }

    const coordinates =
      selectedRoute.coordinates.filter(
        (coordinate) =>
          Array.isArray(coordinate) &&
          coordinate.length >= 2 &&
          Number.isFinite(Number(coordinate[0])) &&
          Number.isFinite(Number(coordinate[1]))
      )

    if (coordinates.length < 2) {
      return
    }

    // Stop any previous map animation.
    map.stop()

    // Do not include the previous map viewport in route bounds.
    map.fitBounds(
      coordinates,
      {
        padding: [80, 80],
        maxZoom: 15,
        animate: true,
        duration: 1,
      }
    )
  }, [
    selectedRoute,
    navigationActive,
    map,
  ])

  /*
   * Navigation mode:
   * follow the live GPS position.
   */
  useEffect(() => {
    if (
      !navigationActive ||
      !liveLocation ||
      !followUser
    ) {
      return
    }

    const lat = Number(liveLocation.lat)
    const lon = Number(liveLocation.lon)

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon)
    ) {
      return
    }

    map.setView(
      [lat, lon],
      Math.max(map.getZoom(), 17),
      {
        animate: true,
        duration: 0.35,
      }
    )
  }, [
    liveLocation,
  initialLocation,
    navigationActive,
    followUser,
    map,
  ])

  /*
   * Manual map movement disables GPS following.
   */
  useEffect(() => {
    if (!navigationActive) {
      return undefined
    }

    function handleDragStart() {
      onUserInteraction?.(false)
    }

    map.on("dragstart", handleDragStart)

    return () => {
      map.off("dragstart", handleDragStart)
    }
  }, [
    map,
    navigationActive,
    onUserInteraction,
  ])

  return null
}

export default MapController
