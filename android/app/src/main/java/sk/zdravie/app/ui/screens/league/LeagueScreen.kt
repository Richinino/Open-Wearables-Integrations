package sk.zdravie.app.ui.screens.league

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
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
import sk.zdravie.app.model.League
import sk.zdravie.app.ui.ScreenHeader
import sk.zdravie.app.ui.components.Eyebrow
import sk.zdravie.app.ui.components.pressClickable
import sk.zdravie.app.ui.screens.today.urbanist
import sk.zdravie.app.ui.theme.LocalZTokens

private val WEEKDAYS = listOf("pondelok", "utorok", "streda", "štvrtok", "piatok", "sobota", "nedeľa")

/** The family league: last night, the board of the week, then the quieter tiles. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LeagueScreen(league: League, initial: String, onAccount: () -> Unit, onRefresh: () -> Unit, modifier: Modifier = Modifier, refreshing: Boolean = false) {
    PullToRefreshBox(isRefreshing = refreshing, onRefresh = onRefresh, modifier = modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(
                Modifier.widthIn(max = 640.dp).fillMaxSize().verticalScroll(rememberScrollState()).testTag("league-list")
                    .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                ScreenHeader("Týždeň ${LeagueView.weekRange(league.weekStart, league.weekEnd)} · ${WEEKDAYS[Dates.weekdayIndex(league.today)]}", "Liga", initial, onAccount)
                if (league.trial) TrialBadge(Modifier.padding(start = 2.dp))
                NightTile(league)
                Board(league)
                FamilyTile(league)
                StepsTile(league)
                HistoryTile(league)
                RulesTile()
            }
        }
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
                    for (crown in crowns) CrownIcon(crown, if (crowns.size > 5) 18.dp else 22.dp, Modifier.semantics { contentDescription = crown.label })
                }
            }
        }
    }
}
