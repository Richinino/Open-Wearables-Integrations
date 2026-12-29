package sk.zdravie.app.ui.screens.league

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import sk.zdravie.app.model.Crown
import sk.zdravie.app.ui.theme.LocalZTokens
import sk.zdravie.app.ui.theme.ZTokens

// The league's own drawings, the same as on the web: a planet for every person (one engraving in the sky,
// by the name and in the constellation) and one crown whose middle point is its discipline.

/** Colours of the sky and its bodies. The rest of the league uses the app's tokens. */
internal class LeagueColors(
    val skyTop: Color, val skyLow: Color, val ground: Color, val groundLow: Color, val dawn: Color, val dawnAlpha: Float,
    val gold: List<Color>, val goldCut: Color, val goldRim: Color, val night: List<Color>, val nightCut: Color, val nightRim: Color,
    val goldInk: Color, val star: Color, val horizon: Color,
)

private val DarkLeague = LeagueColors(
    skyTop = Color(0xFF0A0B14), skyLow = Color(0xFF1B1A37), ground = Color(0xFF15152A), groundLow = Color(0xFF0F1017),
    dawn = Color(0xFFE9B44C), dawnAlpha = 0.42f,
    gold = listOf(Color(0xFFF8D68C), Color(0xFFDFA437)), goldCut = Color(0xFF7D5510), goldRim = Color(0xFFF8D68C),
    night = listOf(Color(0xFF8582E6), Color(0xFF4A47A8)), nightCut = Color(0xFF23215F), nightRim = Color(0xFFA9A6F7),
    goldInk = Color(0xFFF3C768), star = Color(0xFFF3DCAB), horizon = Color(0xFFE9B44C),
)
private val LightLeague = LeagueColors(
    skyTop = Color(0xFFE3E3F6), skyLow = Color(0xFFFBEED3), ground = Color(0xFFE9E8F8), groundLow = Color(0xFFF8F8FC),
    dawn = Color(0xFFF3C465), dawnAlpha = 0.75f,
    gold = listOf(Color(0xFFF6CF78), Color(0xFFDC9F2C)), goldCut = Color(0xFF8A5C06), goldRim = Color(0xFFA87413),
    night = listOf(Color(0xFF8683EA), Color(0xFF5450C9)), nightCut = Color(0xFF2F2C9A), nightRim = Color(0xFF4743B4),
    goldInk = Color(0xFF755200), star = Color(0xFFA77A1C), horizon = Color(0xFFB9841D),
)

internal fun leagueColors(t: ZTokens): LeagueColors = if (t.bg.luminance() > 0.5f) LightLeague else DarkLeague
/** A hairline that carries structure (places of the board), stronger than the panel border. */
internal fun strongLine(t: ZTokens): Color = t.ink.copy(alpha = 0.17f)

private fun path(data: String): Path = PathParser().parsePathString(data).toPath()

/** A pattern cut into the body, drawn in a 48 x 48 field; [behind] is the far half of an orbit. */
private class Engraving(front: String, val filled: Boolean, val turn: Float = 0f, behind: String? = null) {
    val front: Path = path(front)
    val behind: Path? = behind?.let(::path)
}

private val ENGRAVINGS by lazy {
    listOf(
        Engraving("M2.5 24a21.5 6.6 0 0 0 43 0", filled = false, turn = -20f, behind = "M2.5 24a21.5 6.6 0 0 1 43 0"),
        Engraving("M24 8a16 16 0 0 1 0 32A21 21 0 0 0 24 8Z", filled = true, turn = 32f),
        Engraving("M10.4 17.6h27.2M9 24h30M10.4 30.4h27.2", filled = false, turn = -20f),
        Engraving("M14.1 19a4.4 4.4 0 1 0 8.8 0a4.4 4.4 0 1 0 -8.8 0ZM26.6 27.6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0ZM18.4 31.6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z", filled = true),
        Engraving("M16 24a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z", filled = false),
        Engraving("M8 24a16 16 0 0 0 32 0Z", filled = true, turn = -20f),
    )
}
private fun engraving(index: Int) = ENGRAVINGS[index.coerceAtLeast(0) % ENGRAVINGS.size]
private val MIDDLE = Offset(24f, 24f)

