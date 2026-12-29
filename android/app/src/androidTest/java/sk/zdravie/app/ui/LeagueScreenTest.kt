package sk.zdravie.app.ui

import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertContentDescriptionContains
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import sk.zdravie.app.LeagueFixtures
import sk.zdravie.app.model.AccountIdentity
import sk.zdravie.app.model.AppSession
import sk.zdravie.app.model.AppUiState
import sk.zdravie.app.model.League
import sk.zdravie.app.ui.TodayFixtures.dataset
import sk.zdravie.app.ui.TodayFixtures.local
import sk.zdravie.app.ui.TodayFixtures.richDays
import sk.zdravie.app.ui.screens.league.LeagueScreen
import sk.zdravie.app.ui.theme.ZdravieTheme

/** The league on synthetic people: who may see it, what the board says and how it is left. */
@RunWith(AndroidJUnit4::class)
class LeagueScreenTest {
    @get:Rule val compose = createComposeRule()

    private val today = "2027-01-07"
    private val now: Instant = local(today, 9, 0)

    @Test fun withoutALeagueThereIsNoTraceOfIt() {
        app(state(null))
        compose.onNode(tab("Dnes")).assertIsSelected()
        assertEquals(0, compose.onAllNodes(tab("Liga")).fetchSemanticsNodes().size)
        assertEquals(0, compose.onAllNodesWithTag("league-tile").fetchSemanticsNodes().size)
    }

    @Test fun tileOnTodayOpensTheLeagueTab() {
        app(state(LeagueFixtures.league()))
        compose.onNodeWithTag("today-list").performScrollToNode(hasTestTag("league-tile"))
        compose.onNodeWithTag("league-tile").performClick()
        compose.onNode(tab("Liga")).assertIsSelected()
        compose.onNodeWithTag("league-night").assertIsDisplayed()
        compose.onNodeWithText("Skúšobná verzia · vidíš ju len ty").assertIsDisplayed()
    }

    @Test fun leagueThatEndsWhileItIsOpenReturnsToToday() {
        val state = app(state(LeagueFixtures.league()))
        compose.onNode(tab("Liga")).performClick()
        compose.onNodeWithTag("league-list").assertIsDisplayed()
        compose.runOnIdle { state.value = state.value.copy(league = null) }
        compose.onNode(tab("Dnes")).assertIsSelected()
        assertEquals(0, compose.onAllNodesWithTag("league-list").fetchSemanticsNodes().size)
    }

    @Test fun keysChangeTheBoardAndItsSentence() {
        screen(LeagueFixtures.league())
        compose.onNodeWithTag("league-row-p1").performScrollTo().assertContentDescriptionContains("1. miesto, Jana, 23 bodov", substring = true)
        compose.onNodeWithTag("league-key-week").assertIsSelected()
        compose.onNodeWithTag("league-key-steps").performScrollTo().performClick()
        compose.onNodeWithTag("league-key-steps").assertIsSelected()
        compose.onNodeWithTag("league-key-week").assertIsNotSelected()
        compose.onNodeWithTag("league-row-p2").assertContentDescriptionContains("1. miesto, Ty, 118 %", substring = true)
        compose.onNodeWithTag("league-row-p3").assertContentDescriptionContains("Bez poradia, Peter", substring = true)
        compose.onNodeWithTag("league-key-week").performClick()
        compose.onNodeWithTag("league-row-p2").assertContentDescriptionContains("2. miesto, Ty, 19 bodov", substring = true)
    }

    @Test fun nightReadsAsWholeSentences() {
        screen(LeagueFixtures.league())
        compose.onNodeWithTag("night-p1").assertContentDescriptionContains("Cieľ splnený", substring = true)
        compose.onNodeWithTag("night-p2").assertContentDescriptionContains("Do cieľa chýba 49 min", substring = true)
    }

    @Test fun mondayMorningStartsFromZeroWithoutPlaces() {
        screen(LeagueFixtures.monday())
        compose.onNodeWithTag("night-p1").assertContentDescriptionContains("noc ešte neprišla", substring = true)
        compose.onNodeWithTag("league-row-p1").performScrollTo().assertContentDescriptionContains("Bez poradia, Jana, 0 bodov", substring = true)
        compose.onNodeWithTag("league-sentence").performScrollTo().assertTextContains("Nový týždeň, všetci od nuly.", substring = true)
    }

    private fun screen(league: League) {
        compose.setContent { ZdravieTheme("dark") { LeagueScreen(league, "R", {}, {}) } }
        compose.waitForIdle()
    }

    private fun app(start: AppUiState) = mutableStateOf(start).also { state ->
        compose.setContent { ZdravieApp(state.value, { _, _, _ -> }, {}, {}, {}, clock = { now }) }
        compose.waitForIdle()
    }

    private fun state(league: League?): AppUiState {
        val account = TodayFixtures.account()
        val session = AppSession(account, AccountIdentity(account.id, account.id, false, 1), expiresAt = 4_000_000_000_000L, persistent = false)
        return AppUiState(session = session, hasLoaded = true, dataset = dataset(richDays(today, 30), now), league = league)
    }

    private fun tab(title: String): SemanticsMatcher = hasText(title) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)
}
