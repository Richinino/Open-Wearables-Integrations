package sk.zdravie.app.logic

import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import sk.zdravie.app.model.*

/** A piece of a sentence; [strong] parts carry the number that matters. */
data class Part(val text: String, val strong: Boolean = false)
typealias Rich = List<Part>
fun Rich.plain(): String = joinToString("") { it.text }

/** What the board says under the rows: how much is missing, then the way to close it. */
data class Sentence(val lead: Rich, val way: String)
data class NightWords(val one: String, val two: String, val tip: Rich?)

/** Points of one discipline inside the week. */
data class PointsPart(val key: Discipline, val points: Int)

/** One person on the board. [place] is null while there is nothing to rank. */
data class BoardRow(
    val player: String,
    val place: Int?,
    val number: String,
    val unit: String,
    /** "4 body na 1. miesto", "náskok 4 body", or why there is no place. */
    val gap: String,
    /** Points of a discipline, or yesterday's place of the week. */
    val aside: String,
    /** 0..1, the length of the measuring line. */
    val measure: Double,
    val parts: List<PointsPart>,
    /** Monday to Sunday, 0..1; empty when there is nothing to draw. */
    val days: List<Double?>,
    /** Nights or days that count so far. */
    val have: String,
    val holder: Boolean,
)

typealias CrownHolders = Map<Crown, List<String>>
data class CrownMove(val crown: Crown, val from: String, val to: String)

/**
 * What the league says: rows of the board, the gaps between people and the sentences. The same rules as
 * web/src/lib/league-view.ts. Texts never assume the viewer's gender and bend a nickname only when the
 * ending is safe; otherwise they name the place. A board view is a discipline, or null for the week.
 */
object LeagueView {
    val VIEWS: List<Discipline?> = listOf(null) + Discipline.entries
    /** 3 disciplines × 3 points × 2 and 3 × 3 × 1. */
    const val MAX_POINTS = 27
    val WEEKDAYS = listOf("po", "ut", "st", "št", "pi", "so", "ne")
    private const val NB = "\u00a0"
    private const val DASH = "–"

    enum class Form(val one: String, val few: String, val many: String) {
        POINT("bod", "body", "bodov"), NIGHT("noc", "noci", "nocí"), DAY("deň", "dni", "dní"),
        MINUTE("minúta", "minúty", "minút"), WEEK("týždeň", "týždne", "týždňov"), PERCENT("percentuálny bod", "percentuálne body", "percentuálnych bodov");

        fun of(n: Int) = Format.plural(n, one, few, many)
    }

    private fun round(value: Double): Int = floor(value + 0.5).toInt()
    private fun text(value: String) = Part(value)
    private fun b(value: String) = Part(value, strong = true)
    private fun say(vararg parts: Part): Rich = parts.toList()

    fun count(n: Int, form: Form): String = "${Format.formatInt(n.toDouble())}$NB${form.of(n)}"
    private fun missing(n: Int) = Format.plural(n, "chýba", "chýbajú", "chýba")
    private fun missed(n: Int) = Format.plural(n, "chýbala", "chýbali", "chýbalo")
    private val ZO = Regex("4|6|7|1[467]|[467]\\d")
    /** "z 5", but "zo 4", "zo 6", "zo 7". */
    fun outOf(n: Int): String = "${if (ZO.matches(n.toString())) "zo" else "z"}$NB$n"
    private fun join(names: List<String>): String =
        if (names.size < 2) names.joinToString("") else "${names.dropLast(1).joinToString(", ")} a$NB${names.last()}"

    /** The viewer first, then the others: "Ty a Jana". */
    fun namesOf(league: League, ids: List<String?>): String =
        join(ids.sortedBy { if (it == league.me) 0 else 1 }.map(league::displayName))

    private val IRREGULAR = mapOf("Peter" to "Petra", "Alexander" to "Alexandra", "Pavol" to "Pavla", "Otec" to "Otca", "Ocko" to "Ocka", "Dedo" to "Deda")
    private val PLAIN_NAME = Regex("\\p{L}\\p{Ll}+")

    /** Accusative of a nickname ("na Janu"), or null when the ending is not safe to bend. */
    fun accusative(name: String, sex: String?): String? {
        IRREGULAR[name]?.let { return it }
        if (sex == null || !PLAIN_NAME.matches(name)) return null
        if (name.endsWith("a")) return "${name.dropLast(1)}u"
        if (sex == "female") return null
        if (name.endsWith("o")) return "${name.dropLast(1)}a"
        if (name.endsWith("ec")) return "${name.dropLast(2)}ca"
        return if (name.last() in "bcčdďfghjkľlmnňprsštťvzž") "${name}a" else null
    }

