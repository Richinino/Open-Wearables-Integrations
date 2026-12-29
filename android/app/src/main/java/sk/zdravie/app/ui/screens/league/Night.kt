package sk.zdravie.app.ui.screens.league

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.roundToInt
import sk.zdravie.app.logic.Format
import sk.zdravie.app.logic.LeagueView
import sk.zdravie.app.model.League
import sk.zdravie.app.model.LeaguePlayer
import sk.zdravie.app.model.NightRow
import sk.zdravie.app.ui.components.Eyebrow
import sk.zdravie.app.ui.components.ZMotion
import sk.zdravie.app.ui.screens.today.mono
import sk.zdravie.app.ui.screens.today.urbanist
import sk.zdravie.app.ui.theme.LocalZTokens

// Last night as a sky: your own sleep goal is the horizon. Whoever reached it stands above it, all at the
// same height (sleeping longer earns nothing); the others hang below by their gap.

private const val NB = "\u00a0"
/** The whole entrance in ms; everything in it is read from one clock. */
private const val ENTRANCE = 780

// The clock lives with the tab, not a recycled list item. Scrolling back to the sky or
// refreshing the data must never start a second entrance.
@Composable
internal fun rememberNightEntrance(league: League, reduced: Boolean): State<Float> {
    val clock = remember { Animatable(if (reduced || league.night == null) ENTRANCE.toFloat() else 0f) }
    LaunchedEffect(clock) {
        if (clock.value == 0f) clock.animateTo(ENTRANCE.toFloat(), tween(ENTRANCE, easing = LinearEasing))
    }
    return clock.asState()
}

private fun Body.delayMs() = when (order) {
    0 -> 0
    1 -> 52
    2 -> 92
    else -> 120
}

// Reveal the real value in its final measured space. Only the layer changes each frame.
private fun Modifier.reveal(clock: State<Float>?, delay: Int, lift: Dp): Modifier =
    if (clock == null) this else graphicsLayer {
        val progress = step(clock.value, delay, 240, ZMotion.EaseOut::transform)
        alpha = progress
        translationY = (1f - progress) * lift.toPx()
    }

/** How much lighter the viewer's own column is. */
private const val OWN = 0.06f

/**
 * Everything is placed from five lengths. The horizon is a parabola, so a body at x (0..1) sits
 * [sag] * (2x-1)² lower than the middle and keeps its true distance to the goal.
 */
private class SkyShape(val radius: Dp, val lift: Dp, val horizon: Dp, val sag: Dp, val range: Dp)

private fun skyShape(mini: Boolean, wide: Boolean, empty: Boolean) = when {
    mini -> SkyShape(13.dp, 24.dp, 50.dp, 12.dp, 50.dp)
    wide -> SkyShape(30.dp, 58.dp, 132.dp, 46.dp, if (empty) 96.dp else 176.dp)
    else -> SkyShape(21.dp, 40.dp, 104.dp, 24.dp, if (empty) 62.dp else 112.dp)
}

private fun shareOf(row: NightRow): Double = row.sleepMinutes * 100.0 / row.goalMinutes

/** The lowest line of the scale, so the shortest night still fits above the numbers. */
private fun scaleFloor(rows: List<NightRow>): Double {
    val low = min(100.0, rows.minOfOrNull(::shareOf) ?: 100.0)
    return when {
        low >= 77 -> 75.0
        low >= 62 -> 60.0
        else -> maxOf(20.0, floor(low / 10) * 10 - if (low % 10 < 3) 10 else 0)
    }
}

/** Where star [index] of the week stands: near the top edge or between two columns, never on a body. */
private fun starAt(index: Int, columns: Int): Offset {
    if (index % 2 == 0) return Offset(((9 + index * 30.9f) % 96) + 2, listOf(3f, 9f, 1f, 12f, 6f)[(index / 2) % 5])
    val half = (index - 1) / 2
    val column = half % (columns + 1)
    val x = column * 100f / columns + listOf(2.5f, -2f, 3f, -3f)[column % 4]
    return Offset(x.coerceIn(2.5f, 97.5f), listOf(30f, 52f, 22f, 60f, 40f, 14f)[(half + if (index > 2 * columns) 2 else 0) % 6])
}

