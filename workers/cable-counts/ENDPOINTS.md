# cable-counts endpoints

Base https://cable-counts.cable-tv.workers.dev — all GET, CORS *. Add &test=1 to see only synthetic test- devices.

## Auth (2026-12-23, version be5e02cc-1133-48e1-b5bb-e9f1902e7b12)
Every endpoint below takes either:
- `?k=<RKEY>` — Worker secret RKEY (copy at /workspace/work/cfcount/.rkey). Used by the old Hark Pages and by Hark's nightly ledger.
- `Authorization: Bearer <Cable account session>` (`cas_...` from cable-accounts /login) for an owner account
  (chasebdillard@icloud.com, officialcable@protonmail.com; list lives in workers/cable-accounts OWNERS). cable-counts asks
  cable-accounts `/owner/me` over the service binding ACCOUNTS and caches the answer 5 min. Used by the Studio apps.
Replies: 401 `{error:"unauthorized"}` (no/bad key or session), 403 `{error:"private"}` (signed in, not an owner),
503 if the sign-in check is unreachable. `/admin/*` takes the key only.
With an owner session, `/od/viewers` and `/od/show` rows also get `name` and `email` for signed-in viewers (never with the key).

## Owner ledger: GET /ledger?from=YYYY-MM-DD&to=YYYY-MM-DD[&min=10]
Default from = to = yesterday (ET); at most 31 days. For a nightly ledger, read yesterday after midnight ET.
- `days[]`: per ET day `{v, day, minutes_logged, total:{ama, peak, peak_at, peak_at_et, reach, minutes}, number_one, programs_rated, networks[], airings[]}`.
  `airings[]` = per-program finals (only airings that have ended, `final:true`, with at least `min` screen-minutes; `&min=0` for all):
  `{rank, ch, num, network, program, show, air_start, air_start_et, end, end_et, aired_min, measured_min, ama, peak, peak_at, peak_at_et, reach, reach_kind, minutes, share, final}`.
  ama = screen-minutes / measured minutes; minutes = screen-minutes; reach_kind "airing" = unique devices of that airing (from 2026-12-23 22:08 ET),
  "day" = unique screens of that channel+title that day (older days, title aired once), "peak" = lower bound.
- `od_days[]` On Demand day totals, `od_top_shows[]` top 50 titles of the range.
- `records` = all-time records folded through yesterday (stable; good for a ledger); `records_including_today` adds today so far.
  Records: `peak_total, peak_channel, reach_day, ama_day, minutes_day, reach_program, peak_program, ama_program (15+ min), top_reach[25], top_avg[25],
  milestones[] (newest first: concurrent / channel / day_reach / program_reach thresholds, each with value, at/at_et or day), overloads[] (newest first),
  first_day, through, days`.
  Overload = one channel at >= 3x its normal level (exponential 6-hour average of its screens, needs 4 h of history) and >= 15 screens and >= normal + 10; 3 h cooldown per channel.
  Stored in the Durable Object key `rec` (kept forever); finished days are folded in once, at the first read after midnight ET or by the alarm.

## New in 2026-12-23
- `/live/onair` running audience of every program on air now (screens now, running_avg, peak so far, reach so far, screen-minutes so far).
- `/live/daily` v3 adds `airings[]` (every airing of each day, with `final`) and `total.minutes`; `programs` (top 10) unchanged.
- `/live/top?from&to` best-drawing shows, airings grouped by show name (episode text stripped).
- `/live/records` the records object (today included live).
- `/od/viewers?from&to[&show=][&limit=500]` per viewer: `{key, account_id|null, signed_in, label (anonymous "Device XXXXX"), min, plays, first/last(_et), titles, shows:[{show, min, episodes:[{title, season, episode, min, plays, first/last, completion, duration_min}]}]}`.
- `/od/show?show=<title>&from&to` one title: totals, daily `trend`, `episodes` (min, plays, viewer_days, peak, avg_completion, completed >= 90%), `viewers` (as above).
- On Demand heartbeats may carry `u` (Cable account id, signed-in viewers only, never for After Dark) and `ps`/`du` (position / length, seconds).
  Per-viewer history (`odv:<day>:<viewer>`) exists only from 2026-12-23 ~22:10 ET; title totals from 2026-12-22.

