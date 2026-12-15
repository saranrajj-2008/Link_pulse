const IS_LOCAL_HOST =
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1";

const API_BASE =
  window.location.protocol === "file:" ||
  (IS_LOCAL_HOST && window.location.port && window.location.port !== "5000")
    ? "http://127.0.0.1:5000"
    : "";

const DISPLAY_ORIGIN = API_BASE || window.location.origin;
const DISPLAY_HOST = DISPLAY_ORIGIN.replace(/^https?:\/\//, "").replace(/\/$/, "");

const VIEW_META = {
  overview: {
    title: "Overview",
    welcome:
      "Welcome back — track short links, HTTP 307 redirects, and privacy-safe visitor analytics."
  },
  links: {
    title: "My Links",
    welcome: "Manage all shortened links, test redirects, and review traffic totals."
  },
  analytics: {
    title: "Analytics",
    welcome: "Inspect visitor fingerprints, browser & OS breakdowns, and individual click logs."
  },
  health: {
    title: "Link Health",
    welcome: "Verify Flask backend availability, response latency, and active redirect routes."
  },
  settings: {
    title: "Settings",
    welcome: "Configure interface preferences and review LinkPulse privacy guarantees."
  }
};

const CHART_COLORS = [
  "#7C3AED",
  "#A78BFA",
  "#22C55E",
  "#38BDF8",
  "#F59E0B",
  "#EC4899"
];

// Shell & Navigation Elements
const appShell = document.getElementById("app-shell");
const sidebarToggleBtn = document.getElementById("sidebar-toggle");
const mobileMenuBtn = document.getElementById("mobile-menu-btn");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const navButtons = document.querySelectorAll(".nav-item[data-section]");
const viewSections = document.querySelectorAll(".view-section[data-view]");
const pageTitleEl = document.getElementById("page-title");
const pageWelcomeEl = document.getElementById("page-welcome");
const navLinksCount = document.getElementById("nav-links-count");

// Header Search & Status
const globalSearchInput = document.getElementById("global-search");
const appStatusPill = document.getElementById("app-status-pill");
const appStatusText = document.getElementById("app-status-text");

// Overview KPIs
const overviewTotalClicks = document.getElementById("overview-total-clicks");
const overviewUniqueVisitors = document.getElementById("overview-unique-visitors");
const overviewTotalLinks = document.getElementById("overview-total-links");
const overviewClicksSub = document.getElementById("overview-clicks-sub");
const overviewLinksSub = document.getElementById("overview-links-sub");

// Shorten Form Elements
const shortenForm = document.getElementById("shorten-form");
const destInput = document.getElementById("destination-url");
const customCodeInput = document.getElementById("custom-code");
const shortenSubmitBtn = document.getElementById("shorten-submit-btn");
const shortHostPrefix = document.getElementById("short-host-prefix");
const shortenError = document.getElementById("shorten-error");
const shortenSuccess = document.getElementById("shorten-success");
const createdShortLink = document.getElementById("created-short-link");
const copyLinkBtn = document.getElementById("copy-link-btn");
const inspectCreatedBtn = document.getElementById("inspect-created-btn");

// Inspect Forms & Quick Picks
const checkForm = document.getElementById("check-form");
const checkTargetInput = document.getElementById("check-target");
const checkError = document.getElementById("check-error");
const quickPicksList = document.getElementById("quick-picks-list");
const analyticsCheckForm = document.getElementById("analytics-check-form");
const analyticsCheckTarget = document.getElementById("analytics-check-target");
const analyticsCheckError = document.getElementById("analytics-check-error");
const analyticsQuickPicks = document.getElementById("analytics-quick-picks");

// Analytics Elements
const analyticsEmptyPrompt = document.getElementById("analytics-empty-prompt");
const analyticsPanel = document.getElementById("analytics-panel");
const analyticsHeading = document.getElementById("analytics-heading");
const analyticsMeta = document.getElementById("analytics-meta");
const analyticsCopyBtn = document.getElementById("analytics-copy-btn");
const refreshAnalyticsBtn = document.getElementById("refresh-analytics-btn");
const kpiTotalClicks = document.getElementById("kpi-total-clicks");
const kpiUniqueVisitors = document.getElementById("kpi-unique-visitors");
const kpiCreatedAt = document.getElementById("kpi-created-at");
const breakdownPills = document.getElementById("breakdown-pills");
const browserChartContainer = document.getElementById("browser-chart-container");
const osChartContainer = document.getElementById("os-chart-container");
const timelineChartContainer = document.getElementById("timeline-chart-container");
const clicksTableContainer = document.getElementById("clicks-table-container");
const clicksTbody = document.getElementById("clicks-tbody");
const noClicksMsg = document.getElementById("no-clicks-msg");

// Tables & Buttons
const reloadLinksBtn = document.getElementById("reload-links-btn");
const viewAllLinksBtn = document.getElementById("view-all-links-btn");
const recentTableWrap = document.getElementById("recent-table-wrap");
const recentLinksTbody = document.getElementById("recent-links-tbody");
const recentEmpty = document.getElementById("recent-empty");

const linksReloadBtn = document.getElementById("links-reload-btn");
const linksCreateBtn = document.getElementById("links-create-btn");
const linksFilterSummary = document.getElementById("links-filter-summary");
const clearSearchBtn = document.getElementById("clear-search-btn");
const allLinksTableWrap = document.getElementById("all-links-table-wrap");
const allLinksTbody = document.getElementById("all-links-tbody");
const allLinksEmpty = document.getElementById("all-links-empty");

// Health & Settings
const healthStatusValue = document.getElementById("health-status-value");
const healthLatencyText = document.getElementById("health-latency-text");
const healthActiveLinks = document.getElementById("health-active-links");
const healthClickedLinks = document.getElementById("health-clicked-links");
const healthEndpointBadge = document.getElementById("health-endpoint-badge");
const recheckHealthBtn = document.getElementById("recheck-health-btn");

const compactSidebarCheckbox = document.getElementById("setting-compact-sidebar");
const settingApiBase = document.getElementById("setting-api-base");
const chartTooltip = document.getElementById("chart-tooltip");
const toastContainer = document.getElementById("toast-container");

let cachedLinks = [];
let activeInspectCode = "";
let activeShortUrl = "";

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3000);
}