/** One person of the night: [order] in which the bodies rise, [depth] 0..1 under the goal. */
private class Body(val player: LeaguePlayer, val row: NightRow?, val order: Int, val met: Boolean, val depth: Float)

private fun bodies(league: League, floor: Double): List<Body> {
    val rows = league.night?.rows.orEmpty()
    val order = rows.sortedBy { it.place }.map { it.player }
    return league.players.map { player ->
        val row = rows.find { it.player == player.id }
        val met = row != null && LeagueView.reachedGoal(row)
        Body(player, row, order.indexOf(player.id), met, if (row == null || met) 0f else ((100 - shareOf(row)) / (100 - floor)).toFloat().coerceIn(0f, 1f))
    }
}

private fun gapWords(row: NightRow, short: Boolean): String =
    (if (short) "−" else "chýba$NB") + Format.formatDuration((row.goalMinutes - row.sleepMinutes).toDouble()).replace(" ", NB)

private val CLOUD by lazy { PathParser().parsePathString("M16 31h29a9 9 0 0 0 1-17.9A14 14 0 0 0 19 15.5 8 8 0 0 0 16 31Z").toPath() }

@Composable
internal fun Sky(league: League, mini: Boolean, modifier: Modifier = Modifier, clock: State<Float>? = null) {
    val t = LocalZTokens.current
    val c = leagueColors(t)
    val measurer = rememberTextMeasurer()
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val wide = !mini && maxWidth >= 560.dp
        val rows = league.night?.rows.orEmpty()
        val many = league.players.size > 3
        val shape = skyShape(mini, wide, rows.isEmpty())
        val floor = remember(league) { scaleFloor(rows) }
        val people = remember(league) { bodies(league, floor) }
        val gapStyle = urbanist(if (wide) 13.sp else 12.sp, FontWeight.SemiBold)
        // Room for the gap under the deepest body grows with the font size of the phone.
        val label = with(LocalDensity.current) { gapStyle.lineHeight.toDp() }
        // "chýba 49 min" as long as it fits between the labels of the scale, otherwise "−49 min" for everybody.
        val room = with(LocalDensity.current) { maxWidth.toPx() } / people.size * 0.9f
        val short = (many && !wide) || remember(people, gapStyle, room) { people.any { it.row != null && !it.met && measurer.measure(gapWords(it.row, false), gapStyle, maxLines = 1).size.width > room } }
        val height = shape.horizon + shape.sag * 0.4f + shape.range + shape.radius + if (mini) 10.dp else label + 14.dp
        Column {
            Canvas(Modifier.fillMaxWidth().height(height)) {
                val scene = Scene(this, shape, c, t.ink, t.ink2)
                val time = clock?.value ?: ENTRANCE.toFloat()
                scene.dawn(step(time, 80, 550, ZMotion.Focal::transform))
                scene.stars(min(28, league.family.done), people.size)
                scene.ground()
                people.indexOfFirst { it.player.id == league.me }.takeIf { it >= 0 }?.let { scene.column(it, people.size) }
                if (!mini && rows.isNotEmpty()) scene.steps(floor, people.size, measurer, mono(if (wide) 11.sp else 10.sp))
                scene.line()
                people.forEachIndexed { index, body ->
                    scene.body(body, index, people.size, rows.isEmpty(), time, if (mini) null else measurer, gapStyle, short)
                }
            }
            Row(Modifier.fillMaxWidth().padding(bottom = if (wide) 20.dp else 14.dp)) {
                for (body in people) Numbers(league, body, mini, wide, many, Modifier.weight(1f), clock)
            }
        }
    }
}

