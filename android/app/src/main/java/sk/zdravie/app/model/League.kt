package sk.zdravie.app.model

/** The six things the family compares. The order is the order of the board. */
enum class Discipline(val key: String, val sleep: Boolean, val title: String, val short: String, val about: String) {
    DURATION("duration", true, "Dĺžka spánku", "Dĺžka", "5 najlepších nocí oproti vlastnému cieľu. Kto má 100\u00a0%, má zlato."),
    REGULARITY("regularity", true, "Pravidelnosť", "Pravidelnosť", "Porovnávame spánok a bdenie v rovnakom čase počas 8 dní. Pri úplnej zhode je index 100."),
    SCORE("score", true, "Skóre spánku", "Skóre", "Priemerné skóre 5 najlepších nocí. 100 % znamená splnenú potrebu spánku."),
    STEPS("steps", false, "Kroky", "Kroky", "Priemer 5 najlepších ukončených dní. 100 % je tvoj bežný deň, medián za 28 dní pred týždňom."),
    ACTIVE("active", false, "Aktívne minúty", "Aktivita", "Priemer 5 najlepších ukončených dní. 100 % je tvoj bežný deň, medián za 28 dní pred týždňom."),
    SPORT("sport", false, "Šport", "Šport", "Tréning aspoň 20 minút sa ráta raz za deň, najviac 5 dní za týždeň.");

    companion object { fun of(key: Any?): Discipline? = entries.find { it.key == key } }
}

/** What a person can wear next to the name; [acc] follows "koruna za". The order is the order next to a name. */
enum class Crown(val key: String, val discipline: Discipline?, val label: String, val acc: String) {
    WEEK("week", null, "víťaz minulého týždňa", "týždeň"),
    DURATION("duration", Discipline.DURATION, "koruna za dĺžku spánku", "dĺžku spánku"),
    REGULARITY("regularity", Discipline.REGULARITY, "koruna za pravidelnosť", "pravidelnosť"),
    SCORE("score", Discipline.SCORE, "koruna za skóre spánku", "skóre spánku"),
    STEPS("steps", Discipline.STEPS, "koruna za kroky", "kroky"),
    ACTIVE("active", Discipline.ACTIVE, "koruna za aktívne minúty", "aktívne minúty"),
    SPORT("sport", Discipline.SPORT, "koruna za šport", "šport"),
    MOST_STEPS("most_steps", null, "koruna za najviac krokov", "najviac krokov");

    companion object {
        fun of(key: Any?): Crown? = entries.find { it.key == key }
        /** The crown of a board view; null is the whole week. */
        fun of(view: Discipline?): Crown = if (view == null) WEEK else entries.first { it.discipline == view }
    }
}

enum class RowState { OK, ROOKIE, NONE }

data class LeaguePlayer(val id: String, val name: String, val sex: String?, val crowns: List<Crown>)
data class NightRow(val player: String, val place: Int, val sleepMinutes: Int, val goalMinutes: Int, val score: Double?)
data class LeagueNight(val day: String, val rows: List<NightRow>, val missing: List<String>)
data class Standing(val player: String, val place: Int, val previousPlace: Int?, val points: Int)
/** [have] nights or days count so far, out of [need]; [days] run from Monday to Sunday in the unit of the discipline. */
data class DisciplineRow(val player: String, val state: RowState, val place: Int?, val points: Int, val value: Double?,
    val have: Int, val need: Int, val days: List<Double?>, val baseline: Double? = null)
data class DisciplineTable(val key: Discipline, val weight: Int, val holders: List<String>, val rows: List<DisciplineRow>)
data class StepsRow(val player: String, val average: Double)
data class FamilyNight(val day: String, val met: List<String>)
data class FamilyGoal(val done: Int, val target: Int, val streak: Int, val nights: List<FamilyNight>)
/** `player == null` is somebody who left the league. */
data class PastRow(val player: String?, val place: Int, val points: Int?)
data class PastWeek(val start: String, val end: String, val winners: List<String>, val rows: List<PastRow>,
    val standings: List<Standing>? = null, val disciplines: List<DisciplineTable>? = null)

/**
 * The family league as the server decided it: places, points and crowns are only shown here
 * (sentences: logic/LeagueView.kt). [trial] means that nobody but the viewer sees it yet.
 */
data class League(val trial: Boolean, val today: String, val weekStart: String, val weekEnd: String, val weekDay: Int,
    val me: String?, val players: List<LeaguePlayer>, val night: LeagueNight?, val standings: List<Standing>,
    val disciplines: List<DisciplineTable>, val mostStepsHolders: List<String>, val mostSteps: List<StepsRow>,
    val family: FamilyGoal, val history: List<PastWeek>, val archived: Boolean = false) {

    /** Never borrow crowns, results, or the viewer's goal from today for an archived board. */
    fun archivedWeek(week: PastWeek): League {
        val results = week.standings ?: week.rows.mapNotNull { row ->
            if (row.player != null && row.points != null && player(row.player) != null)
                Standing(row.player, row.place, null, row.points) else null
        }
        val tables = week.disciplines.orEmpty()
        return copy(
            today = week.end, weekStart = week.start, weekEnd = week.end, weekDay = 7, archived = true,
            players = players.map { person ->
                person.copy(crowns = buildList {
                    if (person.id in week.winners) add(Crown.WEEK)
                    for (table in tables) if (person.id in table.holders) add(Crown.of(table.key))
                })
            },
            standings = results.map { it.copy(previousPlace = null) }, disciplines = tables,
            night = null, mostSteps = emptyList(), mostStepsHolders = emptyList(),
            family = FamilyGoal(0, 0, 0, emptyList()), history = emptyList(),
        )
    }

    fun player(id: String?): LeaguePlayer? = players.find { it.id == id }

    fun displayName(id: String?): String = if (id != null && id == me) "Ty" else player(id)?.name ?: "skrytý hráč"

    fun indexOf(id: String?): Int = players.indexOfFirst { it.id == id }
}
