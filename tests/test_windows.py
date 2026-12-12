import csv
import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts import update_rankings as u


class ObservedWindowTests(unittest.TestCase):
    def test_export_tracks_the_baseline_used_by_each_repo(self):
        now = datetime(2026, 12, 9, tzinfo=timezone.utc)
        names = ["example/academic-paper-skills-" + x for x in "abc"]
        repos = [dict(nameWithOwner=n, description="Claude Code skill for literature review",
                      stargazerCount=200) for n in names]
        with TemporaryDirectory() as tmp, patch.object(u, "HISTORY_DIR", Path(tmp)), \
                patch.object(u, "CSV_PATH", Path(tmp) / "out.csv"):
            for day, counts in [("2026-11-09", [100]), ("2026-12-01", [150]),
                                ("2026-12-08", [190, 200])]:
                items = [dict(repo=n, stars=s) for n, s in zip(names, counts)]
                (Path(tmp) / (day + ".json")).write_text(json.dumps({"items": items}))
            data, window = u.build_dataset({}, repos, enrich_skills=False, now=now)
            rows = {i["repo"]: i for i in data["items"]}
            a, b, c = [rows[n] for n in names]
            self.assertEqual(a["star_delta_7d_days"], 8)
            self.assertEqual(a["star_delta_30d_days"], 30)
            self.assertEqual(b["star_delta_30d_days"], 1)
            self.assertIsNone(c["star_delta_7d_days"])
            readme = u.render_readme(data, window)
            self.assertIn("+50/8d", readme)
            self.assertIn("+0/1d", readme)
            self.assertIn("历史不足", readme)
            self.assertIn("+50/8d", u.render_feed(data, window))
            u.render_csv(data["items"])
            with u.CSV_PATH.open(encoding="utf-8") as f:
                exported = {i["repo"]: i for i in csv.DictReader(f)}
            self.assertEqual(exported[names[0]]["star_delta_7d_days"], "8")
            self.assertEqual(exported[names[2]]["star_delta_7d_days"], "")
