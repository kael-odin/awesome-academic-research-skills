import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from scripts import update_rankings as u


class TrendReplayTests(unittest.TestCase):
    now = datetime(2026, 12, 11, 18, 15, 36, tzinfo=timezone.utc)
    name = "example/paper-skill"
    repo = {"nameWithOwner": name, "description": "Academic paper writing skill",
            "stargazerCount": 100, "createdAt": "2026-11-15T22:35:00Z",
            "pushedAt": "2026-12-10T19:45:00Z"}

    def test_zero_window_is_not_missing(self):
        flat = u.compute_trend_score(self.repo, {"stars": 100}, self.now, 0)
        rebound = u.compute_trend_score(self.repo, {"stars": 80}, self.now, 0)
        missing = u.compute_trend_score(self.repo, {"stars": 80}, self.now)
        self.assertEqual(flat, rebound)
        self.assertAlmostEqual(missing - flat, 24)

    def test_round_trip_preserves_scores_and_null_push_times(self):
        for pushed in (self.repo["pushedAt"], None):
            with self.subTest(pushed=pushed):
                repo = dict(self.repo, pushedAt=pushed, updatedAt="2026-12-10T09:15:00Z")
                original = u.rank_repositories([repo], now=self.now)[0]
                restored = u.item_to_repo_input(original)
                self.assertEqual(restored["pushedAt"], pushed)
                self.assertEqual(restored["createdAt"], repo["createdAt"])
                replay = u.rank_repositories([restored], now=self.now)[0]
                self.assertEqual(replay["trend_score"], original["trend_score"])
                self.assertEqual(replay["last_push_date"], original["last_push_date"])

    def test_legacy_recompute_only_reuses_score_for_same_growth(self):
        item = u.rank_repositories([self.repo], now=self.now)[0]
        for key in ("created_at", "pushed_at"):
            item.pop(key, None)
        data = {"metadata": {"generated_at": self.now.isoformat()}, "items": [item]}
        history = {"2026-12-04": {self.name: {"stars": 100}}}
        with patch.object(u, "load_history_snapshots", return_value=history), \
             patch.object(u, "load_config", return_value={}), \
             patch.object(u, "load_json", return_value=data), \
             patch.object(u, "save_history_snapshot"), patch.object(u, "write_outputs") as write, \
             patch("sys.argv", ["update_rankings.py", "--recompute"]), patch("builtins.print"):
            u.main()
            first = write.call_args.args[0]
            self.assertEqual(first["items"][0]["trend_score"], item["trend_score"])
            # A legacy zero-week/positive-day score must not be reused.
            item["star_delta_1d"] = 20
            item["trend_score"] += 24
            u.main()
            self.assertLess(write.call_args.args[0]["items"][0]["trend_score"], item["trend_score"] - 23)
            item["star_delta_1d"] = 0
            item["trend_score"] -= 24
            history["2026-12-04"][self.name]["stars"] = 80
            u.main()
            changed = write.call_args.args[0]["items"][0]
            self.assertEqual(changed["star_delta_7d"], 20)
            self.assertGreater(changed["trend_score"], item["trend_score"])