function showError(el, message) {
  el.textContent = message;
  el.classList.add("visible");
}

function hideEl(el) {
  el.classList.remove("visible");
}

function showTooltip(event, text) {
  chartTooltip.textContent = text;
  chartTooltip.classList.remove("hidden");
  const offset = 12;
  chartTooltip.style.left = `${event.clientX + offset}px`;
  chartTooltip.style.top = `${event.clientY - 28}px`;
}

function hideTooltip() {
  chartTooltip.classList.add("hidden");
}

function formatUtcTimestamp(isoString) {
  if (!isoString) return "—";
  return isoString.replace("T", " ").replace("+00:00", " UTC");
}

async function parseApiResponse(res) {
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  await res.text();
  return { error: `Server error (HTTP ${res.status}).` };
}

function createCell(text, className = "", title = "") {
  const td = document.createElement("td");
  td.textContent = text;
  if (className) td.className = className;
  if (title) td.title = title;
  return td;
}

async function copyText(value, triggerBtn = null, defaultLabel = "Copy") {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    showToast("Short URL copied to clipboard.", "success");
    if (triggerBtn) {
      triggerBtn.textContent = "Copied!";
      setTimeout(() => {
        triggerBtn.textContent = defaultLabel;
      }, 1500);
    }
  } catch (_err) {
    showToast("Could not access clipboard.", "error");
    if (triggerBtn) {
      triggerBtn.textContent = "Failed";
      setTimeout(() => {
        triggerBtn.textContent = defaultLabel;
      }, 1500);
    }
  }
}

function switchSection(sectionName) {
  const meta = VIEW_META[sectionName] || VIEW_META.overview;
  pageTitleEl.textContent = meta.title;
  pageWelcomeEl.textContent = meta.welcome;

  navButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.section === sectionName);
  });

  viewSections.forEach((sec) => {
    sec.classList.toggle("active", sec.dataset.view === sectionName);
  });

  appShell.classList.remove("mobile-nav-open");

  if (sectionName === "health") {
    checkHealth();
  }
}