Samples (production, 2026-12-23 ~10:25 PM ET, trimmed to 2 items per list):

## GET /live/onair
```json
{
 "now": 1798082541841,
 "updated": 1798082541592,
 "total": 504,
 "on_demand_screens": 33,
 "programs": [
  {
   "ch": "bet",
   "num": "14",
   "network": "BET",
   "program": "Tyler Perry's Madea Goes to Jail (2009)",
   "show": "Tyler Perry's Madea Goes to Jail (2009)",
   "screens": 20,
   "started": 1798081260000,
   "started_et": "10:01 PM ET",
   "on_air_min": 22,
   "measured_min": 22,
   "running_avg": 17.68,
   "peak": 21,
   "peak_at": 1798081260000,
   "peak_at_et": "10:01 PM ET",
   "reach": 21,
   "minutes": 389
  },
  {
   "ch": "friends",
   "num": "12",
   "network": "Friends",
   "program": "Friends - The One With the Invitation - S4 21",
   "show": "Friends",
   "screens": 18,
   "started": 1798081740000,
   "started_et": "10:09 PM ET",
   "on_air_min": 14,
   "measured_min": 14,
   "running_avg": 17.71,
   "peak": 19,
   "peak_at": 1798081980000,
   "peak_at_et": "10:13 PM ET",
   "reach": 19,
   "minutes": 248
  }
 ],
 "note": "running_avg = screen-minutes / minutes on air so far; reach = unique devices so far this airing"
}
```

## GET /live/daily?from=2026-12-23
```json
{
 "from": "2026-12-23",
 "to": "2026-12-23",
 "days": [
  {
   "v": 3,
   "day": "2026-12-23",
   "minutes_logged": 173,
   "total": {
    "ama": 487.2,
    "peak": 550,
    "peak_at": 1798072560000,
    "peak_at_et": "7:36 PM ET",
    "reach": 3225,
    "minutes": 84294
   },
   "programs": "(top 10, as before)",
   "networks": [
    {
     "rank": 1,
     "ch": "friends",
     "num": "12",
     "network": "Friends",
     "ama": 18.95,
     "peak": 24,
     "reach": 170,
     "minutes": 3279,
     "share": 3.9,
     "airings": 32
    }
   ],
   "airings": [
    {
     "rank": 1,
     "ch": "bet",
     "num": "14",
     "network": "BET",
     "program": "The Wayans Bros.",
     "show": "The Wayans Bros.",
     "air_start": 1798081200000,
     "air_start_et": "10:00 PM ET",
     "end": 1798081260000,
     "end_et": "10:01 PM ET",
     "aired_min": 1,
     "measured_min": 1,
     "ama": 23,
     "peak": 23,
     "peak_at": 1798081200000,
     "peak_at_et": "10:00 PM ET",
     "reach": 23,
     "reach_kind": "peak",
     "minutes": 23,
     "share": 4.7,
     "final": true
    }
   ]
  }
 ],
 "note": "AMA = average screens per minute over the airing (first to last minute seen with viewers); reach = unique screens for channel+title that ET day"
}
```

## GET /live/top?from=2026-12-17&to=2026-12-23
```json
{
 "from": "2026-12-17",
 "to": "2026-12-23",
 "shows": [
  {
   "show": "Friends",
   "networks": [
    "Friends",
    "Cable Sitcoms"
   ],
   "airings": 163,
   "aired_min": 1045,
   "minutes": 11989,
   "avg": 11.47,
   "peak": 24,
   "peak_at_et": "Dec 23, 9:26 PM ET",
   "peak_network": "Friends",
   "reach": 2302,
   "best_airing_reach": 53,
   "days": 4
  },
  {
   "show": "WWE Monday Night RAW",
   "networks": [
    "WWE TV",
    "WWF Attitude Era Network"
   ],
   "airings": 128,
   "aired_min": 693,
   "minutes": 5521,
   "avg": 7.97,
   "peak": 19,
   "peak_at_et": "Dec 22, 10:14 PM ET",
   "peak_network": "WWE TV",
   "reach": 1094,
   "best_airing_reach": 25,
   "days": 4
  }
 ],
 "note": "Airings grouped by show name. avg = screen-minutes / minutes on air; reach = unique devices summed over airings (one device on two airings counts twice)."
}
```

