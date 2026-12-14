package sk.zdravie.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import sk.zdravie.app.logic.Format
import sk.zdravie.app.logic.Scores
import sk.zdravie.app.logic.TrackMath
import sk.zdravie.app.model.DailyResult
import sk.zdravie.app.model.Workout
import sk.zdravie.app.model.WorkoutTrack
import sk.zdravie.app.ui.components.ChartBand
import sk.zdravie.app.ui.components.Eyebrow
import sk.zdravie.app.ui.components.RouteShape
import sk.zdravie.app.ui.components.TrackChart
import sk.zdravie.app.ui.components.ZoneBar
import sk.zdravie.app.ui.screens.today.InnerTile
import sk.zdravie.app.ui.screens.today.mono
import sk.zdravie.app.ui.screens.today.urbanist
import sk.zdravie.app.ui.theme.LocalZTokens
import sk.zdravie.app.ui.theme.ZType

/**
 * A workout in full: summary tiles, then (once the track has loaded) heart rate with its zones, pace or
 * speed, elevation and cadence with one shared crosshair, the route's shape and the splits.
 */
@Composable
internal fun WorkoutDetail(workout: Workout, tz: String, track: DailyResult<WorkoutTrack?>?) {
    val t = LocalZTokens.current
    var active by remember(workout.id) { mutableStateOf<Int?>(null) }
    val loaded = (track as? DailyResult.Ok)?.value
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 22.dp).padding(bottom = 24.dp)
            .navigationBarsPadding().testTag("workout-sheet"),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Eyebrow("${Format.formatDay(workout.day)} · ${Format.formatClock(workout.start, tz)} → ${Format.formatClock(workout.end, tz)}")
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(Format.workoutLabel(workout.type), style = ZType.title, color = t.ink)
            Text(Format.formatDuration(workout.durationS?.div(60)), style = urbanist(17.sp, FontWeight.Medium), color = t.ink2,
                modifier = Modifier.padding(bottom = 4.dp))
        }
        Summary(workout, loaded)
        ZoneBar(workout.zoneLightMin, workout.zoneModerateMin, workout.zoneVigorousMin, height = 10.dp, contentDescription = "Zóny tepu tréningu")
        Text(
            "ľahká ${Format.formatInt(workout.zoneLightMin)} · stredná ${Format.formatInt(workout.zoneModerateMin)} · vysoká ${Format.formatInt(workout.zoneVigorousMin)} min",
            style = mono(11.sp), color = t.ink2,
        )
        when {
            track == null -> Text("Načítavam priebeh tréningu…", style = urbanist(14.sp), color = t.ink2, modifier = Modifier.testTag("track-loading"))
            track is DailyResult.Unavailable -> Text("Priebeh sa teraz nedá načítať. Skús to o chvíľu znova.", style = urbanist(14.sp), color = t.ink2)
            track is DailyResult.Unsupported -> Text("Server zatiaľ priebeh tréningov neposiela.", style = urbanist(14.sp), color = t.ink2)
            loaded == null -> Text("Priebeh (tep, tempo, trasa) owi spracuje pri najbližšej synchronizácii.", style = urbanist(14.sp), color = t.ink2)
            loaded.series.isEmpty() -> Text("Hodinky k tomuto tréningu neposlali priebeh, preto je tu len súhrn.", style = urbanist(14.sp), color = t.ink2)
            else -> Charts(workout, loaded, active) { active = it }
        }
    }
}

