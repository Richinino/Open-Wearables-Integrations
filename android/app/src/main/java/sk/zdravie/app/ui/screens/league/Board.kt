package sk.zdravie.app.ui.screens.league

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onVisibilityChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import sk.zdravie.app.logic.BoardRow
import sk.zdravie.app.logic.CrownHolders
import sk.zdravie.app.logic.CrownMove
import sk.zdravie.app.logic.LeagueView
import sk.zdravie.app.model.Crown
import sk.zdravie.app.model.Discipline
import sk.zdravie.app.model.League
import sk.zdravie.app.ui.components.SeenOnce
import sk.zdravie.app.ui.components.ZMotion
import sk.zdravie.app.ui.components.pressScale
import sk.zdravie.app.ui.components.pressClickable
import sk.zdravie.app.ui.components.rememberReducedMotion
import sk.zdravie.app.ui.screens.today.mono
import sk.zdravie.app.ui.screens.today.urbanist
import sk.zdravie.app.ui.theme.LocalZTokens
import sk.zdravie.app.ui.theme.Urbanist
import sk.zdravie.app.ui.theme.ZTokens
import sk.zdravie.app.ui.theme.panelColor

// The week and its six disciplines on one board. The numerals of the places stand still and people move
// between them; the keys under it say who holds which crown.

/**
 * Who held which crown when the board was last seen. Like [SeenOnce] it lives only as long as the app
 * process, and only for one viewer: nothing about the league is written to the phone.
 */
internal object SeenCrowns {
    private var viewer: String? = null
    private var holders: CrownHolders? = null

    @Synchronized fun before(league: League): CrownHolders? = holders.takeIf { viewer == league.me }
    @Synchronized fun remember(league: League) {
        viewer = league.me
        holders = LeagueView.crownHolders(league)
    }
}

/** The opening of the day: yesterday's order, then people move to today's places. */
private enum class Opening { YESTERDAY, TODAY }

/** A crown on its way: [from] and [to] are its top left corners on the board, [progress] 0..1. */
private class Flight(val move: CrownMove, val from: Offset, val to: Offset)

/** What the board shows and what plays on it. A tap ends whatever is playing: the board lands, then changes. */
@Stable
private class BoardState(league: League, private val scope: CoroutineScope, private val reduced: Boolean, initialView: Discipline?) {
    var view by mutableStateOf(initialView)
        private set
    var opening by mutableStateOf(
        Opening.YESTERDAY.takeIf { !league.archived && initialView == null && LeagueView.yesterdaysOrder(league) != null && !reduced && SeenOnce.first("liga-poradie:${league.today}") },
    )
        private set
    /** A move that was not shown yet: the crown still waits in its old place. */
    var pending by mutableStateOf(if (league.archived || initialView != null) null else SeenCrowns.before(league)?.let { LeagueView.crownMove(it, league) })
        private set
    var profile by mutableStateOf<String?>(null)
    /** The crown that is in the air and must not be seen by its new name yet. */
    var arriving by mutableStateOf<CrownMove?>(null)
        private set
    var landed by mutableStateOf<CrownMove?>(null)
        private set
    var news by mutableStateOf<CrownMove?>(null)
        private set
    var flight by mutableStateOf<Flight?>(null)
        private set
    val air = Animatable(0f)
    val landing = Animatable(1f)

    /** Where the crowns are now, by player; not observable, read only when a crown takes off. */
    val places = HashMap<Pair<String, Crown>, LayoutCoordinates>()
    var board: LayoutCoordinates? = null
    private var playing: Job? = null
    private var played = false

    fun show(next: Discipline?) {
        playing?.cancel()
        played = true
        opening = null
        pending = null
        arriving = null
        landed = null
        news = null
        flight = null
        view = next
    }

