package sk.zdravie.app.ui.screens.league

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import sk.zdravie.app.logic.LeagueView
import sk.zdravie.app.model.Crown
import sk.zdravie.app.model.DisciplineTable
import sk.zdravie.app.model.League
import sk.zdravie.app.ui.components.pressClickable
import sk.zdravie.app.ui.components.rememberReducedMotion
import sk.zdravie.app.ui.screens.today.urbanist
import sk.zdravie.app.ui.theme.LocalZTokens
import sk.zdravie.app.ui.theme.panelColor

/** A fixed player on the left, and a switchable comparison on the right. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PlayerSheet(league: League, player: String, onClose: () -> Unit) {
    val t = LocalZTokens.current
    val reduced = rememberReducedMotion()
    val others = remember(league, player) {
        league.standings.map { it.player }.filter { it != player }.sortedBy { it != league.me }
    }
    var rival by remember(others) { mutableStateOf(others.firstOrNull()) }
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = panelColor(t),
    ) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp)
                .padding(bottom = 30.dp).testTag("league-comparison"),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(league.displayName(player), style = urbanist(30.sp, FontWeight.SemiBold), color = t.ink,
                        modifier = Modifier.semantics { heading() })
                    Text(LeagueView.weekRange(league.weekStart, league.weekEnd), style = HintStyle, color = t.ink2)
                }
                Text("Zavrieť", style = HintStyle, color = t.ink, modifier = Modifier.pressClickable(onClick = onClose).padding(14.dp))
            }
            if (others.isNotEmpty()) {
                Text("Porovnať s hráčom", style = AsideStyle, color = t.ink2)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (id in others) {
                        val active = rival == id
                        Row(
                            Modifier.heightIn(min = 48.dp).clip(CircleShape).background(if (active) t.ink else t.track)
                                .pressClickable { rival = id }.semantics { selected = active }.padding(horizontal = 14.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Mark(league.indexOf(id), side = 18.dp, color = if (active) t.bg else t.ink2)
                            Text(league.displayName(id), style = urbanist(15.sp, FontWeight.SemiBold), color = if (active) t.bg else t.ink)
                        }
                    }
                }
            }
            val pair = listOfNotNull(player, rival)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                for (id in pair) Column(Modifier.weight(1f).swapIn(id, reduced)) {
                    val result = league.standings.find { it.player == id }
                    Text(league.displayName(id), style = urbanist(16.sp, FontWeight.Bold), color = t.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("${result?.points ?: 0} / ${LeagueView.MAX_POINTS} b.", style = urbanist(23.sp), color = t.ink)
                    if (result != null && LeagueView.weekStarted(league)) Text("${result.place}. miesto", style = HintStyle, color = t.ink2)
                }
            }
            for (table in league.disciplines) {
                HorizontalDivider(color = t.line)
                ComparisonLine(league, table, pair, reduced)
            }
        }
    }
}

@Composable
private fun ComparisonLine(league: League, table: DisciplineTable, pair: List<String>, reduced: Boolean) {
    val t = LocalZTokens.current
    val rows = remember(league, table) { LeagueView.boardRows(league, table.key) }
    val crown = Crown.of(table.key)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            CrownIcon(crown, 20.dp)
            Text(table.key.title, style = urbanist(15.sp, FontWeight.SemiBold), color = t.ink)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            for (id in pair) Column(Modifier.weight(1f).swapIn(id, reduced), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                val row = rows.find { it.player == id }
                val points = table.rows.find { it.player == id }?.points ?: 0
                val rank = row?.place?.let { "$it. miesto" } ?: "Bez poradia"
                val value = if (row == null) "–" else "${row.number} ${row.unit}".trim()
                Text("${league.displayName(id)} · $rank", style = AsideStyle, color = t.ink2)
                Text("$value · $points/${3 * table.weight} b.", style = urbanist(16.sp, FontWeight.SemiBold), color = t.ink)
                ShareBar(points.toFloat() / (3 * table.weight).coerceAtLeast(1), crownHue(t, crown))
            }
        }
    }
}