@Composable
private fun Summary(workout: Workout, track: WorkoutTrack?) {
    val stats = track?.stats
    val pace = TrackMath.usesPace(workout.type)
    val distance = workout.distanceM ?: stats?.distanceM
    val speed = stats?.speedAvg ?: distance?.let { d -> workout.durationS?.takeIf { it > 0 }?.let { d / it } }
    val tiles = buildList {
        distance?.let { add(Triple("Vzdialenosť", Format.formatDistance(it), null)) }
        speed?.let {
            add(if (pace) Triple(PACE_LABEL, "${TrackMath.formatPace(TrackMath.paceOf(it))} /km", stats?.speedMax?.let { m -> "najrýchlejšie ${TrackMath.formatPace(TrackMath.paceOf(m))}" })
            else Triple("Rýchlosť ø", "${TrackMath.formatSpeedKmh(it)} km/h", stats?.speedMax?.let { m -> "max ${TrackMath.formatSpeedKmh(m)}" }))
        }
        add(Triple("Tep ø", Format.formatBpm(workout.hrAvg), "max ${Format.formatInt(workout.hrMax)} · min ${Format.formatInt(workout.hrMin)}"))
        add(Triple("Kalórie", Format.approx(Format.formatKcal(workout.kcalEst)), "odhad z tepu"))
        stats?.elevationGainM?.let { add(Triple("Stúpanie", "${Format.formatInt(it)} m", "klesanie ${Format.formatInt(stats.elevationLossM)} m")) }
        stats?.cadenceAvg?.let { add(Triple("Kadencia ø", "${Format.formatInt(it)} ${if (TrackMath.isCycling(workout.type)) "ot/min" else "kr/min"}", stats.cadenceMax?.let { m -> "max ${Format.formatInt(m)}" })) }
        stats?.movingS?.let { add(Triple("Čas v pohybe", TrackMath.formatElapsed(it), workout.durationS?.let { d -> "z ${TrackMath.formatElapsed(d)}" })) }
        add(Triple("Strain", Scores.formatStrain(workout.strain), "0–21"))
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        tiles.chunked(2).forEach { row ->
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                row.forEach { (label, value, note) -> StatTile(label, value, note, Modifier.weight(1f).fillMaxHeight()) }
                if (row.size == 1) Box(Modifier.weight(1f))
            }
        }
    }
}

private const val PACE_LABEL = "Tempo ø"

@Composable
private fun StatTile(label: String, value: String, note: String?, modifier: Modifier) {
    val t = LocalZTokens.current
    InnerTile(modifier, horizontal = 14.dp, vertical = 12.dp) {
        Text(label, style = urbanist(12.sp), color = t.ink2)
        Text(value, style = urbanist(22.sp, spacing = -0.02f, line = 1.1f), color = t.ink,
            modifier = if (label == PACE_LABEL) Modifier.testTag("pace") else Modifier)
        note?.let { Text(it, style = urbanist(11.sp), color = t.muted) }
    }
}

@Composable
private fun Charts(workout: Workout, track: WorkoutTrack, active: Int?, onActive: (Int?) -> Unit) {
    val t = LocalZTokens.current
    val pace = TrackMath.usesPace(workout.type)
    val speed = TrackMath.speedSeries(track, workout.type)
    val cadence = TrackMath.cadenceSeries(track.series["cadence"])
    val whole: (Double) -> String = { Format.formatInt(it) }
    track.series["hr"]?.takeIf { TrackMath.hasAny(it) }?.let { hr ->
        Eyebrow("Tep")
        val bands = track.maxHr?.let { max ->
            val (light, moderate, vigorous) = TrackMath.ZONE_SHARES
            listOf(
                ChartBand(max * light, max * moderate, t.accent.copy(alpha = 0.08f), "ľahká"),
                ChartBand(max * moderate, max * vigorous, t.accent.copy(alpha = 0.15f), "stredná"),
                ChartBand(max * vigorous, max * 1.2, t.accent.copy(alpha = 0.24f), "vysoká"),
            )
        } ?: emptyList()
        TrackChart(hr, track.stepS, t.heart, "Tep", "bpm", whole, active, onActive, bands = bands, height = 170.dp, hint = true)
    }
    if (speed != null && TrackMath.hasAny(speed)) {
        Eyebrow(if (pace) "Tempo · min/km" else "Rýchlosť · km/h")
        if (pace) TrackChart(speed, track.stepS, t.accent, "Tempo", "/km", TrackMath::formatPace, active, onActive,
            invert = true, range = TrackMath.paceRange(speed))
        else TrackChart(speed, track.stepS, t.accent, "Rýchlosť", "km/h", whole, active, onActive)
    }
    track.series["elevation"]?.takeIf { TrackMath.hasAny(it) }?.let {
        Eyebrow("Nadmorská výška · m")
        TrackChart(it, track.stepS, t.rem, "Výška", "m", whole, active, onActive, height = 120.dp)
    }
    if (TrackMath.hasAny(cadence)) {
        Eyebrow("Kadencia")
        TrackChart(cadence!!, track.stepS, t.sleep, "Kadencia", if (TrackMath.isCycling(workout.type)) "ot/min" else "kr/min",
            whole, active, onActive, height = 120.dp)
    }
    track.series["power"]?.takeIf { TrackMath.hasAny(it) }?.let {
        Eyebrow("Výkon · W")
        TrackChart(it, track.stepS, t.deep, "Výkon", "W", whole, active, onActive, height = 120.dp)
    }
    if (track.route.size > 1) {
        Eyebrow("Trasa · tvar bez mapy")
        RouteShape(track.route, track.stepS, active)
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Legend(t.good, "štart"); Legend(t.ink, "cieľ"); Legend(t.heart, "miesto z grafu")
        }
    }
    if (track.splits.isNotEmpty()) {
        Eyebrow("Medzičasy · po ${Format.formatDistance(track.splitM ?: 1000.0)}")
        Splits(track, workout.type)
    }
}