function setSidebarCollapsed(collapsed) {
  appShell.classList.toggle("sidebar-collapsed", collapsed);
  sidebarToggleBtn.setAttribute("aria-expanded", String(!collapsed));
  compactSidebarCheckbox.checked = collapsed;
  try {
    localStorage.setItem("linkpulse_sidebar_collapsed", collapsed ? "1" : "0");
  } catch (_err) {
    // Ignore storage restrictions
  }
}

function renderLinkRows(tbodyEl, links) {
  tbodyEl.replaceChildren();

  for (const item of links) {
    const tr = document.createElement("tr");

    // Short URL cell
    const shortTd = document.createElement("td");
    const a = document.createElement("a");
    a.href = item.short_url;
    a.target = "_blank";
    a.rel = "noopener";
    a.className = "short-result-link mono";
    a.textContent = "/" + item.short_code;
    a.title = item.short_url;
    a.addEventListener("click", () => {
      setTimeout(() => {
        loadRecentLinks();
        if (activeInspectCode === item.short_code) {
          inspectLink(item.short_code, false);
        }
      }, 650);
    });
    shortTd.appendChild(a);
    tr.appendChild(shortTd);

    // Destination URL
    tr.appendChild(createCell(item.original_url, "truncate", item.original_url));

    // Total clicks pill
    const clicksTd = document.createElement("td");
    const clicksPill = document.createElement("span");
    clicksPill.className = `metric-pill ${item.total_clicks > 0 ? "active-hits" : ""}`;
    clicksPill.textContent = String(item.total_clicks);
    clicksTd.appendChild(clicksPill);
    tr.appendChild(clicksTd);

    // Unique visitors
    tr.appendChild(createCell(String(item.unique_visitors)));

    // Created date
    tr.appendChild(
      createCell(formatUtcTimestamp(item.created_at), "mono", item.created_at)
    );

    // Actions (Copy + Inspect)
    const actionTd = document.createElement("td");
    const actionRow = document.createElement("div");
    actionRow.className = "row";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-secondary btn-sm";
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", () => copyText(item.short_url, copyBtn, "Copy"));

    const inspectBtn = document.createElement("button");
    inspectBtn.type = "button";
    inspectBtn.className = "btn btn-ghost btn-sm";
    inspectBtn.textContent = "Inspect";
    inspectBtn.addEventListener("click", () => {
      checkTargetInput.value = item.short_url;
      analyticsCheckTarget.value = item.short_url;
      inspectLink(item.short_code, true);
    });

    actionRow.appendChild(copyBtn);
    actionRow.appendChild(inspectBtn);
    actionTd.appendChild(actionRow);
    tr.appendChild(actionTd);

    tbodyEl.appendChild(tr);
  }
}

function renderQuickPicks(containerEl, links, switchToAnalytics = false) {
  containerEl.replaceChildren();
  if (!links.length) {
    const emptyNote = document.createElement("span");
    emptyNote.className = "muted-note";
    emptyNote.textContent = "Create or load a link to inspect it here.";
    containerEl.appendChild(emptyNote);
    return;
  }

  for (const item of links.slice(0, 6)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quick-pick-btn";
    btn.textContent = `/${item.short_code} (${item.total_clicks})`;
    btn.title = item.original_url;
    btn.addEventListener("click", () => {
      checkTargetInput.value = item.short_url;
      analyticsCheckTarget.value = item.short_url;
      inspectLink(item.short_code, switchToAnalytics);
    });
    containerEl.appendChild(btn);
  }
}

function applyLinksViews() {
  const query = globalSearchInput.value.trim().toLowerCase();
  const filtered = query
    ? cachedLinks.filter(
        (item) =>
          item.short_code.toLowerCase().includes(query) ||
          item.original_url.toLowerCase().includes(query)
      )
    : cachedLinks;

  // Overview table shows top 6 recent links (or filtered matches)
  const overviewSlice = filtered.slice(0, 6);
  if (overviewSlice.length === 0) {
    recentTableWrap.classList.add("hidden");
    recentEmpty.classList.remove("hidden");
    recentEmpty.textContent = query
      ? `No links match "${query}".`
      : "No links created yet.";
  } else {
    recentEmpty.classList.add("hidden");
    recentTableWrap.classList.remove("hidden");
    renderLinkRows(recentLinksTbody, overviewSlice);
  }

  // My Links table shows all matching links
  linksFilterSummary.textContent = query
    ? `Showing ${filtered.length} of ${cachedLinks.length} links for "${query}"`
    : `Showing ${filtered.length} tracked links`;
  clearSearchBtn.classList.toggle("hidden", !query);

  if (filtered.length === 0) {
    allLinksTableWrap.classList.add("hidden");
    allLinksEmpty.classList.remove("hidden");
  } else {
    allLinksEmpty.classList.add("hidden");
    allLinksTableWrap.classList.remove("hidden");
    renderLinkRows(allLinksTbody, filtered);
  }
}

