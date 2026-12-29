package sk.zdravie.app.logic

import org.junit.Assert.*
import org.junit.Test
import sk.zdravie.app.LeagueFixtures.league
import sk.zdravie.app.LeagueFixtures.monday
import sk.zdravie.app.LeagueFixtures.night
import sk.zdravie.app.LeagueFixtures.rename
import sk.zdravie.app.LeagueFixtures.table
import sk.zdravie.app.model.*

/** The same cases as web/src/lib/league-view.test.ts, so both say the same sentences. */
class LeagueViewTest {
    private fun clean(text: String) = text.replace("\u00a0", " ")
    private fun say(sentence: Sentence) = clean("${sentence.lead.plain()} ${sentence.way}".trim())
    private fun say(league: League, view: Discipline?) = say(LeagueView.boardSentence(league, view))
    private fun words(league: League) = LeagueView.nightWords(league).let { clean("${it.one} ${it.two} ${it.tip?.plain().orEmpty()}".trim()) }
    private fun crowns(league: League, change: (LeaguePlayer) -> List<Crown>) = league.copy(players = league.players.map { it.copy(crowns = change(it)) })

    @Test fun `counts in Slovak`() {
        assertEquals(listOf("1 bod", "2 body", "5 bodov", "0 bodov"), listOf(1, 2, 5, 0).map { clean(LeagueView.count(it, LeagueView.Form.POINT)) })
        assertEquals(listOf("z 5", "zo 4", "zo 7", "z 11", "zo 14", "z 24"), listOf(5, 4, 7, 11, 14, 24).map { clean(LeagueView.outOf(it)) })
        assertEquals("4. – 10. 1.", clean(LeagueView.weekRange("2027-01-04", "2027-01-10")))
        assertEquals("28. 12. – 3. 1.", clean(LeagueView.weekRange("2026-12-28", "2027-01-03")))
    }

    @Test fun `bends only names with a safe ending`() {
        assertEquals(listOf("Janu", "mamu", "Ocka", "Petra", "Tomáša"), listOf("Jana" to "female", "mama" to "female", "Ocko" to "male", "Peter" to "male", "Tomáš" to "male")
            .map { LeagueView.accusative(it.first, it.second) })
        assertEquals(List(5) { null }, listOf("Richi" to "male", "Ingrid" to "female", "Jana" to null, "Jana M." to "female", "🦊" to "male")
            .map { LeagueView.accusative(it.first, it.second) })
    }

    @Test fun `names the best night and what was missing to the goal`() {
        assertEquals("Najlepšiu noc má Jana. Tebe do cieľa chýbalo 49 min. Zaspi dnes o 50 min skôr a vyjdeš nad horizont.", words(league()))
    }

    @Test fun `has words for a reached goal, everyone above, a missing night and none at all`() {
        val mine = words(league().night { if (it.player == "p2") it.copy(place = 1, sleepMinutes = 480) else it })
        assertTrue(mine, mine.contains("Najlepšiu noc máte ty a Jana. Cieľ máš splnený."))
        val all = words(league().night { it.copy(place = 1, sleepMinutes = it.goalMinutes) })
        assertTrue(all, all.contains("Všetci sú nad horizontom. Zlato má dnes každý."))
        val absent = league().let { it.copy(night = it.night!!.copy(rows = it.night!!.rows.filter { row -> row.player != "p2" }, missing = listOf("p2"))) }
        assertTrue(words(absent).contains("Tvoja noc ešte neprišla."))
        assertTrue(words(monday()).contains("Nový týždeň, čistá obloha."))
        assertTrue(words(league().copy(night = null)).contains("Dnešné noci ešte neprišli."))
        assertTrue(words(league().night { if (it.player == "p2") it.copy(sleepMinutes = 240) else it }).contains("aspoň o hodinu skôr"))
    }

    @Test fun `shows the gap to first place and the lead`() {
        assertEquals(listOf(listOf("p1", 1, "23", "náskok 4 body", "↑ včera 2."), listOf("p2", 2, "19", "4 body na 1. miesto", "↓ včera 1."), listOf("p3", 3, "16", "7 bodov na 1. miesto", "")),
            LeagueView.boardRows(league(), null).map { listOf(it.player, it.place, it.number, clean(it.gap), clean(it.aside)) })
        assertEquals(listOf("4 z 5 nocí", "4 z 5 nocí", "3 z 5 nocí"), LeagueView.boardRows(league(), Discipline.DURATION).map { clean(it.have) })
        for (row in LeagueView.boardRows(league(), null)) assertEquals(row.number.toInt(), row.parts.sumOf { it.points })
    }

