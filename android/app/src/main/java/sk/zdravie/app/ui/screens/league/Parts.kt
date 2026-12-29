package sk.zdravie.app.ui.screens.league

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.min
import sk.zdravie.app.logic.Rich
import sk.zdravie.app.ui.components.Eyebrow
import sk.zdravie.app.ui.components.Panel
import sk.zdravie.app.ui.components.ZMotion
import sk.zdravie.app.ui.screens.today.mono
import sk.zdravie.app.ui.screens.today.urbanist
import sk.zdravie.app.ui.theme.LocalZTokens

/** Emphasised parts in [strong] and semibold, the rest inherits the style of the text. */
internal fun Rich.styled(strong: Color, weight: FontWeight = FontWeight.SemiBold): AnnotatedString = buildAnnotatedString {
    for (part in this@styled) if (part.strong) withStyle(SpanStyle(color = strong, fontWeight = weight)) { append(part.text) } else append(part.text)
}

internal val HintStyle: TextStyle = urbanist(14.sp, line = 1.45f)
internal val AsideStyle: TextStyle = urbanist(12.sp, line = 1.35f)

/** A quiet panel of the league with its label and an optional remark on the right. */
@Composable
internal fun LeagueTilePanel(title: String, aside: String? = null, gap: Dp = 18.dp, content: @Composable ColumnScope.() -> Unit) {
    val t = LocalZTokens.current
    Panel(Modifier.fillMaxWidth(), padding = 0.dp) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 22.dp), verticalArrangement = Arrangement.spacedBy(gap)) {
            // With large text the remark goes under the label instead of squeezing it.
            FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(6.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                Eyebrow(title, Modifier.padding(end = 12.dp).semantics { heading() })
                if (aside != null) Text(aside, style = AsideStyle, color = t.ink2)
            }
            content()
        }
    }
}

/** A panel whose top is the sky; [content] draws the horizon and everything under it. */
@Composable
internal fun SkyPanel(c: LeagueColors, skyHeight: Dp, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(28.dp)
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .drawBehind { drawRect(Brush.verticalGradient(listOf(c.skyTop, c.skyLow), endY = skyHeight.toPx())) }
            .border(1.dp, LocalZTokens.current.line, shape),
        content = content,
    )
}

/** Shown while only the administrator sees the league. */
@Composable
internal fun TrialBadge(modifier: Modifier = Modifier, short: Boolean = false) {
    val t = LocalZTokens.current
    val line = strongLine(t)
    Text(
        if (short) "Skúšobná verzia" else "Skúšobná verzia · vidíš ju len ty",
        style = mono(11.sp, 0.02f),
        color = t.ink2,
        modifier = modifier
            .drawBehind {
                val stroke = 1.dp.toPx()
                drawRoundRect(
                    line, Offset(stroke / 2, stroke / 2), Size(size.width - stroke, size.height - stroke), CornerRadius(min(size.height / 2, 14.dp.toPx())),
                    Stroke(stroke, pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx()))),
                )
            }
            .padding(horizontal = 11.dp, vertical = 5.dp),
    )
}

/**
 * New words after a tap: they are there at once and settle within 200 ms. All of them together, never
 * staggered, because this is seen daily; the first words of a screen do not move at all.
 */
@Composable
internal fun Modifier.swapIn(key: Any?, reduced: Boolean): Modifier {
    val born = remember { booleanArrayOf(true) }
    val progress = remember(key) { Animatable(if (born[0]) 1f else 0f).also { born[0] = false } }
    LaunchedEffect(progress) { progress.animateTo(1f, tween(200, easing = ZMotion.EaseOut)) }
    return graphicsLayer {
        alpha = progress.value
        translationY = if (reduced) 0f else (1f - progress.value) * 5.dp.toPx()
    }
}

/** Part of [clock] (ms) as eased progress of a step that starts at [from] and takes [length]. */
internal fun step(clock: Float, from: Int, length: Int, curve: (Float) -> Float = { it }): Float =
    curve(((clock - from) / length).coerceIn(0f, 1f))

/** A thin bar of a share; decoration next to the written value. */
@Composable
internal fun ShareBar(share: Float, color: Color, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(LocalZTokens.current.track)) {
        Box(Modifier.fillMaxWidth(share.coerceIn(0f, 1f)).fillMaxHeight().clip(RoundedCornerShape(2.dp)).background(color))
    }
}
