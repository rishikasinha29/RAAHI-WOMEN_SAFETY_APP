const OVERPASS_URL =
  process.env.OVERPASS_URL ||
  "https://overpass-api.de/api/interpreter"

const CACHE_TTL_MS = 60_000
const cache = new Map()

export async function findNearbyEmergencyServices({
  lat,
  lon,
  radius = 3000,
}) {
  const latitude = Number(lat)
  const longitude = Number(lon)
  const searchRadius = Number(radius)

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < 6 ||
    latitude > 38 ||
    longitude < 68 ||
    longitude > 98
  ) {
    throw new Error("A valid location within India is required.")
  }

  if (
    !Number.isFinite(searchRadius) ||
    searchRadius < 500 ||
    searchRadius > 10000
  ) {
    throw new Error("Search radius must be between 500 and 10000 metres.")
  }

  const cacheKey = [
    latitude.toFixed(3),
    longitude.toFixed(3),
    searchRadius,
  ].join(":")

  const cached = cache.get(cacheKey)

  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data
  }

  const around = `(around:${searchRadius},${latitude},${longitude})`

  const overpassQuery = `
    [out:json][timeout:20];
    (
      nwr${around}[amenity=police];
      nwr${around}[police=women];
      nwr${around}[amenity=hospital];
      nwr${around}[amenity=clinic];
      nwr${around}[emergency=ambulance_station];
    );
    out center tags;
  `

  const response = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Accept": "application/json",
      "User-Agent": "ANZEN-Safety-Platform/1.0",
    },
    body: new URLSearchParams({
      data: overpassQuery,
    }),
    signal: AbortSignal.timeout(25000),
  })

  if (!response.ok) {
    throw new Error(
      `Emergency-services provider returned status ${response.status}.`
    )
  }

  const payload = await response.json()

  if (!Array.isArray(payload.elements)) {
    throw new Error("Invalid emergency-services response.")
  }

  const services = payload.elements
    .map((element) => {
      const tags = element.tags || {}
      const elementLat = element.lat ?? element.center?.lat
      const elementLon = element.lon ?? element.center?.lon

      if (
        !Number.isFinite(Number(elementLat)) ||
        !Number.isFinite(Number(elementLon))
      ) {
        return null
      }

      let category = null

      if (
        tags.amenity === "police" ||
        tags.police === "women"
      ) {
        category = "police"
      } else if (tags.amenity === "hospital") {
        category = "hospital"
      } else if (tags.amenity === "clinic") {
        category = "clinic"
      } else if (tags.emergency === "ambulance_station") {
        category = "ambulance"
      }

      if (!category) return null

      const searchableName = [
        tags.name,
        tags["name:en"],
        tags.operator,
      ].filter(Boolean).join(" ")

      const womenPoliceStation =
        category === "police" &&
        (
          tags.police === "women" ||
          /women|woman|mahila/i.test(searchableName)
        )

      return {
        id: `${element.type}/${element.id}`,
        name:
          tags.name ||
          tags["name:en"] ||
          (womenPoliceStation
            ? "Women's Police Station"
            : category === "police"
              ? "Police Station"
              : category === "ambulance"
                ? "Ambulance Station"
                : category === "hospital"
                  ? "Hospital"
                  : "Clinic"),
        category,
        womenPoliceStation,
        lat: Number(elementLat),
        lon: Number(elementLon),
        address: [
          tags["addr:street"],
          tags["addr:suburb"],
          tags["addr:city"],
        ].filter(Boolean).join(", "),
        phone: tags.phone || tags["contact:phone"] || null,
        openingHours: tags.opening_hours || null,
        source: "OpenStreetMap",
      }
    })
    .filter(Boolean)

  const result = {
    services,
    count: services.length,
    radius: searchRadius,
    source: "OpenStreetMap contributors via Overpass API",
    retrievedAt: new Date().toISOString(),
  }

  cache.set(cacheKey, {
    timestamp: Date.now(),
    data: result,
  })

  return result
}