## GET /live/records
```json
{
 "v": 1,
 "through": "2026-12-22",
 "first_day": "2026-12-20",
 "days": 4,
 "peak_total": {
  "v": 563,
  "at": 1797986640000,
  "at_et": "Dec 22, 7:44 PM ET",
  "day": "2026-12-22"
 },
 "peak_channel": {
  "v": 30,
  "at": 1798074060000,
  "at_et": "Dec 23, 8:01 PM ET",
  "day": "2026-12-23",
  "ch": "nbc",
  "num": "1",
  "network": "NBC",
  "program": "Emergency!"
 },
 "reach_day": {
  "v": 4112,
  "day": "2026-12-21"
 },
 "ama_day": {
  "v": 501.3,
  "day": "2026-12-22"
 },
 "minutes_day": {
  "v": 186266,
  "day": "2026-12-21"
 },
 "reach_program": {
  "id": "2026-12-21|nbc|1797902640000",
  "day": "2026-12-21",
  "ch": "nbc",
  "num": "1",
  "network": "NBC",
  "program": "Night Court",
  "show": "Night Court",
  "air_start": 1797902640000,
  "air_start_et": "8:24 PM ET",
  "aired_min": 72,
  "ama": 11.99,
  "peak": 20,
  "peak_at_et": "9:33 PM ET",
  "reach": 701,
  "minutes": 863,
  "final": true
 },
 "peak_program": {
  "id": "2026-12-23|nbc|1798074000000",
  "day": "2026-12-23",
  "ch": "nbc",
  "num": "1",
  "network": "NBC",
  "program": "Emergency!",
  "show": "Emergency!",
  "air_start": 1798074000000,
  "air_start_et": "8:00 PM ET",
  "aired_min": 30,
  "ama": 19.17,
  "peak": 30,
  "peak_at_et": "8:01 PM ET",
  "reach": 30,
  "minutes": 575,
  "final": true
 },
 "ama_program": {
  "id": "2026-12-23|friends|1798077720000",
  "day": "2026-12-23",
  "ch": "friends",
  "num": "12",
  "network": "Friends",
  "program": "Friends - The One With Rachel's New Dress - S4 18",
  "show": "Friends",
  "air_start": 1798077720000,
  "air_start_et": "9:02 PM ET",
  "aired_min": 22,
  "ama": 21.91,
  "peak": 24,
  "peak_at_et": "9:15 PM ET",
  "reach": 42,
  "minutes": 482,
  "final": true
 },
 "top_reach": [
  {
   "id": "2026-12-21|nbc|1797902640000",
   "day": "2026-12-21",
   "ch": "nbc",
   "num": "1",
   "network": "NBC",
   "program": "Night Court",
   "show": "Night Court",
   "air_start": 1797902640000,
   "air_start_et": "8:24 PM ET",
   "aired_min": 72,
   "ama": 11.99,
   "peak": 20,
   "peak_at_et": "9:33 PM ET",
   "reach": 701,
   "minutes": 863,
   "final": true
  },
  {
   "id": "2026-12-21|nbc|1797909540000",
   "day": "2026-12-21",
   "ch": "nbc",
   "num": "1",
   "network": "NBC",
   "program": "Grimm S1 E4",
   "show": "Grimm",
   "air_start": 1797909540000,
   "air_start_et": "10:19 PM ET",
   "aired_min": 42,
   "ama": 11.31,
   "peak": 17,
   "peak_at_et": "10:56 PM ET",
   "reach": 277,
   "minutes": 475,
   "final": true
  }
 ],
 "top_avg": [
  {
   "id": "2026-12-23|friends|1798077720000",
   "day": "2026-12-23",
   "ch": "friends",
   "num": "12",
   "network": "Friends",
   "program": "Friends - The One With Rachel's New Dress - S4 18",
   "show": "Friends",
   "air_start": 1798077720000,
   "air_start_et": "9:02 PM ET",
   "aired_min": 22,
   "ama": 21.91,
   "peak": 24,
   "peak_at_et": "9:15 PM ET",
   "reach": 42,
   "minutes": 482,
   "final": true
  },
  {
   "id": "2026-12-23|friends|1798076400000",
   "day": "2026-12-23",
   "ch": "friends",
   "num": "12",
   "network": "Friends",
   "program": "Friends - The One With the Free Porn - S4 17",
   "show": "Friends",
   "air_start": 1798076400000,
   "air_start_et": "8:40 PM ET",
   "aired_min": 22,
   "ama": 21.32,
   "peak": 23,
   "peak_at_et": "9:00 PM ET",
   "reach": 53,
   "minutes": 469,
   "final": true
  }
 ],
 "milestones": [
  {
   "id": "preach:500",
   "day": "2026-12-21",
   "kind": "program_reach",
   "threshold": 500,
   "value": 701,
```