    @Test fun `keeps rookies and people without data on the board without a place`() {
        val rookie = LeagueView.boardRows(league(), Discipline.STEPS).last()
        assertEquals(listOf("p3", null, "–", "zbiera sa bežný deň"), listOf(rookie.player, rookie.place, rookie.number, rookie.gap))
        assertTrue(LeagueView.boardRows(monday(), null).all { it.place == null && it.gap.isEmpty() })
        assertEquals(3, LeagueView.boardRows(monday(), Discipline.DURATION).size)
    }

    @Test fun `shares a place and remembers yesterday only when somebody moved`() {
        assertEquals("spoločné 1. miesto", clean(LeagueView.boardRows(league(), Discipline.ACTIVE)[0].gap))
        assertEquals("Ty a Jana", clean(LeagueView.holdersText(league(), Discipline.ACTIVE)))
        assertEquals(listOf("p2", "p1", "p3"), LeagueView.yesterdaysOrder(league()))
        assertNull(LeagueView.yesterdaysOrder(league().let { it.copy(standings = it.standings.map { row -> row.copy(previousPlace = row.place) }) }))
        assertNull(LeagueView.yesterdaysOrder(monday()))
    }

    @Test fun `counts the way to first place across all disciplines`() {
        assertEquals("Na 1. miesto ti chýbajú 4 body. Dĺžka spánku · tu na lídra strácaš 2 body.", say(league(), null))
        assertEquals("Na 1. miesto ti chýba asi 35 minút spánku v priemere na noc. Ráta sa 5 najlepších nocí, zatiaľ máš 4.", say(league(), Discipline.DURATION))
        assertTrue(say(league(), Discipline.REGULARITY).contains("Na 1. miesto ti chýba 12 bodov pravidelnosti."))
        assertTrue(say(league().rename("p1", "Richi", "male"), null).contains("Na 1. miesto ti chýbajú 4 body."))
    }

    @Test fun `translates percentage point gaps only with a personal baseline`() {
        val tracked = league().copy(me = "p1").table(Discipline.STEPS) { if (it.player == "p1") it.copy(baseline = 8000.0) else it }
        assertTrue(say(tracked, Discipline.STEPS).contains("1 760 krokov na deň"))
        assertTrue(clean(LeagueView.about(tracked, Discipline.STEPS)).contains("Tvoj základ 8 000 krokov"))
        assertFalse(LeagueView.about(tracked.copy(me = "p2"), Discipline.STEPS).contains("Tvoj základ"))
        val idle = league().copy(me = "p3").table(Discipline.SPORT) { if (it.player == "p3") it.copy(value = 0.0, place = null) else it }
        assertTrue(say(idle, Discipline.SPORT).contains("3 dni so športom"))
    }

    @Test fun `tells the leader about the lead and the crown`() {
        assertTrue(say(league(), Discipline.STEPS).contains("Vedieš o 22 percentuálnych bodov. Koruna je tvoja."))
        assertTrue(say(league(), Discipline.ACTIVE).contains("Ty a Jana máte rovnako. Koruna je zatiaľ spoločná."))
        assertEquals("Vedieš o 4 body. Rozhodne nedeľa, poradie sa môže ešte otočiť.", say(league().copy(me = "p1"), null))
    }

    @Test fun `never promises more than a full sleep goal`() {
        assertTrue(say(league().table(Discipline.DURATION) { if (it.player == "p1") it.copy(value = 100.0) else it }, Discipline.DURATION).contains("45 minút spánku"))
        val both = league().table(Discipline.DURATION) { if (it.player != "p3") it.copy(value = 100.0, place = 1, points = 6) else it }
        assertEquals("Máš plný cieľ a s ním zlato. To isté môžu mať všetci.", say(both, Discipline.DURATION))
    }