function updateOverviewMetrics(links) {
  const totalLinks = links.length;
  const totalClicks = links.reduce((sum, item) => sum + (item.total_clicks || 0), 0);
  const totalUnique = links.reduce(
    (sum, item) => sum + (item.unique_visitors || 0),
    0
  );
  const linksWithClicks = links.filter((item) => item.total_clicks > 0).length;

  overviewTotalClicks.textContent = String(totalClicks);
  overviewUniqueVisitors.textContent = String(totalUnique);
  overviewTotalLinks.textContent = String(totalLinks);

  overviewClicksSub.textContent =
    totalLinks > 0
      ? `Across ${totalLinks} tracked short link${totalLinks === 1 ? "" : "s"}`
      : "No tracked links yet";
  overviewLinksSub.textContent =
    totalLinks > 0
      ? `Latest: /${links[0].short_code}`
      : "Stored in linkpulse.db";

  navLinksCount.textContent = String(totalLinks);
  healthActiveLinks.textContent = String(totalLinks);
  healthClickedLinks.textContent = String(linksWithClicks);
}

async function loadRecentLinks() {
  try {
    const res = await fetch(`${API_BASE}/api/links`);
    if (!res.ok) throw new Error("Failed to load links");
    const data = await parseApiResponse(res);
    cachedLinks = data.links || [];

    updateOverviewMetrics(cachedLinks);
    applyLinksViews();
    renderQuickPicks(quickPicksList, cachedLinks, true);
    renderQuickPicks(analyticsQuickPicks, cachedLinks, false);
  } catch (_err) {
    // Keep UI resilient if API is momentarily unreachable
  }
}