    fun weekRange(start: String, end: String): String {
        val from = if (start.substring(5, 7) == end.substring(5, 7)) "${start.substring(8, 10).toInt()}." else Format.formatDayMonth(start)
        return "$from – ${Format.formatDayMonth(end)}".replace(" ", NB)
    }

    // ------------------------------------------------------------------------------ night

    fun reachedGoal(row: NightRow): Boolean = row.sleepMinutes >= row.goalMinutes

    private fun duration(minutes: Int) = Format.formatDuration(minutes.toDouble()).replace(" ", NB)

    fun nightWords(league: League): NightWords {
        val night = league.night
        if (night == null || night.rows.isEmpty()) {
            return if (league.weekDay == 1) {
                NightWords("Nový týždeň, čistá obloha.", "Prvá noc sa ukáže, hneď ako ju pošlú hodinky.", say(text("Každá noc v cieli rozsvieti na oblohe jednu hviezdu.")))
            } else NightWords("Dnešné noci ešte neprišli.", "Ukážu sa, hneď ako ich pošlú hodinky.", null)
        }
        val best = night.rows.filter { it.place == 1 }.map { it.player }
        val mine = night.rows.find { it.player == league.me }
        val all = night.rows.size > 1 && night.missing.isEmpty() && night.rows.all(::reachedGoal)
        val others = best.filter { it != league.me }.map(league::displayName)
        val iAmBest = others.size < best.size
        val one = when {
            all -> "Všetci sú nad horizontom."
            iAmBest -> if (others.isNotEmpty()) "Najlepšiu noc máte ty a$NB${join(others)}." else "Najlepšiu noc máš ty."
            else -> "Najlepšiu noc ${if (others.size > 1) "majú" else "má"} ${join(others)}."
        }
        if (league.me == null) return NightWords(one, "", null)
        if (mine == null) return NightWords(one, "Tvoja noc ešte neprišla.", say(text("Otvor v telefóne appku od hodiniek, nech noc pošle. Kým nepríde, nič nestrácaš.")))
        val gap = mine.goalMinutes - mine.sleepMinutes
        if (gap <= 0) {
            val two = if (all) "Zlato má dnes každý." else if (iAmBest) "Cieľ máš splnený." else "Aj ty máš cieľ splnený."
            return NightWords(one, two, say(text("Zaspi dnes v rovnakom čase a ostaneš hore. Pomôže to aj pravidelnosti.")))
        }
        val tip = if (gap > 90) say(text("Skús dnes zaspať aspoň o "), b("hodinu skôr"), text(". Ráta sa 5 najlepších nocí, jedna slabšia neprekáža."))
        else say(text("Zaspi dnes o "), b("${ceil(gap / 5.0).toInt() * 5}${NB}min skôr"), text(" a vyjdeš nad horizont."))
        val counted = (gap % 60).takeIf { it != 0 } ?: (gap / 60)
        return NightWords(one, "Tebe do cieľa ${missed(counted)} ${duration(gap)}.", tip)
    }

    // ------------------------------------------------------------------------------ board

    fun tableOf(league: League, key: Discipline): DisciplineTable? = league.disciplines.find { it.key == key }
    private fun pointsOf(table: DisciplineTable, player: String): Int = table.rows.find { it.player == player }?.points ?: 0
    fun weekStarted(league: League): Boolean = league.standings.any { it.points > 0 }

    private fun gapForm(view: Discipline?): Form = when (view) {
        null, Discipline.REGULARITY -> Form.POINT
        Discipline.SPORT -> Form.DAY
        else -> Form.PERCENT
    }

    private fun waitingText(league: League, key: Discipline, row: DisciplineRow): String = when {
        row.state == RowState.ROOKIE -> if (row.player == league.me) "zbierame tvoj bežný deň" else "zbiera sa bežný deň"
        key == Discipline.REGULARITY -> "treba 4 páry dní"
        key == Discipline.SPORT && row.value == 0.0 -> "bez športového dňa"
        else -> "zatiaľ málo dát"
    }

    private fun haveText(key: Discipline, row: DisciplineRow): String =
        if (key == Discipline.SPORT || key == Discipline.REGULARITY || row.have == 0) ""
        else "${min(row.have, row.need)}$NB${outOf(row.need)}$NB${if (key.sleep) "nocí" else "dní"}"

