import {
  CircleMarker,
  Popup,
} from "react-leaflet"

const CATEGORY_STYLES = {
  police: {
    color: "#2563eb",
    label: "Police Station",
  },
  hospital: {
    color: "#dc2626",
    label: "Hospital",
  },
  clinic: {
    color: "#0d9488",
    label: "Clinic",
  },
  ambulance: {
    color: "#ea580c",
    label: "Ambulance Station",
  },
}

function EmergencyServicesLayer({
  services = [],
}) {
  if (!Array.isArray(services)) {
    return null
  }

  return (
    <>
      {services.map((service) => {
        const latitude = Number(service.lat)
        const longitude = Number(service.lon)

        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude)
        ) {
          return null
        }

        const style =
          CATEGORY_STYLES[service.category] ||
          CATEGORY_STYLES.police

        return (
          <CircleMarker
            key={service.id}
            center={[latitude, longitude]}
            radius={8}
            pathOptions={{
              color: "#ffffff",
              weight: 2,
              fillColor: style.color,
              fillOpacity: 0.95,
            }}
          >
            <Popup>
              <div className="emergency-service-popup">
                <strong>
                  {service.name || style.label}
                </strong>

                <div>{style.label}</div>

                {service.womenPoliceStation && (
                  <div>
                    Women's Police Station
                  </div>
                )}

                {service.address && (
                  <div>{service.address}</div>
                )}

                {service.phone && (
                  <div>
                    Phone: {service.phone}
                  </div>
                )}

                {service.openingHours && (
                  <div>
                    Hours: {service.openingHours}
                  </div>
                )}

                <small>
                  Source: OpenStreetMap
                </small>
              </div>
            </Popup>
          </CircleMarker>
        )
      })}
    </>
  )
}

export default EmergencyServicesLayer