    /** Plays once, when the board first comes on screen. */
    fun play() {
        if (played) return
        played = true
        playing = scope.launch {
            val move = pending
            if (opening != null) {
                delay(560)
                opening = Opening.TODAY
                delay(1000)
                opening = null
            } else if (move != null) delay(500)
            if (move == null) return@launch
            val from = placeOf(move.from, move.crown)
            if (!reduced) arriving = move
            pending = null
            repeat(2) { withFrameNanos { } }
            val to = placeOf(move.to, move.crown)
            if (!reduced && from != null && to != null) {
                air.snapTo(0f)
                flight = Flight(move, from, to)
                air.animateTo(1f, tween(FLIGHT_MS, easing = LinearEasing))
                flight = null
            }
            arriving = null
            news = move
            if (!reduced && to != null) {
                landing.snapTo(0f)
                landed = move
                landing.animateTo(1f, tween(620, easing = LinearEasing))
                landed = null
            }
        }
    }

    fun placeOf(player: String, crown: Crown): Offset? {
        val on = board?.takeIf { it.isAttached } ?: return null
        val icon = places[player to crown]?.takeIf { it.isAttached } ?: return null
        return on.localPositionOf(icon, Offset.Zero)
    }

    fun crownsOf(league: League, player: String): List<Crown> {
        val crowns = league.player(player)?.crowns.orEmpty()
        val worn = when (player) {
            pending?.to -> crowns - pending!!.crown
            pending?.from -> crowns + pending!!.crown
            else -> crowns
        }
        return Crown.entries.filter { it in worn }
    }

    private companion object { const val FLIGHT_MS = 760 }
}

/** Sizes of the board; everything around the text grows with the font size of the phone. */
private class BoardSize(val row: Dp, val rank: Dp, val name: TextUnit, val value: TextUnit, val mark: Dp)

@Composable
private fun boardSize(wide: Boolean): BoardSize = with(LocalDensity.current) {
    if (wide) BoardSize(76.sp.toDp() + 46.dp, 88.dp, 36.sp, 52.sp, 30.dp) else BoardSize(58.sp.toDp() + 36.dp, 58.dp, 27.sp, 38.sp, 24.dp)
}