    /** Everyone in the order of the board; people without a place stay at the end. */
    fun boardRows(league: League, view: Discipline?): List<BoardRow> {
        val ranked: List<Pair<BoardRow, Int?>> = if (view == null) weekRows(league) else disciplineRows(league, view)
        val form = gapForm(view)
        fun compact(gap: Int) = if (form == Form.PERCENT) "$gap${NB}p.${NB}b." else count(gap, form)
        return ranked.mapIndexed { index, (row, value) ->
            val place = row.place
            if (place == null || value == null) {
                val lead = ranked.firstOrNull { it.first.place == 1 }?.second
                return@mapIndexed if (view == Discipline.SPORT && value == 0 && lead != null && lead > 0) {
                    row.copy(gap = "${count(lead, Form.DAY)} na 1. miesto")
                } else row
            }
            val ahead = ranked.firstOrNull { (other, score) -> other.place == 1 && place > 1 && score != null }
            if (ahead != null) return@mapIndexed row.copy(gap = "${compact(ahead.second!! - value)} na$NB${ahead.first.place}.${NB}miesto")
            val behind = ranked.drop(index + 1).firstOrNull { (other) -> other.place != null && other.place > place }
            val tied = ranked.any { (other) -> other !== row && other.place == place }
            row.copy(gap = if (tied) "spoločné $place.${NB}miesto" else if (behind != null) "náskok ${compact(value - behind.second!!)}" else "")
        }
    }

    private fun weekRows(league: League): List<Pair<BoardRow, Int?>> {
        val started = weekStarted(league)
        return league.standings.map { standing ->
            val was = standing.previousPlace
            BoardRow(
                player = standing.player, place = standing.place.takeIf { started }, number = Format.formatInt(standing.points.toDouble()),
                unit = "b", gap = "",
                aside = if (started && was != null && was != standing.place) "${if (was > standing.place) "↑" else "↓"}${NB}včera$NB$was." else "",
                measure = min(1.0, standing.points / MAX_POINTS.toDouble()),
                parts = league.disciplines.map { PointsPart(it.key, pointsOf(it, standing.player)) }.filter { it.points > 0 },
                days = emptyList(), have = "", holder = false,
            ) to standing.points.takeIf { started }
        }
    }

    private fun disciplineRows(league: League, view: Discipline): List<Pair<BoardRow, Int?>> {
        val table = tableOf(league, view) ?: return emptyList()
        val sport = view == Discipline.SPORT
        val top = if (sport) 5.0 else max(100.0, table.rows.flatMap { it.days + it.value }.maxOfOrNull { it ?: 0.0 } ?: 0.0)
        return table.rows.map { row ->
            val value = row.value?.takeIf { row.state == RowState.OK && (row.place != null || sport && row.value == 0.0) }?.let(::round)
            BoardRow(
                player = row.player, place = row.place.takeIf { value != null }, number = value?.let { Format.formatInt(it.toDouble()) } ?: DASH,
                unit = if (value == null) "" else if (view == Discipline.REGULARITY) "/100" else if (sport) Form.DAY.of(value) else "%",
                gap = if (value == null) waitingText(league, view, row) else "",
                aside = "${row.points}/${table.weight * 3}${NB}b",
                measure = ((value ?: 0) / top).coerceIn(0.0, 1.0), parts = emptyList(),
                days = if (row.days.all { it == null }) emptyList() else row.days.map { day -> day?.let { (it / if (sport) 1.0 else top).coerceIn(0.0, 1.0) } },
                have = if (value == null && row.state == RowState.NONE && row.have == 0) "" else haveText(view, row),
                holder = row.player in table.holders,
            ) to value
        }
    }

    /** Yesterday's order of the week, or null when nobody moved. */
    fun yesterdaysOrder(league: League): List<String>? {
        if (!weekStarted(league) || league.standings.any { it.previousPlace == null }) return null
        val before = league.standings.sortedWith(compareBy({ it.previousPlace }, { it.place })).map { it.player }
        return before.takeIf { it != league.standings.map { standing -> standing.player } }
    }

