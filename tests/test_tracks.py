from datetime import timedelta

import pytest

from owi import tracks
from owi.models import CADENCE, ELEVATION, HEART_RATE, LATITUDE, LONGITUDE, SPEED
from tests.factories import HC_SHEALTH, SAMSUNG_WATCH, sample, utc, workout

START = utc(2026, 10, 12, 16, 0)
# Synthetic coordinates, nowhere in particular.
LAT0, LON0 = 10.0, 20.0
M_PER_DEG = tracks.EARTH_M_PER_DEG_LAT


def run(seconds: int = 600, speed: float = 3.0, gps: bool = True, source=SAMSUNG_WATCH):
    """A steady synthetic run due north: one reading of each type per second."""
    found = []
    for second in range(seconds):
        moment = START + timedelta(seconds=second)
        found += [
            sample(moment, HEART_RATE, 120 + second // 10, source),
            sample(moment, SPEED, speed, source),
            sample(moment, CADENCE, 160, source),
            sample(moment, ELEVATION, 100 + second / 60, source),
        ]
        if gps:
            found += [
                sample(moment, LATITUDE, LAT0 + speed * second / M_PER_DEG, source),
                sample(moment, LONGITUDE, LON0, source),
            ]
    return found


@pytest.mark.parametrize(
    ("seconds", "step"), [(60, 5), (3600, 5), (7200, 10), (36000, 60), (500000, 695)]
)
def test_the_step_keeps_every_series_within_the_point_limit(seconds, step):
    assert tracks.step_for(seconds) == step


def test_a_run_becomes_buckets_splits_and_a_route():
    item = workout("w1", START, 10, source=SAMSUNG_WATCH)

    track = tracks.build(item, run())

    assert track.id == "w1"
    assert track.step_s == 5
    assert track.points == 120
    assert set(track.series) == {"hr", "speed", "cadence", "elevation", "distance"}
    assert all(len(values) == 120 for values in track.series.values())
    assert track.series["hr"][:2] == (120.0, 120.0)
    assert track.series["speed"][0] == 3.0
    assert track.series["distance"][-1] == pytest.approx(1797, abs=1)
    assert track.stats.moving_s == 599
    assert track.stats.speed_avg == pytest.approx(3.0)
    assert track.stats.cadence_avg == 160
    assert track.stats.elevation_gain_m == pytest.approx(9.0, abs=1)
    assert track.stats.elevation_loss_m == 0
    assert track.split_m == 1000
    first, last = track.splits
    assert first.distance_m == 1000
    assert first.duration_s == pytest.approx(333.3, abs=0.5)
    assert first.hr_avg == pytest.approx(136, abs=1)
    assert last.distance_m == pytest.approx(797, abs=1)


def test_the_distance_is_stretched_to_what_the_watch_reported():
    track = tracks.build(workout("w1", START, 10), run(), distance_m=1900.0)

    assert track.series["distance"][-1] == 1900.0
    assert [s.distance_m for s in track.splits] == [1000, 900]


def test_a_reported_distance_far_from_the_samples_is_ignored():
    track = tracks.build(workout("w1", START, 10), run(), distance_m=9000.0)

    assert track.stats.distance_m == pytest.approx(1797, abs=1)


def test_the_route_keeps_the_shape_and_not_the_place():
    track = tracks.build(workout("w1", START, 10), run())

    offset, east, north = track.route[0]
    assert (offset, east, north) == (0, 0.0, 0.0)
    assert track.route[-1][0] == 599
    assert track.route[-1][2] == pytest.approx(1797, abs=2)
    assert all(abs(point[1]) < 1 for point in track.route)
    assert len(track.route) <= tracks.ROUTE_POINTS + 1


def test_positions_without_a_fix_are_left_out():
    lost = START + timedelta(seconds=30)
    samples = [
        sample(s.timestamp, s.type, 0.0, s.source)
        if s.timestamp == lost and s.type in (LATITUDE, LONGITUDE)
        else s
        for s in run(60)
    ]

    track = tracks.build(workout("w1", START, 1), samples)

    assert [point for point in track.route if point[0] == 30] == []
    assert track.route[-1][2] == pytest.approx(177, abs=1)


def test_without_speed_the_distance_comes_from_the_route():
    samples = [s for s in run() if s.type != SPEED]

    track = tracks.build(workout("w1", START, 10), samples)

    assert "speed" not in track.series
    # A sphere's degree is a little longer than the flat one the samples were laid out with.
    assert track.stats.distance_m == pytest.approx(1797, rel=0.01)
    assert track.stats.moving_s is None
    assert len(track.splits) == 2


def test_a_pause_is_not_moving_time():
    samples = run()
    samples = [
        sample(s.timestamp, SPEED, 0.0, s.source)
        if s.type == SPEED and s.timestamp < START + timedelta(seconds=120)
        else s
        for s in samples
    ]

    track = tracks.build(workout("w1", START, 10), samples)

    assert track.stats.moving_s == 479


def test_each_type_comes_from_the_source_with_the_most_readings():
    copy = [s for s in run(300, speed=9.0, source=HC_SHEALTH) if s.type == SPEED]

    track = tracks.build(workout("w1", START, 10), [*run(), *copy])

    assert track.series["speed"][0] == 3.0


def test_readings_outside_the_workout_are_ignored():
    early = sample(START - timedelta(seconds=1), HEART_RATE, 200, SAMSUNG_WATCH)

    track = tracks.build(workout("w1", START, 10), [early, *run()])

    assert track.series["hr"][0] == 120.0


def test_cycling_splits_every_five_kilometres():
    track = tracks.build(workout("w1", START, 10, type_="cycling"), run(speed=10.0))

    assert track.split_m == 5000
    assert [round(s.distance_m) for s in track.splits] == [5000, 990]


def test_a_workout_without_samples_has_an_empty_track():
    track = tracks.build(workout("w1", START, 30, type_="strength_training"), [])

    assert track.series == {}
    assert track.splits == ()
    assert track.split_m is None
    assert track.route == ()
    assert track.stats.distance_m is None


def test_heart_rate_alone_gives_a_chart_without_splits():
    samples = [s for s in run() if s.type == HEART_RATE]

    track = tracks.build(workout("w1", START, 10, type_="strength_training"), samples)

    assert set(track.series) == {"hr"}
    assert track.splits == ()
