import io
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from scripts import update_rankings as u


class UpdateGuardTests(unittest.TestCase):
    def setUp(self):
        self.config = {"seed_repositories": ["example/seed"], "search_queries": ["paper"]}
        self.repo = {"nameWithOwner": "example/paper-skill", "stargazerCount": 200,
                     "description": "Academic paper writing skill"}
        self.enterContext(patch("sys.stdout", new_callable=io.StringIO))
        self.enterContext(patch("sys.argv", ["update_rankings.py"]))
        self.enterContext(patch.object(u, "load_config", return_value=self.config))
        self.enterContext(patch.object(u, "load_history_snapshots", return_value={}))
        self.enterContext(patch.object(u, "load_previous_snapshot", return_value={"a": {}, "b": {}, "c": {}}))
        self.enterContext(patch.object(u, "enrich_skill_counts"))
        self.enterContext(patch.object(u.time, "sleep"))
        self.stderr = self.enterContext(patch("sys.stderr", new_callable=io.StringIO))
        self.save = self.enterContext(patch.object(u, "save_history_snapshot"))
        self.write = self.enterContext(patch.object(u, "write_outputs"))

    def test_all_requests_failed(self):
        def unavailable(*args, **kwargs):
            raise HTTPError("mock", 503, "Unavailable", {}, io.BytesIO(b"unavailable"))

        with patch.object(u, "github_request", side_effect=unavailable):
            with self.assertRaisesRegex(RuntimeError, "empty ranking"):
                u.main()
        self.save.assert_not_called()
        self.write.assert_not_called()

    def test_no_eligible_repos(self):
        with patch.object(u, "collect_repositories", return_value=[dict(self.repo, isFork=True)]):
            with self.assertRaisesRegex(RuntimeError, "empty ranking"):
                u.main()
        self.save.assert_not_called()
        self.write.assert_not_called()

    def test_large_drop_warns_but_keeps_valid_results(self):
        with patch.object(u, "collect_repositories", return_value=[self.repo]):
            self.assertEqual(u.main(), 0)
        self.assertIn("3 to 1", self.stderr.getvalue())
        self.save.assert_called_once()
        self.write.assert_called_once()

    def test_empty_offline_fixture_still_allowed(self):
        with patch("sys.argv", ["update_rankings.py", "--offline-fixture", "empty.json"]), \
             patch.object(u, "load_json", return_value=[]):
            self.assertEqual(u.main(), 0)
        self.write.assert_called_once()
