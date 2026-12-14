package sk.zdravie.app.logic

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import sk.zdravie.app.model.RoutePoint
import sk.zdravie.app.model.TrackSplit
import sk.zdravie.app.model.WorkoutTrack

/** Pace, elapsed time, axes and the shape of a workout's series; the same rules as the web's lib/track.ts. */
object TrackMath {
    private val ON_FOOT = setOf("running", "walking", "hiking", "treadmill", "trail_running", "indoor_running")
    private val CYCLING = setOf("cycling", "indoor_cycling", "mountain_biking", "road_cycling")
    /** Below this a reading is a stop, and its pace would only stretch the axis. */
    private const val MIN_PACE_SPEED = 0.7
    /** Zone thresholds as shares of the maximum heart rate, as owi counts zone minutes. */
    val ZONE_SHARES = listOf(0.5, 0.7, 0.85)
    private const val BRIDGE_S = 150.0

    fun usesPace(type: String): Boolean = type.trim().lowercase() in ON_FOOT
    fun isCycling(type: String): Boolean = type.trim().lowercase() in CYCLING

    /** Minutes per kilometre; null for a stop or no reading. */
    fun paceOf(speed: Double?): Double? = speed?.takeIf { it >= MIN_PACE_SPEED }?.let { 1000.0 / it / 60.0 }

    /** 4:51 from 4.85 minutes. */
    fun formatPace(minutes: Double?): String {
        if (minutes == null || !minutes.isFinite()) return Format.DASH
        var whole = floor(minutes).toInt()
        var seconds = ((minutes - whole) * 60).roundToInt()
        if (seconds == 60) { whole += 1; seconds = 0 }
        return "$whole:${seconds.toString().padStart(2, '0')}"
    }

    fun formatSpeedKmh(speed: Double?): String =
        if (speed == null || !speed.isFinite()) Format.DASH else String.format(java.util.Locale.forLanguageTag("sk"), "%.1f", speed * 3.6)

    /** 7:05, 34:10 or 1:02:30 from seconds since the start. */
    fun formatElapsed(seconds: Double): String {
        val total = max(0, seconds.roundToInt())
        val hours = total / 3600
        val minutes = (total % 3600) / 60
        val rest = total % 60
        fun pad(v: Int) = v.toString().padStart(2, '0')
        return if (hours > 0) "$hours:${pad(minutes)}:${pad(rest)}" else "$minutes:${pad(rest)}"
    }

    /** Ticks along the time axis in seconds, on round minutes, at most [maxTicks] of them. */
    fun elapsedTicks(durationS: Double, maxTicks: Int = 4): List<Double> {
        val minutes = durationS / 60
        val step = listOf(1, 2, 5, 10, 15, 20, 30, 60, 90, 120, 180, 240).firstOrNull { minutes / it <= maxTicks } ?: 360
        return generateSequence(0.0) { it + step }.takeWhile { it <= minutes + 1e-9 }.map { it * 60 }.toList()
    }

    fun formatElapsedTick(seconds: Double): String {
        val minutes = (seconds / 60).roundToInt()
        if (minutes == 0) return "0"
        if (minutes < 60) return "$minutes min"
        val rest = minutes % 60
        return if (rest == 0) "${minutes / 60} h" else "${minutes / 60} h ${rest.toString().padStart(2, '0')}"
    }

    fun quantile(values: List<Double?>, share: Double): Double? {
        val known = values.filterNotNull().filter { it.isFinite() }.sorted()
        if (known.isEmpty()) return null
        return known[min(known.size - 1, max(0, (share * (known.size - 1)).roundToInt()))]
    }

    /** All values except a few outliers (GPS jumps, a stop's pace); values outside are drawn at the edge. */
    fun displayRange(values: List<Double?>, trim: Double = 0.02): Pair<Double, Double>? {
        val low = quantile(values, trim) ?: return null
        val high = quantile(values, 1 - trim) ?: return null
        return if (high - low < 1e-9) (low - 1) to (high + 1) else low to high
    }

    /** The steady part of a run: it ends at 1.6 times the median pace, so stops do not flatten the running. */
    fun paceRange(values: List<Double?>): Pair<Double, Double>? {
        val low = quantile(values, 0.02) ?: return null
        val median = quantile(values, 0.5) ?: return null
        val high = quantile(values, 0.98) ?: return null
        val top = min(high, median * 1.6)
        return if (top - low < 0.2) (low - 0.2) to (top + 0.2) else low to top
    }

    /** Pace (min/km) on foot, km/h otherwise; null without speed. */
    fun speedSeries(track: WorkoutTrack, type: String): List<Double?>? {
        val speed = track.series["speed"] ?: return null
        return if (usesPace(type)) speed.map { paceOf(it) } else speed.map { it?.times(3.6) }
    }

    /** Cadence without the zeros of standing still. */
    fun cadenceSeries(values: List<Double?>?): List<Double?>? = values?.map { it?.takeIf { v -> v > 0 } }

    fun hasAny(values: List<Double?>?): Boolean = values?.any { it != null } == true

    /**
     * Runs of indices drawn as one line. A gap up to 1.5 times the series' usual spacing (one reading a
     * minute on detected walks) is drawn through; a longer one, a pause or the watch off the wrist, breaks it.
     */
    fun segments(values: List<Double?>, stepS: Double): List<List<Int>> {
        val known = values.indices.filter { values[it] != null }
        val spacing = known.zipWithNext { a, b -> b - a }.sorted()
        val usual = spacing.getOrNull(spacing.size / 2) ?: 1
        val bridge = min(max(2, ceil(usual * 1.5).toInt()), ceil(BRIDGE_S / stepS).toInt())
        val runs = mutableListOf<MutableList<Int>>()
        var last = Int.MIN_VALUE / 2
        for (index in known) {
            if (index - last <= bridge && runs.isNotEmpty()) runs.last().add(index) else runs.add(mutableListOf(index))
            last = index
        }
        return runs
    }

    /** Whole-number ticks (or fractions for a narrow range) covering [low, high] in at most [intervals] steps. */
    fun ticks(low: Double, high: Double, intervals: Int = 4): List<Double> {
        val span = max(high - low, 1e-6)
        val step = listOf(0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0, 20.0, 25.0, 50.0, 100.0, 200.0, 500.0)
            .firstOrNull { span / it <= intervals } ?: 1000.0
        val first = floor(low / step) * step
        return generateSequence(first) { it + step }.takeWhile { it <= high + step * 0.999 }
            .map { (it * 1000).roundToInt() / 1000.0 }.toList()
    }

    fun splitPace(split: TrackSplit): Double? =
        if (split.distanceM > 0 && split.durationS > 0) split.durationS / 60 / (split.distanceM / 1000) else null

    /** The fastest full split; null with fewer than two full ones. */
    fun fastestSplit(splits: List<TrackSplit>, splitM: Double?): Int? {
        val full = splits.indices.mapNotNull { index ->
            val split = splits[index]
            if (split.distanceM >= (splitM ?: 1000.0) - 0.5) splitPace(split)?.let { index to it } else null
        }
        if (full.size < 2) return null
        return full.minBy { it.second }.first
    }

    fun routePointAt(route: List<RoutePoint>, seconds: Double): RoutePoint? = route.minByOrNull { abs(it.offsetS - seconds) }

    /** A round length for the route's scale bar, about a quarter of [span] metres. */
    fun scaleBar(span: Double): Double =
        listOf(50.0, 100.0, 200.0, 250.0, 500.0, 1000.0, 2000.0, 2500.0, 5000.0, 10000.0, 20000.0, 50000.0)
            .minBy { abs(it - span / 4) }
}
