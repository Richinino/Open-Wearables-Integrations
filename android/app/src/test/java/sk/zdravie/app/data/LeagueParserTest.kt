package sk.zdravie.app.data

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import sk.zdravie.app.LeagueFixtures
import sk.zdravie.app.model.*

class LeagueParserTest {
    private fun parse(change: (JSONObject) -> Unit = {}) = LeagueParser.league(LeagueFixtures.answer(LeagueFixtures.json().also(change)))

    @Test fun `reads the whole league`() {
        val league = parse()!!
        assertTrue(league.trial)
        assertEquals("p2", league.me)
        assertEquals(listOf("Jana", "Eva", "Peter"), league.players.map { it.name })
        assertEquals(listOf(Crown.WEEK, Crown.DURATION, Crown.SCORE, Crown.ACTIVE), league.players[0].crowns)
        assertEquals(NightRow("p2", 2, 431, 480, 82.0), league.night!!.rows[1])
        assertEquals(Discipline.entries.toList(), league.disciplines.map { it.key })
        assertEquals(listOf(90.0, null, 80.0, 82.0, null, null, null), league.disciplines[0].rows[2].days)
        assertEquals(RowState.ROOKIE, league.disciplines[3].rows[2].state)
        assertEquals(FamilyGoal(7, 8, 2, league.family.nights), league.family)
        assertEquals(PastRow("p1", 1, 25), league.history[0].rows[0])
    }

    @Test fun `closed boards use their snapshot only, even when only totals are known`() {
        val league = parse { json ->
            val past = json.getJSONArray("history").getJSONObject(0)
            val tables = JSONArray(json.getJSONArray("disciplines").toString())
            tables.getJSONObject(3).getJSONArray("rows").getJSONObject(0).put("baseline", 8500.5)
            past.put("standings", past.getJSONArray("rows")).put("disciplines", tables)
        }!!
        val archived = league.archivedWeek(league.history[0])
        assertTrue(archived.archived)
        assertNull(archived.night)
        assertEquals(25, archived.standings.first().points)
        assertNull(archived.standings.first().previousPlace)
        assertEquals(8500.5, archived.disciplines[3].rows[0].baseline!!, 0.0)
        assertNull(league.disciplines[3].rows[0].baseline)
        val totals = league.archivedWeek(league.history[1])
        assertTrue(totals.disciplines.isEmpty())
        assertEquals(24, totals.standings.first().points)
        assertEquals(listOf(Crown.WEEK), totals.player("p2")!!.crowns)
        assertTrue(totals.player("p1")!!.crowns.isEmpty())
    }

    @Test fun `an account without a league gets none`() {
        assertNull(LeagueParser.league(JSONObject().put("available", false)))
    }

    @Test fun `empty night, missing score and people who left are fine`() {
        val league = parse {
            it.put("night", JSONObject.NULL).put("mode", "on").put("me", JSONObject.NULL)
            it.getJSONArray("history").getJSONObject(0).getJSONArray("rows").getJSONObject(2).put("player", JSONObject.NULL).put("points", JSONObject.NULL)
        }!!
        assertNull(league.night)
        assertNull(league.me)
        assertFalse(league.trial)
        assertEquals(PastRow(null, 3, null), league.history[0].rows[2])
        assertNull(parse { it.getJSONObject("night").getJSONArray("rows").getJSONObject(0).put("score", JSONObject.NULL) }!!.night!!.rows[0].score)
    }

    @Test fun `a crown, discipline or person this version does not know is left out`() {
        val league = parse {
            it.getJSONArray("players").getJSONObject(0).getJSONArray("crowns").put("moon_walk")
            it.getJSONArray("disciplines").put(JSONObject(it.getJSONArray("disciplines").getJSONObject(0).toString()).put("key", "swimming"))
            it.getJSONArray("standings").put(JSONObject().put("player", "p9").put("place", 4).put("previous_place", JSONObject.NULL).put("points", 1))
        }!!
        assertEquals(4, league.players[0].crowns.size)
        assertEquals(6, league.disciplines.size)
        assertEquals(3, league.standings.size)
    }

    @Test fun `a malformed answer is refused as a whole`() {
        val broken = listOf<(JSONObject) -> Unit>(
            { it.put("mode", "party") }, { it.remove("week") }, { it.put("today", "2027-13-40") }, { it.put("players", JSONArray()) },
            { it.getJSONArray("players").put(it.getJSONArray("players").getJSONObject(0)) },
            { it.getJSONObject("night").getJSONArray("rows").getJSONObject(0).put("goal_minutes", 0) },
            { it.getJSONObject("night").getJSONArray("rows").getJSONObject(0).put("sleep_minutes", "462") },
            { it.getJSONArray("standings").getJSONObject(0).put("points", 2.5) },
            { it.getJSONArray("disciplines").getJSONObject(0).getJSONArray("rows").getJSONObject(0).put("days", JSONArray()) },
        )
        for ((index, change) in broken.withIndex()) assertTrue("case $index", runCatching { parse(change) }.isFailure)
        assertTrue(runCatching { LeagueParser.league(JSONObject().put("available", "yes")) }.isFailure)
    }
}