    @Test fun `has words for a rookie, no data, an empty week, no sport, one player and a visitor`() {
        assertEquals("Zbierame tvoj bežný deň. Na výpočet mediánu treba aspoň 7 dní s hodinkami. Dovtedy máš 2 body za rozbeh.", say(league().copy(me = "p3"), Discipline.STEPS))
        val none = league().table(Discipline.SCORE) { if (it.player == "p2") it.copy(state = RowState.NONE, place = null, value = null) else it }
        assertTrue(say(none, Discipline.SCORE).contains("Tu ešte nemáš dosť dát."))
        assertTrue(say(monday(), null).contains("Nový týždeň, všetci od nuly."))
        assertTrue(say(monday(), null).contains("príde dnes o 12:00."))
        val closed = monday().let { it.copy(history = listOf(PastWeek("2027-01-04", "2027-01-10", listOf("p1"), emptyList())) + it.history) }
        assertFalse(say(closed, null).contains("12:00"))
        assertEquals("Začína sa od nuly. Koruna zatiaľ ostáva, kde bola.", say(monday(), Discipline.DURATION))
        assertTrue(say(league().table(Discipline.SPORT) { it.copy(value = 0.0, place = 1) }, Discipline.SPORT).contains("Tento týždeň ešte nikto nešportoval."))
        val alone = league().let { it.copy(players = it.players.filter { player -> player.id == "p2" }, standings = listOf(Standing("p2", 1, null, 9))) }
        assertTrue(say(alone, null).contains("Zatiaľ hráš bez súpera."))
        assertEquals("Vedie Jana.", say(league().copy(me = null), null))
    }

    @Test fun `works for every view and every viewer`() {
        for (me in listOf("p1", "p2", "p3", null)) for (data in listOf(league(), monday())) for (view in LeagueView.VIEWS) {
            val text = say(data.copy(me = me), view)
            assertFalse(text, Regex("null|NaN|Infinity").containsMatchIn(text))
            assertEquals(3, LeagueView.boardRows(data.copy(me = me), view).size)
        }
    }

    @Test fun `finds the crown that moved, the viewer's own first`() {
        val before = LeagueView.crownHolders(league())
        val now = crowns(league()) { player ->
            when (player.id) {
                "p1" -> player.crowns - Crown.DURATION - Crown.SCORE
                "p2" -> player.crowns + Crown.SCORE
                else -> player.crowns + Crown.DURATION
            }
        }
        assertEquals(CrownMove(Crown.SCORE, "p1", "p2"), LeagueView.crownMove(before, now))
        assertEquals("Super! Koruna za skóre spánku je tvoja.", clean(LeagueView.crownNews(now, CrownMove(Crown.SCORE, "p1", "p2")).lead.plain()))
        assertNull(LeagueView.crownMove(before, league()))
        assertNull(LeagueView.crownMove(mapOf(Crown.ACTIVE to listOf("p1")), league()))
        assertNull(LeagueView.crownMove(mapOf(Crown.DURATION to listOf("p9")), league()))
        assertEquals("Ojoj, koruna za dĺžku spánku ti ušla. Má ju Jana. Na 1. miesto ti chýba asi 35 minút spánku v priemere na noc.", say(LeagueView.crownNews(league(), CrownMove(Crown.DURATION, "p2", "p1"))))
    }

    @Test fun `counts the family goal down, notices a near miss and celebrates`() {
        fun family(league: League) = clean(LeagueView.familyText(league))
        assertEquals("Chýba už len jedna noc. Je jedno čia, svieti všetkým. Dnes ti do cieľa rodiny chýbala jediná minúta.", family(league()))
        assertEquals("Chýbajú ešte 3 noci. Je jedno čie, svietia všetkým.", family(league().let { it.copy(me = null, family = it.family.copy(done = 5)) }))
        assertTrue(family(league().let { it.copy(family = it.family.copy(done = 9)) }).contains("predĺži na 3 týždne"))
        assertEquals("Do nedele treba 9 nocí v cieli. Je jedno čie, svietia všetkým.", family(monday()))
        assertEquals("po: Jana a Peter; ut: Ty a Jana; st: Ty a Jana; št: Jana", clean(LeagueView.familyAlt(league())))
        assertEquals(listOf("Ty", "Jana", "skrytý hráč"), listOf("p2", "p1", null).map(league()::displayName))
    }
}
