(function () {
  "use strict";
  const data = (window.ACADEMIC_SKILLS_RANKINGS || { metadata: {}, items: [] });
  const hist = (window.ACADEMIC_SKILLS_HISTORY || { series: {} });

  const SAFE = (v, d) => (v === undefined || v === null ? d : v);

  const PAGE_SIZE = 25;
  const PAGE_SIZES = [25, 50, 100, "all"];

  const state = {
    lang: localStorage.getItem("ars-lang") || window.ARS_DEFAULT_LANG || "zh",
    theme: localStorage.getItem("ars-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
    // A persisted desktop table preference must not follow a phone or a portrait
    // tablet: below 900px the ranking always starts in cards.
    view: matchMedia("(max-width: 900px)").matches ? "card" : (localStorage.getItem("ars-view") || "table"),
    query: "",
    category: "all",
    agent: "all",
    sort: "rank",
    page: 1,
    pageSize: (function () {
      const stored = localStorage.getItem("ars-page-size");
      return stored === "all" ? "all" : PAGE_SIZES.includes(Number(stored)) ? Number(stored) : PAGE_SIZE;
    })(),
    favorites: JSON.parse(localStorage.getItem("ars-favorites") || "[]"),
    favOnly: false,
    hotOnly: false,
    citeOnly: false,
    hasSkillsOnly: false,
    activeOnly: false,
    repo: null, // drawer deep-link (#repo=owner/name)
    compare: JSON.parse(localStorage.getItem("ars-compare") || "[]").slice(0, 3),
  };

  /* Research-stage ordering of the categories (选题 → 文献 → 实验 → 写作 →
     评审 → 学科 → 综合); the strip renders in this fixed order. */
  const STAGE_ORDER = [
    "deep-research",
    "literature-review",
    "experiment-reproducibility",
    "paper-writing",
    "peer-review",
    "discipline-specific",
    "general-research",
  ];
  const STAGE_GLYPHS = ["①", "②", "③", "④", "⑤", "⑥", "⑦"];

  /* Agent platform catalog — the order here is the display/sort order. */
  const AGENT_PLATFORMS = [
    {
      id: "claude-code",
      label: "Claude Code",
      match: [
        "claude code",
        "claude-code",
        "claude code skill",
        "claude-skill",
        "claude-skills",
        "claude skill",
        "claude skills",
        "for claude",
        "and claude",
      ],
    },
    { id: "codex", label: "Codex", match: ["codex"] },
    { id: "opencode", label: "OpenCode", match: ["opencode", "open code", "open-code"] },
    { id: "cursor", label: "Cursor", match: ["cursor"] },
    { id: "gemini", label: "Gemini", match: ["gemini"] },
    { id: "cline", label: "Cline", match: ["cline"] },
    { id: "mcp", label: "MCP", match: ["mcp"] },
  ];

  const translations = {
    zh: {
      skipToContent: "跳到主内容",
      mastheadVol: "Vol.1",
      heroTitle: '学术论文 Skill <em>排行</em>',
      heroSubtitle: "每天自动发现、过滤并排名 GitHub 上服务论文写作、文献综述、深度研究、评审反馈和实验复现的 Agent Skill 仓库。",
      heroHint: "提示：按 <b>/</b> 聚焦搜索 · <b>t</b> 主题 · <b>l</b> 语言 · <b>v</b> 视图",
      tocTitle: "本期目录",
      repos: "收录仓库", minStars: "最低 Stars", updated: "最近更新", repoUnit: "个仓库", starsUnit: "★ 总数",
      searchLabel: "搜索仓库、简介、分类", categoryLabel: "分类", allCategories: "全部分类",
      agentLabel: "平台", allAgents: "全部平台", agentGeneral: "通用",
      sortLabel: "排序", sortRank: "综合排名", sortTrend: "趋势优先", sortStars: "Stars 优先",
      sortUpdated: "最近更新", sortDelta7: "7 天增量", sortDelta30: "30 天增量", sortSkills: "Skills 数量",
      viewTable: "表格", viewCard: "卡片",
      favoritesOnly: "仅看收藏", exportFav: "导出收藏",
      tableTitle: "完整榜单", tableHint: "精准过滤：必须同时命中学术研究信号与 Skill/Agent/Workflow 信号。点击任意行查看详情。",
      downloadJson: "下载 JSON", downloadCsv: "下载 CSV",
      repo: "仓库", trend: "趋势", spark: "30d 趋势", category: "分类",
      description: "简介", updatedCol: "更新", empty: "没有匹配当前筛选条件的仓库。",
      methodTitle: "排名方法",
      methodCopy: "榜单按 Stars 主排序，并展示趋势分。趋势分综合近期新增 Stars、最近 push、新仓库加权和总体规模；低星、fork、归档及明显非学术仓库会被排除。",
      methodA: "精准信号", methodADetail: "academic/research/paper + skill/agent/workflow",
      methodB: "每日更新", methodBDetail: "GitHub Actions UTC 定时运行",
      methodC: "双语视图", methodCDetail: "中文优先，支持英文切换",
      shortcuts: "快捷键：/ 搜索 · t 主题 · l 语言 · v 视图 · f 收藏 · Esc 关闭",
      // stat strip
      statTotalStars: "总 Stars", statAvgStars: "平均 Stars", statNet7d: "近 7d 净增",
      statHotRepo: "最热仓库", statCats: "分类分布",
      // quick filters
      qfHot: "🔥 热门上升", qfCite: "✓ 引用核验", qfSkills: "📦 含 SKILL.md", qfActive: "✨ 排除停更", qfReset: "↺ 重置筛选",
      pagePrev: "上一页", pageNext: "下一页", pageJump: "跳转页码", skillsUnit: "个 Skills",
      pageSizeLabel: "每页", pageSizeAll: "全部", allShown: "已显示全部",
      showingRange: (s, e, total) => `显示 ${s}–${e} / ${total} 个仓库`,
      // drawer
      drEyebrow: "收录条目",
      drDescription: "简介", drTopics: "Topics", drLanguage: "主要语言", drCreated: "创建时间",
      drPushed: "最近更新", drTrend: "趋势分", drSignals: "精准信号", drHistory: "星标历史轨迹",
      drDelta1d: "日增量", drDelta7d: "7d 增量", drDelta30d: "30d 增量",
      drLicense: "许可证", drForks: "Forks", drIssues: "Open Issues",
      drAgent: "适用 Agent", drOpenRepo: "在 GitHub 打开", drHomepage: "访问主页",
      drCopyMd: "复制为 Markdown", drSuggest: "推荐本仓库收录",
      stars: "Stars", noHistory: "暂无历史数据",
      toastCopied: "已复制 Markdown 到剪贴板",
      subscribeTitle: "RSS 订阅", reportsLink: "月报",
      copyInstall: "复制安装命令", toastCopiedInstall: "已复制安装命令",
      skillsCount: "Skills 数", citeCheck: "引用核验", staleTag: "疑似停更",
      compareFull: "对比列表已满（最多 3 个）",
      compareTray: "对比", compareTitle: "增长对比", compareClear: "清空",
      compareHint: "曲线按真实日期对齐，展示相对各自窗口起点的 Stars 增长百分比。",
    },
    en: {
      skipToContent: "Skip to content",
      mastheadVol: "Vol.1",
      heroTitle: 'Academic Research <em>Skills</em>',
      heroSubtitle: "A daily updated ranking of GitHub repositories for paper writing, literature review, deep research, peer review, and experiment reproducibility agent skills.",
      heroHint: "Tip: press <b>/</b> to search · <b>t</b> theme · <b>l</b> language · <b>v</b> view",
      tocTitle: "In this issue",
      repos: "Repositories", minStars: "Min Stars", updated: "Updated", repoUnit: "repos", starsUnit: "★ total",
      searchLabel: "Search repositories, descriptions, categories", categoryLabel: "Category", allCategories: "All categories",
      agentLabel: "Platform", allAgents: "All platforms", agentGeneral: "General",
      sortLabel: "Sort", sortRank: "Ranking", sortTrend: "Trend first", sortStars: "Stars first",
      sortUpdated: "Recently updated", sortDelta7: "7-day growth", sortDelta30: "30-day growth", sortSkills: "Skills count",
      viewTable: "Table", viewCard: "Cards",
      favoritesOnly: "Favorites only", exportFav: "Export favorites",
      tableTitle: "Full Ranking", tableHint: "Precision filter: must match both academic research and skill/agent/workflow signals. Click any row for details.",
      downloadJson: "Download JSON", downloadCsv: "Download CSV",
      repo: "Repository", trend: "Trend", spark: "30d trend", category: "Category",
      description: "Description", updatedCol: "Updated", empty: "No repositories match the current filters.",
      methodTitle: "Ranking Method",
      methodCopy: "Repositories are ranked mainly by Stars and enriched with a trend score. The trend score combines recent star growth, recent pushes, new-repository weighting, and overall scale.",
      methodA: "Precision signals", methodADetail: "academic/research/paper + skill/agent/workflow",
      methodB: "Daily update", methodBDetail: "Scheduled by GitHub Actions in UTC",
      methodC: "Bilingual view", methodCDetail: "Chinese first with English switching",
      shortcuts: "Shortcuts: / search · t theme · l language · v view · f favorites · Esc close",
      statTotalStars: "Total Stars", statAvgStars: "Avg Stars", statNet7d: "Net 7d growth",
      statHotRepo: "Hottest repo", statCats: "Category mix",
      qfHot: "🔥 Hot 7d", qfCite: "✓ Citations verified", qfSkills: "📦 Has SKILL.md", qfActive: "✨ Active only", qfReset: "↺ Reset",
      pagePrev: "Previous", pageNext: "Next", pageJump: "Jump to page", skillsUnit: "skills",
      pageSizeLabel: "Per page", pageSizeAll: "All", allShown: "All shown",
      showingRange: (s, e, total) => `Showing ${s}–${e} of ${total}`,
      drEyebrow: "Entry",
      drDescription: "Description", drTopics: "Topics", drLanguage: "Language", drCreated: "Created",
      drPushed: "Last push", drTrend: "Trend score", drSignals: "Precision signals", drHistory: "Star trajectory",
      drDelta1d: "1d delta", drDelta7d: "7d delta", drDelta30d: "30d delta",
      drLicense: "License", drForks: "Forks", drIssues: "Open issues",
      drAgent: "Target agent", drOpenRepo: "Open on GitHub", drHomepage: "Visit homepage",
      drCopyMd: "Copy as Markdown", drSuggest: "Suggest this repo",
      stars: "Stars", noHistory: "No history yet",
      toastCopied: "Markdown copied to clipboard",
      subscribeTitle: "RSS feed", reportsLink: "Reports",
      copyInstall: "Copy install command", toastCopiedInstall: "Install command copied",
      skillsCount: "Skills", citeCheck: "Citations verified", staleTag: "Possibly stale",
      compareFull: "Compare list is full (max 3)",
      compareTray: "Compare", compareTitle: "Growth comparison", compareClear: "Clear",
      compareHint: "Lines are aligned by calendar date and show star growth in percent from each repo's window start.",
    },
  };

  const fmt = (v) => new Intl.NumberFormat(state.lang === "zh" ? "zh-CN" : "en-US").format(v || 0);
  const t = (k) => translations[state.lang][k] || k;
  const catName = (item) => (state.lang === "zh" ? item.category.zh : item.category.en);
  const trendName = (item) => (state.lang === "zh" ? item.trend.zh : item.trend.en);
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- theme ---------- */
  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.style.colorScheme = state.theme;
    const btn = document.getElementById("themeToggle");
    if (btn) btn.setAttribute("aria-label", state.theme === "dark" ? "Switch to light" : "Switch to dark");
  }
  function toggleTheme() {
    state.theme = state.theme === "dark" ? "light" : "dark";
    localStorage.setItem("ars-theme", state.theme);
    applyTheme();
  }

  /* ---------- i18n ---------- */
  function setLanguage(lang, persist) {
    state.lang = lang;
    if (persist) localStorage.setItem("ars-lang", lang);
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.querySelectorAll("[data-i18n]").forEach((n) => { n.textContent = t(n.dataset.i18n); });
    // HTML-bearing i18n (e.g. hero title with an <em> accent) is applied as
    // innerHTML so the markup survives; values are hardcoded in translations.
    document.querySelectorAll("[data-i18n-html]").forEach((n) => { n.innerHTML = t(n.dataset.i18nHtml); });
    document.querySelectorAll("[data-i18n-title]").forEach((n) => { n.title = t(n.dataset.i18nTitle); });
    document.querySelectorAll(".lang-button").forEach((b) => {
      const on = b.dataset.lang === lang;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    document.title = (lang === "zh" ? "学术论文 Skill 排行" : "Academic Research Skills Ranking") + " · Awesome Academic Research Skills";
    populateAgentFilter();
    render();
  }

  /* ---------- agent detection ---------- */
  function detectAgents(item) {
    // Prefer the structured backend field when present; otherwise infer from
    // the text corpus so the filter works on older snapshots too.
    if (Array.isArray(item.agents) && item.agents.length) return item.agents;
    const c = [item.repo, item.description, ...(item.topics || [])].join(" ").toLowerCase();
    const found = [];
    for (const p of AGENT_PLATFORMS) {
      if (p.match.some((m) => c.includes(m))) found.push(p.id);
    }
    return found;
  }
  function agentBadge(item) {
    const ids = detectAgents(item);
    if (!ids.length) return state.lang === "zh" ? "通用" : "General";
    return ids.map((id) => (AGENT_PLATFORMS.find((p) => p.id === id) || {}).label || id).join(" · ");
  }
  function agentChips(item) {
    const ids = detectAgents(item);
    if (!ids.length) {
      return `<span class="agent-chip">${state.lang === "zh" ? "通用" : "General"}</span>`;
    }
    return ids.map((id) => {
      const p = AGENT_PLATFORMS.find((x) => x.id === id);
      return `<span class="agent-chip">${esc((p || {}).label || id)}</span>`;
    }).join("");
  }

  /* ---------- quality badges (skills count / citation check / stale) ---------- */
  function repoMetaBadges(item) {
    const parts = [];
    if (item.skills_count !== undefined && item.skills_count !== null) {
      parts.push(`<span class="mini-badge skills" title="${esc(t("skillsCount"))}">${fmt(item.skills_count)} ${esc(t("skillsUnit"))}</span>`);
    }
    if (item.verifies_citations) parts.push(`<span class="mini-badge cite">${esc(t("citeCheck"))} ✓</span>`);
    if (item.stale) parts.push(`<span class="mini-badge stale">${esc(t("staleTag"))}</span>`);
    return parts.join(" ");
  }

  /* ---------- install command ---------- */
  const installCommand = (repo) => `npx skills add ${repo}`;
  function copyInstall(item) {
    const cmd = installCommand(item.repo);
    const fallback = () => {
      const ta = document.createElement("textarea");
      ta.value = cmd; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove(); toast(t("toastCopiedInstall"));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(cmd).then(() => toast(t("toastCopiedInstall")), fallback);
    } else { fallback(); }
  }

  /* ---------- compare ---------- */
  const isCompared = (repo) => state.compare.includes(repo);
  function toggleCompare(repo) {
    const i = state.compare.indexOf(repo);
    if (i >= 0) state.compare.splice(i, 1);
    else {
      if (state.compare.length >= 3) { toast(t("compareFull")); return; }
      state.compare.push(repo);
    }
    localStorage.setItem("ars-compare", JSON.stringify(state.compare));
    renderCompareTray();
    render();
  }
  const COMPARE_COLORS = ["var(--ars-teal)", "var(--ars-ember)", "var(--ars-gold)"];
  function renderCompareTray() {
    const tray = document.getElementById("compareTray");
    if (!tray) return;
    tray.hidden = state.compare.length === 0;
    document.getElementById("compareChips").innerHTML = state.compare.map(esc).join(" · ");
  }
  function renderCompareChart() {
    const host = document.getElementById("compareChart");
    const repos = state.compare;
    const rawSeries = repos.map((repo) => (hist.series && hist.series[repo]) || []);
    const allDates = Array.from(new Set(rawSeries.flatMap((pts) => pts.map((p) => p.date)))).sort();
    const w = 640, h = 300, padL = 48, padR = 36, padT = 24, padB = 34;
    const pctSeries = rawSeries.map((points) => {
      if (!points.length) return [];
      const base = points[0].stars || 1;
      return points.map((p) => ({
        date: p.date,
        stars: p.stars,
        pct: ((p.stars - base) / base) * 100,
        delta: p.stars - points[0].stars,
      }));
    });
    const allPct = pctSeries.flatMap((s) => s.map((p) => p.pct));
    if (!allPct.length || !allDates.length) {
      host.innerHTML = `<p class="muted">${esc(t("noHistory"))}</p>`;
      return;
    }
    const maxV = Math.max(0.5, ...allPct), minV = Math.min(0, ...allPct);
    const range = maxV - minV || 1;
    const dateIdx = new Map(allDates.map((d, i) => [d, i]));
    const nDates = Math.max(allDates.length, 2);
    const x = (d) => padL + ((dateIdx.get(d) || 0) / (nDates - 1)) * (w - padL - padR);
    const y = (v) => h - padB - ((v - minV) / range) * (h - padT - padB);
    let svg = `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(t("compareTitle"))}">`;
    // Y-axis reference lines (0% and max%)
    svg += `<line x1="${padL}" y1="${y(0)}" x2="${w - padR}" y2="${y(0)}" stroke="var(--ars-rule)" stroke-dasharray="4 4"/>`;
    svg += `<line x1="${padL}" y1="${y(maxV)}" x2="${w - padR}" y2="${y(maxV)}" stroke="var(--ars-rule-soft)"/>`;
    svg += `<text x="${padL - 6}" y="${y(0) + 4}" text-anchor="end" font-size="10" fill="var(--ars-muted)">0%</text>`;
    svg += `<text x="${padL - 6}" y="${y(maxV) + 4}" text-anchor="end" font-size="10" fill="var(--ars-muted)">+${maxV.toFixed(1)}%</text>`;
    // X-axis start/end dates
    svg += `<text x="${padL}" y="${h - 10}" text-anchor="start" font-size="10" fill="var(--ars-muted)">${esc(allDates[0])}</text>`;
    svg += `<text x="${w - padR}" y="${h - 10}" text-anchor="end" font-size="10" fill="var(--ars-muted)">${esc(allDates[allDates.length - 1])}</text>`;
    pctSeries.forEach((pts, si) => {
      if (!pts.length) return;
      const color = COMPARE_COLORS[si % 3];
      if (pts.length >= 2) {
        const poly = pts.map((p) => `${x(p.date).toFixed(1)},${y(p.pct).toFixed(1)}`).join(" ");
        svg += `<polyline points="${poly}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      const last = pts[pts.length - 1];
      svg += `<circle cx="${x(last.date).toFixed(1)}" cy="${y(last.pct).toFixed(1)}" r="3.2" fill="${color}"/>`;
      svg += `<text x="${x(last.date) + 6}" y="${y(last.pct) + 4}" font-size="11" font-weight="700" fill="${color}">${si + 1}</text>`;
    });
    svg += "</svg>";
    const legend = repos.map((repo, i) => {
      const pts = pctSeries[i] || [];
      const last = pts[pts.length - 1];
      const summary = last ? ` (+${last.pct.toFixed(1)}% · +${fmt(last.delta)}★)` : "";
      return `<span class="cmp-legend"><i style="background:${COMPARE_COLORS[i % 3]}"></i>${i + 1}. ${esc(repo)}<b>${esc(summary)}</b></span>`;
    }).join("");
    host.innerHTML = svg + `<div class="cmp-legend-row">${legend}</div>`;
  }
  function openCompareModal() {
    renderCompareChart();
    const modal = document.getElementById("compareModal");
    lastFocusedElement = document.activeElement;
    if (modalHideTimer) { clearTimeout(modalHideTimer); modalHideTimer = null; }
    modal.hidden = false;
    void modal.offsetHeight;
    modal.classList.add("open");
    document.body.classList.add("modal-open");
    setBackgroundInert(true);
    document.getElementById("compareClose").focus();
    releaseTrap();
    activeTrapRelease = trapFocus(modal);
  }
  function closeCompareModal() {
    const modal = document.getElementById("compareModal");
    modal.classList.remove("open");
    closeDialogChrome();
    modalHideTimer = setTimeout(() => { modal.hidden = true; modalHideTimer = null; }, 200);
    restoreFocus();
  }
  function clearCompare() {
    state.compare = [];
    localStorage.setItem("ars-compare", "[]");
    renderCompareTray();
    render();
  }

  /* ---------- favorites ---------- */
  const isFav = (repo) => state.favorites.includes(repo);
  function toggleFav(repo) {
    const i = state.favorites.indexOf(repo);
    if (i >= 0) state.favorites.splice(i, 1); else state.favorites.push(repo);
    localStorage.setItem("ars-favorites", JSON.stringify(state.favorites));
    updateFavUI();
    render();
  }
  function updateFavUI() {
    document.getElementById("favCount").textContent = state.favorites.length;
    document.getElementById("favToggle").setAttribute("aria-pressed", String(state.favOnly));
  }

  /* ---------- sparkline ---------- */
  const DAY_MS = 86400000;
  function sparkline(repo, w, h, days = 30) {
    w = w || 100; h = h || 28;
    const series = (hist.series && hist.series[repo]) || [];
    // Anchor the rolling window to the dataset's UTC day, including its baseline.
    const asOf = (data.metadata.generated_at || "").slice(0, 10);
    const end = Date.parse(asOf || series[series.length - 1]?.date);
    const points = days === null ? series : series.filter((p) => {
      const age = end - Date.parse(p.date);
      return age >= 0 && age <= days * DAY_MS;
    });
    if (!points.length) {
      return `<svg width="${w}" height="${h}" role="img" aria-label="${t("noHistory")}"><line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="var(--ars-rule)" stroke-dasharray="3 3"/></svg>`;
    }
    const stars = points.map((p) => p.stars);
    const min = Math.min(...stars), max = Math.max(...stars);
    const range = max - min || 1;
    const start = Date.parse(points[0].date);
    const span = Date.parse(points[points.length - 1].date) - start;
    const coords = points.map((p) => [
      span ? w * (Date.parse(p.date) - start) / span : w / 2,
      h - 3 - ((p.stars - min) / range) * (h - 6),
    ]);
    const poly = coords.map((c) => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" ");
    const last = coords[coords.length - 1];
    const item = (data.items.find((it) => it.repo === repo) || {});
    const trendId = (item.trend || {}).id || "steady";
    const color = trendId === "hot" ? "var(--ars-ember)" : trendId === "rising" ? "var(--ars-teal)" : "var(--ars-faint)";
    const label = `${repo}: ${stars[0]}→${stars[stars.length - 1]} ⭐ (${span / DAY_MS}d)`;
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
      <title>${esc(label)}</title>
      <polyline points="${poly}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.4" fill="${color}"/>
    </svg>`;
  }

  /* ---------- filtering / sorting ---------- */
  function filteredItems() {
    const q = state.query.trim().toLowerCase();
    let items = data.items.filter((item) => {
      if (state.category !== "all" && item.category.id !== state.category) return false;
      if (state.agent !== "all" && !detectAgents(item).includes(state.agent)) return false;
      if (state.favOnly && !isFav(item.repo)) return false;
      if (state.hotOnly && (item.trend || {}).id !== "hot") return false;
      if (state.citeOnly && !item.verifies_citations) return false;
      if (state.hasSkillsOnly && !(item.skills_count > 0)) return false;
      if (state.activeOnly && item.stale) return false;
      if (!q) return true;
      return [item.repo, item.description, item.category.zh, item.category.en,
        item.trend.zh, item.trend.en, (item.topics || []).join(" "),
        SAFE(item.language, ""), agentBadge(item)]
        .join(" ").toLowerCase().includes(q);
    });
    items = items.slice();
    if (state.sort === "trend") items.sort((a, b) => b.trend_score - a.trend_score || b.stars - a.stars);
    else if (state.sort === "stars") items.sort((a, b) => b.stars - a.stars || a.rank - b.rank);
    else if (state.sort === "updated") items.sort((a, b) => (b.last_push_date || "").localeCompare(a.last_push_date || "") || a.rank - b.rank);
    else if (state.sort === "delta7") items.sort((a, b) => (SAFE(b.star_delta_7d, 0) || 0) - (SAFE(a.star_delta_7d, 0) || 0) || b.stars - a.stars);
    else if (state.sort === "delta30") items.sort((a, b) => (SAFE(b.star_delta_30d, b.star_delta_7d) || 0) - (SAFE(a.star_delta_30d, a.star_delta_7d) || 0) || b.stars - a.stars);
    else if (state.sort === "skills") items.sort((a, b) => (SAFE(b.skills_count, -1)) - (SAFE(a.skills_count, -1)) || b.stars - a.stars);
    else items.sort((a, b) => a.rank - b.rank);
    return items;
  }

  function hasActiveFilters() {
    return Boolean(
      state.query.trim() ||
      state.category !== "all" ||
      state.agent !== "all" ||
      state.favOnly ||
      state.hotOnly ||
      state.citeOnly ||
      state.hasSkillsOnly ||
      state.activeOnly
    );
  }

  function resetFilters() {
    state.query = "";
    state.category = "all";
    state.agent = "all";
    state.favOnly = false;
    state.hotOnly = false;
    state.citeOnly = false;
    state.hasSkillsOnly = false;
    state.activeOnly = false;
    state.page = 1;
    const si = document.getElementById("searchInput"); if (si) si.value = "";
    const cf = document.getElementById("categoryFilter"); if (cf) cf.value = "all";
    const af = document.getElementById("agentFilter"); if (af) af.value = "all";
    render();
  }

  function updateResultCount(total, start, end) {
    const el = document.getElementById("resultCount");
    if (!el) return;
    el.textContent = total ? t("showingRange")(fmt(start + 1), fmt(end), fmt(total)) : "0";
  }

  function pagedItems(items) {
    const size = state.pageSize === "all" ? Math.max(items.length, 1) : Number(state.pageSize) || PAGE_SIZE;
    const totalPages = Math.max(1, Math.ceil(items.length / size));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    const all = state.pageSize === "all";
    const start = all ? 0 : (state.page - 1) * size;
    return {
      items: all ? items.slice() : items.slice(start, start + size),
      totalPages,
      startIndex: start,
      total: items.length,
    };
  }

  function renderPagination(totalPages, total) {
    const nav = document.getElementById("pagination");
    if (!nav) return;
    if (!total) {
      nav.hidden = true;
      nav.innerHTML = "";
      return;
    }
    nav.hidden = false;
    const cur = state.page;
    const options = PAGE_SIZES.map((size) => {
      const value = size === "all" ? "all" : String(size);
      const label = size === "all" ? esc(t("pageSizeAll")) : String(size);
      const selected = String(state.pageSize) === value ? " selected" : "";
      return `<option value="${value}"${selected}>${label}</option>`;
    }).join("");
    let html = `<label class="page-size"><span>${esc(t("pageSizeLabel"))}</span>`
      + `<select id="pageSizeSelect" aria-label="${esc(t("pageSizeLabel"))}">${options}</select></label>`;

    if (totalPages > 1) {
      const tokens = [];
      tokens.push(1);
      const lo = Math.max(2, cur - 1);
      const hi = Math.min(totalPages - 1, cur + 1);
      if (lo > 2) tokens.push("gap-start");
      for (let p = lo; p <= hi; p += 1) tokens.push(p);
      if (hi < totalPages - 1) tokens.push("gap-end");
      if (totalPages > 1) tokens.push(totalPages);

      html += `<button type="button" class="page-btn page-step" data-page="${cur - 1}" ${
        cur === 1 ? "disabled" : ""
      } aria-label="${esc(t("pagePrev"))}">‹ ${esc(t("pagePrev"))}</button>`;
      tokens.forEach((tok) => {
        if (typeof tok === "string") {
          html += `<span class="page-gap" aria-hidden="true">…</span>`;
        } else {
          html += `<button type="button" class="page-btn${tok === cur ? " active" : ""}" data-page="${tok}" ${
            tok === cur ? 'aria-current="page"' : ""
          }>${tok}</button>`;
        }
      });
      html += `<button type="button" class="page-btn page-step" data-page="${cur + 1}" ${
        cur === totalPages ? "disabled" : ""
      } aria-label="${esc(t("pageNext"))}">${esc(t("pageNext"))} ›</button>`;
      html += `<span class="page-status" aria-live="polite">${fmt(cur)} / ${fmt(totalPages)} · ${fmt(total)}</span>`;
    } else {
      html += `<span class="page-status">${esc(t("allShown"))} · ${fmt(total)}</span>`;
    }
    nav.innerHTML = html;

    const select = document.getElementById("pageSizeSelect");
    if (select) {
      select.addEventListener("change", () => {
        const value = select.value;
        state.pageSize = value === "all" ? "all" : Number(value);
        state.page = 1;
        try { localStorage.setItem("ars-page-size", String(state.pageSize)); } catch (e) {}
        syncHash();
        render();
      });
    }
    nav.querySelectorAll("[data-page]").forEach((b) => {
      b.addEventListener("click", () => {
        const p = Number(b.dataset.page);
        if (!p || p < 1 || p > totalPages || p === state.page) return;
        state.page = p;
        render();
        const section = document.querySelector(".table-section");
        if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function renderQuickFilters() {
    const bar = document.getElementById("quickFilterBar");
    if (!bar) return;
    const items = data.items;
    const nHot = items.filter((i) => (i.trend || {}).id === "hot").length;
    const nCite = items.filter((i) => i.verifies_citations).length;
    const nSkills = items.filter((i) => i.skills_count > 0).length;
    const nActive = items.filter((i) => !i.stale).length;
    const chips = [
      { key: "hotOnly", label: `${t("qfHot")} (${nHot})`, on: state.hotOnly },
      { key: "citeOnly", label: `${t("qfCite")} (${nCite})`, on: state.citeOnly },
      { key: "hasSkillsOnly", label: `${t("qfSkills")} (${nSkills})`, on: state.hasSkillsOnly },
      { key: "activeOnly", label: `${t("qfActive")} (${nActive})`, on: state.activeOnly },
    ];
    bar.innerHTML = chips.map((c) => (
      `<button type="button" class="qf-chip${c.on ? " active" : ""}" data-qf="${c.key}" aria-pressed="${c.on}">${esc(c.label)}</button>`
    )).join("") + (hasActiveFilters()
      ? `<button type="button" class="qf-chip qf-reset" id="qfResetBtn">${esc(t("qfReset"))}</button>`
      : "");
    bar.querySelectorAll("[data-qf]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const k = btn.dataset.qf;
        state[k] = !state[k];
        state.page = 1;
        render();
      });
    });
    const resetBtn = document.getElementById("qfResetBtn");
    if (resetBtn) resetBtn.addEventListener("click", resetFilters);
  }

  /* ---------- category strip (research-stage order) ---------- */
  function renderCategoryStrip() {
    const c = document.getElementById("categoryStrip");
    const counts = new Map();
    data.items.forEach((it) => {
      const cur = counts.get(it.category.id) || { category: it.category, count: 0 };
      cur.count += 1; counts.set(it.category.id, cur);
    });
    c.innerHTML = "";
    const all = document.createElement("button");
    all.className = "category-card" + (state.category === "all" ? " active" : "");
    all.innerHTML = `<strong>${fmt(data.items.length)}</strong><span>${t("allCategories")}</span>`;
    all.onclick = () => { state.category = "all"; state.page = 1; document.getElementById("categoryFilter").value = "all"; syncHash(); render(); };
    c.appendChild(all);
    // Fixed research-stage order (选题→文献→实验→写作→评审→学科→综合) instead
    // of count sorting, so the strip mirrors the actual research pipeline.
    STAGE_ORDER.forEach((catId, idx) => {
      const entry = counts.get(catId);
      if (!entry) return;
      const glyph = STAGE_GLYPHS[idx] || "";
      const card = document.createElement("button");
      card.className = "category-card" + (state.category === catId ? " active" : "");
      card.title = state.lang === "zh" ? "按科研阶段浏览" : "Browse by research stage";
      card.innerHTML = `<strong>${fmt(entry.count)}</strong><span>${glyph} ${state.lang === "zh" ? entry.category.zh : entry.category.en}</span>`;
      card.onclick = () => { state.category = catId; state.page = 1; document.getElementById("categoryFilter").value = catId; syncHash(); render(); };
      c.appendChild(card);
    });
  }

  /* ---------- stat strip ---------- */
  function renderStatStrip() {
    const c = document.getElementById("statStrip");
    const items = data.items;
    if (!items.length) { c.innerHTML = ""; return; }
    const totalStars = items.reduce((s, i) => s + i.stars, 0);
    const avg = Math.round(totalStars / items.length);
    const net7 = items.reduce((s, i) => s + (SAFE(i.star_delta_7d, 0) || 0), 0);
    const hot = items.slice().sort((a, b) => (SAFE(b.star_delta_7d, 0) || 0) - (SAFE(a.star_delta_7d, 0) || 0))[0];
    const counts = new Map();
    items.forEach((i) => counts.set(i.category.id, (counts.get(i.category.id) || 0) + 1));
    const maxC = Math.max(...counts.values(), 1);
    const catRows = STAGE_ORDER.filter((id) => counts.has(id)).map((id) => {
      const n = counts.get(id) || 0;
      const cat = (data.items.find((i) => i.category.id === id) || {}).category || { zh: id, en: id };
      const lbl = state.lang === "zh" ? cat.zh : cat.en;
      return `<div class="cat-bar-row" data-cat="${esc(id)}" role="button" tabindex="0"><span>${esc(lbl)}</span><span class="cat-bar-track"><span class="cat-bar-fill" style="width:${(n / maxC * 100).toFixed(0)}%"></span></span><b>${n}</b></div>`;
    }).join("");
    const hotName = hot ? hot.repo.split("/").pop() : "-";
    const hotDelta = hot && hot.star_delta_7d ? ` <small class="hot-delta">+${fmt(hot.star_delta_7d)}/7d</small>` : "";
    c.innerHTML = `
      <div class="stat-card"><div class="sv">${fmt(totalStars)}</div><div class="sl">${t("statTotalStars")}</div></div>
      <div class="stat-card"><div class="sv">${fmt(avg)}</div><div class="sl">${t("statAvgStars")}</div></div>
      <div class="stat-card"><div class="sv">+${fmt(net7)}</div><div class="sl">${t("statNet7d")}</div></div>
      <div class="stat-card stat-card-interactive" id="hotRepoCard" role="button" tabindex="0"><div class="sv" style="font-size:14px;line-height:1.3">${esc(hotName)}${hotDelta}</div><div class="sl">${t("statHotRepo")}</div></div>
      <div class="stat-card"><div class="cat-bar">${catRows}</div><div class="sl" style="margin-top:8px">${t("statCats")}</div></div>`;
    if (hot) {
      const hc = document.getElementById("hotRepoCard");
      if (hc) {
        hc.addEventListener("click", () => openDrawer(hot.repo));
        hc.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDrawer(hot.repo); } });
      }
    }
    c.querySelectorAll(".cat-bar-row[data-cat]").forEach((row) => {
      const pick = () => {
        state.category = row.dataset.cat;
        state.page = 1;
        const cf = document.getElementById("categoryFilter"); if (cf) cf.value = state.category;
        render();
      };
      row.addEventListener("click", pick);
      row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
  }

  /* ---------- table view ---------- */
  function renderTable() {
    const body = document.getElementById("rankingBody");
    const empty = document.getElementById("emptyState");
    const all = filteredItems();
    const { items, totalPages, startIndex } = pagedItems(all);
    updateResultCount(all.length, startIndex, startIndex + items.length);
    renderPagination(totalPages, all.length);
    empty.hidden = all.length > 0;
    body.innerHTML = "";
    items.forEach((item) => {
      const tr = document.createElement("tr");
      tr.tabIndex = 0;
      tr.dataset.repo = item.repo;
      const trendId = item.trend.id === "hot" ? "hot" : item.trend.id === "steady" ? "steady" : "rising";
      const glyph = trendId === "hot" ? "∧" : trendId === "rising" ? "↗" : "—";
      const d7 = SAFE(item.star_delta_7d, SAFE(item.star_delta_1d, 0)) || 0;
      const topics = (item.topics || []).slice(0, 3).join(", ");
      const fav = isFav(item.repo) ? "on" : "";
      const cmp = isCompared(item.repo) ? "on" : "";
      const badges = repoMetaBadges(item);
      tr.innerHTML = `
        <td class="rank-cell">${item.rank}</td>
        <td class="repo-cell">
          <a href="${esc(item.url)}" target="_blank" rel="noreferrer">${esc(item.repo)}</a>
          <span class="repo-meta">${esc(item.language || "GitHub")}${topics ? " · " + esc(topics) : ""}</span>
          ${badges ? `<span class="repo-badges">${badges}</span>` : ""}
        </td>
        <td class="stars">${fmt(item.stars)}${d7 ? `<span class="delta-chip">+${fmt(d7)}</span>` : ""}</td>
        <td><span class="trend-mark ${trendId}"><span class="glyph">${glyph}</span><span class="label">${trendName(item)}</span></span></td>
        <td class="spark-cell">${sparkline(item.repo)}</td>
        <td><span class="category-pill">${catName(item)}</span></td>
        <td class="description-cell">${esc(item.description || "")}</td>
        <td>${esc(item.last_push_date || "")}</td>
        <td class="row-actions"><button class="fav-star ${fav}" data-fav="${esc(item.repo)}" aria-label="favorite" aria-pressed="${fav === "on"}">★</button><button class="cmp-btn ${cmp}" data-cmp="${esc(item.repo)}" aria-label="compare" aria-pressed="${cmp === "on"}" title="${esc(t("compareTray"))}">⇄</button></td>`;
      tr.addEventListener("click", (e) => {
        if (e.target.closest(".fav-star") || e.target.closest(".cmp-btn") || e.target.closest("a")) return;
        openDrawer(item.repo);
      });
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDrawer(item.repo); } });
      body.appendChild(tr);
    });
    // attach favorite / compare handlers
    body.querySelectorAll(".fav-star").forEach((b) => {
      b.addEventListener("click", (e) => { e.stopPropagation(); toggleFav(b.dataset.fav); });
    });
    body.querySelectorAll(".cmp-btn").forEach((b) => {
      b.addEventListener("click", (e) => { e.stopPropagation(); toggleCompare(b.dataset.cmp); });
    });
  }

  /* ---------- card view ---------- */
  function renderCards() {
    const grid = document.getElementById("cardGrid");
    const empty = document.getElementById("emptyState");
    const all = filteredItems();
    const { items, totalPages, startIndex } = pagedItems(all);
    updateResultCount(all.length, startIndex, startIndex + items.length);
    renderPagination(totalPages, all.length);
    empty.hidden = all.length > 0;
    grid.innerHTML = "";
    items.forEach((item, idx) => {
      const d7 = SAFE(item.star_delta_7d, SAFE(item.star_delta_1d, 0)) || 0;
      const trendId = item.trend.id === "hot" ? "hot" : item.trend.id === "steady" ? "steady" : "rising";
      const glyph = trendId === "hot" ? "∧" : trendId === "rising" ? "↗" : "—";
      const rankCls = item.rank <= 3 ? "gold" : "";
      const fav = isFav(item.repo) ? "on" : "";
      const cmp = isCompared(item.repo) ? "on" : "";
      const card = document.createElement("article");
      card.className = "repo-card";
      card.style.animationDelay = (idx % 20) * 0.02 + "s";
      card.tabIndex = 0;
      card.dataset.repo = item.repo;
      card.innerHTML = `
        <div class="card-top">
          <div>
            <span class="card-rank ${rankCls}">${item.rank}</span>
          </div>
          <span class="card-actions"><button class="cmp-btn ${cmp}" data-cmp="${esc(item.repo)}" aria-label="compare" aria-pressed="${cmp === "on"}" title="${esc(t("compareTray"))}">⇄</button><button class="fav-star ${fav}" data-fav="${esc(item.repo)}" aria-label="favorite" aria-pressed="${fav === "on"}">★</button></span>
        </div>
        <a class="card-name" href="${esc(item.url)}" target="_blank" rel="noreferrer">${esc(item.repo)}</a>
        <div class="card-pills">
          <span class="trend-mark ${trendId}"><span class="glyph">${glyph}</span><span class="label">${trendName(item)}${d7 ? " +"+fmt(d7) : ""}</span></span>
          <span class="category-pill">${catName(item)}</span>
        </div>
        <div class="card-stars">${fmt(item.stars)} <small>${t("stars")}</small></div>
        <div class="card-desc">${esc(item.description || "")}</div>
        <div class="card-spark">${sparkline(item.repo, 240, 32)}</div>
        <div class="card-meta">
          <span>${esc(item.language || "GitHub")}</span>
          <span>${esc(item.last_push_date || "")}</span>
        </div>
        ${(() => { const b = repoMetaBadges(item); return b ? `<div class="repo-badges">${b}</div>` : ""; })()}`;
      card.addEventListener("click", (e) => {
        if (e.target.closest(".fav-star") || e.target.closest(".cmp-btn") || e.target.closest("a")) return;
        openDrawer(item.repo);
      });
      card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDrawer(item.repo); } });
      grid.appendChild(card);
    });
    grid.querySelectorAll(".fav-star").forEach((b) => {
      b.addEventListener("click", (e) => { e.stopPropagation(); toggleFav(b.dataset.fav); });
    });
    grid.querySelectorAll(".cmp-btn").forEach((b) => {
      b.addEventListener("click", (e) => { e.stopPropagation(); toggleCompare(b.dataset.cmp); });
    });
  }

  /* ---------- drawer ---------- */
  function toast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2200);
  }
  function copyAsMarkdown(item) {
    const d7 = SAFE(item.star_delta_7d, SAFE(item.star_delta_1d, 0)) || 0;
    const cat = state.lang === "zh" ? item.category.zh : item.category.en;
    const agents = agentBadge(item);
    const md = `| ${item.rank} | [${item.repo}](${item.url}) | ${item.stars.toLocaleString()}${d7 ? ` (+${d7})` : ""} | ${cat} | ${agents} | ${item.last_push_date || ""} |`;
    const fallback = () => { const ta = document.createElement("textarea"); ta.value = md; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast(t("toastCopied")); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(md).then(() => toast(t("toastCopied")), fallback);
    } else { fallback(); }
  }
  function drawerHistoryBlock(repo) {
    const points = (hist.series && hist.series[repo]) || [];
    if (points.length < 2) return "";
    const first = points[0], last = points[points.length - 1];
    const delta = last.stars - first.stars;
    return `<div class="drawer-field">
      <div class="lbl">${t("drHistory")} (${esc(first.date)} → ${esc(last.date)})</div>
      <div class="drawer-spark-box">
        ${sparkline(repo, 410, 56, null)}
        <div class="drawer-spark-meta"><span>${fmt(first.stars)} ★</span><span>→</span><b>${fmt(last.stars)} ★ (${delta >= 0 ? "+" : ""}${fmt(delta)})</b></div>
      </div>
    </div>`;
  }

  /* ---------- dialog focus management ---------- */
  let activeTrapRelease = null;
  let lastFocusedElement = null;
  let drawerHideTimer = null;
  let modalHideTimer = null;

  function focusablesIn(container) {
    return Array.from(
      container.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null && el.getClientRects().length > 0);
  }

  function setBackgroundInert(on) {
    ["#main", ".site-header", ".footer", ".compare-tray"].forEach((sel) => {
      const el = document.querySelector(sel);
      if (el) el.inert = on;
    });
  }

  function releaseTrap() {
    if (typeof activeTrapRelease === "function") activeTrapRelease();
    activeTrapRelease = null;
  }

  function trapFocus(container) {
    const onKey = (e) => {
      if (e.key !== "Tab") return;
      const nodes = focusablesIn(container);
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    container.addEventListener("keydown", onKey);
    return () => container.removeEventListener("keydown", onKey);
  }

  function closeDialogChrome() {
    releaseTrap();
    setBackgroundInert(false);
    document.body.classList.remove("modal-open");
  }

  function restoreFocus() {
    if (lastFocusedElement && document.contains(lastFocusedElement)) {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function openDrawer(repo) {
    const item = data.items.find((i) => i.repo === repo);
    if (!item) {
      state.repo = null;
      syncHash();
      return;
    }
    state.repo = repo;
    const d7 = SAFE(item.star_delta_7d, 0) || 0;
    const d1 = SAFE(item.star_delta_1d, 0) || 0;
    const d30 = SAFE(item.star_delta_30d, d7);
    const lic = (item.license && (item.license.name || item.license.spdx_id)) || "-";
    const topics = (item.topics || []).map((tp) => `<span class="topic-chip">${esc(tp)}</span>`).join("");
    const sigs = (item.precision_signals || []).map((s) => `<span class="sig-tag">${esc(s)}</span>`).join("");
    const suggestUrl = `https://github.com/kael-odin/awesome-academic-research-skills/issues/new?title=${encodeURIComponent("Recommend: " + item.repo)}&body=${encodeURIComponent("I'd like to recommend **" + item.repo + "** (" + item.url + ") for inclusion.\n\nReason: \n")}`;
    const foot = [
      `<a class="data-link" href="${esc(item.url)}" target="_blank" rel="noreferrer">${t("drOpenRepo")} ↗</a>`,
      item.homepage ? `<a class="data-link" href="${esc(item.homepage)}" target="_blank" rel="noreferrer">${t("drHomepage")} ↗</a>` : "",
      `<button class="data-link" type="button" id="copyInstallBtn" title="${esc(installCommand(item.repo))}">${t("copyInstall")}</button>`,
      `<button class="data-link" type="button" id="copyMdBtn">${t("drCopyMd")}</button>`,
      `<a class="data-link" href="${esc(suggestUrl)}" target="_blank" rel="noreferrer">${t("drSuggest")} ↗</a>`,
    ].join("");
    document.getElementById("drawerEyebrow").textContent = `${t("drEyebrow")} #${item.rank} · ${catName(item)}`;
    document.getElementById("drawerTitle").textContent = item.repo;
    const drawerBadges = repoMetaBadges(item);
    document.getElementById("drawerBody").innerHTML = `
      <div class="drawer-field"><div class="lbl">${t("drDescription")}</div><div class="val serif">${esc(item.description || "")}</div></div>
      ${drawerBadges ? `<div class="repo-badges" style="margin:0 0 14px 0">${drawerBadges}</div>` : ""}
      <div class="stat-row">
        <div class="sb"><div class="n">${fmt(item.stars)}</div><div class="k">${t("stars")}</div></div>
        <div class="sb"><div class="n">+${fmt(d7)}</div><div class="k">${t("drDelta7d")}</div></div>
        <div class="sb"><div class="n">+${fmt(d30)}</div><div class="k">${t("drDelta30d")}</div></div>
        <div class="sb"><div class="n">${item.skills_count === undefined || item.skills_count === null ? "-" : fmt(item.skills_count)}</div><div class="k">${t("skillsCount")}</div></div>
      </div>
      ${drawerHistoryBlock(item.repo)}
      <div class="drawer-field"><div class="lbl">${t("drAgent")}</div><div class="agent-chips">${agentChips(item)}</div></div>
      <div class="drawer-field"><div class="lbl">${t("drTopics")}</div><div class="drawer-topics">${topics || "-"}</div></div>
      <div class="drawer-field"><div class="lbl">${t("drSignals")}</div><div class="sig-list">${sigs || "-"}</div></div>
      <hr class="drawer-divider" />
      <div class="stat-row">
        <div class="sb"><div class="n">${fmt(SAFE(item.forks,0))}</div><div class="k">${t("drForks")}</div></div>
        <div class="sb"><div class="n">${fmt(SAFE(item.open_issues,0))}</div><div class="k">${t("drIssues")}</div></div>
        <div class="sb"><div class="n" style="font-size:12px">${esc(lic)}</div><div class="k">${t("drLicense")}</div></div>
      </div>
      <div class="drawer-field"><div class="lbl">${t("drLanguage")}</div><div class="val">${esc(item.language || "-")}</div></div>
      <div class="drawer-field"><div class="lbl">${t("drCreated")}</div><div class="val">${esc(item.created_date || "-")}</div></div>
      <div class="drawer-field"><div class="lbl">${t("drPushed")}</div><div class="val">${esc(item.last_push_date || "-")}</div></div>
      <div class="drawer-field"><div class="lbl">${t("drTrend")}</div><div class="val">${fmt(item.trend_score)} · +${fmt(d1)}/day</div></div>`;
    document.getElementById("drawerFoot").innerHTML = foot;
    const copyBtn = document.getElementById("copyMdBtn");
    if (copyBtn) copyBtn.addEventListener("click", () => copyAsMarkdown(item));
    const installBtn = document.getElementById("copyInstallBtn");
    if (installBtn) installBtn.addEventListener("click", () => copyInstall(item));
    const drawer = document.getElementById("drawer");
    lastFocusedElement = document.activeElement;
    if (drawerHideTimer) { clearTimeout(drawerHideTimer); drawerHideTimer = null; }
    drawer.hidden = false;
    // Force a reflow so the transform transition starts from the closed state,
    // then focus synchronously: the drawer is visible now, so focus cannot fail.
    void drawer.offsetHeight;
    drawer.classList.add("open");
    document.body.classList.add("modal-open");
    setBackgroundInert(true);
    document.getElementById("drawerClose").focus();
    releaseTrap();
    activeTrapRelease = trapFocus(drawer);
    syncHash();
  }
  function closeDrawer() {
    if (state.repo) {
      state.repo = null;
      syncHash();
    }
    const drawer = document.getElementById("drawer");
    drawer.classList.remove("open");
    closeDialogChrome();
    drawerHideTimer = setTimeout(() => { drawer.hidden = true; drawerHideTimer = null; }, 280);
    restoreFocus();
  }

  /* ---------- view switching ---------- */
  function setView(v) {
    state.view = v;
    localStorage.setItem("ars-view", v);
    document.querySelectorAll(".view-button").forEach((b) => {
      const on = b.dataset.view === v;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    const table = document.getElementById("rankingTable");
    const cards = document.getElementById("cardGrid");
    const wrap = document.getElementById("rankingView");
    table.hidden = v !== "table";
    cards.hidden = v !== "card";
    if (wrap) wrap.classList.toggle("table-mode", v === "table");
    syncHash();
    render();
  }

  /* ---------- URL hash state ---------- */
  function syncHash() {
    const p = new URLSearchParams();
    const defaultLang = window.ARS_DEFAULT_LANG || "zh";
    if (state.query) p.set("q", state.query);
    if (state.category !== "all") p.set("cat", state.category);
    if (state.agent !== "all") p.set("agent", state.agent);
    if (state.sort !== "rank") p.set("sort", state.sort);
    if (state.pageSize !== PAGE_SIZE) p.set("per", String(state.pageSize));
    if (state.view !== "table") p.set("view", state.view);
    if (state.lang !== defaultLang) p.set("lang", state.lang);
    if (state.theme !== "light") p.set("theme", state.theme);
    if (state.favOnly) p.set("fav", "1");
    if (state.hotOnly) p.set("hot", "1");
    if (state.citeOnly) p.set("cite", "1");
    if (state.hasSkillsOnly) p.set("sk", "1");
    if (state.activeOnly) p.set("act", "1");
    if (state.repo) p.set("repo", state.repo);
    const h = p.toString();
    history.replaceState(null, "", h ? "#" + h : location.pathname);
  }
  function readHash() {
    const m = new URLSearchParams(location.hash.slice(1));
    state.query = m.get("q") || "";
    state.category = m.get("cat") || "all";
    state.agent = m.get("agent") || "all";
    state.sort = m.get("sort") || "rank";
    if (m.has("per")) {
      const per = m.get("per");
      state.pageSize = per === "all" ? "all" : PAGE_SIZES.includes(Number(per)) ? Number(per) : PAGE_SIZE;
    }
    if (m.has("view")) state.view = m.get("view");
    if (m.has("lang")) state.lang = m.get("lang");
    if (m.has("theme")) state.theme = m.get("theme");
    state.favOnly = m.get("fav") === "1";
    state.hotOnly = m.get("hot") === "1";
    state.citeOnly = m.get("cite") === "1";
    state.hasSkillsOnly = m.get("sk") === "1";
    state.activeOnly = m.get("act") === "1";
    state.repo = m.get("repo");
    // reflect into controls
    const si = document.getElementById("searchInput"); if (si) si.value = state.query;
    const cf = document.getElementById("categoryFilter"); if (cf) cf.value = state.category;
    const af = document.getElementById("agentFilter"); if (af) af.value = state.agent;
    const ss = document.getElementById("sortSelect"); if (ss) ss.value = state.sort;
  }

  /* ---------- category filter ---------- */
  function populateCategoryFilter() {
    const select = document.getElementById("categoryFilter");
    const cats = new Map();
    data.items.forEach((it) => cats.set(it.category.id, it.category));
    Array.from(cats.values()).sort((a, b) => a.en.localeCompare(b.en)).forEach((c) => {
      const o = document.createElement("option");
      o.value = c.id; o.dataset.zh = c.zh; o.dataset.en = c.en;
      o.textContent = state.lang === "zh" ? c.zh : c.en;
      select.appendChild(o);
    });
  }
  function syncCategoryLabels() {
    document.querySelectorAll("#categoryFilter option").forEach((o) => {
      o.textContent = o.value === "all" ? t("allCategories") : (state.lang === "zh" ? o.dataset.zh : o.dataset.en);
    });
  }

  /* ---------- agent platform filter ---------- */
  function populateAgentFilter() {
    const select = document.getElementById("agentFilter");
    if (!select) return;
    const current = state.agent;
    // Count per platform so the dropdown reflects what's actually available.
    const counts = new Map();
    data.items.forEach((it) => detectAgents(it).forEach((id) => counts.set(id, (counts.get(id) || 0) + 1)));
    select.innerHTML = `<option value="all">${t("allAgents")}</option>`;
    AGENT_PLATFORMS.filter((p) => counts.has(p.id)).forEach((p) => {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = `${p.label} (${counts.get(p.id)})`;
      select.appendChild(o);
    });
    if (current !== "all" && !Array.from(select.options).some((o) => o.value === current)) {
      state.agent = "all";
    }
    select.value = state.agent;
  }

  /* ---------- hero table-of-contents ---------- */
  function renderToc() {
    const list = document.getElementById("tocList");
    if (!list) return;
    const counts = new Map();
    let totalStars = 0;
    data.items.forEach((it) => {
      counts.set(it.category.id, (counts.get(it.category.id) || 0) + 1);
      totalStars += it.stars || 0;
    });
    // Render categories in research-stage order and make each row clickable to filter.
    const seen = STAGE_ORDER.filter((id) => counts.has(id)).map((id) => [id, counts.get(id)]);
    list.innerHTML = seen.map(([id, n], i) => {
      const cat = (data.items.find((it) => it.category.id === id) || {}).category || { zh: id, en: id };
      const label = state.lang === "zh" ? cat.zh : cat.en;
      const active = state.category === id ? " active" : "";
      return `<div class="toc-row${active}" data-toc-cat="${esc(id)}" role="button" tabindex="0">
        <span class="num">${String(i + 1).padStart(2, "0")}</span>
        <span class="name">${esc(label)}</span>
        <span class="leader"></span>
        <span class="count">${fmt(n)}</span>
      </div>`;
    }).join("");
    list.querySelectorAll(".toc-row[data-toc-cat]").forEach((row) => {
      const pick = () => {
        const picked = row.dataset.tocCat;
        state.category = state.category === picked ? "all" : picked;
        state.page = 1;
        const cf = document.getElementById("categoryFilter"); if (cf) cf.value = state.category;
        render();
        const mainEl = document.getElementById("main");
        if (mainEl) mainEl.scrollIntoView({ behavior: "smooth", block: "start" });
      };
      row.addEventListener("click", pick);
      row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    });
    document.getElementById("tocRepos").textContent = fmt(data.items.length);
    document.getElementById("tocStars").textContent = fmt(totalStars);
  }

  /* ---------- masthead (issue number + date) ---------- */
  function renderMasthead() {
    const gen = (data.metadata.generated_at || "").slice(0, 10);
    document.getElementById("mastheadDate").textContent = gen || "—";
    // Issue number = days since a fixed epoch, so it increments daily and
    // reads like a journal issue (No.207). Epoch chosen from repo start.
    const epoch = Date.UTC(2026, 5, 30); // 2026-06-30
    const now = gen ? Date.parse(gen) : Date.now();
    const issue = Math.max(1, Math.floor((now - epoch) / 86400000) + 1);
    document.getElementById("mastheadIssue").textContent = "No." + issue;
    document.getElementById("tocUpdated").textContent = gen || "—";
  }

  /* ---------- summary ---------- */
  function renderSummary() {
    renderMasthead();
  }

  /* ---------- JSON-LD ---------- */
  function renderLdJson() {
    const el = document.getElementById("ld-json");
    if (!el) return;
    const top = data.items.slice(0, 20);
    const pageUrl = window.ARS_DEFAULT_LANG === "en"
      ? "https://kael-odin.github.io/awesome-academic-research-skills/en/"
      : "https://kael-odin.github.io/awesome-academic-research-skills/";
    const payload = {
      "@context": "https://schema.org",
      "@type": "ItemList",
      "name": "Awesome Academic Research Skills",
      "description": "Daily ranking of academic & research agent skills on GitHub.",
      "url": pageUrl,
      "itemListElement": top.map((it, i) => ({
        "@type": "ListItem",
        "position": i + 1,
        "name": it.repo,
        "url": it.url,
      })),
    };
    el.textContent = JSON.stringify(payload);
  }

  /* ---------- master render ---------- */
  function render() {
    syncCategoryLabels();
    renderSummary();
    renderToc();
    renderStatStrip();
    renderCategoryStrip();
    renderQuickFilters();
    if (state.view === "card") { renderCards(); } else { renderTable(); }
    renderLdJson();
    updateFavUI();
    syncHash();
  }

  /* ---------- events ---------- */
  function wire() {
    document.querySelectorAll(".lang-button").forEach((b) => b.addEventListener("click", () => setLanguage(b.dataset.lang, true)));
    document.getElementById("themeToggle").addEventListener("click", toggleTheme);
    document.querySelectorAll(".view-button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
    document.getElementById("favToggle").addEventListener("click", () => { state.favOnly = !state.favOnly; state.page = 1; updateFavUI(); syncHash(); render(); });
    document.getElementById("searchInput").addEventListener("input", (e) => {
      state.query = e.target.value;
      state.page = 1;
      renderQuickFilters();
      if (state.view === "card") renderCards(); else renderTable();
      syncHash();
    });
    document.getElementById("categoryFilter").addEventListener("change", (e) => { state.category = e.target.value; state.page = 1; render(); });
    document.getElementById("agentFilter").addEventListener("change", (e) => { state.agent = e.target.value; state.page = 1; syncHash(); render(); });
    document.getElementById("sortSelect").addEventListener("change", (e) => { state.sort = e.target.value; state.page = 1; render(); });
    document.getElementById("drawerClose").addEventListener("click", closeDrawer);
    document.getElementById("drawerScrim").addEventListener("click", closeDrawer);
    document.getElementById("compareOpen").addEventListener("click", openCompareModal);
    document.getElementById("compareClear").addEventListener("click", clearCompare);
    document.getElementById("compareClose").addEventListener("click", closeCompareModal);
    document.getElementById("compareScrim").addEventListener("click", closeCompareModal);
    document.getElementById("exportFav").addEventListener("click", () => {
      const favs = data.items.filter((i) => isFav(i.repo)).map((i) => ({ repo: i.repo, stars: i.stars, url: i.url, category: i.category.en }));
      const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), favorites: favs }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "ars-favorites.json";
      a.click();
      URL.revokeObjectURL(a.href);
    });
    window.addEventListener("hashchange", () => {
      const prevLang = state.lang, prevTheme = state.theme, prevRepo = state.repo;
      readHash();
      if (state.theme !== prevTheme) { applyTheme(); localStorage.setItem("ars-theme", state.theme); }
      if (state.lang !== prevLang) { setLanguage(state.lang); return; }
      if (state.repo !== prevRepo) {
        if (state.repo) openDrawer(state.repo);
        else closeDrawer();
      }
      // setView re-renders; calling render() here too would render twice.
      setView(state.view);
    });

    document.addEventListener("keydown", (e) => {
      const tag = (e.target.tagName || "").toLowerCase();
      const typing = tag === "input" || tag === "select" || tag === "textarea";
      const drawerEl = document.getElementById("drawer");
      const modalEl = document.getElementById("compareModal");
      if (e.key === "Escape") {
        if (modalEl && !modalEl.hidden) { closeCompareModal(); return; }
        if (drawerEl && drawerEl.classList.contains("open")) { closeDrawer(); return; }
        return;
      }
      // While a dialog is open, keep global shortcuts from acting on the page behind it.
      if ((drawerEl && drawerEl.classList.contains("open")) || (modalEl && !modalEl.hidden)) return;
      if (typing) return;
      if (e.key === "/") { e.preventDefault(); document.getElementById("searchInput").focus(); }
      else if (e.key === "t") toggleTheme();
      else if (e.key === "l") setLanguage(state.lang === "zh" ? "en" : "zh", true);
      else if (e.key === "v") setView(state.view === "table" ? "card" : "table");
      else if (e.key === "f") { state.favOnly = !state.favOnly; state.page = 1; updateFavUI(); syncHash(); render(); }
    });
  }

  /* ---------- init ---------- */
  readHash();
  applyTheme();
  window.addEventListener("load", () => document.documentElement.classList.remove("preload"));
  populateCategoryFilter();
  populateAgentFilter();
  wire();
  setView(state.view);
  setLanguage(state.lang);
  renderCompareTray();
  // Deep link (#repo=owner/name) → open the drawer after first render.
  if (state.repo) openDrawer(state.repo);
})();