@Composable
internal fun Board(league: League, selected: Discipline?, onSelect: (Discipline?) -> Unit, modifier: Modifier = Modifier) {
    val t = LocalZTokens.current
    val reduced = rememberReducedMotion()
    val scope = rememberCoroutineScope()
    val state = remember(league) { BoardState(league, scope, reduced, selected?.takeIf { LeagueView.tableOf(league, it) != null }) }
    state.profile?.let { player -> PlayerSheet(league, player) { state.profile = null } }
    LaunchedEffect(league, state.pending) { if (!league.archived && state.pending == null) SeenCrowns.remember(league) }
    val view = state.view
    val rows = remember(league, view) { LeagueView.boardRows(league, view) }
    val news = state.news?.takeIf { view == null }
    val sentence = remember(league, view, news) { if (news != null) LeagueView.crownNews(league, news) else LeagueView.boardSentence(league, view) }

    Column(modifier.fillMaxWidth().padding(top = 12.dp)) {
        Column(Modifier.padding(horizontal = 4.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                BasicText(
                    view?.title ?: "Týždeň",
                    Modifier.weight(1f).alignByBaseline().swapIn(view, reduced).semantics { heading() },
                    style = urbanist(40.sp, FontWeight.Light, -0.03f, line = 1.1f).copy(color = t.ink),
                    maxLines = 1, softWrap = false, autoSize = TextAutoSize.StepBased(minFontSize = 22.sp, maxFontSize = 40.sp, stepSize = 1.sp),
                )
                if (view == null) {
                    val winners = league.players.filter { Crown.WEEK in it.crowns }.map { it.id }
                    if (winners.isNotEmpty()) {
                        Column(Modifier.weight(1f).align(Alignment.CenterVertically), horizontalAlignment = Alignment.End) {
                            Text(if (league.archived) "Víťazstvo" else "Minulý týždeň", style = AsideStyle, color = t.ink2)
                            Text(LeagueView.namesOf(league, winners), style = urbanist(15.sp, FontWeight.Bold), color = leagueColors(t).goldInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
            Text(
                if (league.archived && league.disciplines.isEmpty()) "Konečné poradie" else LeagueView.about(league, view),
                style = urbanist(14.sp, line = 1.42f), color = t.ink2, minLines = 2, modifier = Modifier.padding(top = 6.dp).swapIn(view, reduced),
            )
        }
        BoxWithConstraints(Modifier.padding(horizontal = 4.dp, vertical = 6.dp).onVisibilityChanged(minFractionVisible = 0.6f) { if (it) state.play() }) {
            Places(league, state, rows, boardSize(maxWidth >= 560.dp), reduced)
        }
        Column(Modifier.padding(horizontal = 4.dp).padding(top = 12.dp, bottom = 14.dp).heightIn(min = 104.dp).testTag("league-sentence").semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }) {
            val said = view to news
            Text(sentence.lead.styled(t.ink, FontWeight.Bold), style = urbanist(23.sp, spacing = -0.02f, line = 1.2f), color = t.ink, modifier = Modifier.swapIn(said, reduced))
            if (sentence.way.isNotEmpty()) {
                Text(sentence.way, style = urbanist(15.sp, line = 1.4f), color = t.ink2, modifier = Modifier.padding(top = 6.dp).swapIn(said, reduced))
            }
        }
        if (league.disciplines.isNotEmpty()) Keys(league, view) { state.show(it); onSelect(it) }
    }
}

/** Two layers: the places with their numerals and hairlines, which never move, and the people over them. */
@Composable
private fun Places(league: League, state: BoardState, rows: List<BoardRow>, size: BoardSize, reduced: Boolean) {
    val t = LocalZTokens.current
    val order = remember(league) { LeagueView.yesterdaysOrder(league) }.takeIf { state.opening == Opening.YESTERDAY } ?: rows.map { it.player }
    val line = strongLine(t)
    Box(Modifier.fillMaxWidth().height(size.row * rows.size).onGloballyPositioned { state.board = it }.testTag("league-board")) {
        rows.forEachIndexed { slot, row ->
            val place = if (state.opening == Opening.YESTERDAY) slot + 1 else row.place
            // A dash is not a number: rolling to it would pass through the first place.
            val swap = Modifier.offset(y = size.row * slot).swapIn(place == null, reduced)
            key(slot, place == null) { Numeral(place, order[slot] == league.me, size, reduced, swap) }
        }
        Box(Modifier.fillMaxSize().padding(start = size.rank).drawBehind {
            for (slot in 1..rows.size) drawLine(line, Offset(0f, size.row.toPx() * slot - 0.5.dp.toPx()), Offset(this.size.width, size.row.toPx() * slot - 0.5.dp.toPx()), 1.dp.toPx())
        })
        league.players.forEachIndexed { index, player ->
            val row = rows.find { it.player == player.id } ?: return@forEachIndexed
            key(player.id) { Person(league, state, row, index, order.indexOf(player.id), size, reduced) }
        }
        state.flight?.let { Flying(it, state) }
    }
}

/** The numeral of a place rolls only when the place itself changes (1. 2. 3. -> 1. 1. 3.). */
@Composable
private fun Numeral(place: Int?, mine: Boolean, size: BoardSize, reduced: Boolean, modifier: Modifier) {
    val t = LocalZTokens.current
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val style = with(density) {
        val font = (size.row * 0.98f).coerceAtMost(130.dp).toSp()
        TextStyle(fontFamily = Urbanist, fontWeight = FontWeight.Light, fontSize = font, letterSpacing = (-0.05).em)
    }
    val shown by animateFloatAsState((place ?: 0).toFloat(), if (reduced) snap() else tween(420, easing = ZMotion.EaseOut), label = "place")
    val strength by animateFloatAsState(if (mine) 1f else 0.66f, tween(260), label = "place-mine")
    val laid = remember(style) { (1..12).map { measurer.measure("$it", style, maxLines = 1) } }
    Canvas(modifier.size(size.rank, size.row).clipToBounds()) {
        val em = with(density) { style.fontSize.toPx() }
        val box = this.size.height
        for (n in 0..12) {
            val y = (n - shown) * box
            if (y <= -box || y >= box) continue
            if (n == 0) drawLine(t.ink, Offset(em * 0.05f, y + box / 2), Offset(em * 0.29f, y + box / 2), 3.dp.toPx(), StrokeCap.Round, alpha = strength)
            else laid[n - 1].let { drawText(it, t.ink, Offset(0f, y + (box - it.size.height) / 2), alpha = strength) }
        }
    }
}

@Composable
private fun Person(league: League, state: BoardState, row: BoardRow, index: Int, slot: Int, size: BoardSize, reduced: Boolean) {
    val t = LocalZTokens.current
    val view = state.view
    val opening = state.opening
    val slow = opening == Opening.TODAY
    val mine = row.player == league.me
    val still: AnimationSpec<Float> = snap()
    val y by animateFloatAsState(
        slot.toFloat(), if (reduced || opening == Opening.YESTERDAY) still else if (slow) tween(620, easing = ZMotion.EaseInOut) else tween(420, easing = ZMotion.EaseOut), label = "slot",
    )
    // Whoever moves down fades at the crossing, so two names never sit on each other.
    val dim = remember { Animatable(1f) }
    val last = remember { intArrayOf(slot) }
    LaunchedEffect(slot) {
        val down = slot > last[0]
        last[0] = slot
        if (reduced) return@LaunchedEffect
        if (down) {
            val length = if (slow) 620 else 420
            dim.animateTo(1f, keyframes { durationMillis = length; 0.08f at (length * if (slow) 0.5f else 0.2f).toInt() })
        } else dim.animateTo(1f, tween(200))
    }
    // The first look of the day: names come first, the numbers after everybody stands where they belong.
    val opened = remember { opening == Opening.YESTERDAY }
    val enter = remember { Animatable(if (opened) 0f else 480f) }
    LaunchedEffect(Unit) { enter.animateTo(480f, tween((480 - enter.value).toInt(), easing = LinearEasing)) }
    val told by animateFloatAsState(if (opening == Opening.YESTERDAY) 0f else 1f, if (slow) tween(260, 320) else tween(200), label = "numbers")
    val measured: AnimationSpec<Float> = if (reduced) still else if (slow) tween(700, 280, ZMotion.Focal) else tween(420, easing = ZMotion.EaseOut)
    val one by animateFloatAsState(if (view == null || opening == Opening.YESTERDAY) 0f else row.measure.toFloat(), measured, label = "measure")
    val six by animateFloatAsState(if (opening == Opening.YESTERDAY) 0f else 1f, measured, label = "parts")
    val weekly by animateFloatAsState(if (view == null) 1f else 0f, tween(200), label = "tone")

    val name = league.displayName(row.player)
    val long = name.length > 9
    Box(
        Modifier
            .zIndex(10f - slot)
            .fillMaxWidth()
            .padding(start = size.rank)
            .height(size.row)
            .graphicsLayer {
                translationY = y * size.row.toPx()
                alpha = dim.value
            }
            .drawBehind { measure(t, row, view, one, six, weekly) }
            .then(if (league.disciplines.isEmpty()) Modifier else Modifier.pressClickable(onClickLabel = "Porovnať výsledky") {
                state.show(view)
                state.profile = row.player
            })
            .testTag("league-row-${row.player}")
            .clearAndSetSemantics {
                contentDescription = spoken(league, row, view)
                traversalIndex = slot.toFloat()
            },
    ) {
        Column(
            Modifier.fillMaxSize().padding(bottom = 3.dp).graphicsLayer {
                val come = step(enter.value, listOf(0, 50, 90).getOrElse(slot) { 120 }, 360, ZMotion.EaseOut::transform)
                alpha = come
                translationY = (1 - come) * 8.dp.toPx()
            },
            verticalArrangement = Arrangement.spacedBy(7.dp, Alignment.CenterVertically),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                    if (view == null) Mark(index, side = size.mark)
                    Text(
                        name, style = urbanist(if (long) size.name * 0.8f else size.name, if (mine) FontWeight.Bold else FontWeight.Normal, -0.02f, line = 1.1f),
                        color = t.ink, maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
                    )
                    if (view == null && Crown.WEEK in state.crownsOf(league, row.player)) {
                        WornCrown(state, row.player, Crown.WEEK, 29.dp)
                    }
                    if (view != null && row.holder) CrownIcon(Crown.of(view), size.mark + 2.dp, Modifier.swapIn(view, reduced))
                    // A long name or large text needs the room more than yesterday's place does.
                    if (row.aside.isNotEmpty() && (view != null || (!long && Crown.WEEK !in state.crownsOf(league, row.player) && LocalDensity.current.fontScale <= 1.3f))) {
                        Text(row.aside, style = mono(12.sp), color = t.ink2, maxLines = 1, softWrap = false, modifier = Modifier.alpha(told).swapIn(row.aside, reduced))
                    }
                }
                Text(
                    buildAnnotatedString {
                        append(row.number)
                        if (row.unit.isNotEmpty()) withStyle(SpanStyle(fontSize = 0.42.em, fontWeight = FontWeight.Medium, letterSpacing = 0.em, color = t.ink2)) { append("\u2009${row.unit}") }
                    },
                    style = urbanist(size.value, FontWeight.Light, -0.04f, line = 0.95f).copy(fontFeatureSettings = "tnum"), color = t.ink, maxLines = 1, softWrap = false,
                    modifier = Modifier.alpha(told).swapIn(view to row.number, reduced),
                )
            }
            Row(Modifier.fillMaxWidth().heightIn(min = 24.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (view == null) Crowns(league, state, row.player)
                else {
                    val color = crownHue(t, Crown.of(view))
                    Row(Modifier.swapIn(view, reduced), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (row.days.isNotEmpty()) Days(row.days, dots = view == Discipline.SPORT, color)
                        if (row.have.isNotEmpty() && LocalDensity.current.fontScale <= 1.3f) Text(row.have, style = urbanist(13.sp).copy(fontFeatureSettings = "tnum"), color = t.ink2, maxLines = 1, softWrap = false)
                    }
                }
                BasicText(
                    row.gap, Modifier.weight(1f).alpha(told).swapIn(view to row.gap, reduced),
                    style = urbanist(13.sp, if (mine) FontWeight.SemiBold else FontWeight.Normal).copy(color = if (mine) t.ink else t.ink2, fontFeatureSettings = "tnum", textAlign = TextAlign.End),
                    maxLines = 1, overflow = TextOverflow.Ellipsis, autoSize = TextAutoSize.StepBased(minFontSize = 10.sp, maxFontSize = 13.sp, stepSize = 0.5.sp),
                )
            }
        }
    }
}

/** The hairline of a row is also its measure: how much of the best, or of the 27 points by discipline. */
private fun DrawScope.measure(t: ZTokens, row: BoardRow, view: Discipline?, one: Float, six: Float, weekly: Float) {
    val tall = 3.dp.toPx()
    val top = size.height - tall
    if (weekly < 1f && view != null) drawRoundRect(crownHue(t, Crown.of(view)), Offset(0f, top), Size(size.width * one, tall), CornerRadius(tall / 2), alpha = 1 - weekly)
    if (weekly > 0f) {
        val gap = 2.dp.toPx()
        var x = 0f
        for (part in row.parts) {
            val wide = size.width * part.points / LeagueView.MAX_POINTS
            val end = min(x + wide, size.width * six * row.measure.toFloat())
            if (end - gap > x) drawRoundRect(crownHue(t, Crown.of(part.key)), Offset(x, top), Size(end - gap - x, tall), CornerRadius(1.dp.toPx()), alpha = weekly)
            x += wide
        }
    }
}

private fun spoken(league: League, row: BoardRow, view: Discipline?): String = buildString {
    append(if (row.place == null) "Bez poradia" else "${row.place}. miesto")
    append(", ${league.displayName(row.player)}, ")
    append(if (view == null) LeagueView.count(row.number.toIntOrNull() ?: 0, LeagueView.Form.POINT) else "${row.number} ${row.unit}".trim())
    if (view != null) append(", ${row.aside}")
    if (row.have.isNotEmpty()) append(", ráta sa ${row.have}")
    if (row.gap.isNotEmpty()) append(", ${row.gap}")
    val crowns = league.player(row.player)?.crowns.orEmpty()
    if (view == null && crowns.isNotEmpty()) append(". ${crowns.joinToString(", ") { if (league.archived && it == Crown.WEEK) "víťaz týždňa" else it.label }}")
    if (view != null && row.holder) append(". ${Crown.of(view).label}")
}

/** Everything a person wears now, always in the same order. */
@Composable
private fun Crowns(league: League, state: BoardState, player: String) {
    val worn = state.crownsOf(league, player) - Crown.WEEK
    val many = worn.size > 5
    Row(horizontalArrangement = Arrangement.spacedBy(if (many) 2.dp else 5.dp), verticalAlignment = Alignment.CenterVertically) {
        for (crown in worn) key(crown) { WornCrown(state, player, crown, if (many) 18.dp else 22.dp) }
    }
}

@Composable
private fun WornCrown(state: BoardState, player: String, crown: Crown, side: Dp) {
    val hidden = state.arriving?.let { it.to == player && it.crown == crown } == true
    val landed = state.landed?.let { it.to == player && it.crown == crown } == true
    val ring = crownHue(LocalZTokens.current, crown)
    CrownIcon(crown, side, Modifier
        .onGloballyPositioned { state.places[player to crown] = it }
        .drawBehind {
            if (!landed) return@drawBehind
            val out = ZMotion.EaseOut.transform(state.landing.value)
            drawCircle(ring, size.width / 2 * (0.7f + 1.9f * out), alpha = 0.9f * (1 - out), style = Stroke(1.5.dp.toPx()))
        }
        .graphicsLayer {
            alpha = if (hidden) 0f else 1f
            val bump = if (!landed) 1f else step(state.landing.value, 0, 1).let { if (it < 0.26f) 1.25f - 0.31f * it / 0.26f else if (it < 0.52f) 0.94f + 0.06f * (it - 0.26f) / 0.26f else 1f }
            scaleX = bump
            scaleY = bump
        })
}

/** The crown in the air: an arc to the right of both names, a little larger on its way. */
@Composable
private fun Flying(flight: Flight, state: BoardState) {
    val t = LocalZTokens.current
    val crown = flight.move.crown
    Canvas(Modifier.fillMaxSize().zIndex(20f)) {
        val u = state.air.value
        val eased = if (u < 0.5f) 4 * u * u * u else 1 - (-2 * u + 2).let { it * it * it } / 2
        val right = max(flight.from.x, flight.to.x)
        val bend = Offset(right + (size.width - right - 40.dp.toPx()).coerceIn(0f, 120.dp.toPx()), (flight.from.y + flight.to.y) / 2 - 14.dp.toPx())
        val rest = 1 - eased
        val at = flight.from * (rest * rest) + bend * (2 * rest * eased) + flight.to * (eased * eased)
        val side = (if (crown == Crown.WEEK) 29 else 22).dp.toPx()
        val grown = side * (1 + 0.6f * sin(Math.PI * u).toFloat())
        crown(crown, t.ink, crownHue(t, crown), at - Offset(grown - side, grown - side) / 2f, grown)
    }
}

/** Monday to Sunday: columns for amounts, dots for "did / did not". */
@Composable
private fun Days(days: List<Double?>, dots: Boolean, color: Color) {
    val t = LocalZTokens.current
    val line = strongLine(t)
    Canvas(Modifier.size(if (dots) 87.dp else 60.dp, 20.dp)) {
        val wide = (if (dots) 9 else 6).dp.toPx()
        val pitch = wide + (if (dots) 4 else 3).dp.toPx()
        days.forEachIndexed { index, day ->
            val x = index * pitch
            when {
                day == null -> (if (dots) size.height / 2 else size.height - 2.dp.toPx()).let { drawRoundRect(line, Offset(x, it), Size(wide, 2.dp.toPx()), CornerRadius(1.dp.toPx())) }
                !dots -> (size.height * max(0.1f, day.toFloat())).let { drawRoundRect(color, Offset(x, size.height - it), Size(wide, it), CornerRadius(1.5.dp.toPx())) }
                day > 0 -> drawCircle(color, wide / 2, Offset(x + wide / 2, size.height / 2))
                else -> drawCircle(t.ink2, wide / 2 - 0.75.dp.toPx(), Offset(x + wide / 2, size.height / 2), 0.55f, Stroke(1.5.dp.toPx()))
            }
        }
    }
}

// ------------------------------------------------------------------------------------------- keys

private val KEY_ROWS: List<List<Discipline?>> = listOf(listOf(null)) + Discipline.entries.take(3).zip(Discipline.entries.drop(3)) { sleep, move -> listOf(sleep, move) }

/**
 * Navigation and crown table in one: every key says what it shows and who holds it. The inverted copy on
 * top is clipped to the pressed cell, so the moving pill recolours the text exactly at its edge.
 */
@Composable
private fun Keys(league: League, view: Discipline?, onShow: (Discipline?) -> Unit) {
    val t = LocalZTokens.current
    val haptics = LocalHapticFeedback.current
    val shape = RoundedCornerShape(26.dp)
    val cell = with(LocalDensity.current) { 36.sp.toDp() + 24.dp }
    val row = KEY_ROWS.indexOfFirst { view in it }
    val column = KEY_ROWS[row].indexOf(view)
    val move = tween<Float>(300, easing = ZMotion.EaseOut)
    val top by animateFloatAsState(row.toFloat(), move, label = "key-row")
    val left by animateFloatAsState(column * 0.5f, move, label = "key-left")
    val right by animateFloatAsState(if (view == null || column == 1) 1f else 0.5f, move, label = "key-right")
    Box(Modifier.fillMaxWidth().clip(shape).background(panelColor(t), shape).border(1.dp, t.line, shape).padding(6.dp)) {
        KeyGrid(cell, Modifier.selectableGroup()) { key, modifier ->
            val interaction = remember { MutableInteractionSource() }
            Box(
                modifier
                    .clickable(interaction, indication = null, role = Role.Tab) {
                        if (key != view) haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
                        onShow(key)
                    }
                    .semantics(mergeDescendants = true) { selected = key == view }
                    .testTag("league-key-${key?.key ?: "week"}")
                    .pressScale(interaction),
            ) { KeyFace(league, key, t.ink, t.ink2, null) }
        }
        KeyGrid(cell, Modifier.clearAndSetSemantics { }.drawWithContent {
            val inset = 1.dp.toPx()
            val pill = RoundRect(
                left * size.width + inset, top * size.height / KEY_ROWS.size + inset, right * size.width - inset, (top + 1) * size.height / KEY_ROWS.size - inset, CornerRadius(20.dp.toPx()),
            )
            clipPath(Path().apply { addRoundRect(pill) }) {
                drawRect(t.ink)
                this@drawWithContent.drawContent()
            }
        }) { key, modifier -> Box(modifier) { KeyFace(league, key, t.bg, t.bg.copy(alpha = 0.8f), t.bg) } }
    }
}

@Composable
private fun KeyGrid(cell: Dp, modifier: Modifier, key: @Composable (Discipline?, Modifier) -> Unit) {
    Column(modifier.fillMaxWidth()) {
        for (row in KEY_ROWS) Row(Modifier.fillMaxWidth().height(cell)) { for (view in row) key(view, Modifier.weight(1f).fillMaxHeight()) }
    }
}

@Composable
private fun KeyFace(league: League, view: Discipline?, ink: Color, quiet: Color, hue: Color?) {
    val crown = Crown.of(view)
    Row(Modifier.fillMaxSize().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
        CrownIcon(crown, 28.dp, ink = ink, hue = hue ?: crownHue(LocalZTokens.current, crown))
        Column(Modifier.weight(1f)) {
            BasicText(
                view?.short ?: "Týždeň", style = urbanist(15.sp, FontWeight.SemiBold, line = 1.2f).copy(color = ink), maxLines = 1, overflow = TextOverflow.Ellipsis,
                autoSize = TextAutoSize.StepBased(minFontSize = 9.sp, maxFontSize = 15.sp, stepSize = 0.5.sp),
            )
            Text(LeagueView.holdersText(league, view), style = urbanist(13.sp, line = 1.3f), color = quiet, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
