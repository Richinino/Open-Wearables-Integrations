package sk.zdravie.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import sk.zdravie.app.logic.Format
import sk.zdravie.app.logic.TrackMath
import sk.zdravie.app.model.RoutePoint
import sk.zdravie.app.ui.theme.LocalZTokens
import kotlin.math.max
import kotlin.math.min

/**
 * The route as a line on a blank canvas: north up, a scale bar for size, start green, finish ink and the
 * moment picked in a chart as a heart-coloured dot. The server sends metres from a corner, never positions.
 */
@Composable
fun RouteShape(route: List<RoutePoint>, stepS: Double, active: Int?, modifier: Modifier = Modifier, height: Dp = 260.dp) {
    val t = LocalZTokens.current
    val measurer = rememberTextMeasurer()
    val minE = route.minOf { it.east }
    val maxE = route.maxOf { it.east }
    val minN = route.minOf { it.north }
    val maxN = route.maxOf { it.north }
    val spanE = maxE - minE
    val spanN = maxN - minN
    val bar = TrackMath.scaleBar(max(max(spanE, spanN), 1.0))
    val marker = active?.let { TrackMath.routePointAt(route, it * stepS) }
    Canvas(
        modifier.fillMaxWidth().height(height).testTag("route-shape")
            .semantics { contentDescription = "Tvar trasy, približne ${Format.formatDistance(spanE)} × ${Format.formatDistance(spanN)}" },
    ) {
        val pad = 18.dp.toPx()
        val scale = min((size.width - 2 * pad) / max(spanE, 1.0).toFloat(), (size.height - 2 * pad) / max(spanN, 1.0).toFloat())
        val offsetX = (size.width - spanE.toFloat() * scale) / 2
        val offsetY = (size.height - spanN.toFloat() * scale) / 2
        fun at(point: RoutePoint) = Offset(offsetX + (point.east - minE).toFloat() * scale,
            size.height - offsetY - (point.north - minN).toFloat() * scale)
        val path = Path()
        route.forEachIndexed { index, point ->
            val o = at(point)
            if (index == 0) path.moveTo(o.x, o.y) else path.lineTo(o.x, o.y)
        }
        drawPath(path, t.track, style = Stroke(9.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawPath(path, t.accent, style = Stroke(3.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawCircle(t.bg, 7.5.dp.toPx(), at(route.first()))
        drawCircle(t.good, 6.dp.toPx(), at(route.first()))
        drawCircle(t.bg, 7.5.dp.toPx(), at(route.last()))
        drawCircle(t.ink, 6.dp.toPx(), at(route.last()))
        marker?.let {
            drawCircle(t.bg, 8.5.dp.toPx(), at(it))
            drawCircle(t.heart, 6.5.dp.toPx(), at(it))
        }
        val barPx = bar.toFloat() * scale
        if (barPx > 10.dp.toPx()) {
            val y = size.height - 6.dp.toPx()
            drawLine(t.ink2, Offset(pad, y), Offset(pad + barPx, y), 2.dp.toPx(), cap = StrokeCap.Round)
            val text = measurer.measure(Format.formatDistance(bar), TextStyle(fontSize = 10.sp, color = t.muted))
            drawText(text, topLeft = Offset(pad, y - text.size.height - 3.dp.toPx()))
        }
        val north = measurer.measure("S ↑", TextStyle(fontSize = 10.sp, color = t.muted))
        drawText(north, topLeft = Offset(size.width - north.size.width - 4.dp.toPx(), 0f))
    }
}
