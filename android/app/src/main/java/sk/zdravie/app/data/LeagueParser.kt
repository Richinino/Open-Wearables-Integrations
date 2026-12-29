package sk.zdravie.app.data

import org.json.JSONArray
import org.json.JSONObject
import sk.zdravie.app.logic.Dates
import sk.zdravie.app.model.*

/**
 * Parser of `GET /api/league`. A malformed answer fails the parse. A crown or a discipline this version
 * does not know is left out, so the server may add one before the app is updated.
 */
internal object LeagueParser {
    private const val MAX_PLAYERS = 12

    /** `null`: this account does not see a league. */
    fun league(json: JSONObject): League? {
        val available = json.get("available")
        require(available is Boolean)
        return if (available) parse(json.getJSONObject("league")) else null
    }

    private fun parse(json: JSONObject): League {
        val mode = json.text("mode")
        require(mode == "preview" || mode == "on")
        val week = json.getJSONObject("week")
        val steps = json.getJSONObject("most_steps")
        val family = json.getJSONObject("family")
        val players = json.list("players") { LeaguePlayer(it.text("id"), it.text("name"), it.textOrNull("sex"), it.strings("crowns").mapNotNull { key -> Crown.of(key) }) }
        require(players.size in 1..MAX_PLAYERS && players.distinctBy { it.id }.size == players.size)
        val ids = players.map { it.id }.toSet()
        // Rows of people who are not listed have no name to stand by.
        fun known(id: String) = id in ids
        fun standings(source: JSONObject) = source.list("standings") {
            Standing(it.text("player"), it.int("place"), it.intOrNull("previous_place"), it.int("points"))
        }.filter { known(it.player) }
        fun disciplines(source: JSONObject) = source.list("disciplines") { table(it) }.filterNotNull().map { table ->
            table.copy(holders = table.holders.filter(::known), rows = table.rows.filter { known(it.player) })
        }
        return League(
            trial = mode == "preview",
            today = json.day("today"),
            weekStart = week.day("start"), weekEnd = week.day("end"),
            weekDay = week.int("day").also { require(it in 1..7) },
            me = json.textOrNull("me"),
            players = players,
            night = json.objectOrNull("night")?.let { night ->
                LeagueNight(night.day("day"), night.list("rows") {
                    NightRow(it.text("player"), it.int("place"), it.int("sleep_minutes"), it.int("goal_minutes").also { goal -> require(goal > 0) }, it.numberOrNull("score"))
                }.filter { known(it.player) }, night.strings("missing"))
            },
            standings = standings(json),
            disciplines = disciplines(json),
            mostStepsHolders = steps.strings("holders"),
            mostSteps = steps.list("rows") { StepsRow(it.text("player"), it.number("average")) }.filter { known(it.player) },
            family = FamilyGoal(family.int("done"), family.int("target"), family.int("streak"),
                family.list("nights") { FamilyNight(it.day("day"), it.strings("met")) }),
            history = json.list("history") { past ->
                PastWeek(past.day("start"), past.day("end"), past.strings("winners"),
                    past.list("rows") { PastRow(it.textOrNull("player"), it.int("place"), it.intOrNull("points")) },
                    if (past.isNull("standings")) null else standings(past),
                    if (past.isNull("disciplines")) null else disciplines(past),
                )
            },
        )
    }

    private fun table(json: JSONObject): DisciplineTable? {
        val key = Discipline.of(json.text("key")) ?: return null
        return DisciplineTable(key, json.int("weight"), json.strings("holders"), json.list("rows") { row ->
            val days = row.getJSONArray("days")
            require(days.length() == 7)
            DisciplineRow(row.text("player"),
                when (row.text("state")) { "ok" -> RowState.OK; "rookie" -> RowState.ROOKIE; "none" -> RowState.NONE; else -> throw IllegalArgumentException("state") },
                row.intOrNull("place"), row.int("points"), row.numberOrNull("value"), row.int("have"), row.int("need"),
                (0 until 7).map { index -> if (days.isNull(index)) null else finite(days.get(index)) }, row.numberOrNull("baseline"))
        })
    }

    private fun absent(value: Any?) = value == null || value === JSONObject.NULL
    private fun finite(value: Any?): Double = (value as? Number)?.toDouble()?.takeIf { it.isFinite() } ?: throw IllegalArgumentException("number")
    private fun JSONObject.text(key: String): String = (get(key) as? String)?.takeIf { it.isNotEmpty() } ?: throw IllegalArgumentException(key)
    private fun JSONObject.textOrNull(key: String): String? = if (absent(opt(key))) null else text(key)
    private fun JSONObject.day(key: String): String = text(key).also { require(Dates.isValidDay(it)) }
    private fun JSONObject.number(key: String): Double = finite(get(key))
    private fun JSONObject.numberOrNull(key: String): Double? = if (absent(opt(key))) null else number(key)
    private fun JSONObject.int(key: String): Int = number(key).also { require(it >= 0 && it <= 1_000_000 && it % 1.0 == 0.0) }.toInt()
    private fun JSONObject.intOrNull(key: String): Int? = if (absent(opt(key))) null else int(key)
    private fun JSONObject.objectOrNull(key: String): JSONObject? = if (absent(opt(key))) null else getJSONObject(key)
    private fun JSONObject.strings(key: String): List<String> = getJSONArray(key).let { all -> (0 until all.length()).map { all.get(it) as? String ?: throw IllegalArgumentException(key) } }
    private fun <T> JSONObject.list(key: String, item: (JSONObject) -> T): List<T> = getJSONArray(key).let { all: JSONArray -> (0 until all.length()).map { item(all.getJSONObject(it)) } }
}
