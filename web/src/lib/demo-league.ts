// An invented league for local demo mode and the tests. No real person, day or number.

import type { League } from "./league";

export const DEMO_LEAGUE: League = {
  "mode": "preview",
  "today": "2027-01-07",
  "week": {
    "start": "2027-01-04",
    "end": "2027-01-10",
    "day": 4
  },
  "me": "p2",
  "computed_at": "2027-01-07T08:12:00+01:00",
  "players": [
    {
      "id": "p1",
      "name": "Jana",
      "sex": "female",
      "crowns": [
        "week",
        "duration",
        "score",
        "active"
      ]
    },
    {
      "id": "p2",
      "name": "Eva",
      "sex": "female",
      "crowns": [
        "steps",
        "active",
        "sport"
      ]
    },
    {
      "id": "p3",
      "name": "Peter",
      "sex": "male",
      "crowns": [
        "regularity",
        "most_steps"
      ]
    }
  ],
  "night": {
    "day": "2027-01-07",
    "rows": [
      {
        "player": "p1",
        "place": 1,
        "sleep_minutes": 462,
        "goal_minutes": 450,
        "share": 100,
        "score": 91
      },
      {
        "player": "p2",
        "place": 2,
        "sleep_minutes": 431,
        "goal_minutes": 480,
        "share": 89.8,
        "score": 82
      },
      {
        "player": "p3",
        "place": 3,
        "sleep_minutes": 368,
        "goal_minutes": 450,
        "share": 81.8,
        "score": 74
      }
    ],
    "missing": []
  },
  "standings": [
    {
      "player": "p1",
      "place": 1,
      "previous_place": 2,
      "points": 23
    },
    {
      "player": "p2",
      "place": 2,
      "previous_place": 1,
      "points": 19
    },
    {
      "player": "p3",
      "place": 3,
      "previous_place": 3,
      "points": 16
    }
  ],
  "disciplines": [
    {
      "key": "duration",
      "weight": 2,
      "unit": "percent",
      "holders": [
        "p1"
      ],
      "rows": [
        {
          "player": "p1",
          "state": "ok",
          "place": 1,
          "points": 6,
          "value": 98,
          "have": 4,
          "need": 5,
          "days": [
            96,
            94,
            100,
            100,
            null,
            null,
            null
          ]
        },
        {
          "player": "p2",
          "state": "ok",
          "place": 2,
          "points": 4,
          "value": 91,
          "have": 4,
          "need": 5,
          "days": [
            88,
            95,
            92,
            90,
            null,
            null,
            null
          ]
        },
        {
          "player": "p3",
          "state": "ok",
          "place": 3,
          "points": 2,
          "value": 84,
          "have": 3,
          "need": 5,
          "days": [
            90,
            null,
            80,
            82,
            null,
            null,
            null
          ]
        }
      ]
    },
    {
      "key": "regularity",
      "weight": 2,
      "unit": "index",
      "holders": [
        "p3"
      ],
      "rows": [
        {
          "player": "p3",
          "state": "ok",
          "place": 1,
          "points": 6,
          "value": 86,
          "have": 5,
          "need": 4,
          "days": [
            null,
            null,
            null,
            null,
            null,
            null,
            null
          ]
        },
        {
          "player": "p1",
          "state": "ok",
          "place": 2,
          "points": 4,
          "value": 82,
          "have": 7,
          "need": 4,
          "days": [
            null,
            null,
            null,
            null,
            null,
            null,
            null
          ]
        },
        {
          "player": "p2",
          "state": "ok",
          "place": 3,
          "points": 2,
          "value": 74,
          "have": 7,
          "need": 4,
          "days": [
            null,
            null,
            null,
            null,
            null,
            null,
            null
          ]
        }
      ]
    },
    {
      "key": "score",
      "weight": 2,
      "unit": "percent",
      "holders": [
        "p1"
      ],
      "rows": [
        {
          "player": "p1",
          "state": "ok",
          "place": 1,
          "points": 6,
          "value": 88,
          "have": 4,
          "need": 5,
          "days": [
            86,
            85,
            92,
            91,
            null,
            null,
            null
          ]
        },
        {
          "player": "p2",
          "state": "ok",
          "place": 2,
          "points": 4,
          "value": 81,
          "have": 4,
          "need": 5,
          "days": [
            78,
            84,
            79,
            82,
            null,
            null,
            null
          ]
        },
        {
          "player": "p3",
          "state": "ok",
          "place": 3,
          "points": 2,
          "value": 75,
          "have": 3,
          "need": 5,
          "days": [
            79,
            null,
            73,
            74,
            null,
            null,
            null
          ]
        }
      ]
    },
    {
      "key": "steps",
      "weight": 1,
      "unit": "percent",
      "holders": [
        "p2"
      ],
      "rows": [
        {
          "player": "p2",
          "state": "ok",
          "place": 1,
          "points": 3,
          "value": 118,
          "have": 3,
          "need": 5,
          "days": [
            104,
            131,
            119,
            null,
            null,
            null,
            null
          ]
        },
        {
          "player": "p1",
          "state": "ok",
          "place": 2,
          "points": 2,
          "value": 96,
          "have": 3,
          "need": 5,
          "days": [
            90,
            88,
            110,
            null,
            null,
            null,
            null
          ]
        },
        {
          "player": "p3",
          "state": "rookie",
          "place": null,
          "points": 2,
          "value": null,
          "have": 3,
          "need": 5,
          "days": [
            null,
            null,
            null,
            null,
            null,
            null,
            null
          ]
        }
      ]
    },
    {
      "key": "active",
      "weight": 1,
      "unit": "percent",
      "holders": [
        "p1",
        "p2"
      ],
      "rows": [
        {
          "player": "p1",
          "state": "ok",
          "place": 1,
          "points": 3,
          "value": 107,
          "have": 3,
          "need": 5,
          "days": [
            120,
            101,
            100,
            null,
            null,
            null,
            null
          ]
        },
        {
          "player": "p2",
          "state": "ok",
          "place": 1,
          "points": 3,
          "value": 107,
          "have": 3,
          "need": 5,
          "days": [
            99,
            140,
            82,
            null,
            null,
            null,
            null
          ]
        },
        {
          "player": "p3",
          "state": "rookie",
          "place": null,
          "points": 2,
          "value": null,
          "have": 3,
          "need": 5,
          "days": [
            null,
            null,
            null,
            null,
            null,
            null,
            null
          ]
        }
      ]
    },
    {
      "key": "sport",
      "weight": 1,
      "unit": "days",
      "holders": [
        "p2"
      ],
      "rows": [
        {
          "player": "p2",
          "state": "ok",
          "place": 1,
          "points": 3,
          "value": 3,
          "have": 4,
          "need": 5,
          "days": [
            1,
            1,
            0,
            1,
            null,
            null,
            null
          ]
        },
        {
          "player": "p1",
          "state": "ok",
          "place": 2,
          "points": 2,
          "value": 1,
          "have": 4,
          "need": 5,
          "days": [
            0,
            0,
            1,
            0,
            null,
            null,
            null
          ]
        },
        {
          "player": "p3",
          "state": "ok",
          "place": 2,
          "points": 2,
          "value": 1,
          "have": 3,
          "need": 5,
          "days": [
            1,
            null,
            0,
            0,
            null,
            null,
            null
          ]
        }
      ]
    }
  ],
  "most_steps": {
    "holders": [
      "p3"
    ],
    "rows": [
      {
        "player": "p3",
        "average": 12840
      },
      {
        "player": "p2",
        "average": 10310
      },
      {
        "player": "p1",
        "average": 9020
      }
    ]
  },
  "family": {
    "done": 7,
    "target": 8,
    "streak": 2,
    "nights": [
      {
        "day": "2027-01-04",
        "met": [
          "p1",
          "p3"
        ]
      },
      {
        "day": "2027-01-05",
        "met": [
          "p1",
          "p2"
        ]
      },
      {
        "day": "2027-01-06",
        "met": [
          "p1",
          "p2"
        ]
      },
      {
        "day": "2027-01-07",
        "met": [
          "p1"
        ]
      }
    ]
  },
  "history": [
    {
      "start": "2026-12-28",
      "end": "2027-01-03",
      "winners": [
        "p1"
      ],
      "rows": [
        {
          "player": "p1",
          "place": 1,
          "points": 25
        },
        {
          "player": "p2",
          "place": 2,
          "points": 21
        },
        {
          "player": "p3",
          "place": 3,
          "points": 14
        }
      ]
    },
    {
      "start": "2026-12-21",
      "end": "2026-12-27",
      "winners": [
        "p2"
      ],
      "rows": [
        {
          "player": "p2",
          "place": 1,
          "points": 24
        },
        {
          "player": "p1",
          "place": 2,
          "points": 23
        },
        {
          "player": "p3",
          "place": 3,
          "points": 11
        }
      ]
    }
  ]
};
