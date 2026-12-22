# cable-counts endpoints (deployed 2026-12-22, version 4d1a1614-febd-44df-9554-82f7fd05b7c2)

Base https://cable-counts.cable-tv.workers.dev — all GET, ?k=<RKEY> (key: Worker secret RKEY; copy at /workspace/work/cfcount/.rkey), CORS *. Add &test=1 to see only synthetic test- devices.
Samples below come from the same code in the local Workers runtime (wrangler dev) with synthetic heartbeats, because production was quota-blocked (error 1027) when this was written.

## GET /live/now
```json
{
    "now": 1797931214540,
    "at": 1797931212483,
    "total": 2,
    "channels": [
        {
            "ch": "hbo",
            "num": "79",
            "network": "HBO",
            "screens": 1,
            "program": ""
        },
        {
            "ch": "nbc",
            "num": "1",
            "network": "NBC",
            "screens": 1,
            "program": "Grimm"
        }
    ],
    "on_demand_screens": 2
}
```

## GET /live/daily?from=2026-12-22&to=2026-12-22
```json
{
    "from": "2026-12-22",
    "to": "2026-12-22",
    "days": [
        {
            "v": 2,
            "day": "2026-12-22",
            "minutes_logged": 11,
            "total": {
                "ama": 0.6,
                "peak": 1,
                "peak_at": 1797929700000,
                "peak_at_et": "3:55 AM ET",
                "reach": 2
            },
            "number_one": {
                "rank": 1,
                "ch": "nbc",
                "num": "1",
                "network": "NBC",
                "program": "Grimm",
                "air_start": 1797929700000,
                "air_start_et": "3:55 AM ET",
                "end": 1797931260000,
                "aired_min": 26,
                "ama": 0.27,
                "peak": 1,
                "peak_at": 1797929700000,
                "reach": 1,
                "share": 26.9
            },
            "programs": [
                {
                    "rank": 1,
                    "ch": "nbc",
                    "num": "1",
                    "network": "NBC",
                    "program": "Grimm",
                    "air_start": 1797929700000,
                    "air_start_et": "3:55 AM ET",
                    "end": 1797931260000,
                    "aired_min": 26,
                    "ama": 0.27,
                    "peak": 1,
                    "peak_at": 1797929700000,
                    "reach": 1,
                    "share": 26.9
                }
            ],
            "programs_rated": 1,
            "networks": [
                {
                    "rank": 1,
                    "ch": "nbc",
                    "num": "1",
                    "network": "NBC",
                    "ama": 0.64,
                    "peak": 1,
                    "reach": 1,
                    "share": 100.3,
                    "airings": 1
                }
            ]
        }
    ],
    "note": "AMA = average screens per minute over the airing (first to last minute seen with viewers); reach = unique screens for channel+title that ET day"
}
```

## GET /od/now
```json
{
    "now": 1797931214642,
    "total": 2,
    "shows": [
        {
            "show": "After Dark",
            "type": "other",
            "adult": 1,
            "screens": 1,
            "episodes": [
                {
                    "title": "After Dark",
                    "season": 0,
                    "episode": 0,
                    "type": "other",
                    "screens": 1
                }
            ]
        },
        {
            "show": "Euphoria",
            "type": "episode",
            "adult": 0,
            "screens": 1,
            "episodes": [
                {
                    "title": "Pilot",
                    "season": 1,
                    "episode": 1,
                    "type": "episode",
                    "screens": 1
                }
            ]
        }
    ]
}
```

## GET /od/daily?day=2026-12-22
```json
{
    "day": "2026-12-22",
    "minutes_in_day": 1440,
    "total": {
        "minutes": 2.3,
        "ama": 0.002,
        "plays": 3,
        "reach": 2,
        "peak": 1,
        "peak_at": 1797930060000,
        "peak_at_et": "4:01 AM ET",
        "avg_min_per_viewer": 1.1,
        "shows_watched": 2
    },
    "shows": [
        {
            "show": "Euphoria",
            "type": "episode",
            "adult": 0,
            "min": 2.3,
            "plays": 2,
            "peak": 1,
            "peak_at": 1797930060000,
            "reach": 1,
            "ama": 0.002,
            "avg_min_per_viewer": 2.3,
            "peak_at_et": "4:01 AM ET",
            "episodes": [
                {
                    "title": "Pilot",
                    "season": 1,
                    "episode": 1,
                    "type": "episode",
                    "min": 2.3,
                    "plays": 2,
                    "peak": 1,
                    "peak_at": 1797930060000,
                    "reach": 1,
                    "ama": 0.002,
                    "avg_min_per_viewer": 2.3,
                    "peak_at_et": "4:01 AM ET",
                    "rank": 1
                }
            ],
            "rank": 1
        },
        {
            "show": "After Dark",
            "type": "other",
            "adult": 1,
            "min": 0,
            "plays": 1,
            "peak": 0,
            "peak_at": 0,
            "reach": 1,
            "ama": 0,
            "avg_min_per_viewer": 0,
            "peak_at_et": "",
            "episodes": [
                {
                    "title": "After Dark",
                    "season": 0,
                    "episode": 0,
                    "type": "other",
                    "min": 0,
                    "plays": 1,
                    "peak": 0,
                    "peak_at": 0,
                    "reach": 1,
                    "ama": 0,
```

## GET /od/range?from=2026-12-21&to=2026-12-22
```json
{
    "from": "2026-12-21",
    "to": "2026-12-22",
    "days": 2,
    "daily_totals": [
        {
            "day": "2026-12-21",
            "minutes": 0,
            "plays": 0,
            "reach": 0,
            "peak": 0,
            "ama": 0
        },
        {
            "day": "2026-12-22",
            "minutes": 2.3,
            "plays": 3,
            "reach": 2,
            "peak": 1,
            "ama": 0.002
        }
    ],
    "shows": [
        {
            "show": "Euphoria",
            "type": "episode",
            "adult": 0,
            "min": 2.3,
            "ama": 0.001,
            "plays": 2,
            "peak": 1,
            "viewer_days": 1,
            "days_watched": 1,
            "avg_min_per_viewer_day": 2.3,
            "series": [
                {
                    "day": "2026-12-21",
                    "min": 0,
                    "plays": 0,
                    "reach": 0,
                    "peak": 0
                },
                {
                    "day": "2026-12-22",
                    "min": 2.3,
                    "plays": 2,
                    "reach": 1,
                    "peak": 1
                }
            ],
            "rank": 1
        },
        {
            "show": "After Dark",
            "type": "other",
            "adult": 1,
            "min": 0,
            "ama": 0,
            "plays": 1,
            "peak": 0,
            "viewer_days": 1,
            "days_watched": 1,
            "avg_min_per_viewer_day": 0,
            "series": [
                {
                    "day": "2026-12-21",
                    "min": 0,
                    "plays": 0,
                    "reach": 0,
                    "peak": 0
```

