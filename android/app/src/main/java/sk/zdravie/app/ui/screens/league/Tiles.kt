package sk.zdravie.app.ui.screens.league

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import sk.zdravie.app.logic.Dates
import sk.zdravie.app.logic.Format
import sk.zdravie.app.logic.LeagueView
import sk.zdravie.app.logic.Part
import sk.zdravie.app.logic.Rich
import sk.zdravie.app.model.Crown
import sk.zdravie.app.model.League
import sk.zdravie.app.model.PastWeek
import sk.zdravie.app.ui.components.ZMotion
import sk.zdravie.app.ui.components.rememberReducedMotion
import sk.zdravie.app.ui.screens.today.mono
import sk.zdravie.app.ui.screens.today.urbanist
import sk.zdravie.app.ui.theme.LocalZTokens
import sk.zdravie.app.ui.theme.panelColor

// The quieter tiles of the league: the goal the family shares, most steps, past weeks, rules.

private const val FIELD = 118f
private val WOBBLE = listOf(5, -6, 4, -4, 6, -5, 3)

/** [x] 0..1 across the week, [y] in dp of a [FIELD]-tall field. */
private class Star(val x: Float, val y: Float, val index: Int)

/** Nights in goal as stars from Monday to Sunday, and where the missing ones could still go. */
private fun constellation(league: League): Pair<List<Star>, List<Star>> {
    val people = league.players.size
    fun star(day: Int, spot: Int, index: Int): Star {
        val spread = if (people < 2) 41f else spot * 82f / (people - 1)
        return Star((day + 0.5f) / 7, (18 + spread + WOBBLE[day] * (if (spot % 2 == 1) -1 else 1) * (if (people > 3) 0.4f else 1f)).roundToInt().toFloat(), index)
    }
    val done = league.family.nights.flatMap { night ->
        val day = Dates.weekdayIndex(night.day)
        val order = night.met.map(league::indexOf).filter { it >= 0 }.sorted()
        (if (day % 2 == 1) order.reversed() else order).map { star(day, it, it) }
    }
    val next = mutableListOf<Star>()
    var left = max(0, league.family.target - league.family.done)
    var day = league.family.nights.lastOrNull()?.let { Dates.weekdayIndex(it.day) + 1 } ?: (league.weekDay - 1)
    while (day < 7 && left > 0) {
        val take = min(people, ceil(left / (7.0 - day)).toInt())
        for (index in 0 until take) next.add(star(day, (index + day) % people, index))
        left -= take
        day++
    }
    return done to next
}

@Composable
internal fun FamilyTile(league: League) {
    val t = LocalZTokens.current
    val c = leagueColors(t)
    val family = league.family
    val (done, next) = remember(league) { constellation(league) }
    LeagueTilePanel("Rodinný cieľ", "noc aspoň na 90 % cieľa") {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("${family.done}", style = urbanist(60.sp, FontWeight.Light, -0.045f, line = 0.95f), color = t.ink, modifier = Modifier.alignByBaseline())
            Text("${LeagueView.outOf(family.target)} ${Format.plural(family.target, "noci", "nocí", "nocí")} v cieli", style = urbanist(15.sp), color = t.ink2, modifier = Modifier.alignByBaseline())
        }
        Column(Modifier.clearAndSetSemantics { contentDescription = LeagueView.familyAlt(league) }) {
            val surface = panelColor(t)
            Canvas(Modifier.fillMaxWidth().height(FIELD.dp)) {
                fun at(star: Star) = Offset(star.x * size.width, star.y.dp.toPx())
                fun wire(stars: List<Star>) = Path().apply { stars.forEachIndexed { index, star -> at(star).let { if (index == 0) moveTo(it.x, it.y) else lineTo(it.x, it.y) } } }
                val thin = 1.25.dp.toPx()
                val dashes = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 5.dp.toPx()))
                if (done.size > 1) drawPath(wire(done), c.horizon, 0.7f, Stroke(thin))
                if (next.isNotEmpty()) drawPath(wire(done.takeLast(1) + next), t.ink2, 0.7f, Stroke(thin, pathEffect = dashes))
                for (star in next) {
                    drawCircle(surface, 10.dp.toPx(), at(star))
                    drawCircle(t.ink2, 9.25.dp.toPx(), at(star), style = Stroke(1.5.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx()))))
                }
                for (star in done) {
                    drawCircle(surface, 12.5.dp.toPx(), at(star))
                    planet(c, star.index, true, at(star), 10.dp.toPx())
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                LeagueView.WEEKDAYS.forEachIndexed { index, day ->
                    val today = index == league.weekDay - 1
                    Text(day, style = mono(11.sp).copy(fontWeight = if (today) FontWeight.Medium else FontWeight.Normal), color = if (today) t.ink else t.ink2, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
                }
            }
        }
        Text(LeagueView.familyText(league), style = HintStyle, color = t.ink2)
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            HorizontalDivider(color = t.line)
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    listOf(Part("Rodinná reťaz: "), Part(if (family.streak > 0) LeagueView.count(family.streak, LeagueView.Form.WEEK) else "začína sa teraz", true)).styled(t.ink),
                    style = urbanist(14.sp), color = t.ink2, modifier = Modifier.weight(1f),
                )
                Chain(min(family.streak, 8))
            }
        }
    }
}