## GET /ledger?from=2026-12-22&to=2026-12-22
```json
{
 "generated_at": 1798082542717,
 "from": "2026-12-22",
 "to": "2026-12-22",
 "days": [
  {
   "v": 3,
   "day": "2026-12-22",
   "minutes_logged": 197,
   "total": {
    "ama": 501.3,
    "peak": 563,
    "peak_at": 1797986640000,
    "peak_at_et": "7:44 PM ET",
    "reach": 2965,
    "minutes": 98763
   },
   "programs_rated": 2323,
   "networks": [
    {
     "rank": 1,
     "ch": "nbc",
     "num": "1",
     "network": "NBC",
     "ama": 14.16,
     "peak": 25,
     "reach": 1089,
     "minutes": 2790,
     "share": 2.8,
     "airings": 19
    },
    {
     "rank": 2,
     "ch": "wwf",
     "num": "63",
     "network": "WWE TV",
     "ama": 12.38,
     "peak": 19,
     "reach": 135,
     "minutes": 2438,
     "share": 2.5,
     "airings": 44
    }
   ],
   "number_one": {
    "rank": 1,
    "ch": "nbc",
    "num": "1",
    "network": "NBC",
    "program": "Grimm S1 E20",
    "show": "Grimm",
    "air_start": 1797986460000,
    "air_start_et": "7:41 PM ET",
    "end": 1797986520000,
    "end_et": "7:42 PM ET",
    "aired_min": 1,
    "measured_min": 1,
    "ama": 21,
    "peak": 21,
    "peak_at": 1797986460000,
    "peak_at_et": "7:41 PM ET",
    "reach": 21,
    "reach_kind": "peak",
    "minutes": 21,
    "share": 3.9,
    "final": true
   },
   "airings": [
    {
     "rank": 1,
     "ch": "nbc",
     "num": "1",
     "network": "NBC",
     "program": "Grimm S1 E20",
     "show": "Grimm",
     "air_start": 1797986460000,
     "air_start_et": "7:41 PM ET",
     "end": 1797986520000,
     "end_et": "7:42 PM ET",
     "aired_min": 1,
     "measured_min": 1,
     "ama": 21,
     "peak": 21,
     "peak_at": 1797986460000,
     "peak_at_et": "7:41 PM ET",
     "reach": 21,
     "reach_kind": "peak",
     "minutes": 21,
     "share": 3.9,
     "final": true
    },
    {
     "rank": 2,
     "ch": "nbc",
     "num": "1",
     "network": "NBC",
     "program": "That '70s Show: Sunday, Bloody Sunday",
     "show": "That '70s Show: Sunday, Bloody Sunday",
     "air_start": 1797985320000,
     "air_start_et": "7:22 PM ET",
     "end": 1797986460000,
     "end_et": "7:41 PM ET",
     "aired_min": 19,
     "measured_min": 19,
     "ama": 18.21,
     "peak": 25,
     "peak_at": 1797986160000,
     "peak_at_et": "7:36 PM ET",
     "reach": 25,
     "reach_kind": "peak",
     "minutes": 346,
     "share": 3.4,
     "final": true
    }
   ]
  }
 ],
 "od_days": [
  {
   "day": "2026-12-22",
   "minutes": 5113.9,
   "plays": 529,
   "reach": 210,
   "peak": 36,
   "ama": 3.551
  }
 ],
 "od_top_shows": [
  {
   "show": "In Living Color S1 E1",
   "type": "other",
   "adult": 0,
   "min": 205.2,
   "ama": 0.142,
   "plays": 15,
   "peak": 4,
   "viewer_days": 15,
   "days_watched": 1,
   "avg_min_per_viewer_day": 13.7,
   "rank": 1
  },
  {
   "show": "The King of Queens S1 E1: Pilot",
   "type": "other",
   "adult": 0,
   "min": 203.4,
   "ama": 0.141,
   "plays": 9,
   "peak": 3,
   "viewer_days": 6,
   "days_watched": 1,
   "avg_min_per_viewer_day": 33.9,
   "rank": 2
  }
 ],
 "records": {
  "v": 1,
  "through": "2026-12-22",
  "first_day": "2026-12-20",
  "days": 3,
  "peak_total": {
   "v": 563,
   "at": 1797986640000,
   "at_et": "Dec 22, 7:44 PM ET",
   "day": "2026-12-22"
  },
  "peak_channel": {
   "v": 28,
   "at": 1797900120000,
   "at_et": "Dec 21, 7:42 PM ET",
   "day": "2026-12-21",
   "ch": "nbc",
   "num": "1",
   "network": "NBC",
   "program": "Three's Company S1 E3: Roper's Niece"
  },
  "reach_day": {
   "v": 4112,
   "day": "2026
```

