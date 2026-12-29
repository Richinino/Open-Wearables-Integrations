package sk.zdravie.app.ui.screens.league

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import sk.zdravie.app.logic.Dates
import sk.zdravie.app.logic.LeagueView
import sk.zdravie.app.logic.Part
import sk.zdravie.app.model.Crown
import sk.zdravie.app.model.Discipline
import sk.zdravie.app.model.PastWeek
import sk.zdravie.app.model.League
import sk.zdravie.app.ui.ScreenHeader
import sk.zdravie.app.ui.components.Eyebrow
import sk.zdravie.app.ui.components.pressClickable
import sk.zdravie.app.ui.components.rememberReducedMotion
import sk.zdravie.app.ui.screens.today.urbanist
import sk.zdravie.app.ui.theme.LocalZTokens

private val WEEKDAYS = listOf("pondelok", "utorok", "streda", "štvrtok", "piatok", "sobota", "nedeľa")

/** The family league: last night, the board of the week, then the quieter tiles. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LeagueScreen(league: League, initial: String, onAccount: () -> Unit, onRefresh: () -> Unit, modifier: Modifier = Modifier, refreshing: Boolean = false) {
    // Header is item 0. Start at the night on the very first layout, before anything is drawn.
    val scroll = rememberLazyListState(initialFirstVisibleItemIndex = 1)
    val reduced = rememberReducedMotion()
    val entrance = rememberNightEntrance(league, reduced)
    var start by remember(league.me, league.weekStart) { mutableStateOf<String?>(null) }
    var selected by remember(league.me) { mutableStateOf<Discipline?>(null) }
    val past = league.history.find { it.start == start }
    val board = remember(league, past) { if (past == null) league else league.archivedWeek(past) }
    fun show(week: PastWeek?) {
        start = week?.start
        // The live week inserts the night above the results. Target the results in the NEW
        // layout, without passing through the header or starting a scroll that fights a finger.
        scroll.requestScrollToItem(if (week == null) 2 else 1)
    }
    BackHandler(enabled = past != null) { show(null) }
    PullToRefreshBox(isRefreshing = refreshing, onRefresh = onRefresh, modifier = modifier.fillMaxSize()) {
        BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            // Use the area left by AppShell after insets and navigation. A tall card grows
            // beyond the minimum and stays readable from the top, even with large text.
            val viewport = maxHeight
            LazyColumn(
                state = scroll,
                modifier = Modifier.widthIn(max = 640.dp).fillMaxSize().testTag("league-list"),
                contentPadding = PaddingValues(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                item("header") {
                    Column(Modifier.padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        val heading = if (past == null) "Týždeň ${LeagueView.weekRange(league.weekStart, league.weekEnd)} · ${WEEKDAYS[Dates.weekdayIndex(league.today)]}" else "Minulé týždne"
                        ScreenHeader(heading, "Liga", initial, onAccount)
                        if (league.trial) TrialBadge(Modifier.padding(start = 2.dp))
                    }
                }
                if (past == null) item("night") {
                    Box(Modifier.fillMaxWidth().heightIn(min = viewport), contentAlignment = Alignment.Center) {
                        NightTile(league, entrance)
                    }
                }
                item("week") {
                    Column(
                        Modifier.fillMaxWidth().heightIn(min = viewport).padding(vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
                    ) {
                        WeekPicker(league, board, ::show)
                        val transition = Modifier.swapIn(board.weekStart, reduced)
                        key(board.weekStart) { Board(board, selected, { selected = it }, transition) }
                    }
                }
                if (past == null) {
                    item("family") { FamilyTile(league) }
                    item("steps") { StepsTile(league) }
                }
                item("history") { HistoryTile(league, ::show) }
                item("rules") { Box(Modifier.padding(bottom = 28.dp)) { RulesTile() } }
            }
        }
    }
}

@Composable
private fun WeekPicker(live: League, board: League, show: (PastWeek?) -> Unit) {
    val t = LocalZTokens.current
    val current = live.history.indexOfFirst { it.start == board.weekStart }
    val older = live.history.getOrNull(current + 1)
    val newer = live.history.getOrNull(current - 1)
    Row(Modifier.fillMaxWidth().testTag("league-picker"), verticalAlignment = Alignment.CenterVertically) {
        WeekButton("‹", "Predchádzajúci týždeň", older != null) { show(older) }
        Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(LeagueView.weekRange(board.weekStart, board.weekEnd), style = urbanist(20.sp), color = t.ink)
            if (board.archived) {
                Text("Späť na aktuálny týždeň", style = HintStyle, color = t.ink2,
                    modifier = Modifier.pressClickable { show(null) }.padding(vertical = 10.dp))
            } else Text("Aktuálny týždeň", style = HintStyle, color = t.ink2, modifier = Modifier.padding(vertical = 10.dp))
        }
        WeekButton("›", "Nasledujúci týždeň", board.archived) { show(newer) }
    }
}

@Composable
private fun WeekButton(symbol: String, description: String, enabled: Boolean, click: () -> Unit) {
    val t = LocalZTokens.current
    Box(Modifier.size(48.dp).pressClickable(enabled = enabled, onClick = click)
        .semantics { contentDescription = description }, contentAlignment = Alignment.Center) {
        Text(symbol, style = urbanist(34.sp, line = 1f), color = if (enabled) t.ink else strongLine(t))
    }
}

/** On Dnes: last night of the family in small, and the viewer's place in the week. */
@Composable
internal fun LeagueTile(league: League, onOpen: () -> Unit) {
    val t = LocalZTokens.current
    val mine = league.standings.find { it.player == league.me }
    val place = when {
        mine == null -> "–"
        LeagueView.weekStarted(league) -> "${mine.place}. miesto, ${LeagueView.count(mine.points, LeagueView.Form.POINT)}"
        else -> "všetci od nuly"
    }
    SkyPanel(leagueColors(t), 190.dp, Modifier.pressClickable(onClickLabel = "Otvoriť ligu", onClick = onOpen).testTag("league-tile")) {
        Row(
            Modifier.fillMaxWidth().zIndex(1f).padding(start = 22.dp, end = 22.dp, top = 22.dp),
            horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically,
        ) {
            Eyebrow("Liga · noc", Modifier.semantics { heading() })
            if (league.trial) TrialBadge(short = true)
        }
        Sky(league, mini = true)
        Column(Modifier.padding(horizontal = 22.dp)) {
            HorizontalDivider(color = t.line)
            Row(Modifier.fillMaxWidth().padding(top = 13.dp, bottom = 18.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(listOf(Part("Týždeň: "), Part(place, true)).styled(t.ink), style = urbanist(14.sp), color = t.ink2, modifier = Modifier.weight(1f))
                val crowns = Crown.entries.filter { it in league.player(league.me)?.crowns.orEmpty() }
                Row(horizontalArrangement = Arrangement.spacedBy(if (crowns.size > 5) 2.dp else 5.dp)) {
                    for (crown in crowns) CrownIcon(crown, if (crown == Crown.WEEK) 28.dp else if (crowns.size > 5) 18.dp else 22.dp, Modifier.semantics { contentDescription = crown.label })
                }
            }
        }
    }
}
