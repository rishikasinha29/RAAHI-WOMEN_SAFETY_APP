# ANZEN – Women’s Safety Application

**A Location-Based Women’s Safety and Route Intelligence Platform**

ANZEN is a women’s safety application designed to help users make more informed decisions about their surroundings and travel routes. It combines geographical information, official crime statistics, community-reported hazards, route safety analysis, GPS-based location detection, and nearby emergency service discovery through an interactive map interface.

The platform aims to provide location-aware safety information and support safer travel decisions through an integrated frontend and backend system.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Objectives](#objectives)
3. [Modules Implemented](#modules-implemented)
4. [Key Features](#key-features)
5. [Technology Stack](#technology-stack)
6. [System Architecture](#system-architecture)
7. [Database Design](#database-design)
8. [Project Structure](#project-structure)
9. [Installation and Setup](#installation-and-setup)
10. [Environment Configuration](#environment-configuration)
11. [Running the Application](#running-the-application)
12. [API Endpoints](#api-endpoints)
13. [Route Safety Scoring](#route-safety-scoring)
14. [Geographical and External Data Sources](#geographical-and-external-data-sources)
15. [Testing](#testing)
16. [Current Data Coverage and Limitations](#current-data-coverage-and-limitations)
17. [Future Enhancements](#future-enhancements)
18. [Contributors](#contributors)
19. [License](#license)

---

## Project Overview

ANZEN is developed to address the need for accessible, location-based safety information for women. Traditional navigation applications primarily focus on distance and estimated travel time. ANZEN extends this concept by incorporating safety-related information into geographical navigation.

The application brings together:

- Geographical and administrative data.
- Official crime statistics.
- Community-reported safety hazards.
- Rule-based route safety assessment.
- Current GPS location detection.
- City and locality search.
- Nearby emergency service discovery.
- Interactive map-based visualization.

The system uses a React-based frontend, a Node.js and Express backend, and a PostgreSQL database enhanced with PostGIS for geographical operations.

## Objectives

- Build a centralized geographical database covering Indian states, districts, cities, and localities.
- Integrate available official crime statistics into geographical visualizations.
- Develop a route safety assessment mechanism using crime and hazard information.
- Help users identify safety-related information associated with their routes.
- Detect and display the user's current geographical location.
- Enable manual search for cities, localities, and places.
- Identify nearby police stations, women police stations, hospitals, clinics, and ambulance services.
- Provide an integrated location intelligence system through backend APIs.

---

## Modules Implemented

### Module 1 – Crime Data and Geographical Database

This module establishes the geographical and crime-data foundation of the application.

**Implemented functionality:**

- Integrated administrative geographical data for Indian states and Union Territories.
- Added district-level geographical master records.
- Created city and locality master datasets.
- Established relationships between cities, districts, and states.
- Integrated available NCRB city-level crime statistics.
- Implemented geographical metadata and coordinate storage.
- Added geocoding support using Nominatim and OpenStreetMap.
- Stored geocoding provenance and confidence-related metadata.
- Added geographical validation to identify missing or invalid coordinates.
- Connected crime records with their corresponding geographical entities.

**Database coverage recorded during development:**

| Dataset                      | Records |
| ---------------------------- | ------: |
| States and Union Territories |      36 |
| Districts                    |     785 |
| Cities                       |      53 |
| Localities                   |     133 |
| Community crime incidents    |      23 |
| Official crime-area records  |     121 |

The official crime dataset includes available city-level statistics for the category *Crime Against Women (IPC+SLL)* across multiple years.

### Module 2 – Route Safety Analysis

This module introduces safety-oriented route assessment rather than relying exclusively on conventional distance and travel-time calculations.

**Implemented functionality:**

- Backend route analysis and safety assessment.
- Integration of crime-related risk information.
- Integration of community-reported hazard information.
- Weighted risk calculation.
- Route-level and segment-level safety assessment.
- Safety classification based on calculated scores.
- Explanation of contributing risk factors.
- Availability-aware handling of missing or incomplete safety evidence.
- Time-context classification based on Indian Standard Time.

**Safety classification:**

| Safety score          | Classification         | Meaning                            |
| --------------------- | ---------------------- | ---------------------------------- |
| 80–100                | Green – Low Risk       | Lower calculated risk              |
| 65–79                 | Yellow – Moderate Risk | Moderate calculated risk           |
| 40–64                 | Orange – High Risk     | Elevated calculated risk           |
| Below 40              | Red – Critical Risk    | High calculated risk               |
| Insufficient evidence | Unknown                | Not enough reliable data to assess |

The scoring mechanism uses crime-related risk and community-reported hazards. It is rule-based and explainable, rather than a trained machine-learning prediction model.

### Module 3 – Location Intelligence

This module connects geographical information, user location, map visualization, and nearby emergency services.

**Implemented functionality:**

**1. Interactive India Safety Map**

- Map-based geographical visualization.
- Display of available official crime and hazard information.
- Integration of emergency service markers.
- Interactive map navigation and zoom controls.

**2. Current GPS Location Detection**

- Browser-based geolocation.
- Automatic location detection when the application loads.
- Automatic map centring after GPS coordinates are obtained.
- User-location marker on the map.
- Recentring functionality.
- Navigation-related live location tracking.

**3. Manual Location Search**

- City and locality search.
- Place search using the backend geocoding service.
- Nominatim-based geographical search restricted to India.

**4. Nearby Emergency Services**

- Nearby police stations.
- Women police stations identified using available OpenStreetMap tags and name information.
- Hospitals.
- Clinics.
- Ambulance stations.

The nearby services feature uses OpenStreetMap data through the Overpass API. Results include available facility details such as name, category, address, contact information, and opening hours.

**5. Centralized Location Intelligence**

- Backend integration of geographical master data.
- Geocoding and location search.
- Nearby emergency service discovery.
- Crime and hazard information integration.
- Location-aware map functionality.

---

## Key Features

| Feature                 | Description                                                     |
| ----------------------- | --------------------------------------------------------------- |
| Interactive Map         | Displays geographical and safety-related information            |
| GPS Detection           | Detects the user's current location                             |
| Automatic Map Centring  | Opens the map around the detected user location                 |
| Location Search         | Supports city, locality, and place searches                     |
| Crime Data Integration  | Displays available official crime statistics                    |
| Hazard Reporting        | Supports community-based safety reporting                       |
| Route Safety Assessment | Evaluates routes using crime and hazard information             |
| Risk Classification     | Displays Green, Yellow, Orange, Red, or Unknown classifications |
| Nearby Police Stations  | Identifies nearby police facilities                             |
| Women Police Stations   | Identifies facilities with relevant available tags or names     |
| Nearby Hospitals        | Displays nearby hospitals and clinics                           |
| Ambulance Services      | Identifies available ambulance-related facilities               |
| SOS Functionality       | Provides an emergency assistance workflow                       |

---

## Technology Stack

### Frontend

- React.js
- Vite
- JavaScript
- CSS
- React Leaflet
- Leaflet
- Lucide React

### Backend

- Node.js
- Express.js
- REST APIs
- JavaScript

### Database

- PostgreSQL
- PostGIS

### Mapping and External Services

- OpenStreetMap
- Nominatim Geocoding API
- Overpass API
- OSRM Routing API

### Development and Version Control

- Git
- GitHub
- Docker
- npm
- PowerShell

---

## System Architecture

ANZEN follows a client-server architecture.

```text
                  USER
                   |
                   v
          REACT FRONTEND
           (Vite + Leaflet)
                   |
                   v
            REST API LAYER
          (Node.js + Express)
                   |
        +----------+-----------+
        |          |           |
        v          v           v
   LOCATION     ROUTE       SAFETY
   SERVICES    SERVICES    SERVICES
        |          |           |
        +----------+-----------+
                   |
                   v
          POSTGRESQL + POSTGIS
                   |
                   v
       GEOGRAPHICAL AND CRIME DATA
```

External services provide geographical search, routing, and nearby points of interest.

---

## Database Design

The application uses PostgreSQL with the PostGIS extension to support geographical data storage and spatial operations.

Important database entities include:

| Table                | Purpose                                                                  |
| -------------------- | ------------------------------------------------------------------------ |
| states               | Stores Indian states and Union Territories                               |
| districts            | Stores administrative district information                               |
| locations_city       | Stores city-level geographical information                               |
| locations_locality   | Stores locality-level geographical information                           |
| crime_incidents      | Stores community-related crime incident records                          |
| official_crime_areas | Stores available official crime statistics and geographical associations |
| hazards              | Stores reported safety hazards                                           |
| hazard_categories    | Defines hazard categories                                                |
| route_analysis_logs  | Stores route analysis information                                        |
| sos_sessions         | Stores SOS session information                                           |

Database migrations are maintained in the `db/migrations` directory.

The application uses geographical coordinates and spatial geometry fields to support location-aware queries and map visualization.

---

## Project Structure

```text
RAAHI-WOMEN_SAFETY_APP/
│
├── db/
│   └── migrations/
│
├── scripts/
│   └── geocodeCities.js
│
├── server/
│   ├── routes/
│   │   ├── auth.js
│   │   ├── locations.js
│   │   ├── routes.js
│   │   ├── hazards.js
│   │   ├── reports.js
│   │   ├── sos.js
│   │   └── officialCrime.js
│   │
│   ├── services/
│   │   ├── geocoding.js
│   │   ├── routing.js
│   │   ├── hazardAnalysis.js
│   │   ├── crimeAnalysis.js
│   │   ├── officialCrimeAnalysis.js
│   │   ├── routeSafety.js
│   │   ├── routeSafetyScoring.js
│   │   └── emergencyServices.js
│   │
│   ├── db.js
│   └── index.js
│
├── src/
│   ├── components/
│   │   ├── MapView.jsx
│   │   ├── MapController.jsx
│   │   ├── EmergencyServicesLayer.jsx
│   │   ├── OfficialCrimeLayer.jsx
│   │   └── UserLocationMarker.jsx
│   │
│   ├── hooks/
│   ├── services/
│   ├── App.jsx
│   └── App.css
│
├── tests/
│   └── routeSafety.test.js
│
├── docker-compose.yml
├── package.json
├── package-lock.json
└── README.md
```

*The structure above highlights the principal project directories and selected files; additional components, routes, services, and configuration files are maintained in the repository.*

---

## Installation and Setup

### Prerequisites

Install the following:

- Node.js (compatible with the project's package requirements)
- npm
- Docker Desktop
- Git
- PostgreSQL with PostGIS, or the provided Docker database setup

### 1. Clone the Repository

```bash
git clone https://github.com/rishikasinha29/RAAHI-WOMEN_SAFETY_APP.git
```

### 2. Navigate to the Project

```bash
cd RAAHI-WOMEN_SAFETY_APP
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Create a local `.env` file using the configuration required by the backend.

The configuration must include the database connection details and any authentication or service configuration required by the project.

Do not commit `.env` files or expose credentials in the repository.

### 5. Start the Database

If using the supplied Docker Compose configuration:

```bash
docker compose up -d
```

Verify that the PostgreSQL/PostGIS container is running before starting the backend.

### 6. Apply Database Migrations

Apply the SQL migration files in `db/migrations` in their intended sequence, using the project's database configuration.

Ensure the PostGIS extension is available and enabled in the database.

---

## Running the Application

### Start the Development Server

```bash
npm run dev
```

The development environment starts the Vite frontend and the configured Node.js backend.

Default development addresses:

| Service      | Address                                                              |
| ------------ | -------------------------------------------------------------------- |
| Frontend     | [http://localhost:5173](http://localhost:5173)                       |
| Backend API  | [http://localhost:5000](http://localhost:5000)                       |
| Health Check | [http://localhost:5000/api/health](http://localhost:5000/api/health) |

The frontend uses the configured `/api` proxy to communicate with the backend.

### Production Build

```bash
npm run build
```

### Run Tests

```bash
npm test
```

---

## Environment Configuration

The `.env` file must be configured according to the variables referenced by the backend source code.

Typical configuration categories include:

- PostgreSQL database host, port, database name, username, and password.
- Authentication or token secrets.
- External service configuration, if required.

**Important:** Use the actual variable names expected by the project's backend. Never publish database passwords, authentication secrets, or private credentials.

---

## API Endpoints

The following endpoints represent the main API functionality implemented in the application.

| Method | Endpoint                        | Purpose                                                 |
| ------ | ------------------------------- | ------------------------------------------------------- |
| GET    | `/api/health`                   | Checks backend availability                             |
| GET    | `/api/geocode?q=`               | Searches geographical locations                         |
| GET    | `/api/locations/cities`         | Retrieves city information                              |
| GET    | `/api/locations/localities`     | Retrieves locality information                          |
| GET    | `/api/locations/search?q=`      | Searches cities and localities                          |
| GET    | `/api/locations/cities/:cityId` | Retrieves city details and associated localities        |
| GET    | `/api/locations/nearby`         | Finds nearby emergency services                         |
| GET    | `/api/official-crime`           | Retrieves official crime-area information               |
| POST   | `/api/routes`                   | Route analysis, subject to the route API request schema |
| GET    | `/api/hazards`                  | Retrieves hazard information                            |

Authentication, reports, and SOS routes are also part of the backend.

Refer to the corresponding files in `server/routes/` for complete request parameters, authentication requirements, and response formats.

---

## Route Safety Scoring

The route safety scoring mechanism uses an explainable weighted approach.

The current implementation assigns:

- Crime-related risk weight: 60%.
- Hazard-related risk weight: 40%.

Crime risk is normalized using the implemented risk-score conversion, while hazard risk is derived from the hazard assessment score.

The overall safety score is calculated as:

**Safety Score = 100 − (Weighted Crime Risk + Weighted Hazard Risk)**

The system then classifies the resulting score into one of four safety levels.

Where information is unavailable or insufficient, the system can return an Unknown classification rather than presenting an unsupported safety score.

### Time Context

The application also identifies the assessment time period using Indian Standard Time:

- Day
- Evening
- Night

Time context is informational and does not currently modify the numerical safety score.

---

## Geographical and External Data Sources

### 1. National Crime Records Bureau (NCRB)

Available official city-level crime statistics are integrated into the geographical database.

The current dataset includes the category Crime Against Women (IPC+SLL).

### 2. OpenStreetMap

OpenStreetMap provides geographical information used for location-related functionality and nearby emergency service discovery.

### 3. Nominatim

Nominatim is used for geographical search and geocoding of Indian cities, localities, and places.

### 4. Overpass API

The Overpass API is used to retrieve nearby OpenStreetMap facilities, including police stations, hospitals, clinics, and ambulance stations.

### 5. OSRM

The Open Source Routing Machine is used to obtain route information and geographical route geometry.

External services are subject to availability, usage policies, rate limits, and data coverage.

---

## Testing

The application has undergone functional and integration checks during development.

Testing activities include:

- Backend health endpoint verification.
- Database connectivity and geographical data validation.
- City and locality mapping checks.
- Crime record and geographical association checks.
- Geocoding API verification.
- Nearby emergency service API verification.
- Route safety scoring unit tests.
- GPS location detection and map-centering checks.
- Frontend production build verification.

The route safety test suite was verified with **28 passing tests** during development.

The frontend production build also completed successfully after the Modules 1–3 integration work.

---

## Current Data Coverage and Limitations

ANZEN is designed to provide safety-related information, but the quality of its results depends on the availability and reliability of the underlying data.

Current limitations include:

1. Not every city and locality has verified geographical coordinates.
2. Some locality records are reference-only and require further verification.
3. Official NCRB crime records currently represent city-level statistics and must not be interpreted as exact incident locations.
4. Official crime data coverage varies by year.
5. Some historical crime-rate values are unavailable and have not been replaced with estimated values.
6. OpenStreetMap emergency service information may be incomplete, outdated, or inconsistently tagged.
7. Women police station identification uses available tags and name-based matching, which may not identify every such facility.
8. Route safety scores are rule-based assessments, not guaranteed predictions of real-world safety.
9. The current route scoring mechanism uses crime-related and community-reported hazard information; it does not represent every possible safety factor.
10. A Green classification does not guarantee that a route is completely safe.

ANZEN should be treated as an informational safety-support tool, not a replacement for emergency services, official safety advice, or personal judgement.

---

## Future Enhancements

Potential future development includes:

- Expanding verified geographical coverage across Indian cities and localities.
- Integrating additional official crime datasets.
- Improving emergency service data validation.
- Adding more infrastructure-related safety indicators.
- Developing machine-learning-based route safety prediction.
- Improving route personalization and contextual safety analysis.
- Enhancing real-time emergency assistance and notification workflows.
- Improving geographical data quality and spatial coverage.

**Primary contributions:**

- Geographical database and crime data integration.
- City and locality geocoding.
- Route safety analysis and scoring.
- GPS-based location detection.
- Interactive map integration.
- Nearby emergency service discovery.
- Frontend and backend integration.
- Testing, debugging, and GitHub version control.

---

## License

This project is developed as an academic capstone project. Licensing and reuse permissions are subject to the project's repository license and the terms of the external datasets and services used.

---

**ANZEN – Making location intelligence a part of safer journeys.**