## GET /od/viewers?from=2026-12-23
```json
{
 "from": "2026-12-23",
 "to": "2026-12-23",
 "show": null,
 "viewers_total": 46,
 "signed_in": 0,
 "viewers": [
  {
   "key": "d:<device>",
   "account_id": null,
   "signed_in": false,
   "label": "Device GK64A",
   "min": 13.8,
   "plays": 1,
   "first": 1798081696769,
   "first_et": "Dec 23, 10:08 PM ET",
   "last": 1798082522720,
   "last_et": "Dec 23, 10:22 PM ET",
   "titles": 1,
   "shows": [
    {
     "show": "The Wayans Bros.",
     "min": 13.8,
     "plays": 1,
     "first": 1798081696769,
     "last": 1798082522720,
     "episodes": [
      {
       "title": "The Wayans Bros.",
       "season": 0,
       "episode": 0,
       "type": "other",
       "min": 13.8,
       "plays": 1,
       "first": 1798081696769,
       "first_et": "Dec 23, 10:08 PM ET",
       "last": 1798082522720,
       "last_et": "Dec 23, 10:22 PM ET",
       "completion": null,
       "duration_min": null
      }
     ],
     "first_et": "Dec 23, 10:08 PM ET",
     "last_et": "Dec 23, 10:22 PM ET"
    }
   ]
  },
  {
   "key": "d:<device>",
   "account_id": null,
   "signed_in": false,
   "label": "Device FAGWG",
   "min": 13.7,
   "plays": 1,
   "first": 1798081707035,
   "first_et": "Dec 23, 10:08 PM ET",
   "last": 1798082526064,
   "last_et": "Dec 23, 10:22 PM ET",
   "titles": 1,
   "shows": [
    {
     "show": "The Wayans Bros.",
     "min": 13.7,
     "plays": 1,
     "first": 1798081707035,
     "last": 1798082526064,
     "episodes": [
      {
       "title": "The Wayans Bros.",
       "season": 0,
       "episode": 0,
       "type": "other",
       "min": 13.7,
       "plays": 1,
       "first": 1798081707035,
       "first_et": "Dec 23, 10:08 PM ET",
       "last": 1798082526064,
       "last_et": "Dec 23, 10:22 PM ET",
       "completion": null,
       "duration_min": null
      }
     ],
     "first_et": "Dec 23, 10:08 PM ET",
     "last_et": "Dec 23, 10:22 PM ET"
    }
   ]
  }
 ],
 "note": "Per-viewer On Demand history starts 2026-12-23 (earlier days have totals only). Signed-in viewers are listed by Cable account; others by an anonymous device label. completion = furthest point reached / length, when the player reported it."
}
```