    /** Whose crown a key of the board stands for. */
    fun holdersText(league: League, view: Discipline?): String {
        if (view == null) {
            val lead = if (weekStarted(league)) league.standings.filter { it.place == 1 }.map { it.player } else emptyList()
            return if (lead.isEmpty()) "ešte bez bodov" else namesOf(league, lead)
        }
        val holders = tableOf(league, view)?.holders.orEmpty()
        return if (holders.isEmpty()) "voľná koruna" else namesOf(league, holders)
    }

    // -------------------------------------------------------------------------- sentences

    /** A difference between rounded averages is not a prescription for the next day. */
    private fun difference(key: Discipline, row: DisciplineRow, gap: Int): String {
        val scale = when (key) {
            Discipline.ACTIVE, Discipline.STEPS -> row.baseline
            else -> null
        } ?: return ""
        val amount = round(scale * gap / 100)
        if (amount <= 0) return ""
        val unit = when (key) {
            Discipline.STEPS -> Format.plural(amount, "krok", "kroky", "krokov")
            else -> "min pohybu"
        }
        return "Priemer sa líši asi o ${Format.formatInt(amount.toDouble())}$NB$unit na deň pri tvojom základe."
    }

    fun about(league: League, view: Discipline?): String {
        if (view == null) return "Spánok má dvojitú váhu. Spolu môžeš získať 27 bodov. Ťukni na meno a porovnaj výsledky."
        val scale = if (view.sleep) "6 / 4 / 2" else "3 / 2 / 1"
        val own = tableOf(league, view)?.rows?.find { it.player == league.me }
        val base = own?.baseline
        val subtitle = if (own != null && base != null && (view == Discipline.ACTIVE || view == Discipline.STEPS)) {
            val unit = if (view == Discipline.STEPS) "krokov" else "min"
            val avg = own.value?.let { " · Priemer ≈ ${Format.formatInt(it * base / 100)} $unit" }.orEmpty()
            "\nTvoj základ ${Format.formatInt(base)} $unit$avg"
        } else ""
        return "${view.about}$subtitle\n1. až 3. miesto · $scale b."
    }

    private fun finalSentence(league: League, view: Discipline?): Sentence {
        val rows = boardRows(league, view)
        val winners = rows.filter { it.place == 1 }.map { it.player }
        val mine = rows.find { it.player == league.me }
        val result = when {
            winners.isEmpty() -> "Bez zverejneného víťaza."
            mine?.place == 1 -> if (winners.size > 1) "Delíte sa o prvé miesto." else "Prvé miesto patrí tebe."
            else -> "Prvé miesto · ${namesOf(league, winners)}"
        }
        val summary = when {
            league.disciplines.isEmpty() -> "Pre tento týždeň máme iba celkové poradie."
            mine?.place == null -> "Týždeň je uzavretý."
            view == null -> "Tvoj výsledok · ${mine.number} z $MAX_POINTS bodov"
            else -> "Tvoj výsledok · ${mine.number} ${mine.unit} · ${mine.aside}"
        }
        return Sentence(say(text(result)), summary)
    }

    private fun weekSentence(league: League): Sentence {
        val mine = league.standings.find { it.player == league.me }
        if (!weekStarted(league)) {
            val closed = league.history.firstOrNull()?.end
            val waiting = league.weekDay == 1 && closed != null && closed < Dates.addDays(league.weekStart, -1)
            return Sentence(say(text("Nový týždeň, všetci od nuly.")),
                "Koruny ostávajú, kde sú, kým ich niekto neprevezme.${if (waiting) " Výsledok minulého týždňa príde dnes o 12:00." else ""}")
        }
        if (mine == null) return Sentence(say(text("${if (league.standings.count { it.place == 1 } > 1) "Vedú" else "Vedie"} ${holdersText(league, null)}.")), "")
        if (league.players.size == 1) return Sentence(say(text("Zatiaľ hráš bez súpera.")), "Poradie ožije, len čo sa pridá niekto ďalší.")
        val ahead = league.standings.maxByOrNull { it.points }?.takeIf { it.points > mine.points }
        if (ahead == null) {
            val tied = league.standings.filter { it.place == mine.place }
            if (tied.size > 1) {
                return Sentence(say(text("${namesOf(league, tied.map { it.player })} máte rovnako, "), b(count(mine.points, Form.POINT)), text(".")),
                    "Prvé miesto je zatiaľ spoločné. Rozhodne pár ďalších nocí.")
            }
            val behind = league.standings.find { it.points < mine.points }
            return Sentence(if (behind != null) say(text("Vedieš o "), b(count(mine.points - behind.points, Form.POINT)), text(".")) else say(text("Zatiaľ si na čele.")),
                "Rozhodne nedeľa, poradie sa môže ešte otočiť.")
        }
        val gap = ahead.points - mine.points
        val lead = say(text("Na 1.${NB}miesto ti ${missing(gap)} "), b(count(gap, Form.POINT)), text("."))
        fun lost(table: DisciplineTable) = pointsOf(table, ahead.player) - pointsOf(table, mine.player)
        val largest = league.disciplines.maxByOrNull(::lost)
        val hint = if (largest == null || lost(largest) <= 0) "Porovnaj si výsledky s lídrom v detaile hráča."
            else "${largest.key.title} · tu na lídra strácaš ${count(lost(largest), Form.POINT)}."
        return Sentence(lead, hint)
    }

