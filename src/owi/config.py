"""Settings from environment variables and an optional .env file."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from owi import accounts, entries
from owi.users import UserPaths

DEFAULT_API_URL = "http://localhost:8000"
DEFAULT_TIMEZONE = "Europe/Bratislava"
DEFAULT_DATA_DIR = "data"


@dataclass(frozen=True)
class Settings:
    api_url: str = DEFAULT_API_URL
    api_key: str = ""
    user_id: str | None = None
    timezone: str = DEFAULT_TIMEZONE
    data_dir: Path = Path(DEFAULT_DATA_DIR)
    max_hr: float | None = None
    weight_kg: float | None = None
    vo2max: float | None = None
    basal_kcal: float | None = None
    serve_token: str = ""
    write_token: str = ""
    mcp_path_token: str = ""
    mcp_account: str | None = None
    age: int | None = None
    sex: str | None = None
    # Set for one account's sync: its birth date and its folders instead of the single-user ones.
    birth_date: date | None = None
    paths: UserPaths | None = None
    # Legacy installations keep using their fitted values; accounts supply fresh consent.
    training_consent: bool = True

    def age_on(self, day: date) -> int | None:
        """The age at `day` from the birth date, else the configured age."""
        born = self.birth_date
        if born is None:
            return self.age
        return day.year - born.year - ((day.month, day.day) < (born.month, born.day))

    @property
    def db_path(self) -> Path:
        return self.paths.db_path if self.paths else self.data_dir / "owi.db"

    @property
    def accounts_path(self) -> Path:
        return accounts.accounts_path(self.data_dir)

    @property
    def truth_path(self) -> Path:
        return self.data_dir / "truth.csv"

    @property
    def params_path(self) -> Path:
        return self.paths.params_path if self.paths else self.data_dir / "params.json"

    @property
    def score_weights_path(self) -> Path:
        if self.paths:
            return self.paths.score_weights_path
        return self.data_dir / "score_weights.json"

    @property
    def entries_path(self) -> Path:
        return self.paths.entries_path if self.paths else entries.path_in(self.data_dir)


def _read_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        values[key.strip()] = value.strip().strip("'\"")
    return values


def _float(values: Mapping[str, str], key: str) -> float | None:
    raw = values.get(key)
    return float(raw) if raw else None


def load_settings(
    env: Mapping[str, str] | None = None, env_file: Path | None = Path(".env")
) -> Settings:
    """Environment variables win over the .env file; empty values count as unset."""
    values: dict[str, str] = {}
    if env_file is not None and env_file.is_file():
        values.update(_read_env_file(env_file))
    values.update(os.environ if env is None else env)

    return Settings(
        api_url=values.get("OWI_API_URL") or DEFAULT_API_URL,
        api_key=values.get("OWI_API_KEY") or "",
        user_id=values.get("OWI_USER_ID") or None,
        timezone=values.get("OWI_TIMEZONE") or DEFAULT_TIMEZONE,
        data_dir=Path(values.get("OWI_DATA_DIR") or DEFAULT_DATA_DIR),
        max_hr=_float(values, "OWI_MAX_HR"),
        weight_kg=_float(values, "OWI_WEIGHT_KG"),
        vo2max=_float(values, "OWI_VO2MAX"),
        basal_kcal=_float(values, "OWI_BASAL_KCAL"),
        serve_token=values.get("OWI_SERVE_TOKEN") or "",
        write_token=values.get("OWI_WRITE_TOKEN") or "",
        mcp_path_token=values.get("OWI_MCP_PATH_TOKEN") or "",
        mcp_account=values.get("OWI_MCP_ACCOUNT") or None,
        age=int(values["OWI_AGE"]) if values.get("OWI_AGE") else None,
        sex=(values.get("OWI_SEX") or "").strip().lower() or None,
    )
