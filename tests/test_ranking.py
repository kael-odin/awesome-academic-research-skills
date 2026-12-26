import unittest
import re
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from unittest.mock import patch

from scripts import update_rankings as updater
from scripts.update_rankings import (
    classify_repo,
    compute_trend_score,
    count_skill_files_in_tree,
    detect_agents,
    agents_to_label,
    find_window_snapshot,
    is_academic_skill_repo,
    is_stale,
    item_to_repo_input,
    rank_repositories,
    render_data_js,
    render_feed,
    render_history_series,
    render_month_report,
    render_readme,
    render_sitemap,
    verifies_citations,
)


class RankingRulesTest(unittest.TestCase):
    def test_watchers_use_subscribers_and_preserve_missing_counts(self):
        raw = {"full_name": "example/paper-skill", "description": "Academic writing skill",
               "stargazers_count": 200, "watchers_count": 200}
        for count in (None, 0, 12):
            with self.subTest(subscribers=count):
                data = raw if count is None else dict(raw, subscribers_count=count)
                repo = updater.rest_to_repo(data)
                item = rank_repositories([repo])[0]
                self.assertEqual(item["stars"], 200)
                self.assertEqual(item["watchers"], count)
                self.assertEqual(item_to_repo_input(item)["watchersCount"], count)

    def test_search_does_not_erase_seed_subscribers(self):
        raw = {"full_name": "example/paper-skill", "watchers_count": 200}
        config = {"seed_repositories": [raw["full_name"]], "search_queries": ["writing"]}
        responses = [dict(raw, subscribers_count=12), {"items": [raw]}]
        with patch.object(updater, "github_request", side_effect=responses), patch.object(updater.time, "sleep"):
            repos = updater.collect_repositories(config, None)
        self.assertEqual(len(repos), 1)
        self.assertEqual(repos[0]["watchersCount"], 12)

    def test_recompute_drops_legacy_star_alias_only(self):
        item = {"repo": "example/paper-skill", "stars": 200, "watchers": 200,
                "description": "Academic writing skill"}
        with patch.object(updater, "load_config", return_value={}), \
             patch.object(updater, "load_history_snapshots", return_value={}), \
             patch.object(updater, "load_previous_snapshot", return_value={}), \
             patch.object(updater, "save_history_snapshot"), patch.object(updater, "write_outputs") as write, \
             patch("sys.argv", ["update_rankings.py", "--recompute"]), patch("builtins.print"):
            for metadata, expected in [({}, None), ({"watchers_source": "subscribers_count"}, 200)]:
                with patch.object(updater, "load_json", return_value={"items": [item], "metadata": metadata}):
                    updater.main()
                output = write.call_args.args[0]
                self.assertEqual(output["items"][0]["watchers"], expected)
                self.assertEqual(output["metadata"]["watchers_source"], "subscribers_count")

    def test_accepts_academic_skill_repository(self):
        repo = {
            "nameWithOwner": "example/academic-paper-skills",
            "description": "Claude Code skill for literature review, paper writing, and peer review",
            "repositoryTopics": {
                "nodes": [
                    {"topic": {"name": "academic-writing"}},
                    {"topic": {"name": "paper-review"}},
                ]
            },
            "stargazerCount": 240,
        }

        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)

        self.assertTrue(accepted)
        self.assertIn("skill", reasons)
        self.assertIn("paper", reasons)

    def test_rejects_low_star_and_non_academic_repository(self):
        repo = {
            "nameWithOwner": "example/todo-agent-skill",
            "description": "Agent skill for todo lists and daily notes",
            "repositoryTopics": {"nodes": [{"topic": {"name": "productivity"}}]},
            "stargazerCount": 12,
        }

        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)

        self.assertFalse(accepted)
        self.assertIn("below_min_stars", reasons)

    def test_rejects_generic_research_first_developer_tool(self):
        repo = {
            "nameWithOwner": "example/agent-harness",
            "description": "Skills, memory, security, and research-first development for Claude Code and Codex",
            "repositoryTopics": {"nodes": [{"topic": {"name": "developer-tools"}}]},
            "stargazerCount": 200000,
        }

        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)

        self.assertFalse(accepted)
        self.assertIn("missing_strong_academic_signal", reasons)

    def test_rejects_prompt_paper_resource_list_without_skill_signal(self):
        repo = {
            "nameWithOwner": "example/prompt-engineering-guide",
            "description": "Guides, papers, lessons, notebooks and resources for prompt engineering and AI agents",
            "repositoryTopics": {"nodes": [{"topic": {"name": "papers"}}]},
            "stargazerCount": 70000,
        }

        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)

        self.assertFalse(accepted)
        self.assertIn("missing_skill_signal", reasons)

    def test_rejects_research_library_without_skill_signal(self):
        repo = {
            "nameWithOwner": "example/py-research-library",
            "description": "A Python library for experiments, benchmarks, and research datasets",
            "repositoryTopics": {"nodes": [{"topic": {"name": "research"}}]},
            "stargazerCount": 9000,
        }

        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)

        self.assertFalse(accepted)
        self.assertIn("missing_skill_signal", reasons)

    def test_rejects_coding_knowledge_graph_that_only_mentions_papers(self):
        repo = {
            "nameWithOwner": "example/graphify",
            "description": "AI coding assistant skill for Claude Code. Turn code, docs, papers, images, or videos into a knowledge graph.",
            "repositoryTopics": {"nodes": [{"topic": {"name": "skills"}}]},
            "stargazerCount": 70000,
        }

        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)

        self.assertFalse(accepted)
        self.assertIn("missing_high_confidence_academic_signal", reasons)

    def test_accepts_chinese_academic_skill_repository(self):
        repo = {
            "nameWithOwner": "example/supervisor-skills",
            "description": "将博导十年科研经验炼化为可直接调用的 AI 技能。从 Idea 构思到论文投稿。",
            "repositoryTopics": {"nodes": [{"topic": {"name": "skills"}}]},
            "stargazerCount": 3000,
        }

        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)

        self.assertTrue(accepted)
        self.assertIn("科研", reasons)

    def test_accepts_trusted_seed_with_general_science_scope(self):
        repo = {
            "nameWithOwner": "example/scientific-agent-skills",
            "description": "Ready-to-use Agent Skills for research, science, engineering, analysis, finance and writing",
            "repositoryTopics": {"nodes": []},
            "stargazerCount": 240,
        }

        accepted, reasons = is_academic_skill_repo(
            repo,
            min_stars=100,
            trusted_repositories={"example/scientific-agent-skills"},
        )

        self.assertTrue(accepted)
        self.assertIn("trusted_seed", reasons)

    def test_classifies_by_dominant_research_signal(self):
        repo = {
            "nameWithOwner": "example/deep-research-skill",
            "description": "Deep research skill for source validation and literature survey",
            "repositoryTopics": {"nodes": []},
        }

        category = classify_repo(repo)

        self.assertEqual(category["id"], "deep-research")

    def test_trend_score_rewards_recent_growth_and_recency(self):
        repo = {
            "stargazerCount": 500,
            "pushedAt": "2026-06-29T00:00:00Z",
            "createdAt": "2026-06-01T00:00:00Z",
        }
        previous = {"stars": 450}
        now = datetime(2026, 6, 30, tzinfo=timezone.utc)

        score = compute_trend_score(repo, previous, now=now)

        self.assertGreater(score, 50)

    def test_ranking_filters_and_orders_repositories(self):
        repos = [
            {
                "nameWithOwner": "example/a-paper-skill",
                "description": "Academic paper writing skill",
                "repositoryTopics": {"nodes": []},
                "stargazerCount": 110,
                "pushedAt": "2026-06-29T00:00:00Z",
                "createdAt": "2026-01-01T00:00:00Z",
                "url": "https://github.com/example/a-paper-skill",
            },
            {
                "nameWithOwner": "example/b-paper-skill",
                "description": "Academic paper writing skill",
                "repositoryTopics": {"nodes": []},
                "stargazerCount": 220,
                "pushedAt": "2026-06-29T00:00:00Z",
                "createdAt": "2026-01-01T00:00:00Z",
                "url": "https://github.com/example/b-paper-skill",
            },
            {
                "nameWithOwner": "example/random-agent",
                "description": "General coding helper",
                "repositoryTopics": {"nodes": []},
                "stargazerCount": 900,
                "pushedAt": "2026-06-29T00:00:00Z",
                "createdAt": "2026-01-01T00:00:00Z",
                "url": "https://github.com/example/random-agent",
            },
        ]

        ranked = rank_repositories(repos, min_stars=100, previous_snapshot={})

        self.assertEqual([item["repo"] for item in ranked], ["example/b-paper-skill", "example/a-paper-skill"])
        self.assertEqual([item["rank"] for item in ranked], [1, 2])

    def test_seven_day_delta_uses_window_snapshot(self):
        """star_delta_7d should reflect growth since the 7-day-ago snapshot."""
        repos = [
            {
                "nameWithOwner": "example/growing-skill",
                "description": "Academic research skill",
                "repositoryTopics": {"nodes": []},
                "stargazerCount": 500,
                "pushedAt": "2026-06-29T00:00:00Z",
                "createdAt": "2026-01-01T00:00:00Z",
                "url": "https://github.com/example/growing-skill",
            },
        ]
        # 7 days ago the repo had 420 stars; previous run saw 498.
        window_snapshot = {"example/growing-skill": {"stars": 420}}
        previous_snapshot = {"example/growing-skill": {"stars": 498}}

        ranked = rank_repositories(
            repos,
            min_stars=100,
            previous_snapshot=previous_snapshot,
            window_snapshot=window_snapshot,
        )

        self.assertEqual(ranked[0]["star_delta_7d"], 80)
        self.assertEqual(ranked[0]["star_delta_1d"], 2)
        # 80 stars in a week should mark it as rising at minimum.
        self.assertIn(ranked[0]["trend"]["id"], ("rising", "hot"))

    def test_seven_day_delta_falls_back_to_one_day_when_no_history(self):
        repos = [
            {
                "nameWithOwner": "example/skill",
                "description": "Academic research skill",
                "repositoryTopics": {"nodes": []},
                "stargazerCount": 150,
                "pushedAt": "2026-06-29T00:00:00Z",
                "createdAt": "2026-01-01T00:00:00Z",
                "url": "https://github.com/example/skill",
            },
        ]
        previous_snapshot = {"example/skill": {"stars": 140}}

        ranked = rank_repositories(
            repos,
            min_stars=100,
            previous_snapshot=previous_snapshot,
            window_snapshot=None,
        )

        # No window snapshot → fall back to the 1-day delta.
        self.assertEqual(ranked[0]["star_delta_7d"], 10)

    def test_find_window_snapshot_tolerates_missing_days(self):
        today = datetime(2026, 6, 30, tzinfo=timezone.utc)
        # History has a snapshot from 9 days ago but nothing at exactly 7.
        history = {
            (today - timedelta(days=9)).date().isoformat(): {"example/skill": {"stars": 100}},
        }

        snapshot = find_window_snapshot(history, today, window_days=7)

        self.assertIsNotNone(snapshot)
        self.assertIn("example/skill", snapshot)

    def test_render_readme_shows_all_categories_in_fixed_order(self):
        """The category overview must list every category, even zero-count ones,
        in the fixed CATEGORIES order — not a sorted/partial list."""
        repos = [
            {
                "nameWithOwner": "example/deep-research-skill",
                "description": "Deep research skill for source validation",
                "repositoryTopics": {"nodes": []},
                "stargazerCount": 200,
                "pushedAt": "2026-06-29T00:00:00Z",
                "createdAt": "2026-01-01T00:00:00Z",
                "url": "https://github.com/example/deep-research-skill",
            },
        ]
        ranked = rank_repositories(repos, min_stars=100, previous_snapshot={})
        data = {
            "metadata": {"generated_at": "2026-06-30T00:00:00Z", "min_stars": 100, "total": 1},
            "items": ranked,
        }

        readme = render_readme(data)

        # Every category label must appear, so counts always add up.
        for label in ["深度研究", "论文写作", "文献综述", "评审反馈", "实验复现", "学科专项", "综合研究"]:
            self.assertIn(label, readme)
        # The overview line itself must be in fixed order: extract just that line
        # and check the labels appear there in the CATEGORIES sequence.
        overview_line = next(line for line in readme.splitlines() if "分类概览" in line)
        positions = [overview_line.index(label) for label in ["深度研究", "论文写作", "文献综述", "评审反馈", "实验复现", "学科专项", "综合研究"]]
        self.assertEqual(positions, sorted(positions))

    def test_render_readme_newcomers_only_when_history_exists(self):
        """Newcomers block should appear only when a 7-day-ago snapshot exists
        and the repo was not in it. No history → no block (avoid a first-run flood)."""
        repos = [
            {
                "nameWithOwner": "example/new-skill",
                "description": "Academic research skill",
                "repositoryTopics": {"nodes": []},
                "stargazerCount": 150,
                "pushedAt": "2026-06-29T00:00:00Z",
                "createdAt": "2026-01-01T00:00:00Z",
                "url": "https://github.com/example/new-skill",
            },
        ]
        ranked = rank_repositories(repos, min_stars=100, previous_snapshot={})
        data = {
            "metadata": {"generated_at": "2026-06-30T00:00:00Z", "min_stars": 100, "total": 1},
            "items": ranked,
        }

        # No history at all → no newcomers section.
        self.assertNotIn("## 本周新收录", render_readme(data, window_snapshot=None))

        # A non-empty 7-day-ago snapshot that lacks this repo → newcomer.
        window_snapshot = {"example/other-skill": {"stars": 100}}
        readme = render_readme(data, window_snapshot=window_snapshot)
        self.assertIn("## 本周新收录", readme)
        self.assertIn("example/new-skill", readme)

    def test_extracts_enrichment_fields(self):
        """rank_repositories must surface the enrichment fields (license,
        forks, open_issues, ...) added to rest_to_repo, alongside the new
        star_delta_30d."""
        repo = {
            "nameWithOwner": "example/enriched-skill",
            "description": "Academic paper writing skill",
            "repositoryTopics": {"nodes": []},
            "stargazerCount": 110,
            "pushedAt": "2026-06-29T00:00:00Z",
            "createdAt": "2026-01-01T00:00:00Z",
            "url": "https://github.com/example/enriched-skill",
            "forksCount": 7,
            "openIssuesCount": 3,
            "sizeKb": 42,
            "defaultBranch": "main",
            "hasIssues": True,
            "hasWiki": False,
            "hasDiscussions": True,
            "watchersCount": 9,
            "license": {"key": "mit", "name": "MIT License", "spdx_id": "MIT"},
        }

        ranked = rank_repositories([repo], min_stars=100, previous_snapshot={})

        item = ranked[0]
        for key in ("forks", "open_issues", "watchers", "size_kb", "default_branch",
                    "has_issues", "has_wiki", "has_discussions", "license", "star_delta_30d"):
            self.assertIn(key, item, f"missing enrichment field {key!r}")
        self.assertEqual(item["forks"], 7)
        self.assertEqual(item["open_issues"], 3)
        self.assertEqual(item["license"]["spdx_id"], "MIT")
        self.assertEqual(item["default_branch"], "main")
        self.assertTrue(item["has_discussions"])

    def test_thirty_day_delta_uses_long_window_snapshot(self):
        """star_delta_30d should reflect growth since the 30-day-ago snapshot
        and fall back to the 7-day value when no older snapshot exists."""
        repos = [
            {
                "nameWithOwner": "example/growing-skill",
                "description": "Academic research skill",
                "repositoryTopics": {"nodes": []},
                "stargazerCount": 500,
                "pushedAt": "2026-06-29T00:00:00Z",
                "createdAt": "2026-01-01T00:00:00Z",
                "url": "https://github.com/example/growing-skill",
            },
        ]
        # 30 days ago: 300 stars; 7 days ago: 420; previous run: 498.
        long_window = {"example/growing-skill": {"stars": 300}}
        window = {"example/growing-skill": {"stars": 420}}
        previous = {"example/growing-skill": {"stars": 498}}

        ranked = rank_repositories(
            repos,
            min_stars=100,
            previous_snapshot=previous,
            window_snapshot=window,
            long_window_snapshot=long_window,
        )

        self.assertEqual(ranked[0]["star_delta_30d"], 200)
        self.assertEqual(ranked[0]["star_delta_7d"], 80)

        # No long-window snapshot → fall back to the 7-day delta.
        ranked_fallback = rank_repositories(
            repos,
            min_stars=100,
            previous_snapshot=previous,
            window_snapshot=window,
            long_window_snapshot=None,
        )
        self.assertEqual(ranked_fallback[0]["star_delta_30d"], 80)

    def test_accepts_cursor_academic_skill(self):
        """A repo naming a non-Claude agent (cursor) plus an academic signal
        should be accepted under the expanded skill terms."""
        repo = {
            "nameWithOwner": "example/cursor-paper-skill",
            "description": "Cursor rules + academic paper writing skill with bibtex citation",
            "repositoryTopics": {"nodes": [{"topic": {"name": "cursor-rules"}}]},
            "stargazerCount": 250,
        }

        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)

        self.assertTrue(accepted)
        self.assertIn("cursor", reasons)

    def test_rejects_cheatsheet_repositry(self):
        """The expanded negative list should keep cheatsheets out even if they
        happen to mention 'skill' and 'paper'."""
        repo = {
            "nameWithOwner": "example/cs-cheatsheet",
            "description": "A cheatsheet skill summarizing machine learning papers",
            "repositoryTopics": {"nodes": [{"topic": {"name": "skill"}}]},
            "stargazerCount": 500,
        }

        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)

        self.assertFalse(accepted)
        self.assertTrue(any(r.startswith("negative:") for r in reasons))

    def test_history_series_built_from_snapshots(self):
        """render_history_series must turn the {date: {repo: {stars}}} map into
        a per-repo list of {date, stars} points sorted by date."""
        history = {
            "2026-06-28": {"example/a": {"stars": 100}, "example/b": {"stars": 50}},
            "2026-06-29": {"example/a": {"stars": 110}},
        }

        payload = render_history_series(history)

        self.assertEqual(payload["series"]["example/a"], [
            {"date": "2026-06-28", "stars": 100},
            {"date": "2026-06-29", "stars": 110},
        ])
        self.assertEqual(payload["series"]["example/b"], [{"date": "2026-06-28", "stars": 50}])
        self.assertEqual(payload["metadata"]["repos"], 2)
        self.assertEqual(payload["metadata"]["series_points"], 3)

    def test_detect_agents_from_corpus(self):
        """detect_agents should surface every matching platform id from the
        repo's text corpus, in the canonical catalog order."""
        repo = {
            "nameWithOwner": "example/claude-codex-skill",
            "description": "A Claude Code + Codex skill for academic paper writing, with MCP",
            "repositoryTopics": {"nodes": [{"topic": {"name": "mcp"}}]},
        }
        self.assertEqual(detect_agents(repo), ["claude-code", "codex", "mcp"])

    def test_detect_agents_empty_for_general_repo(self):
        repo = {
            "nameWithOwner": "example/general",
            "description": "A generic research skill",
            "repositoryTopics": {"nodes": []},
        }
        self.assertEqual(detect_agents(repo), [])

    def test_agents_field_in_ranked_output(self):
        """rank_repositories must include the structured `agents` list on each
        item so the frontend can filter without re-inferring from text."""
        repos = [
            {
                "nameWithOwner": "example/claude-paper-skill",
                "description": "Academic paper writing skill for Claude Code",
                "repositoryTopics": {"nodes": []},
                "stargazerCount": 150,
                "pushedAt": "2026-06-29T00:00:00Z",
                "createdAt": "2026-01-01T00:00:00Z",
                "url": "https://github.com/example/claude-paper-skill",
            },
        ]
        ranked = rank_repositories(repos, min_stars=100, previous_snapshot={})
        self.assertEqual(ranked[0]["agents"], ["claude-code"])

    def test_agents_to_label_renders_human_labels(self):
        self.assertEqual(agents_to_label(["claude-code", "mcp"]), "Claude/MCP")
        self.assertEqual(agents_to_label([]), "通用")

    def test_excluded_repositories_are_never_ranked(self):
        """Excluded repos (e.g. the meta-repository itself) must be dropped
        even when they would otherwise pass every acceptance filter."""
        repo = {
            "nameWithOwner": "kael-odin/awesome-academic-research-skills",
            "description": "Academic research skill ranking with paper writing and literature review skills",
            "repositoryTopics": {"nodes": [{"topic": {"name": "academic-research"}}]},
            "stargazerCount": 500,
            "pushedAt": "2026-06-29T00:00:00Z",
            "createdAt": "2026-01-01T00:00:00Z",
            "url": "https://github.com/kael-odin/awesome-academic-research-skills",
        }

        kept = rank_repositories([repo], min_stars=100, previous_snapshot={})
        dropped = rank_repositories(
            [repo],
            min_stars=100,
            previous_snapshot={},
            excluded_repositories={"kael-odin/awesome-academic-research-skills"},
        )

        self.assertEqual([item["repo"] for item in kept], [repo["nameWithOwner"]])
        self.assertEqual(dropped, [])

    def _feed_fixture(self):
        ranked = rank_repositories(
            [
                {
                    "nameWithOwner": "example/feed-skill",
                    "description": "Academic paper writing skill",
                    "repositoryTopics": {"nodes": []},
                    "stargazerCount": 150,
                    "pushedAt": "2026-06-29T00:00:00Z",
                    "createdAt": "2026-01-01T00:00:00Z",
                    "url": "https://github.com/example/feed-skill",
                }
            ],
            min_stars=100,
            previous_snapshot={},
        )
        return {
            "metadata": {"generated_at": "2026-09-26T07:43:42Z", "min_stars": 100, "total": 1},
            "items": ranked,
        }

    def test_feed_pubdate_is_rfc822(self):
        """RSS 2.0 requires RFC-822 dates (ISO 8601 fails strict validators);
        every emitted timestamp must round-trip through a real parser."""
        feed = render_feed(self._feed_fixture(), window_snapshot={"example/other": {"stars": 1}})

        pubdates = re.findall(r"<pubDate>([^<]+)</pubDate>", feed)
        last_build = re.findall(r"<lastBuildDate>([^<]+)</lastBuildDate>", feed)
        self.assertTrue(pubdates)
        for raw in pubdates + last_build:
            parsed = parsedate_to_datetime(raw)
            self.assertEqual(parsed.strftime("%Y-%m-%d"), "2026-09-26")

    def test_sitemap_contains_no_url_fragments(self):
        """Sitemap URLs must be canonical: fragments like '#english' are not
        allowed by the sitemap protocol and are stripped by crawlers."""
        sitemap = render_sitemap(self._feed_fixture())

        for loc in re.findall(r"<loc>([^<]+)</loc>", sitemap):
            self.assertNotIn("#", loc)

    def test_data_js_is_minified(self):
        """The machine-consumed .js payloads must use compact separators;
        indentation tripled the transfer size of history.js."""
        payload = render_data_js(self._feed_fixture())

        self.assertTrue(payload.startswith("window.ACADEMIC_SKILLS_RANKINGS={"))
        self.assertNotIn(": ", payload)

    def test_counts_skill_files_in_tree(self):
        tree = [
            {"path": "SKILL.md"},
            {"path": "skills/writing/SKILL.md"},
            {"path": "skills/review/Skill.MD"},
            {"path": "README.md"},
            {"path": "skills/writing/SKILL.md.bak"},
            "not-a-dict",
        ]
        self.assertEqual(count_skill_files_in_tree(tree), 3)

    def test_stale_requires_old_push_and_zero_growth(self):
        now = datetime(2026, 9, 27, tzinfo=timezone.utc)
        old_push = {"pushedAt": "2026-08-01T00:00:00Z"}
        fresh_push = {"pushedAt": "2026-09-25T00:00:00Z"}

        self.assertTrue(is_stale(old_push, star_delta_7d=0, now=now))
        self.assertFalse(is_stale(fresh_push, star_delta_7d=0, now=now))
        # Old push but still growing → not stale.
        self.assertFalse(is_stale(old_push, star_delta_7d=5, now=now))

    def test_stale_and_citation_fields_in_ranked_output(self):
        ranked = rank_repositories(
            [
                {
                    "nameWithOwner": "example/old-unverified",
                    "description": "Academic paper writing skill",
                    "repositoryTopics": {"nodes": []},
                    "stargazerCount": 150,
                    "pushedAt": "2026-05-01T00:00:00Z",
                    "createdAt": "2026-01-01T00:00:00Z",
                    "url": "https://github.com/example/old-unverified",
                },
                {
                    "nameWithOwner": "example/verified",
                    "description": "Literature review skill with verified citations, zero hallucinated references",
                    "repositoryTopics": {"nodes": []},
                    "stargazerCount": 160,
                    "pushedAt": "2026-06-29T00:00:00Z",
                    "createdAt": "2026-01-01T00:00:00Z",
                    "url": "https://github.com/example/verified",
                },
            ],
            min_stars=100,
            previous_snapshot={},
            now=datetime(2026, 7, 1, tzinfo=timezone.utc),
        )
        by_repo = {item["repo"]: item for item in ranked}
        self.assertTrue(by_repo["example/old-unverified"]["stale"])
        self.assertFalse(by_repo["example/old-unverified"]["verifies_citations"])
        self.assertFalse(by_repo["example/verified"]["stale"])
        self.assertTrue(by_repo["example/verified"]["verifies_citations"])

    def test_verifies_citations_detects_chinese_terms(self):
        repo = {
            "nameWithOwner": "example/zh-skill",
            "description": "文献综述 skill，所有引用逐条核验，零幻觉参考文献",
            "repositoryTopics": {"nodes": []},
        }
        self.assertTrue(verifies_citations(repo))

    def test_month_report_renders_sections(self):
        history = {
            "2026-09-01": {"example/a": {"stars": 100}},
            "2026-09-30": {"example/a": {"stars": 130}, "example/b": {"stars": 60}},
            "2026-08-31": {"example/gone": {"stars": 200}},
        }
        first_seen = {"example/a": "2026-08-01", "example/b": "2026-09-30", "example/gone": "2026-08-01"}

        report = render_month_report("2026-09", history, first_seen, {"example/gone"}, ["2026-09"])

        self.assertIn("本月新收录", report)
        self.assertIn("example/b", report)  # newcomer
        self.assertIn("example/a", report)  # riser +30
        self.assertIn("example/gone", report)  # dropped

    def test_word_boundary_prevents_substring_false_hits(self):
        """Short ASCII tokens like 'roo' must not match inside 'proofreading'."""
        repo = {
            "nameWithOwner": "example/paper-proofreading",
            "description": "Claude Code-driven research paper proofreading prompt",
            "repositoryTopics": {"nodes": []},
            "stargazerCount": 400,
        }
        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)
        self.assertTrue(accepted)
        self.assertNotIn("roo", reasons)

    def test_rejects_ocr_training_pipeline_without_skill_signal(self):
        """A model training pipeline (only matching 'pipeline') is not an agent skill."""
        repo = {
            "nameWithOwner": "example/Texo",
            "description": "A minimalist SOTA LaTeX OCR model with only 20M parameters. Full training pipeline available for self-reproduction.",
            "repositoryTopics": {"nodes": [{"topic": {"name": "latex-ocr"}}]},
            "stargazerCount": 900,
        }
        accepted, reasons = is_academic_skill_repo(repo, min_stars=100)
        self.assertFalse(accepted)
        self.assertIn("missing_strong_skill_signal", reasons)

    def test_rejects_paper_reading_list_and_shadow_library(self):
        paper_list = {
            "nameWithOwner": "VoltAgent/awesome-ai-agent-papers",
            "description": "A curated collection of AI agent research papers released in 2026, covering agent engineering, memory, evaluation, workflows",
            "repositoryTopics": {"nodes": [{"topic": {"name": "research-paper"}}]},
            "stargazerCount": 1800,
        }
        accepted_list, reasons_list = is_academic_skill_repo(paper_list, min_stars=100)
        self.assertFalse(accepted_list)
        self.assertTrue(any(r.startswith("negative:") for r in reasons_list))

        shadow_lib = {
            "nameWithOwner": "example/hamuleite",
            "description": "学术板块汇聚论文，并接入 Z-Library 影子图书馆的海量电子书",
            "repositoryTopics": {"nodes": [{"topic": {"name": "skills"}}]},
            "stargazerCount": 5000,
        }
        accepted_lib, reasons_lib = is_academic_skill_repo(shadow_lib, min_stars=100)
        self.assertFalse(accepted_lib)
        self.assertTrue(any(r.startswith("negative:") for r in reasons_lib))

    def test_classifies_zero_match_repo_as_general_research(self):
        """A repository with zero specific category keyword hits must fall back
        to general-research, never deep-research."""
        repo = {
            "nameWithOwner": "example/generic-scholar-agent",
            "description": "面向高校学者的通用学术智能体",
            "repositoryTopics": {"nodes": []},
        }
        self.assertEqual(classify_repo(repo)["id"], "general-research")

    def test_classifies_peer_review_and_specific_categories(self):
        peer_repo = {
            "nameWithOwner": "example/AI-research-feedback",
            "description": "A collection of Claude Code skills for academic research review and referee feedback.",
            "repositoryTopics": {"nodes": [{"topic": {"name": "academic"}}, {"topic": {"name": "research"}}]},
        }
        self.assertEqual(classify_repo(peer_repo)["id"], "peer-review")

        writing_repo = {
            "nameWithOwner": "example/paper-writing-skill",
            "description": "A Claude Code skill for academic research paper writing.",
            "repositoryTopics": {"nodes": [{"topic": {"name": "academic-writing"}}, {"topic": {"name": "research"}}]},
        }
        self.assertEqual(classify_repo(writing_repo)["id"], "paper-writing")

        med_repo = {
            "nameWithOwner": "example/dyz-med-paper-skills",
            "description": "医学论文写作与科研助手：面向中国临床医生的 Agent Skills",
            "repositoryTopics": {"nodes": []},
        }
        self.assertEqual(classify_repo(med_repo)["id"], "discipline-specific")

    def test_detect_agents_recognizes_claude_skill_variants(self):
        repo = {
            "nameWithOwner": "example/thesis-defense-pptx-skill",
            "description": "Codex / Claude Skill for editable thesis-defense PPTX",
            "repositoryTopics": {"nodes": [{"topic": {"name": "claude-skill"}}]},
        }
        self.assertEqual(detect_agents(repo), ["claude-code", "codex"])

    def test_month_report_computes_mid_month_newcomer_delta(self):
        history = {
            "2026-09-01": {"example/a": {"stars": 100}},
            "2026-09-10": {"example/a": {"stars": 110}, "example/new": {"stars": 200}},
            "2026-09-30": {"example/a": {"stars": 130}, "example/new": {"stars": 275}},
        }
        first_seen = {"example/a": "2026-08-01", "example/new": "2026-09-10"}
        report = render_month_report("2026-09", history, first_seen, set(), ["2026-09"])
        self.assertIsNotNone(report)
        self.assertIn("+75", report)

    def test_item_to_repo_input_round_trips_for_recompute(self):
        item = {
            "repo": "example/academic-paper-skills",
            "stars": 320,
            "description": "Claude Code skill for literature review and paper writing",
            "language": "Python",
            "topics": ["academic-writing", "claude-skill"],
            "created_date": "2026-03-01",
            "last_push_date": "2026-11-05",
            "url": "https://github.com/example/academic-paper-skills",
            "homepage": "",
            "forks": 12,
            "open_issues": 2,
            "watchers": 320,
            "size_kb": 128,
            "default_branch": "main",
            "has_issues": True,
            "has_wiki": False,
            "has_discussions": False,
            "license": {"key": "mit", "name": "MIT License", "spdx_id": "MIT"},
            "skills_count": 8,
        }
        repo_input = item_to_repo_input(item)
        ranked = rank_repositories([repo_input], min_stars=100, previous_snapshot={})
        self.assertEqual(len(ranked), 1)
        self.assertEqual(ranked[0]["skills_count"], 8)
        self.assertEqual(ranked[0]["stars"], 320)
        self.assertIn("claude-code", ranked[0]["agents"])

    def test_month_report_uses_journal_chrome(self):
        history = {"2026-09-01": {"example/a": {"stars": 100}}}
        report = render_month_report("2026-09", history, {"example/a": "2026-08-01"}, set(), ["2026-09"])
        self.assertIn('class="report-header"', report)
        self.assertIn('class="report-main"', report)
        self.assertIn('class="report-footer"', report)
        self.assertNotIn("🆕", report)

    def test_dashboard_theme_bootstrap_runs_before_stylesheet(self):
        """Dark-mode visitors must not get a light first paint: the inline
        bootstrap has to execute before assets/styles.css applies."""
        root = Path(__file__).resolve().parents[1]
        for rel in ("index.html", "en/index.html"):
            html = (root / rel).read_text(encoding="utf-8")
            bootstrap = html.find("ars-theme")
            stylesheet = html.find("assets/styles.css")
            self.assertGreater(bootstrap, 0, rel)
            self.assertLess(bootstrap, stylesheet, rel)


if __name__ == "__main__":
    unittest.main()