    private fun advice(key: Discipline): String = when (key) {
        Discipline.DURATION -> "Dlhší spánok nad cieľ už body nepridáva."
        Discipline.REGULARITY -> "Skús tri noci po sebe zaspať aj vstať v rovnakom čase."
        Discipline.SCORE -> "Rastie, keď pospíš celú svoju potrebu na danú noc."
        Discipline.STEPS -> "Prechádzka po večeri to pohne."
        Discipline.ACTIVE -> "Pohne to aj svižná chôdza."
        Discipline.SPORT -> "Stačí jeden tréning aspoň 20 minút za deň."
    }

    /** The sentence under the board. */
    fun boardSentence(league: League, view: Discipline?): Sentence {
        if (league.archived) return finalSentence(league, view)
        if (view == null) return weekSentence(league)
        val table = tableOf(league, view)
        val mine = table?.rows?.find { it.player == league.me }
        val ranked = table?.rows.orEmpty().filter { it.place != null && it.value != null }
        if (table == null || mine == null) {
            return Sentence(say(text(if (ranked.isEmpty()) "Zatiaľ bez poradia." else "Vedie ${namesOf(league, ranked.filter { it.place == 1 }.map { it.player })}.")), "")
        }
        if (mine.state == RowState.ROOKIE) {
            return Sentence(say(text("Zbierame tvoj bežný deň.")),
                "Na výpočet mediánu treba aspoň 7 dní s hodinkami.${if (mine.points > 0) " Dovtedy máš ${count(mine.points, Form.POINT)} za rozbeh." else ""}")
        }
        val place = mine.place
        val own = mine.value
        if (view == Discipline.SPORT && own == 0.0 && (ranked.isEmpty() || ranked.all { it.value == 0.0 })) {
            return Sentence(say(text("Tento týždeň ešte nikto nešportoval.")), advice(view))
        }
        if (view == Discipline.SPORT && place == null && own == 0.0 && ranked.isNotEmpty()) {
            val gap = round(ranked.maxOf { it.value!! })
            return Sentence(say(text("Na 1.${NB}miesto ti ${missing(gap)} "), b(count(gap, Form.DAY)), text(" so športom.")), advice(view))
        }
        if (place == null || own == null) {
            return if (ranked.isEmpty()) Sentence(say(text("Začína sa od nuly.")), if (table.holders.isEmpty()) "" else "Koruna zatiaľ ostáva, kde bola.")
            else Sentence(say(text("Tu ešte nemáš dosť dát.")),
                if (view == Discipline.REGULARITY) "Treba aspoň 4 dvojice po sebe idúcich dní so spánkom." else "Stačí nosiť hodinky aj v noci, miesto sa doplní samo.")
        }
        val value = round(own)
        val open = if (view != Discipline.SPORT && view != Discipline.REGULARITY && mine.have < mine.need) {
            "Ráta sa ${mine.need} najlepších ${if (view.sleep) "nocí" else "dní"}, zatiaľ máš ${mine.have}."
        } else ""
        val holds = mine.player in table.holders
        val ahead = ranked.find { it.place == 1 && place > 1 }
        if (ahead == null) {
            if (view == Discipline.DURATION && value >= 100) return Sentence(say(text("Máš plný cieľ a s ním zlato.")), "To isté môžu mať všetci.")
            val tied = ranked.filter { it.place == place }
            if (tied.size > 1) {
                return Sentence(say(text("${namesOf(league, tied.map { it.player })} máte rovnako.")),
                    "${if (holds && table.holders.size > 1) "Koruna je zatiaľ spoločná. " else ""}$open".trim())
            }
            val behind = ranked.find { it.place!! > place }
            return Sentence(if (behind != null) say(text("Vedieš o "), b(count(value - round(behind.value!!), gapForm(view))), text(".")) else say(text("Zatiaľ si tu na čele.")),
                "${if (holds) "Koruna je tvoja. " else ""}$open".trim())
        }
        val gap = max(1, round(ahead.value!!) - value)
        if (view == Discipline.DURATION) {
            val goal = league.night?.rows?.find { it.player == league.me }?.goalMinutes
            if (goal != null) {
                val minutes = max(5, round(gap * goal / 500.0) * 5)
                return Sentence(say(text("Na 1.${NB}miesto ti ${missing(minutes)} asi "), b(count(minutes, Form.MINUTE)), text(" spánku v priemere na noc.")),
                    open.ifEmpty { "Porovnávame priemer z piatich najlepších nocí." })
            }
        }
        val suffix = when (view) {
            Discipline.REGULARITY -> " pravidelnosti."
            Discipline.SPORT -> " so športom."
            else -> "."
        }
        val way = difference(view, mine, gap).ifEmpty { advice(view) }
        return Sentence(say(text("Na 1.${NB}miesto ti ${missing(gap)} "), b(count(gap, gapForm(view))), text(suffix)), "$way $open".trim())
    }

