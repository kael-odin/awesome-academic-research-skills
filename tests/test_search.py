from io import BytesIO
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from scripts import update_rankings as rankings


class SearchPaginationTests(unittest.TestCase):
    def test_failed_page_preserves_normalized_results_and_continues(self):
        page = {"total_count": 101, "items": [{"full_name": f"org/r{i}"} for i in range(100)]}
        other = {"items": [{"full_name": "org/other"}]}
        for pages, expected in [([], 1), ([page], 101)]:
            with self.subTest(successful_pages=len(pages)):
                error = HTTPError("mock", 503, "Unavailable", {}, BytesIO(b"mock"))
                with patch.object(rankings, "github_request", side_effect=[*pages, error, other]), \
                     patch.object(rankings.time, "sleep"), patch("sys.stderr"):
                    repos = rankings.collect_repositories({"search_queries": ["first", "second"]}, None)
                self.assertEqual(len(repos), expected)
                self.assertEqual(repos[-1]["nameWithOwner"], "org/other")
                if pages:
                    self.assertEqual(repos[0]["nameWithOwner"], "org/r0")