/** Runs [draw] in a [units]-wide field whose top left corner is at [at] and whose side is [side] px. */
private inline fun DrawScope.field(units: Float, at: Offset, side: Float, crossinline draw: DrawScope.() -> Unit) =
    withTransform({
        translate(at.x, at.y)
        scale(side / units, side / units, Offset.Zero)
    }) { draw() }

/** The body of a person around [center], violet at night, gold once the goal is reached. */
internal fun DrawScope.planet(c: LeagueColors, index: Int, gold: Boolean, center: Offset, radius: Float, alpha: Float = 1f) {
    if (alpha <= 0f) return
    val cut = engraving(index)
    val cutColor = if (gold) c.goldCut else c.nightCut
    val rim = if (gold) c.goldRim else c.nightRim
    field(48f, Offset(center.x - radius * 1.5f, center.y - radius * 1.5f), radius * 3f) {
        val orbit = Stroke(1.7f, cap = StrokeCap.Round)
        cut.behind?.let { rotate(cut.turn, MIDDLE) { drawPath(it, rim, alpha, orbit) } }
        drawCircle(Brush.verticalGradient(if (gold) c.gold else c.night, startY = 8f, endY = 40f), 16f, MIDDLE, alpha)
        rotate(cut.turn, MIDDLE) {
            when {
                cut.behind != null -> drawPath(cut.front, rim, alpha, orbit)
                cut.filled -> drawPath(cut.front, cutColor, 0.42f * alpha, Fill)
                else -> drawPath(cut.front, cutColor, 0.55f * alpha, Stroke(1.8f))
            }
        }
        drawCircle(rim, 15.6f, MIDDLE, 0.7f * alpha, Stroke(0.8f))
    }
}

/** The quiet mark of a person next to the name; [side] is the whole field. */
internal fun DrawScope.mark(index: Int, color: Color, at: Offset, side: Float, alpha: Float = 1f) {
    val cut = engraving(index)
    field(48f, at, side) {
        val pen = Stroke(3f)
        cut.behind?.let { rotate(cut.turn, MIDDLE) { drawPath(it, color, alpha, pen) } }
        if (cut.behind != null) drawCircle(color, 13f, MIDDLE, 0.28f * alpha)
        drawCircle(color, if (cut.behind != null) 13f else 15.5f, MIDDLE, alpha, pen)
        rotate(cut.turn, MIDDLE) { drawPath(cut.front, color, alpha, if (cut.filled) Fill else pen) }
    }
}

@Composable
internal fun Mark(index: Int, modifier: Modifier = Modifier, side: Dp = 24.dp, color: Color = LocalZTokens.current.ink2) {
    Canvas(modifier.size(side)) { mark(index, color, Offset.Zero, size.width) }
}

private val CROWN by lazy { path("M5.4 18.6 3.2 9.8l5 4.3L12 11.3l3.8 2.8 5-4.3-2.2 8.8Z") }
private val BAND by lazy { path("M6.2 21.7h11.6") }

/** The middle point of the crown: [filled] in the hue of the discipline, or [drawn] with it. */
private class Point(filled: String? = null, drawn: String? = null, crown: String? = null) {
    val filled: Path? = filled?.let(::path)
    val drawn: Path? = drawn?.let(::path)
    val crown: Path = crown?.let(::path) ?: CROWN
}