## GET /od/show?show=WWE%20Monday%20Night%20RAW&from=2026-12-23
```json
{
 "show": "WWE Monday Night RAW",
 "from": "2026-12-23",
 "to": "2026-12-23",
 "total": {
  "min": 699.2,
  "plays": 283,
  "viewer_days": 116,
  "peak": 10,
  "type": "episode",
  "adult": 0,
  "unique_viewers_tracked": 7,
  "signed_in_viewers": 0
 },
 "trend": [
  {
   "day": "2026-12-23",
   "min": 699.2,
   "plays": 283,
   "reach": 116,
   "peak": 10
  }
 ],
 "episodes": [
  {
   "title": "January 11, 1993 — WWF Monday Night RAW (Series Premiere)",
   "season": 1993,
   "episode": 1,
   "type": "episode",
   "min": 26.2,
   "plays": 37,
   "viewer_days": 31,
   "peak": 2,
   "avg_completion": null,
   "completed": 0,
   "completion_samples": 0,
   "series": [
    {
     "day": "2026-12-23",
     "min": 26.2
    }
   ]
  },
  {
   "title": "January 18, 1993 — WWF Monday Night RAW",
   "season": 1993,
   "episode": 2,
   "type": "episode",
   "min": 0.6,
   "plays": 2,
   "viewer_days": 2,
   "peak": 0,
   "avg_completion": null,
   "completed": 0,
   "completion_samples": 0,
   "series": [
    {
     "day": "2026-12-23",
     "min": 0.6
    }
   ]
  }
 ],
 "viewers": [
  {
   "key": "d:drrzzuynj",
   "account_id": null,
   "signed_in": false,
   "label": "Device 1ADFK",
   "min": 12.5,
   "plays": 1,
   "first": 1798081780345,
   "first_et": "Dec 23, 10:09 PM ET",
   "last": 1798082530212,
   "last_et": "Dec 23, 10:22 PM ET",
   "titles": 1,
   "shows": [
    {
     "show": "WWE Monday Night RAW",
     "min": 12.5,
     "plays": 1,
     "first": 1798081780345,
     "last": 1798082530212,
     "episodes": [
      {
       "title": "December 27, 1993 — WWF Monday Night RAW",
       "season": 1993,
       "episode": 45,
       "type": "episode",
       "min": 12.5,
       "plays": 1,
       "first": 1798081780345,
       "first_et": "Dec 23, 10:09 PM ET",
       "last": 1798082530212,
       "last_et": "Dec 23, 10:22 PM ET",
       "completion": null,
       "duration_min": null
      }
     ],
     "first_et": "Dec 23, 10:09 PM ET",
     "last_et": "Dec 23, 10:22 PM ET"
    }
   ]
  },
  {
   "key": "d:dp4reycjt",
   "account_id": null,
   "signed_in": false,
   "label": "Device 1P3WX",
   "min": 9.7,
   "plays": 6,
   "first": 1798081727744,
   "first_et": "Dec 23, 10:08 PM ET",
   "last": 1798082489983,
   "last_et": "Dec 23, 10:21 PM ET",
   "titles": 1,
   "shows": [
    {
     "show": "WWE Monday Night RAW",
     "min": 9.7,
     "plays": 6,
     "first": 1798081727744,
     "last": 1798082489983,
     "episodes": [
      {
       "title": "February 1, 1993 — WWF Monday Night RAW",
       "season": 1993,
       "episode": 4,
       "type": "episode",
       "min": 9.7,
       "plays": 6,
       "first": 1798081727744,
       "first_et": "Dec 23, 10:08 PM ET",
       "last": 1798082489983,
       "last_et": "Dec 23, 10:21 PM ET",
       "completion": null,
       "duration_min": null
      }
     ],
     "first_et": "Dec 23, 10:08 PM ET",
     "last_et": "Dec 23, 10:21 PM ET"
    }
   ]
  }
 ],
 "note": "Per-viewer On Demand history starts 2026-12-23 (earlier days have totals only). Signed-in viewers are listed by Cable account; others by an anonymous device label. completion = furthest point reached / length, when the player reported it."
}
```


---

# Earlier endpoints (deployed 2026-12-22, version 4d1a1614-febd-44df-9554-82f7fd05b7c2)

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
            "show": "Six Feet Under",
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
            "show": "Six Feet Under",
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
            "show": "Six Feet Under",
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