function countByKey(items, key) {
  const counts = {};
  for (const item of items) {
    const label = item[key] || "Unknown";
    counts[label] = (counts[label] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

function renderDonutChart(containerEl, entries, total) {
  containerEl.replaceChildren();
  if (!entries.length || total === 0) {
    const msg = document.createElement("div");
    msg.className = "empty-state";
    msg.textContent = "No browser data recorded yet.";
    containerEl.appendChild(msg);
    return;
  }

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 120 120");
  svg.setAttribute("class", "donut-svg");

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const track = document.createElementNS(svgNS, "circle");
  track.setAttribute("cx", "60");
  track.setAttribute("cy", "60");
  track.setAttribute("r", String(radius));
  track.setAttribute("fill", "none");
  track.setAttribute("stroke", "rgba(255,255,255,0.06)");
  track.setAttribute("stroke-width", "14");
  svg.appendChild(track);

  const legend = document.createElement("div");
  legend.className = "chart-legend";

  entries.forEach(([label, count], idx) => {
    const color = CHART_COLORS[idx % CHART_COLORS.length];
    const pct = Math.round((count / total) * 100);
    const dash = (count / total) * circumference;

    const seg = document.createElementNS(svgNS, "circle");
    seg.setAttribute("cx", "60");
    seg.setAttribute("cy", "60");
    seg.setAttribute("r", String(radius));
    seg.setAttribute("fill", "none");
    seg.setAttribute("stroke", color);
    seg.setAttribute("stroke-width", "14");
    seg.setAttribute("stroke-dasharray", `${dash} ${circumference - dash}`);
    seg.setAttribute("stroke-dashoffset", String(-offset));
    seg.setAttribute("transform", "rotate(-90 60 60)");
    seg.setAttribute("class", "donut-segment");
    seg.addEventListener("mousemove", (e) =>
      showTooltip(e, `${label}: ${count} click${count === 1 ? "" : "s"} (${pct}%)`)
    );
    seg.addEventListener("mouseleave", hideTooltip);
    svg.appendChild(seg);

    offset += dash;

    const item = document.createElement("div");
    item.className = "legend-item";
    const left = document.createElement("div");
    left.className = "legend-left";
    const swatch = document.createElement("span");
    swatch.className = "legend-swatch";
    swatch.style.background = color;
    const text = document.createElement("span");
    text.textContent = label;
    left.appendChild(swatch);
    left.appendChild(text);

    const val = document.createElement("span");
    val.className = "legend-val";
    val.textContent = `${count} (${pct}%)`;
    item.appendChild(left);
    item.appendChild(val);
    legend.appendChild(item);
  });

  const centerText = document.createElementNS(svgNS, "text");
  centerText.setAttribute("x", "60");
  centerText.setAttribute("y", "64");
  centerText.setAttribute("text-anchor", "middle");
  centerText.setAttribute("fill", "#F8FAFC");
  centerText.setAttribute("font-size", "16");
  centerText.setAttribute("font-weight", "700");
  centerText.textContent = String(total);
  svg.appendChild(centerText);

  containerEl.appendChild(svg);
  containerEl.appendChild(legend);
}

function renderHorizontalBars(containerEl, entries, total) {
  containerEl.replaceChildren();
  if (!entries.length || total === 0) {
    const msg = document.createElement("div");
    msg.className = "empty-state";
    msg.textContent = "No OS data recorded yet.";
    containerEl.appendChild(msg);
    return;
  }

  for (const [label, count] of entries) {
    const pct = Math.round((count / total) * 100);
    const wrap = document.createElement("div");

    const head = document.createElement("div");
    head.className = "bar-item-head";
    const nameSpan = document.createElement("span");
    nameSpan.textContent = label;
    const valSpan = document.createElement("span");
    valSpan.className = "legend-val";
    valSpan.textContent = `${count} (${pct}%)`;
    head.appendChild(nameSpan);
    head.appendChild(valSpan);

    const track = document.createElement("div");
    track.className = "bar-track";
    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.width = `${Math.max(pct, 4)}%`;
    fill.addEventListener("mousemove", (e) =>
      showTooltip(e, `${label}: ${count} click${count === 1 ? "" : "s"} (${pct}%)`)
    );
    fill.addEventListener("mouseleave", hideTooltip);
    track.appendChild(fill);

    wrap.appendChild(head);
    wrap.appendChild(track);
    containerEl.appendChild(wrap);
  }
}

function renderTimelineChart(containerEl, clicks) {
  containerEl.replaceChildren();
  if (!clicks.length) {
    const msg = document.createElement("div");
    msg.className = "empty-state";
    msg.textContent = "Click timeline will appear once clicks are recorded.";
    containerEl.appendChild(msg);
    return;
  }

  const dailyCounts = {};
  for (const click of clicks) {
    const dateKey = (click.clicked_at || "").slice(0, 10) || "Unknown";
    dailyCounts[dateKey] = (dailyCounts[dateKey] || 0) + 1;
  }

  const sortedDays = Object.entries(dailyCounts).sort((a, b) =>
    a[0].localeCompare(b[0])
  );
  const maxVal = Math.max(...sortedDays.map((d) => d[1]), 1);

  const barsRow = document.createElement("div");
  barsRow.className = "timeline-bars";

  for (const [day, count] of sortedDays) {
    const col = document.createElement("div");
    col.className = "timeline-col";

    const countEl = document.createElement("span");
    countEl.className = "timeline-count";
    countEl.textContent = String(count);

    const bar = document.createElement("div");
    bar.className = "timeline-bar";
    const heightPct = Math.round((count / maxVal) * 95);
    bar.style.height = `${Math.max(heightPct, 10)}px`;
    bar.addEventListener("mousemove", (e) =>
      showTooltip(e, `${day} (UTC): ${count} click${count === 1 ? "" : "s"}`)
    );
    bar.addEventListener("mouseleave", hideTooltip);

    const labelEl = document.createElement("span");
    labelEl.className = "timeline-label";
    labelEl.textContent = day;

    col.appendChild(countEl);
    col.appendChild(bar);
    col.appendChild(labelEl);
    barsRow.appendChild(col);
  }

  containerEl.appendChild(barsRow);
}

function renderAnalytics(data) {
  activeInspectCode = data.short_code;
  activeShortUrl = data.short_url;

  analyticsEmptyPrompt.classList.add("hidden");
  analyticsPanel.classList.remove("hidden");
  analyticsHeading.textContent = `Analytics for /${data.short_code}`;

  analyticsMeta.replaceChildren();
  const destLabel = document.createTextNode("Destination: ");
  const destAnchor = document.createElement("a");
  destAnchor.href = data.original_url;
  destAnchor.target = "_blank";
  destAnchor.rel = "noopener";
  destAnchor.textContent = data.original_url;
  analyticsMeta.appendChild(destLabel);
  analyticsMeta.appendChild(destAnchor);

  kpiTotalClicks.textContent = String(data.total_clicks);
  kpiUniqueVisitors.textContent = String(data.unique_visitors);
  kpiCreatedAt.textContent = formatUtcTimestamp(data.created_at);

  const clicks = data.clicks || [];
  const browserEntries = countByKey(clicks, "browser");
  const osEntries = countByKey(clicks, "os");

  breakdownPills.replaceChildren();
  for (const [browser, count] of browserEntries) {
    const pill = document.createElement("span");
    pill.className = "pill";
    pill.textContent = `${browser}: ${count}`;
    breakdownPills.appendChild(pill);
  }

  renderDonutChart(browserChartContainer, browserEntries, clicks.length);
  renderHorizontalBars(osChartContainer, osEntries, clicks.length);
  renderTimelineChart(timelineChartContainer, clicks);

  clicksTbody.replaceChildren();
  if (clicks.length === 0) {
    clicksTableContainer.classList.add("hidden");
    noClicksMsg.classList.remove("hidden");
    return;
  }

  noClicksMsg.classList.add("hidden");
  clicksTableContainer.classList.remove("hidden");

  for (const click of clicks) {
    const tr = document.createElement("tr");
    tr.appendChild(createCell(formatUtcTimestamp(click.clicked_at), "mono", click.clicked_at));
    tr.appendChild(createCell(click.visitor_hash, "mono"));
    tr.appendChild(createCell(click.browser));
    tr.appendChild(createCell(click.os));
    tr.appendChild(createCell(click.referrer, "truncate", click.referrer));
    tr.appendChild(createCell(click.user_agent, "truncate", click.user_agent));
    clicksTbody.appendChild(tr);
  }
}

async function inspectLink(target, navigateToAnalytics = false, errorEl = checkError) {
  hideEl(checkError);
  hideEl(analyticsCheckError);

  try {
    const res = await fetch(`${API_BASE}/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ short_url: target })
    });
    const data = await parseApiResponse(res);
    if (!res.ok) {
      showError(errorEl, data.error || "Unable to fetch analytics.");
      return;
    }

    renderAnalytics(data);
    analyticsCheckTarget.value = data.short_url;
    loadRecentLinks();

    if (navigateToAnalytics) {
      switchSection("analytics");
    }
  } catch (_err) {
    showError(errorEl, "Network error while checking link analytics.");
  }
}

async function checkHealth() {
  const start = performance.now();
  try {
    const res = await fetch(`${API_BASE}/health`);
    const elapsed = Math.round(performance.now() - start);
    if (!res.ok) throw new Error("Health check failed");
    const data = await res.json();

    const ok = data.status === "ok";
    appStatusPill.className = `status-pill ${ok ? "online" : "offline"}`;
    appStatusText.textContent = ok ? "API Online" : "API Degraded";

    healthStatusValue.textContent = ok ? "Healthy" : "Degraded";
    healthLatencyText.textContent = `Responded in ${elapsed} ms`;
    healthEndpointBadge.className = `status-badge ${ok ? "ok" : "err"}`;
    healthEndpointBadge.textContent = ok ? `200 OK (${elapsed} ms)` : "Error";
  } catch (_err) {
    appStatusPill.className = "status-pill offline";
    appStatusText.textContent = "API Offline";

    healthStatusValue.textContent = "Offline";
    healthLatencyText.textContent = "Unable to reach /health endpoint";
    healthEndpointBadge.className = "status-badge err";
    healthEndpointBadge.textContent = "Unreachable";
  }
}

// Event Listeners
navButtons.forEach((btn) => {
  btn.addEventListener("click", () => switchSection(btn.dataset.section));
});

document.querySelector(".brand-lockup").addEventListener("click", (e) => {
  e.preventDefault();
  switchSection("overview");
});

sidebarToggleBtn.addEventListener("click", () => {
  const isCollapsed = appShell.classList.contains("sidebar-collapsed");
  setSidebarCollapsed(!isCollapsed);
});

mobileMenuBtn.addEventListener("click", () => {
  appShell.classList.toggle("mobile-nav-open");
});

sidebarBackdrop.addEventListener("click", () => {
  appShell.classList.remove("mobile-nav-open");
});

compactSidebarCheckbox.addEventListener("change", () => {
  setSidebarCollapsed(compactSidebarCheckbox.checked);
});

globalSearchInput.addEventListener("input", () => {
  applyLinksViews();
});

globalSearchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && globalSearchInput.value.trim()) {
    switchSection("links");
  }
});

clearSearchBtn.addEventListener("click", () => {
  globalSearchInput.value = "";
  applyLinksViews();
});

shortenForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideEl(shortenError);
  hideEl(shortenSuccess);
  shortenSubmitBtn.classList.add("is-loading");

  try {
    const res = await fetch(`${API_BASE}/shorten`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: destInput.value.trim(),
        custom_code: customCodeInput.value.trim()
      })
    });
    const data = await parseApiResponse(res);
    if (!res.ok) {
      showError(shortenError, data.error || "Could not shorten URL.");
      return;
    }

    createdShortLink.href = data.short_url;
    createdShortLink.textContent = data.short_url;
    shortenSuccess.classList.add("visible");
    checkTargetInput.value = data.short_url;
    analyticsCheckTarget.value = data.short_url;
    destInput.value = "";
    customCodeInput.value = "";
    showToast(`Short link /${data.short_code} created.`, "success");
    await loadRecentLinks();
    inspectLink(data.short_code, false);
  } catch (_err) {
    showError(shortenError, "Network error while creating short link.");
  } finally {
    shortenSubmitBtn.classList.remove("is-loading");
  }
});

createdShortLink.addEventListener("click", () => {
  setTimeout(() => {
    loadRecentLinks();
    if (activeInspectCode) inspectLink(activeInspectCode, false);
  }, 650);
});

copyLinkBtn.addEventListener("click", () => {
  copyText(createdShortLink.textContent, copyLinkBtn, "Copy URL");
});

inspectCreatedBtn.addEventListener("click", () => {
  if (createdShortLink.textContent) {
    inspectLink(createdShortLink.textContent, true);
  }
});

analyticsCopyBtn.addEventListener("click", () => {
  copyText(activeShortUrl, analyticsCopyBtn, "Copy Short URL");
});

checkForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const target = checkTargetInput.value.trim();
  if (target) inspectLink(target, true, checkError);
});

analyticsCheckForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const target = analyticsCheckTarget.value.trim();
  if (target) inspectLink(target, false, analyticsCheckError);
});

refreshAnalyticsBtn.addEventListener("click", () => {
  if (activeInspectCode) {
    inspectLink(activeInspectCode, false);
    showToast("Analytics refreshed.", "success");
  }
});

reloadLinksBtn.addEventListener("click", async () => {
  await loadRecentLinks();
  showToast("Links refreshed.", "success");
});

linksReloadBtn.addEventListener("click", async () => {
  await loadRecentLinks();
  showToast("Links refreshed.", "success");
});

viewAllLinksBtn.addEventListener("click", () => switchSection("links"));
linksCreateBtn.addEventListener("click", () => {
  switchSection("overview");
  destInput.focus();
});

recheckHealthBtn.addEventListener("click", async () => {
  await checkHealth();
  await loadRecentLinks();
  showToast("Health check complete.", "success");
});

// Initialize Settings & App State
shortHostPrefix.textContent = `${DISPLAY_HOST}/`;
checkTargetInput.placeholder = `${DISPLAY_ORIGIN}/abc123 or abc123`;
analyticsCheckTarget.placeholder = `Paste short URL or code (e.g. youtube or ${DISPLAY_ORIGIN}/youtube)`;
settingApiBase.textContent = DISPLAY_ORIGIN;

try {
  if (localStorage.getItem("linkpulse_sidebar_collapsed") === "1") {
    setSidebarCollapsed(true);
  }
} catch (_err) {
  // Ignore storage errors
}

checkHealth();
loadRecentLinks();
