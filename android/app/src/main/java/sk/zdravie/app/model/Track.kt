package sk.zdravie.app.model

/** One kilometre (five for cycling) of a workout; the last one may be shorter. */
data class TrackSplit(val distanceM: Double, val durationS: Double, val hrAvg: Double?, val cadenceAvg: Double?,
    val elevationGainM: Double?, val elevationLossM: Double?)

data class TrackStats(val distanceM: Double?, val movingS: Double?, val speedAvg: Double?, val speedMax: Double?,
    val cadenceAvg: Double?, val cadenceMax: Double?, val elevationGainM: Double?, val elevationLossM: Double?,
    val elevationMin: Double?, val elevationMax: Double?, val powerAvg: Double?, val powerMax: Double?)

/** Seconds after the start, metres east and north of the route's south-west corner: the shape, not the place. */
data class RoutePoint(val offsetS: Double, val east: Double, val north: Double)

/**
 * A workout's course from `GET /api/workouts/{id}`. Every series has [points] values, one per [stepS]
 * seconds; keys are hr, speed (m/s), cadence, elevation, power and distance; a series without values is absent.
 */
data class WorkoutTrack(val stepS: Double, val points: Int, val series: Map<String, List<Double?>>,
    val stats: TrackStats, val splits: List<TrackSplit>, val splitM: Double?, val route: List<RoutePoint>,
    val maxHr: Double?)

/** The open workout's track: [track] is null while loading; Ok(null) means owi has not made one yet. */
data class WorkoutTrackState(val id: String, val track: DailyResult<WorkoutTrack?>? = null)