private val POINTS by lazy {
    mapOf(
        // The winner of the week wears the plain crown.
        Crown.WEEK to Point("M10.9 2.3a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0 -2.2 0Z", crown = "M5.4 18.4 3.3 8.2l5 3.8L12 5l3.7 7 5-3.8-2.1 10.2Z"),
        Crown.DURATION to Point("M13 0.7a4.3 4.3 0 1 0 3.3 6.2A4 4 0 0 1 13 0.7Z"),
        Crown.REGULARITY to Point(drawn = "M7.9 4.9a4.1 4.1 0 1 0 8.2 0a4.1 4.1 0 1 0 -8.2 0ZM12 2.8v2.2l1.4 0.9"),
        Crown.SCORE to Point("m12 0.5 1.4 2.9 3.2 0.4-2.3 2.2 0.6 3.2L12 7.6 9.1 9.2l0.6-3.2-2.3-2.2 3.2-0.4Z"),
        Crown.STEPS to Point("M10.3 5.8C9.6 3 10.3 0.4 12.1 0.4s2.6 2.5 1.7 5.2Zm0.3 1.5 2.9-0.2c0.1 1.4-0.4 2.3-1.4 2.3s-1.6-0.9-1.5-2.1Z"),
        Crown.ACTIVE to Point("M13.2 0.1 8.5 5.7h2.9l-0.9 3.9 4.9-5.7h-3Z"),
        Crown.SPORT to Point(drawn = "M9.3 5h5.4M8.9 2.2v5.6M15.1 2.2v5.6M6.5 3.6v2.8M17.5 3.6v2.8"),
        Crown.MOST_STEPS to Point("M7.9 4.7C7.3 2.3 7.9 0 9.4 0s2.2 2.2 1.5 4.5Zm0.3 1.4 2.4-0.2c0.1 1.2-0.3 1.9-1.2 1.9S8.2 7 8.2 6.1ZM13.1 6.3c-0.6-2.4 0-4.7 1.5-4.7s2.2 2.2 1.5 4.5Zm0.3 1.4 2.4-0.2c0.1 1.2-0.3 1.9-1.2 1.9s-1.2-0.8-1.2-1.7Z"),
    )
}

/** Gold stays exclusive to the weekly title. */
internal fun crownHue(t: ZTokens, crown: Crown): Color = when {
    crown == Crown.WEEK -> leagueColors(t).goldRim
    crown.discipline?.sleep == true -> t.sleep
    crown == Crown.SPORT -> if (t.bg.luminance() > 0.5f) Color(0xFFC54136) else Color(0xFFFF897A)
    else -> if (t.bg.luminance() > 0.5f) Color(0xFF007C74) else Color(0xFF50D6C1)
}

internal fun DrawScope.crown(crown: Crown, ink: Color, hue: Color, at: Offset, side: Float) {
    val point = POINTS.getValue(crown)
    field(24f, at, side) {
        fun pen(width: Float) = Stroke(width, cap = StrokeCap.Round, join = StrokeJoin.Round)
        if (crown == Crown.WEEK) {
            val rim = Color(0xFFD69219)
            drawPath(point.crown, Brush.linearGradient(
                listOf(Color(0xFFEFA21B), Color(0xFFFFE6A2), Color(0xFFE8A120)), Offset(5f, 6f), Offset(17f, 18f),
            ))
            drawPath(point.crown, rim, style = pen(1.1f))
            drawCircle(rim, 1.65f, Offset(12f, 2.3f))
            drawPath(BAND, rim, style = pen(2f))
            return@field
        }
        drawPath(point.crown, ink, style = pen(1.6f))
        point.filled?.let {
            drawPath(it, hue)
            drawPath(it, hue, style = pen(1f))
        }
        point.drawn?.let { drawPath(it, hue, style = pen(1.6f)) }
        drawPath(BAND, ink, style = pen(1.6f))
    }
}

@Composable
internal fun CrownIcon(
    crown: Crown,
    side: Dp,
    modifier: Modifier = Modifier,
    ink: Color = LocalZTokens.current.ink,
    hue: Color = crownHue(LocalZTokens.current, crown),
) {
    Canvas(modifier.size(side)) { crown(crown, ink, hue, Offset.Zero, size.width) }
}

private val MOON by lazy { path("M19.5 14.2A7.8 7.8 0 0 1 9.8 4.5a7.8 7.8 0 1 0 9.7 9.7Z") }

@Composable
internal fun MoonIcon(side: Dp, modifier: Modifier = Modifier) {
    val color = LocalZTokens.current.sleep
    Canvas(modifier.size(side)) {
        field(24f, Offset.Zero, size.width) { drawPath(MOON, color, style = Stroke(1.6f, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
    }
}
