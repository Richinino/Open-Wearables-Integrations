package sk.zdravie.app.data

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class TrackParserTest {
    private fun body(track: Any?) = JSONObject().put("timezone", "Europe/Bratislava")
        .put("workout", JSONObject().put("id", "w1")).put("track", track ?: JSONObject.NULL)

    private fun track(points: Int = 3) = JSONObject().put("id", "w1").put("step_s", 5).put("points", points)
        .put("series", JSONObject()
            .put("hr", JSONArray(listOf(120, JSONObject.NULL, 130)))
            .put("speed", JSONArray(listOf(3.0, 3.1)))
            .put("mystery", JSONArray(listOf(1, 2, 3))))
        .put("stats", JSONObject().put("distance_m", 30.0).put("moving_s", 15).put("speed_avg", 2.0).put("elevation_min", -3.5))
        .put("splits", JSONArray().put(JSONObject().put("distance_m", 30.0).put("duration_s", 15.0).put("hr_avg", 125)))
        .put("split_m", 1000).put("route", JSONArray().put(JSONArray(listOf(0, 0.0, 0.0))).put(JSONArray(listOf(10, 1.5, 20.0)))
            .put(JSONArray(listOf(1, 2))))
        .put("max_hr", 190)

    @Test fun `a track keeps its series, stats, splits and route`() {
        val parsed = TrackParser.track(body(track()))!!
        assertEquals(5.0, parsed.stepS, 0.0)
        assertEquals(listOf(120.0, null, 130.0), parsed.series["hr"])
        // A series of the wrong length and an unknown one are dropped.
        assertEquals(setOf("hr"), parsed.series.keys)
        assertEquals(30.0, parsed.stats.distanceM!!, 0.0)
        assertEquals(-3.5, parsed.stats.elevationMin!!, 0.0)
        assertEquals(125.0, parsed.splits.single().hrAvg!!, 0.0)
        assertEquals(2, parsed.route.size)
        assertEquals(190.0, parsed.maxHr!!, 0.0)
    }

    @Test fun `a null track is no track yet`() {
        assertNull(TrackParser.track(body(null)))
        assertNull(TrackParser.track(JSONObject().put("workout", JSONObject())))
    }

    @Test fun `a malformed track fails`() {
        assertThrows(IllegalStateException::class.java) { TrackParser.track(body(track(points = 0))) }
        assertThrows(IllegalStateException::class.java) { TrackParser.track(body("nonsense")) }
    }
}
