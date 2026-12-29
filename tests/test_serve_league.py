"""GET /v1/league/{account_id}: the league as one account may see it."""

import json
import sqlite3
from datetime import date

import pytest

from owi.accounts import Accounts, accounts_path
from owi.league import update
from owi.league_store import LeagueStore, league_path
from owi.serve import Response
from tests.factories import utc
from tests.test_league import KEYS, seed
from tests.test_serve_accounts import (
    PASSWORD,
    READ_AUTH,
    call,
    make_admin,
    make_user,
    store,
)

NOW = utc(2026, 11, 25, 8)
TODAY = date(2026, 11, 25)
OFF = Response(404, {"error": "league_off"})


@pytest.fixture
def data(tmp_path):
    folder = tmp_path / "data"
    with Accounts(accounts_path(folder)):
        pass
    return folder


@pytest.fixture
def jana(data):
    """The admin; her league and Peter's are computed in the trial."""
    admin = store(data).create("jana@example.test", "Jana", None, PASSWORD, "admin", "active", NOW)
    admin = store(data).pair(admin.id, "ow-jana")
    peter = make_user(data, "peter@example.test", "ow-peter", "Peter")
    for who in (admin, peter):
        seed(data, who, today=TODAY)
    LeagueStore(league_path(data)).set_mode("preview")
    update(data, store(data).all(), "Europe/Bratislava", NOW)
    return admin


def peter_of(data):
    return next(item for item in store(data).all() if item.first_name == "Peter")


def get(data, account_id: str, **options) -> Response:
    return call(data, "GET", f"/v1/league/{account_id}", now=NOW, **options)


@pytest.mark.parametrize("authorization", [None, "Bearer wrong", READ_AUTH])
def test_the_league_needs_the_write_token(data, jana, authorization):
    answer = get(data, jana.id, authorization=authorization)

    assert answer == Response(401, {"error": "unauthorized"})


def test_the_admin_gets_the_league(data, jana):
    answer = get(data, jana.id)

    assert answer.status == 200
    assert set(answer.body) == KEYS
    ids = {item["name"]: item["id"] for item in answer.body["players"]}
    assert set(ids) == {"Jana", "Peter"}
    assert answer.body["me"] == ids["Jana"]
    text = json.dumps(answer.body)
    for secret in (jana.id, "ow-jana", "ow-peter", "example.test", peter_of(data).id):
        assert secret not in text


def test_in_the_trial_a_member_gets_404(data, jana):
    assert get(data, peter_of(data).id) == OFF


def test_a_switched_off_league_is_404_for_the_admin_too(data, jana):
    LeagueStore(league_path(data)).set_mode("off")

    assert get(data, jana.id) == OFF


def test_a_suspended_account_is_403(data, jana):
    peter = peter_of(data)
    store(data).set_role_status(peter.id, None, "suspended")

    assert get(data, peter.id) == Response(403, {"error": "suspended"})
    assert [item["name"] for item in get(data, jana.id).body["players"]] == ["Jana"]


def test_an_unknown_account_is_404(data, jana):
    assert get(data, "nobody") == Response(404, {"error": "not_found"})


def test_without_a_league_database_the_league_is_off(data):
    admin = make_admin(data)

    assert get(data, admin.id) == OFF
    assert not league_path(data).parent.exists()


def test_a_broken_league_database_is_unavailable(data):
    admin = make_admin(data)
    league_path(data).parent.mkdir(parents=True)
    sqlite3.connect(league_path(data)).close()

    assert get(data, admin.id) == Response(503, {"error": "league is unavailable"})


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_the_league_is_only_read(data, jana, method):
    answer = call(data, method, f"/v1/league/{jana.id}", {})

    assert answer == Response(405, {"error": "method not allowed"})


def test_reading_the_league_does_not_write(data, jana):
    before = league_path(data).read_bytes()
    league_path(data).chmod(0o444)
    league_path(data).parent.chmod(0o555)
    try:
        assert get(data, jana.id).status == 200
    finally:
        league_path(data).parent.chmod(0o755)

    assert league_path(data).read_bytes() == before
