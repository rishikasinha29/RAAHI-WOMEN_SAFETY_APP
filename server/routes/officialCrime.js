
import express from "express"
import { query } from "../db.js"
import {
  getOfficialCrimeCityStats,
  getOfficialCrimeCityTrend,
  getOfficialCrimeCoverage,
} from "../services/officialCrimeAnalysis.js"
const router = express.Router()

router.get("/", async (req, res, next) => {
  try {
    const {
      year,
      category,
      state,
      level,
    } = req.query

    const params = []
    const conditions = []

    if (year) {
      const parsedYear = Number(year)

      if (
        !Number.isInteger(parsedYear) ||
        parsedYear < 1900 ||
        parsedYear > 2100
      ) {
        return res.status(400).json({
          error: "Invalid year.",
        })
      }

      params.push(parsedYear)

      conditions.push(
        `o.source_year = $${params.length}`
      )
    }

    if (category) {
      params.push(category)

      conditions.push(
        `o.crime_category = $${params.length}`
      )
    }

    if (state) {
      params.push(state)

      conditions.push(
        `LOWER(s.state_name_english) = LOWER($${params.length})`
      )
    }

    if (level) {
      const validLevels = [
        "state",
        "district",
        "city",
        "police_station",
        "hotspot",
      ]

      if (!validLevels.includes(level)) {
        return res.status(400).json({
          error: "Invalid geographic level.",
        })
      }

      params.push(level)

      conditions.push(
        `o.area_level = $${params.length}`
      )
    }

    const whereClause =
      conditions.length > 0
        ? `WHERE ${conditions.join(" AND ")}`
        : ""

    const result = await query(
      `
      SELECT
        o.id,
        o.source_agency,
        o.source_dataset,
        o.source_year,
        o.area_level,
        o.area_name,
        o.state_name,
        o.crime_category,
        o.crime_count,
        o.population,
        o.crime_rate,
        o.intensity_score,
        o.chargesheeting_rate,
        o.source_url,

        o.city_id,
        o.state_code,

        c.city_name,
        s.state_name_english AS lgd_state_name,

        ST_AsGeoJSON(o.geom)::json AS geometry

      FROM official_crime_areas o

      LEFT JOIN locations_city c
        ON c.city_id = o.city_id

      LEFT JOIN states s
        ON s.state_code = o.state_code

      ${whereClause}

      ORDER BY
        o.source_year DESC,
        o.crime_category,
        o.area_name
      `,
      params
    )

    const features = result.rows.map(
      (row) => ({
        type: "Feature",

        geometry:
          row.geometry,

        properties: {
          id:
            row.id,

          sourceAgency:
            row.source_agency,

          sourceDataset:
            row.source_dataset,

          sourceYear:
            row.source_year,

          areaLevel:
            row.area_level,

          areaName:
            row.area_name,

          stateName:
            row.lgd_state_name ||
            row.state_name,

          crimeCategory:
            row.crime_category,

          crimeCount:
            Number(row.crime_count),

          population:
            row.population !== null
              ? Number(row.population)
              : null,

          crimeRate:
            row.crime_rate !== null
              ? Number(row.crime_rate)
              : null,

          intensityScore:
            row.intensity_score !== null
              ? Number(row.intensity_score)
              : null,

          chargesheetingRate:
            row.chargesheeting_rate !== null
              ? Number(row.chargesheeting_rate)
              : null,

          sourceUrl:
            row.source_url,

          cityId:
            row.city_id,

          cityName:
            row.city_name,

          stateCode:
            row.state_code,
        },
      })
    )

    return res.json({
      type: "FeatureCollection",
      features,
    })
  } catch (error) {
    next(error)
  }
})

/*
 * GET /api/official-crime/stats
 *
 * Query parameters:
 * year, cityId, stateCode
 *
 * Returns official NCRB city-level crime statistics.
 */
router.get("/stats", async (req, res, next) => {
  try {
    const {
      year,
      cityId,
      stateCode,
    } = req.query

    const result = await getOfficialCrimeCityStats({
      year,
      cityId,
      stateCode,
    })

    return res.json(result)
  } catch (error) {
    if (
      error.message.startsWith("Unsupported crime data year") ||
      error.message === "Invalid state code."
    ) {
      return res.status(400).json({
        error: error.message,
      })
    }

    next(error)
  }
})

/*
 * GET /api/official-crime/trend/:cityId
 *
 * Returns historical official crime statistics
 * for one city.
 */
router.get("/trend/:cityId", async (req, res, next) => {
  try {
    const result = await getOfficialCrimeCityTrend(
      req.params.cityId
    )

    return res.json(result)
  } catch (error) {
    next(error)
  }
})

/*
 * GET /api/official-crime/coverage
 *
 * Returns available official dataset coverage.
 */
router.get("/coverage", async (req, res, next) => {
  try {
    const result = await getOfficialCrimeCoverage()

    return res.json(result)
  } catch (error) {
    next(error)
  }
})

export default router
