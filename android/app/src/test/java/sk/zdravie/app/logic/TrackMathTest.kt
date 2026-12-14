package sk.zdravie.app.logic

import org.junit.Assert.*
import org.junit.Test
import sk.zdravie.app.model.RoutePoint
import sk.zdravie.app.model.TrackSplit

class TrackMathTest {
    @Test fun `pace from speed leaves stops out and rounds a full minute up`() {
        assertEquals(5.0, TrackMath.paceOf(1000.0 / 300)!!, 1e-9)
        assertNull(TrackMath.paceOf(0.2))
        assertEquals("4:51", TrackMath.formatPace(4.85))
        assertEquals("5:00", TrackMath.formatPace(4.999))
        assertEquals(Format.DASH, TrackMath.formatPace(null))
        assertEquals("18,0", TrackMath.formatSpeedKmh(5.0))
    }

    @Test fun `pace on foot, speed on a bike`() {
        assertTrue(TrackMath.usesPace("running"))
        assertTrue(TrackMath.usesPace("walking"))
        assertFalse(TrackMath.usesPace("cycling"))
        assertTrue(TrackMath.isCycling("cycling"))
    }

    @Test fun `elapsed time and its axis`() {
        assertEquals("7:05", TrackMath.formatElapsed(425.0))
        assertEquals("1:02:30", TrackMath.formatElapsed(3750.0))
        assertEquals(listOf(0.0, 600.0, 1200.0, 1800.0), TrackMath.elapsedTicks(35 * 60.0))
        assertEquals("1 h 30", TrackMath.formatElapsedTick(5400.0))
    }

    @Test fun `an outlier does not stretch the axis and stops do not flatten the pace`() {
        assertEquals(4.0 to 6.0, TrackMath.displayRange(List(99) { 5.0 } + 40.0))
        val pace = List(90) { 5.0 } + List(10) { 20.0 }
        assertEquals(8.0, TrackMath.paceRange(pace)!!.second, 1e-9)
        assertNull(TrackMath.displayRange(listOf(null, null)))
    }

    @Test fun `sparse readings are drawn through, a long pause breaks the line`() {
        val sparse = List(60) { if (it % 12 == 0) 1.4 else null }
        assertEquals(1, TrackMath.segments(sparse, 5.0).size)
        val dense = List(40) { if (it in 10..29) null else 150.0 }
        assertEquals(2, TrackMath.segments(dense, 5.0).size)
    }

    @Test fun `splits and the fastest full one`() {
        val splits = listOf(TrackSplit(1000.0, 300.0, 150.0, null, null, null), TrackSplit(1000.0, 280.0, 160.0, null, null, null),
            TrackSplit(300.0, 60.0, 170.0, null, null, null))
        assertEquals(5.0, TrackMath.splitPace(splits[0])!!, 1e-9)
        assertEquals(1, TrackMath.fastestSplit(splits, 1000.0))
        assertNull(TrackMath.fastestSplit(splits.take(1), 1000.0))
    }

    @Test fun `route point at a moment and a round scale`() {
        val route = listOf(RoutePoint(0.0, 0.0, 0.0), RoutePoint(10.0, 5.0, 5.0), RoutePoint(20.0, 10.0, 10.0))
        assertEquals(route[1], TrackMath.routePointAt(route, 12.0))
        assertEquals(500.0, TrackMath.scaleBar(1600.0), 0.0)
        assertEquals(listOf(0.0, 50.0, 100.0, 150.0, 200.0), TrackMath.ticks(0.0, 195.0))
    }
}