/** Closed links for the weeks in a row and a dashed one for this week. */
@Composable
private fun Chain(links: Int) {
    val t = LocalZTokens.current
    Canvas(Modifier.size((links * 17 + 29).dp, 18.dp)) {
        fun link(x: Float, open: Boolean) = drawRoundRect(
            if (open) t.ink2 else t.accent, Offset(x.dp.toPx(), 3.dp.toPx()), Size(20.dp.toPx(), 12.dp.toPx()), CornerRadius(6.dp.toPx()),
            Stroke((if (open) 1.4f else 1.75f).dp.toPx(), pathEffect = if (open) PathEffect.dashPathEffect(floatArrayOf(2.5.dp.toPx(), 3.dp.toPx())) else null),
        )
        for (index in 0 until links) link(index * 17 + 1f, false)
        link(links * 17f + if (links > 0) 6 else 1, true)
    }
}

@Composable
internal fun StepsTile(league: League) {
    val t = LocalZTokens.current
    LeagueTilePanel("Najviac krokov", "koruna bez bodov") {
        if (league.mostSteps.isEmpty()) {
            val kept = if (league.mostStepsHolders.isEmpty()) "" else " Koruna zatiaľ ostáva: ${LeagueView.namesOf(league, league.mostStepsHolders)}."
            Text("Kroky sa rátajú z ukončených dní, prvý bude v utorok ráno.$kept", style = HintStyle, color = t.ink2)
            return@LeagueTilePanel
        }
        val top = max(1.0, league.mostSteps.maxOf { it.average })
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            for (row in league.mostSteps) {
                val holds = row.player in league.mostStepsHolders
                val name = league.displayName(row.player)
                Column(
                    Modifier.clearAndSetSemantics { contentDescription = "$name, ${Format.formatInt(row.average)} krokov na deň${if (holds) ", ${Crown.MOST_STEPS.label}" else ""}" },
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            Mark(league.indexOf(row.player))
                            Text(name, style = urbanist(15.sp, FontWeight.SemiBold), color = t.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                            if (holds) CrownIcon(Crown.MOST_STEPS, 24.dp)
                        }
                        Text(Format.formatInt(row.average), style = urbanist(22.sp, spacing = -0.02f, line = 1f).copy(fontFeatureSettings = "tnum"), color = t.ink, maxLines = 1)
                    }
                    ShareBar((row.average / top).toFloat(), t.accent)
                }
            }
        }
        Text("Priemer na deň, bez prepočtu na bežný deň.", style = AsideStyle, color = t.ink2)
    }
}

private val WINNER by lazy { PathParser().parsePathString("M1.5 1.8 5.6 5.4 9 0.6l3.4 4.8 4.1-3.6-1.4 9.2H2.9Z").toPath() }