/** Draws the sky into [scope]; all positions come from the shape and the width. */
private class Scene(private val scope: DrawScope, shape: SkyShape, private val c: LeagueColors, private val ink: Color, private val ink2: Color) {
    private val w = scope.size.width
    private val dp = scope.density
    private val r = shape.radius.value * dp
    private val lift = shape.lift.value * dp
    private val top = shape.horizon.value * dp
    private val sag = shape.sag.value * dp
    private val range = shape.range.value * dp

    private fun goalAt(x: Float) = top + sag * (2 * x - 1) * (2 * x - 1)
    private fun arc(down: Float = 0f) = Path().apply {
        moveTo(0f, top + sag + down)
        quadraticTo(w / 2, top - sag + down, w, top + sag + down)
    }

    fun dawn(progress: Float) = with(scope) {
        val strength = c.dawnAlpha * (0.2f + 0.8f * progress)
        val tall = (if (r < 14 * dp) 70 else 120) * dp
        val reach = tall * (0.7f + 0.3f * progress)
        scale(w * 0.6f / tall, 1f, Offset(w / 2, top)) {
            drawCircle(Brush.radialGradient(listOf(c.dawn.copy(alpha = strength), c.dawn.copy(alpha = 0f)), Offset(w / 2, top), reach), reach, Offset(w / 2, top))
        }
        // The glow along the horizon: strokes instead of a blur, which older phones cannot draw. In a layer of
        // its own every stroke replaces the wider one, because many faint ones on top of each other shift the hue.
        val glow = arc()
        drawIntoCanvas { canvas ->
            canvas.saveLayer(Rect(0f, top - 60 * dp, w, top + sag + 60 * dp), Paint())
            for (width in 44 downTo 2 step 2) {
                drawPath(glow, c.dawn, 0.42f * progress * (46 - width) / 44f, Stroke(width * dp), blendMode = BlendMode.Src)
            }
            canvas.restore()
        }
    }

    fun stars(count: Int, columns: Int) = with(scope) {
        for (index in 0 until count) {
            val at = starAt(index, columns)
            drawCircle(c.star, (if (index % 3 == 0) 2f else 1.5f) * dp, Offset(at.x / 100 * w, at.y / 100 * top))
        }
    }

    /** From the horizon down past the edge of the panel, which clips it: the numbers and the tip stand on it. */
    fun ground() = with(scope) {
        val hill = arc().apply {
            lineTo(w, size.height + 700 * dp)
            lineTo(0f, size.height + 700 * dp)
            close()
        }
        drawPath(hill, Brush.verticalGradient(listOf(c.ground, c.groundLow), top + sag, top + sag + 300 * dp))
    }

    /** The viewer's own column, a little lighter towards the numbers, which continue it. */
    fun column(index: Int, columns: Int) = with(scope) {
        val inset = 6 * dp
        val wide = w / columns
        val tint = Brush.verticalGradient(listOf(ink.copy(alpha = 0f), ink.copy(alpha = OWN)), top + sag, size.height)
        drawRect(tint, Offset(index * wide + inset, top + sag), Size(wide - 2 * inset, size.height - top - sag))
    }

    fun steps(floor: Double, columns: Int, measurer: TextMeasurer, style: TextStyle) = with(scope) {
        val between = if (100 - floor <= 30) 10 else 20
        // Labels stand on the border of two columns, where no body can ever be.
        val x = if (columns > 1) (columns - 1f) / columns else 0.92f
        fun label(text: String, down: Float, color: Color) {
            val laid = measurer.measure(text, style, maxLines = 1)
            drawText(laid, color, Offset(x * w - laid.size.width / 2f, goalAt(x) + down - laid.size.height - 2 * dp))
        }
        var tick = 100 - between
        while (tick > floor) {
            val down = ((100 - tick) / (100 - floor)).toFloat() * range
            drawPath(arc(down), ink, 0.13f, Stroke(dp))
            // Large text fills the column; the gap in minutes says more than the scale does.
            if (fontScale <= 1.3f) label("$tick$NB%", down, ink2)
            tick -= between
        }
        label("cieľ", 0f, c.goldInk)
    }

