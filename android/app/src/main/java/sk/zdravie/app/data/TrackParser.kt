package sk.zdravie.app.data

import org.json.JSONArray
import org.json.JSONObject
import sk.zdravie.app.model.*

/**
 * Parser of `GET /api/workouts/{id}`. A missing or null `track` is no track yet; a malformed track fails
 * the parse. Series of the wrong length are dropped, unknown series ignored.
 */
object TrackParser {
    private val SERIES = setOf("hr", "speed", "cadence", "elevation", "power", "distance")
    private const val MAX_POINTS = 5000

    fun track(value: JSONObject): WorkoutTrack? {
        val raw = value.opt("track")
        if (raw == null || raw == JSONObject.NULL) return null
        val track = raw as? JSONObject ?: error("Invalid track")
        val step = track.number("step_s")?.takeIf { it > 0 } ?: error("Invalid step")
        val points = (track.opt("points") as? Number)?.toInt()?.takeIf { it in 1..MAX_POINTS } ?: error("Invalid points")
        val series = LinkedHashMap<String, List<Double?>>()
        (track.opt("series") as? JSONObject)?.let { all ->
            for (key in all.keys()) {
                if (key !in SERIES) continue
                val values = all.opt(key) as? JSONArray ?: continue
                if (values.length() != points) continue
                series[key] = (0 until values.length()).map { index ->
                    (values.opt(index) as? Number)?.toDouble()?.takeIf { it.isFinite() }
                }
            }
        }
        val stats = track.opt("stats") as? JSONObject ?: JSONObject()
        val splits = (track.opt("splits") as? JSONArray)?.let { list ->
            (0 until list.length()).mapNotNull { index ->
                val split = list.opt(index) as? JSONObject ?: return@mapNotNull null
                val distance = split.number("distance_m") ?: return@mapNotNull null
                val duration = split.number("duration_s") ?: return@mapNotNull null
                TrackSplit(distance, duration, split.number("hr_avg"), split.number("cadence_avg"),
                    split.number("elevation_gain_m"), split.number("elevation_loss_m"))
            }
        } ?: emptyList()
        val route = (track.opt("route") as? JSONArray)?.let { list ->
            (0 until list.length()).mapNotNull { index ->
                val point = list.opt(index) as? JSONArray ?: return@mapNotNull null
                if (point.length() != 3) return@mapNotNull null
                val numbers = (0 until 3).map { (point.opt(it) as? Number)?.toDouble()?.takeIf { v -> v.isFinite() } }
                if (numbers.any { it == null }) null else RoutePoint(numbers[0]!!, numbers[1]!!, numbers[2]!!)
            }
        } ?: emptyList()
        return WorkoutTrack(step, points, series,
            TrackStats(stats.number("distance_m"), stats.number("moving_s"), stats.number("speed_avg"),
                stats.number("speed_max"), stats.number("cadence_avg"), stats.number("cadence_max"),
                stats.number("elevation_gain_m"), stats.number("elevation_loss_m"),
                stats.number("elevation_min", signed = true), stats.number("elevation_max", signed = true),
                stats.number("power_avg"), stats.number("power_max")),
            splits, track.number("split_m"), route, track.number("max_hr"))
    }

    private fun JSONObject.number(key: String, signed: Boolean = false): Double? {
        val number = (opt(key) as? Number)?.toDouble() ?: return null
        return number.takeIf { it.isFinite() && (signed || it >= 0) }
    }
}