@Composable
internal fun HistoryTile(league: League) {
    val t = LocalZTokens.current
    LeagueTilePanel("Minulé týždne") {
        if (league.history.isEmpty()) {
            Text("Prvý výsledok bude v pondelok o 12:00.", style = HintStyle, color = t.ink2)
            return@LeagueTilePanel
        }
        // Somebody who left keeps a column without a name.
        val hidden = league.history.any { week -> week.rows.any { it.player == null } }
        val columns: List<String?> = league.players.map { it.id } + if (hidden) listOf(null) else emptyList()
        val dates = with(LocalDensity.current) { 86.sp.toDp() + 12.dp }
        Column {
            Row(Modifier.fillMaxWidth().padding(bottom = 12.dp).clearAndSetSemantics { }, verticalAlignment = Alignment.Bottom) {
                Box(Modifier.width(dates))
                for (id in columns) Column(Modifier.weight(1f).padding(horizontal = 3.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (id != null) Mark(league.indexOf(id))
                    Text(league.displayName(id), style = urbanist(12.sp, FontWeight.SemiBold), color = t.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            for (week in league.history) {
                HorizontalDivider(color = t.line)
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 12.dp).clearAndSetSemantics { contentDescription = spoken(league, week, columns) },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(LeagueView.weekRange(week.start, week.end), style = urbanist(13.sp, spacing = -0.01f), color = t.ink2, maxLines = 2, modifier = Modifier.width(dates))
                    for (id in columns) {
                        val won = id != null && id in week.winners
                        Box(Modifier.weight(1f), contentAlignment = Alignment.TopCenter) {
                            Text(
                                week.rows.find { it.player == id }?.points?.toString() ?: "–",
                                style = urbanist(24.sp, FontWeight.Light, -0.03f, line = 1f).copy(fontFeatureSettings = "tnum"), color = if (won) t.ink else t.ink2,
                                modifier = Modifier.padding(top = 6.dp).drawBehind {
                                    if (won) translate(size.width / 2 - 9.dp.toPx(), -13.dp.toPx()) { scale(density, density, Offset.Zero) { drawPath(WINNER, t.accent) } }
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun spoken(league: League, week: PastWeek, columns: List<String?>): String =
    "Týždeň ${LeagueView.weekRange(week.start, week.end)}: " + columns.joinToString(", ") { id ->
        val points = week.rows.find { it.player == id }?.points?.let { LeagueView.count(it, LeagueView.Form.POINT) } ?: "bez bodov"
        "${league.displayName(id)} $points${if (id != null && id in week.winners) ", víťaz týždňa" else ""}"
    }

private fun rule(vararg parts: String): Rich = parts.mapIndexed { index, text -> Part(text, strong = index % 2 == 1) }

/** Every other piece of a rule is emphasised. */
private val RULES: List<Pair<String, List<Rich>>> = listOf(
    "Ako sa rátajú body" to listOf(
        rule("V každej disciplíne dostane prvý ", "3 body", ", druhý 2 a tretí 1. Spánok sa ráta dvakrát."),
        rule("Ráta sa ", "5 najlepších", " nocí a dní. Jedna slabá noc nič nepokazí."),
        rule("V dĺžke spánku má zlato každý, kto splní svoj cieľ. Spať dlhšie než cieľ nič nepridá."),
        rule("Kroky a aktívne minúty sa porovnávajú s ", "vlastným bežným dňom", ", nie medzi sebou."),
        rule("Týždeň sa uzavrie v pondelok o 12:00."),
    ),
    "Čo je rodinný cieľ" to listOf(
        rule("Každá noc aspoň na 90 % vlastného cieľa rozsvieti ", "hviezdu", ". Je jedno, komu patrí."),
        rule("Keď ich je za týždeň dosť, reťaz sa predĺži. Ďalší cieľ je potom o jednu noc vyšší."),
    ),
    "Čo o tebe vidia ostatní" to listOf(
        rule("", "Vidia:", " dĺžku a skóre noci, pravidelnosť, kroky, aktívne minúty, dni so športom, body a koruny."),
        rule("", "Nevidia:", " kedy zaspávaš a vstávaš, fázy spánku, tep, váhu ani jednotlivé tréningy."),
    ),
)

@Composable
internal fun RulesTile() {
    LeagueTilePanel("Dobré vedieť", gap = 8.dp) { Column { for ((title, lines) in RULES) More(title, lines) } }
}

@Composable
private fun More(title: String, lines: List<Rich>) {
    val t = LocalZTokens.current
    val reduced = rememberReducedMotion()
    var open by rememberSaveable(title) { mutableStateOf(false) }
    val turn by animateFloatAsState(if (open) 180f else 0f, tween(if (reduced) 0 else 180, easing = ZMotion.EaseOut), label = "more")
    HorizontalDivider(color = t.line)
    Row(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).clickable(role = Role.Button) { open = !open }.semantics { stateDescription = if (open) "Rozbalené" else "Zbalené" },
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(title, style = urbanist(15.sp, FontWeight.SemiBold), color = t.ink, modifier = Modifier.weight(1f))
        Canvas(Modifier.size(12.dp).rotate(turn)) {
            val tip = Path().apply { moveTo(2.5.dp.toPx(), 4.5.dp.toPx()); lineTo(6.dp.toPx(), 8.dp.toPx()); lineTo(9.5.dp.toPx(), 4.5.dp.toPx()) }
            drawPath(tip, t.ink2, style = Stroke(1.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
    val time = if (reduced) 0 else 200
    AnimatedVisibility(open, enter = expandVertically(tween(time, easing = ZMotion.EaseOut)) + fadeIn(tween(time)), exit = shrinkVertically(tween(time * 3 / 4, easing = ZMotion.EaseOut)) + fadeOut(tween(time / 2))) {
        Column(Modifier.padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (line in lines) Text(line.styled(t.ink), style = HintStyle, color = t.ink2)
        }
    }
}
