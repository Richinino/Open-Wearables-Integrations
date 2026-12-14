package sk.zdravie.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import sk.zdravie.app.logic.TrackMath
import sk.zdravie.app.ui.screens.today.mono
import sk.zdravie.app.ui.theme.LocalZTokens
import kotlin.math.max
import kotlin.math.min

/** A shaded value range behind the line, e.g. a heart-rate zone. */
data class ChartBand(val from: Double, val to: Double, val color: Color, val label: String)

/**
 * One series of a workout over its time: a line with a soft area, a time axis in round minutes and a
 * crosshair shared with the other charts of the sheet. Tap or drag picks a moment; the readout above shows it.
 */
@Composable
fun TrackChart(
    values: List<Double?>,
    stepS: Double,
    color: Color,
    label: String,
    unit: String,
    format: (Double) -> String,
    active: Int?,
    onActive: (Int?) -> Unit,
    modifier: Modifier = Modifier,
    formatTick: (Double) -> String = format,
    invert: Boolean = false,
    bands: List<ChartBand> = emptyList(),
    range: Pair<Double, Double>? = null,
    height: Dp = 150.dp,
    hint: Boolean = false,
) {
    val t = LocalZTokens.current
    val measurer = rememberTextMeasurer()
    val pick by rememberUpdatedState(onActive)
    val count = values.size
    val shown = active?.takeIf { it in 0 until count }
    val activeValue = shown?.let { values[it] }
    val shownRange = range ?: TrackMath.displayRange(values) ?: (0.0 to 1.0)
    val pad = max((shownRange.second - shownRange.first) * 0.12, if (invert) 0.05 else 1.0)
    val bottomValue = if (shownRange.first >= 0) max(0.0, shownRange.first - pad) else shownRange.first - pad
    val ticks = TrackMath.ticks(bottomValue, shownRange.second + pad)
    val low = ticks.first()
    val high = ticks.last()
    val labelStyle = TextStyle(fontSize = 10.sp, color = t.muted)
    val segments = TrackMath.segments(values, stepS)
    val duration = count * stepS
    val description = "$label počas tréningu, od ${format(shownRange.first)} do ${format(shownRange.second)} $unit"

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 16.dp), horizontalArrangement = Arrangement.End) {
            val text = when {
                shown != null -> "${TrackMath.formatElapsed(shown * stepS)} · ${activeValue?.let { "${format(it)} $unit" } ?: "bez dát"}"
                hint -> "ťukni alebo potiahni po grafe"
                else -> ""
            }
            Text(text, style = mono(11.sp), color = if (shown != null) t.ink else t.muted)
        }
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(height)
                .testTag("track-chart-$label")
                .semantics { contentDescription = description }
                .pointerInput(count) {
                    detectTapGestures { offset -> pick(indexAt(offset.x, size.width.toFloat(), LEFT.dp.toPx(), count)) }
                }
                .pointerInput(count) {
                    detectHorizontalDragGestures(
                        onDragStart = { offset -> pick(indexAt(offset.x, size.width.toFloat(), LEFT.dp.toPx(), count)) },
                    ) { change, _ -> pick(indexAt(change.position.x, size.width.toFloat(), LEFT.dp.toPx(), count)) }
                },
        ) {
            val left = LEFT.dp.toPx()
            val axis = AXIS.dp.toPx()
            val top = 6.dp.toPx()
            val bottom = size.height - axis
            val inner = size.width - left
            fun x(index: Int) = left + (index + 0.5f) / max(count, 1) * inner
            fun y(value: Double): Float {
                val share = ((value.coerceIn(low, high) - low) / (high - low).coerceAtLeast(1e-9)).toFloat()
                return if (invert) top + share * (bottom - top) else bottom - share * (bottom - top)
            }
            for (band in bands) {
                val y1 = y(band.from)
                val y2 = y(band.to)
                if (kotlin.math.abs(y2 - y1) < 1f) continue
                drawRect(band.color, Offset(left, min(y1, y2)), Size(inner, kotlin.math.abs(y2 - y1)))
            }
            ticks.forEach { tick ->
                drawLine(t.line, Offset(left, y(tick)), Offset(size.width, y(tick)), 1.dp.toPx())
                val text = measurer.measure(formatTick(tick), labelStyle)
                drawText(text, topLeft = Offset(left - text.size.width - 6.dp.toPx(), y(tick) - text.size.height / 2f))
            }
            TrackMath.elapsedTicks(duration).forEach { seconds ->
                val text = measurer.measure(TrackMath.formatElapsedTick(seconds), labelStyle)
                val cx = left + (seconds / max(duration, 1.0)).toFloat() * inner
                drawText(text, topLeft = Offset((cx - text.size.width / 2f).coerceIn(left, size.width - text.size.width), bottom + 4.dp.toPx()))
            }
            val line = Path()
            val area = Path()
            for (run in segments) {
                run.forEachIndexed { n, index ->
                    val point = Offset(x(index), y(values[index]!!))
                    if (n == 0) line.moveTo(point.x, point.y) else line.lineTo(point.x, point.y)
                }
                if (run.size > 1) {
                    area.moveTo(x(run.first()), bottom)
                    run.forEach { index -> area.lineTo(x(index), y(values[index]!!)) }
                    area.lineTo(x(run.last()), bottom)
                    area.close()
                } else {
                    drawCircle(color, 2.5.dp.toPx(), Offset(x(run.first()), y(values[run.first()]!!)))
                }
            }
            drawPath(area, Brush.verticalGradient(listOf(color.copy(alpha = 0.28f), color.copy(alpha = 0.02f)), top, bottom))
            drawPath(line, color, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            if (shown != null) {
                drawLine(t.ink2, Offset(x(shown), top), Offset(x(shown), bottom), 1.dp.toPx(),
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 3.dp.toPx())))
                activeValue?.let {
                    drawCircle(t.bg, 6.dp.toPx(), Offset(x(shown), y(it)))
                    drawCircle(color, 4.5.dp.toPx(), Offset(x(shown), y(it)))
                }
            }
        }
    }
}

private const val LEFT = 36
private const val AXIS = 18

/** The bucket under [x] pixels, with the axis labels taking [left] pixels. */
internal fun indexAt(x: Float, width: Float, left: Float, count: Int): Int? {
    if (count == 0) return null
    val share = ((x - left) / (width - left).coerceAtLeast(1f)).coerceIn(0f, 0.9999f)
    return (share * count).toInt()
}