@Composable
private fun Legend(color: Color, label: String) {
    val t = LocalZTokens.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size(9.dp).clip(CircleShape).background(color))
        Text(label, style = urbanist(12.sp), color = t.ink2)
    }
}

@Composable
private fun Splits(track: WorkoutTrack, type: String) {
    val t = LocalZTokens.current
    val pace = !TrackMath.isCycling(type)
    val fastest = TrackMath.fastestSplit(track.splits, track.splitM)
    val paces = track.splits.mapNotNull { TrackMath.splitPace(it) }
    val slowest = paces.maxOrNull() ?: 0.0
    val quickest = paces.minOrNull() ?: 0.0
    val unit = (track.splitM ?: 1000.0) / 1000
    Column(Modifier.testTag("splits")) {
        Row(Modifier.fillMaxWidth().padding(bottom = 4.dp)) {
            Text("KM", style = mono(10.sp), color = t.muted, modifier = Modifier.width(44.dp))
            Text(if (pace) "TEMPO" else "KM/H", style = mono(10.sp), color = t.muted, modifier = Modifier.width(60.dp))
            Box(Modifier.weight(1f))
            Text("TEP ø", style = mono(10.sp), color = t.muted, modifier = Modifier.width(48.dp))
            Text("↑/↓ m", style = mono(10.sp), color = t.muted, modifier = Modifier.width(52.dp))
        }
        var through = 0.0
        track.splits.forEachIndexed { index, split ->
            through += split.distanceM / 1000
            val value = TrackMath.splitPace(split)
            val share = if (value == null || slowest == quickest) 1.0 else 0.25 + 0.75 * (slowest - value) / (slowest - quickest)
            val full = split.distanceM >= unit * 1000 - 0.5
            Row(Modifier.fillMaxWidth().padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(if (full) Format.formatInt(through) else String.format(java.util.Locale.forLanguageTag("sk"), "%.2f", through),
                    style = mono(12.sp), color = t.ink2, modifier = Modifier.width(44.dp))
                Text(if (pace) TrackMath.formatPace(value) else TrackMath.formatSpeedKmh(value?.let { 1000 / (it * 60) }),
                    style = urbanist(14.sp, FontWeight.SemiBold), color = t.ink, modifier = Modifier.width(60.dp))
                Box(Modifier.weight(1f).padding(end = 8.dp)) {
                    Box(Modifier.fillMaxWidth(share.toFloat()).height(7.dp).clip(RoundedCornerShape(4.dp))
                        .background(if (index == fastest) t.accent else t.accent.copy(alpha = 0.45f)))
                }
                Text(Format.formatInt(split.hrAvg), style = mono(12.sp), color = t.ink, modifier = Modifier.width(48.dp))
                Text(split.elevationGainM?.let { "${Format.formatInt(it)}/${Format.formatInt(split.elevationLossM)}" } ?: Format.DASH,
                    style = mono(12.sp), color = t.ink2, modifier = Modifier.width(52.dp))
            }
        }
    }
}