    fun line() = with(scope) {
        val ends = c.horizon.copy(alpha = 0.35f)
        drawPath(arc(), Brush.horizontalGradient(listOf(ends, c.horizon, ends)), style = Stroke(1.75f * dp))
    }

    fun body(body: Body, index: Int, columns: Int, empty: Boolean, time: Float, measurer: TextMeasurer?, style: TextStyle, short: Boolean) = with(scope) {
        val x = (index + 0.5f) / columns
        val at = Offset(x * w, goalAt(x))
        if (body.row == null) {
            val middle = at.y + range / 2
            if (empty) mark(index, ink2, Offset(at.x - r * 1.35f, middle - r * 1.35f), r * 2.7f, 0.55f)
            else translate(at.x - 30 * dp, middle - 20 * dp) {
                scale(dp, dp, Offset.Zero) { drawPath(CLOUD, ink2, style = Stroke(1.4f, cap = StrokeCap.Round, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3f, 4f)))) }
            }
            return@with
        }
        val delay = body.delayMs()
        val length = if (body.met) 640 else (600 - body.depth * 140).roundToInt()
        val late = step(time, delay + 405, 190)
        val risen = step(time, delay, length, ZMotion.Focal::transform)
        val start = if (body.met) range + lift + 24 * dp else (1 - body.depth) * range + 64 * dp
        val rest = if (body.met) at.y - lift else at.y + body.depth * range
        val center = Offset(at.x, rest + (1 - risen) * start)
        val seen = min(1f, step(time, delay, length) * 4)
        if (!body.met) {
            drawLine(Brush.verticalGradient(listOf(c.horizon, c.nightRim), at.y, rest), at, Offset(at.x, rest), dp, alpha = 0.6f * late)
        }
        val gold = if (body.met) step(time, delay + 145, 235) else 0f
        if (gold > 0f) {
            drawCircle(Brush.radialGradient(listOf(c.dawn.copy(alpha = (0.52f - 0.3f * c.dawnAlpha) * gold), c.dawn.copy(alpha = 0f)), center, r * 2.7f), r * 2.7f, center)
        }
        planet(c, index, false, center, r, seen)
        planet(c, index, true, center, r, seen * gold)
        if (measurer != null) {
            val laid = measurer.measure(if (body.met) "v${NB}cieli" else gapWords(body.row, short), style, maxLines = 1)
            val y = if (body.met) center.y - r - 6 * dp - laid.size.height else center.y + r + 6 * dp
            val left = (at.x - laid.size.width / 2f).coerceIn(4 * dp, w - laid.size.width - 4 * dp)
            drawText(laid, if (body.met) c.goldInk else ink, Offset(left, y), alpha = late)
        }
    }
}