    // ---------------------------------------------------------------------- crown changes

    fun crownHolders(league: League): CrownHolders =
        Crown.entries.associateWith { crown -> league.players.filter { crown in it.crowns }.map { it.id } }.filterValues { it.isNotEmpty() }

    /**
     * The crown whose journey is worth showing: one that went from one person to one other. The viewer's
     * own gains come first, then losses, then the order of the crowns.
     */
    fun crownMove(before: CrownHolders, league: League): CrownMove? {
        val now = crownHolders(league)
        val moves = Crown.entries.mapNotNull { crown ->
            val from = before[crown]?.singleOrNull()
            val to = now[crown]?.singleOrNull()
            if (from != null && to != null && from != to && league.player(from) != null) CrownMove(crown, from, to) else null
        }
        return moves.find { it.to == league.me } ?: moves.find { it.from == league.me } ?: moves.firstOrNull()
    }

    fun crownNews(league: League, move: CrownMove): Sentence {
        val what = if (move.crown == Crown.WEEK) "Koruna víťaza týždňa" else "Koruna za ${move.crown.acc}"
        if (move.to == league.me) return Sentence(say(text("Super! "), b(what), text(" je tvoja.")), "Udržíš ju aj po dnešnej noci?")
        val holder = league.displayName(move.to)
        if (move.from != league.me) return Sentence(say(text("$what zmenila majiteľa. Má ju "), b(holder), text(".")), "")
        val view = move.crown.discipline
        return Sentence(say(text("Ojoj, "), b(what.replaceFirstChar { it.lowercase() }), text(" ti ušla. Má ju $holder.")),
            if (view == null) "Zajtra je nový pokus." else boardSentence(league, view).lead.plain())
    }

    // ----------------------------------------------------------------------------- family

    fun familyText(league: League): String {
        val family = league.family
        val left = family.target - family.done
        if (left <= 0) return "Cieľ je splnený. Reťaz sa v${NB}pondelok predĺži na ${count(family.streak + 1, Form.WEEK)}."
        if (family.done == 0) return "Do nedele treba ${count(left, Form.NIGHT)} v${NB}cieli. Je jedno čie, svietia všetkým."
        val lead = if (left == 1) "Chýba už len jedna noc. Je jedno čia, svieti všetkým."
        else "${Format.plural(left, "Chýba", "Chýbajú", "Chýba")} ešte ${count(left, Form.NIGHT)}. Je jedno čie, svietia všetkým."
        val mine = league.night?.rows?.find { it.player == league.me }
        val short = if (mine == null) 0 else ceil(mine.goalMinutes * 0.9).toInt() - mine.sleepMinutes
        return if (short in 1..10) "$lead Dnes ti do cieľa rodiny ${missed(short)} ${if (short == 1) "jediná minúta" else count(short, Form.MINUTE)}." else lead
    }

    /** Nights in goal per weekday, for screen readers. */
    fun familyAlt(league: League): String = league.family.nights.joinToString("; ") { night ->
        "${WEEKDAYS[Dates.weekdayIndex(night.day)]}: ${if (night.met.isEmpty()) "nikto" else namesOf(league, night.met)}"
    }.ifEmpty { "Zatiaľ žiadna noc v cieli" }
}