/** Place, name and hours under a body. Read as one sentence. */
@Composable
private fun Numbers(league: League, body: Body, mini: Boolean, wide: Boolean, many: Boolean, modifier: Modifier, clock: State<Float>?) {
    val t = LocalZTokens.current
    val name = league.displayName(body.player.id)
    val row = body.row
    val spoken = if (row == null) "$name, noc ešte neprišla" else buildString {
        append("${row.place}. miesto, $name, ${Format.formatDuration(row.sleepMinutes.toDouble())}, cieľ ${Format.formatDuration(row.goalMinutes.toDouble())}")
        row.score?.let { append(", skóre ${Format.formatInt(it)}") }
        append(if (body.met) ". Cieľ splnený." else ". Do cieľa chýba ${Format.formatDuration((row.goalMinutes - row.sleepMinutes).toDouble())}.")
    }
    Column(
        modifier.drawBehind {
            if (body.player.id != league.me) return@drawBehind
            val round = CornerRadius(18.dp.toPx())
            val box = Rect(6.dp.toPx(), 0f, size.width - 6.dp.toPx(), size.height)
            drawPath(Path().apply { addRoundRect(RoundRect(box, bottomLeft = round, bottomRight = round)) }, t.ink, OWN)
        }.padding(horizontal = if (many) 3.dp else 4.dp).padding(bottom = if (mini) 0.dp else 10.dp).testTag("night-${body.player.id}").clearAndSetSemantics { contentDescription = spoken },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        val nameStyle = urbanist(if (wide) 16.sp else if (many) 12.sp else if (mini) 13.sp else 14.sp, FontWeight.SemiBold, if (many) -0.015f else 0f)
        Row(horizontalArrangement = Arrangement.spacedBy(if (many) 3.dp else 4.dp)) {
            if (row != null) Text("${row.place}.", style = nameStyle.copy(fontWeight = FontWeight.Normal), color = t.ink2)
            Text(name, style = nameStyle, color = t.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
        }
        val hours = buildAnnotatedString {
            if (row == null) { append("–"); return@buildAnnotatedString }
            val unit = SpanStyle(fontSize = 0.5.em, fontWeight = FontWeight.Normal, letterSpacing = (-0.01).em)
            append("${row.sleepMinutes / 60}")
            withStyle(unit) { append("${NB}h ") }
            append("${row.sleepMinutes % 60}")
            if (!many || wide) withStyle(unit) { append("${NB}min") }
        }
        val largest = if (mini) 24 else if (wide) (if (many) 40 else 46) else if (many) 23 else 28
        BasicText(
            hours, Modifier.padding(top = if (mini) 3.dp else 5.dp).reveal(clock, body.delayMs() + 180, 11.dp),
            style = urbanist(largest.sp, FontWeight.Light, -0.045f, line = 1.1f).copy(color = t.ink, textAlign = TextAlign.Center),
            maxLines = 1, softWrap = false, autoSize = TextAutoSize.StepBased(minFontSize = 13.sp, maxFontSize = largest.sp, stepSize = 0.5.sp),
        )
        if (!mini) {
            val sub = urbanist(if (wide) 13.sp else 12.sp, line = 1.35f)
            val lines = if (row == null) listOf("noc ešte", "neprišla")
            else listOf("cieľ ${Format.formatDurationCompact(row.goalMinutes.toDouble())}", row.score?.let { "skóre ${Format.formatInt(it)}" } ?: "bez skóre")
            Column(Modifier.padding(top = 5.dp).reveal(clock, body.delayMs() + 265, 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                for (line in lines) Text(line, style = sub, color = t.ink2, maxLines = 1)
            }
        }
    }
}

@Composable
internal fun NightTile(league: League, clock: State<Float>) {
    val t = LocalZTokens.current
    val words = remember(league) { LeagueView.nightWords(league) }
    val day = league.night?.day ?: league.today
    SkyPanel(leagueColors(t), 330.dp, Modifier.testTag("league-night")) {
        // Above the sky, whose dawn reaches under the words.
        Column(Modifier.zIndex(1f).padding(start = 20.dp, end = 20.dp, top = 22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Eyebrow("Minulá noc", Modifier.semantics { heading() })
                Eyebrow(Format.formatDay(day))
            }
            Text(
                buildAnnotatedString {
                    append(words.one)
                    if (words.two.isNotEmpty()) withStyle(SpanStyle(color = t.ink2)) { append("\n${words.two}") }
                },
                style = urbanist(25.sp, FontWeight.Light, -0.03f, line = 1.14f), color = t.ink,
            )
        }
        Sky(league, mini = false, clock = clock)
        words.tip?.let { tip ->
            Column(Modifier.padding(horizontal = 20.dp)) {
                HorizontalDivider(color = t.line)
                Row(Modifier.padding(top = 14.dp, bottom = 20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    MoonIcon(20.dp)
                    Text(tip.styled(t.ink), style = HintStyle, color = t.ink2)
                }
            }
        }
    }
}
