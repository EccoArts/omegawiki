// Dashboard view: research-lifecycle overview.
//
// Several widgets, each fed by one read endpoint or by state.entitiesByType
// (already loaded at boot). All charts are pure HTML/CSS — no chart lib.

import { marked } from "https://cdn.jsdelivr.net/npm/marked@14.1.4/lib/marked.esm.js";
import { getMaturity, getOpenQuestions, getLog, postRegenerate } from "./api.js";
import { state } from "./state.js";
import { triggerIntent } from "./intent.js";
import { t } from "./i18n.js";

// Reuse Reader's wikilink renderer via api ladder so unknown slugs in the
// open-questions markdown render as broken instead of erroring.
import { resolveWikilinks } from "./wikilink.js";

marked.use({ gfm: true, breaks: false });

const IDEA_STATUSES = [
  "proposed", "in_progress", "tested", "validated", "failed",
];
const IDEA_STATUS_COLORS = {
  proposed: "#94a3b8",
  in_progress: "#3b82f6",
  tested: "#fbbf24",
  validated: "#22c55e",
  failed: "#ef4444",
};

const NOVELTY_BIN_LABELS = ["1", "2", "3", "4", "5"];

export async function viewDashboard(mount) {
  mount.innerHTML = `<div class="dashboard"><p class="muted">${esc(t("dashboard.loading"))}</p></div>`;

  const [maturity, openQuestionsMd, logRes] = await Promise.all([
    getMaturity().catch((err) => ({ _error: err.message })),
    getOpenQuestions().catch((err) => t("dashboard.open_questions_unavailable", { message: err.message })),
    getLog(50).catch(() => ({ entries: [] })),
  ]);

  const methods = state.entitiesByType.methods || [];
  const experiments = state.entitiesByType.experiments || [];
  const ideas = state.entitiesByType.ideas || [];

  mount.innerHTML = `
    <div class="dashboard">
      <div class="breadcrumb"><strong>${esc(t("dashboard.title"))}</strong></div>
      ${renderHeadline()}
      ${renderMaturity(maturity)}
      <div class="dash-row">
        ${renderMethodsByType(methods)}
        ${renderNoveltyHistogram(ideas)}
      </div>
      ${renderExperimentsTable(experiments)}
      ${renderIdeasPipeline(ideas)}
      ${renderTopTags()}
      ${renderOpenQuestions(openQuestionsMd)}
      ${renderLogTimeline(logRes.entries || [])}
      ${renderMaintenance()}
      ${renderQuickActions()}
    </div>
  `;

  wireMaintenance();
  wireQuickActions();
}

// --- Maintenance (Phase 4 regenerate buttons) -------------------------------

// Ключи `kind` соответствуют POST /api/regenerate в бэкенде — их трогать нельзя.
// Соответствие kind → пара i18n-ключей (метка кнопки + tooltip) живёт в i18n.js.
const REGEN_KINDS = [
  { kind: "index",          labelKey: "dashboard.regen_index",  helpKey: "dashboard.regen_index_help" },
  { kind: "context-brief",  labelKey: "dashboard.regen_brief",  helpKey: "dashboard.regen_brief_help" },
  { kind: "open-questions", labelKey: "dashboard.regen_open",   helpKey: "dashboard.regen_open_help" },
  { kind: "visualize",      labelKey: "dashboard.regen_vis",    helpKey: "dashboard.regen_vis_help" },
];

function renderMaintenance() {
  const buttons = REGEN_KINDS.map((r) => `
    <button type="button" class="regen-btn" data-kind="${esc(r.kind)}" title="${esc(t(r.helpKey))}">
      ${esc(t(r.labelKey))}
    </button>
  `).join("");
  return `
    <section class="dash-card">
      <h3>${esc(t("dashboard.maintenance"))} <span class="muted small">${esc(t("dashboard.maintenance_hint"))}</span></h3>
      <div class="regen-row">${buttons}</div>
      <p id="regen-status" class="muted small" hidden></p>
    </section>
  `;
}

function wireMaintenance() {
  const statusEl = document.getElementById("regen-status");
  document.querySelectorAll(".regen-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const kind = btn.dataset.kind;
      const others = document.querySelectorAll(".regen-btn");
      others.forEach((b) => { b.disabled = true; });
      btn.classList.add("running");
      statusEl.hidden = false;
      statusEl.textContent = t("dashboard.regen_running", { kind });
      try {
        const res = await postRegenerate(kind);
        if (res.ok) {
          const steps = (res.steps || []).map((s) => s.step).join(", ");
          statusEl.textContent = t("dashboard.regen_ok", { kind, steps });
        } else {
          const failed = (res.steps || []).filter((s) => !s.ok).map((s) => s.step).join(", ");
          statusEl.textContent = t("dashboard.regen_partial", { kind, failed });
        }
      } catch (err) {
        statusEl.textContent = `${t("reader.error_prefix")} ${err.message}`;
      } finally {
        btn.classList.remove("running");
        others.forEach((b) => { b.disabled = false; });
      }
    });
  });
}

// --- 1. Headline ------------------------------------------------------------

function renderHeadline() {
  const counts = Object.fromEntries(
    Object.entries(state.entitiesByType).map(([k, v]) => [k, v.length])
  );
  // edges count from backlinkIndex sum
  let edgeCount = 0;
  for (const arr of state.backlinkIndex.values()) edgeCount += arr.length;

  const cells = [
    { label: t("dashboard.headline.papers"),      value: counts.papers || 0,      color: "#4A90D9" },
    { label: t("dashboard.headline.concepts"),    value: counts.concepts || 0,    color: "#EC4899" },
    { label: t("dashboard.headline.methods"),     value: counts.methods || 0,     color: "#84CC16" },
    { label: t("dashboard.headline.people"),      value: counts.people || 0,      color: "#2ECC71" },
    { label: t("dashboard.headline.experiments"), value: counts.experiments || 0, color: "#E74C3C" },
    { label: t("dashboard.headline.ideas"),       value: counts.ideas || 0,       color: "#F39C12" },
    { label: t("dashboard.headline.edges"),       value: edgeCount,               color: "#1ABC9C" },
  ];
  return `
    <section class="dash-card headline">
      <div class="headline-row">
        ${cells.map((c) => `
          <div class="headline-cell">
            <div class="hl-label" style="color:${c.color}">${esc(c.label)}</div>
            <div class="hl-num">${c.value}</div>
          </div>
        `).join("")}
      </div>
    </section>
  `;
}

// --- 2. Maturity gauge ------------------------------------------------------

function renderMaturity(m) {
  if (m._error) {
    return `<section class="dash-card"><h3>${esc(t("dashboard.maturity"))}</h3>` +
      `<p class="muted">${esc(t("dashboard.maturity_unavailable", { message: m._error }))}</p></section>`;
  }
  const score = (m.coverage_score || 0);
  const pct = Math.max(0, Math.min(1, score)) * 100;
  const level = m.level || "—";
  const levelColor = {
    cold: "#94a3b8",
    warm: "#fbbf24",
    hot: "#ef4444",
  }[level] || "#94a3b8";
  return `
    <section class="dash-card">
      <h3>${esc(t("dashboard.maturity"))} <span class="badge maturity-${esc(level)}" style="background:${levelColor}">${esc(level)}</span></h3>
      <div class="gauge">
        <div class="gauge-fill" style="width:${pct.toFixed(1)}%; background:${levelColor}"></div>
      </div>
      <p class="muted small gauge-detail">
        ${esc(t("dashboard.maturity_detail", {
          score: score.toFixed(3),
          density: (m.graph_density || 0).toFixed(4),
          papers: m.papers || 0,
          ideas: m.ideas || 0,
          completed: m.experiments_completed || 0,
        }))}
      </p>
    </section>
  `;
}

// --- 3. Methods by type -----------------------------------------------------

const METHOD_TYPE_COLORS = {
  architecture: "#4A90D9",
  training:     "#22c55e",
  inference:    "#3b82f6",
  evaluation:   "#fbbf24",
  data:         "#a855f7",
  benchmark:    "#ec4899",
  system:       "#f97316",
  optimization: "#10b981",
  prompting:    "#14b8a6",
  protocol:     "#6366f1",
  other:        "#94a3b8",
};

function renderMethodsByType(methods) {
  // `t` тут — имя локальной переменной для типа метода. Чтобы не конфликтовать
  // с глобальной функцией перевода `t()` из i18n.js, в этом блоке используем
  // имя `mt` (method type).
  const buckets = new Map();
  for (const m of methods) {
    const mt = (m.type || "other");
    buckets.set(mt, (buckets.get(mt) || 0) + 1);
  }
  if (methods.length === 0) {
    return `
      <section class="dash-card half">
        <h3>${esc(t("dashboard.methods_by_type"))} <span class="muted small">(0)</span></h3>
        <p class="muted">${esc(t("dashboard.methods_empty"))}</p>
      </section>
    `;
  }
  const total = methods.length || 1;
  const rows = [...buckets.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([mt, n]) => {
      const pct = (n / total) * 100;
      return `
        <div class="bar-row">
          <span class="bar-label">${esc(mt)}</span>
          <div class="bar-track">
            <div class="bar-fill" style="width:${pct.toFixed(1)}%; background:${METHOD_TYPE_COLORS[mt] || "#94a3b8"}"></div>
          </div>
          <span class="bar-num">${n}</span>
        </div>
      `;
    }).join("");
  return `
    <section class="dash-card half">
      <h3>${esc(t("dashboard.methods_by_type"))} <span class="muted small">(${methods.length})</span></h3>
      <div class="bars">${rows}</div>
    </section>
  `;
}

// --- 4. Idea novelty histogram ---------------------------------------------

function renderNoveltyHistogram(ideas) {
  const bins = new Array(5).fill(0); // novelty_score 1..5
  for (const i of ideas) {
    if (typeof i.novelty_score !== "number") continue;
    const idx = Math.min(4, Math.max(0, Math.floor(i.novelty_score - 1)));
    bins[idx]++;
  }
  const max = Math.max(1, ...bins);
  const cols = bins.map((n, i) => {
    const h = (n / max) * 100;
    return `
      <div class="hist-col" title="${NOVELTY_BIN_LABELS[i]}/5: ${n} idea(s)">
        <div class="hist-bar" style="height:${h.toFixed(1)}%"></div>
        <div class="hist-tick">${NOVELTY_BIN_LABELS[i]}</div>
      </div>
    `;
  }).join("");
  const scored = ideas.filter((i) => typeof i.novelty_score === "number").length;
  return `
    <section class="dash-card half">
      <h3>${esc(t("dashboard.idea_novelty"))} <span class="muted small">${esc(t("dashboard.idea_novelty_count", { scored, total: ideas.length }))}</span></h3>
      <div class="histogram">${cols}</div>
    </section>
  `;
}

// --- 5. Experiments table ---------------------------------------------------

function renderExperimentsTable(exps) {
  if (exps.length === 0) {
    return `
      <section class="dash-card">
        <h3>${esc(t("dashboard.experiments"))} <span class="muted small">(0)</span></h3>
        <p class="muted">${esc(t("dashboard.experiments_empty"))}</p>
      </section>
    `;
  }
  const rows = exps.map((e) => `
    <tr>
      <td><a href="#/reader/experiments/${esc(e.slug)}">${esc(e.title || e.slug)}</a></td>
      <td><span class="chip status">${esc(e.status || "—")}</span></td>
      <td>${e.linked_idea ? `<a href="#/reader/ideas/${esc(e.linked_idea)}">${esc(e.linked_idea)}</a>` : '<span class="muted">—</span>'}</td>
      <td class="muted small">${esc(e.started || e.date_planned || "—")}</td>
      <td class="muted small">${e.estimated_hours ? esc(String(e.estimated_hours)) + "h" : "—"}</td>
    </tr>
  `).join("");
  return `
    <section class="dash-card">
      <h3>${esc(t("dashboard.experiments"))} <span class="muted small">(${exps.length})</span></h3>
      <table class="dash-table">
        <thead><tr>
          <th>${esc(t("dashboard.experiments_th_slug"))}</th>
          <th>${esc(t("dashboard.experiments_th_status"))}</th>
          <th>${esc(t("dashboard.experiments_th_idea"))}</th>
          <th>${esc(t("dashboard.experiments_th_started"))}</th>
          <th>${esc(t("dashboard.experiments_th_est"))}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>
  `;
}

// --- 6. Ideas pipeline ------------------------------------------------------

function renderIdeasPipeline(ideas) {
  if (ideas.length === 0) {
    return `
      <section class="dash-card">
        <h3>${esc(t("dashboard.ideas_pipeline"))} <span class="muted small">(0)</span></h3>
        <p class="muted">${esc(t("dashboard.ideas_empty"))}</p>
      </section>
    `;
  }
  const cols = IDEA_STATUSES.map((s) => {
    const items = ideas.filter((i) => (i.status || "proposed") === s);
    const cards = items.map((i) => `
      <a class="kanban-card" href="#/reader/ideas/${esc(i.slug)}">
        ${esc(i.title || i.slug)}
        ${i.priority ? `<span class="chip">P${esc(i.priority)}</span>` : ""}
      </a>
    `).join("");
    return `
      <div class="kanban-col">
        <div class="kanban-head" style="border-color:${IDEA_STATUS_COLORS[s]}">
          ${esc(s)} <span class="muted">${items.length}</span>
        </div>
        <div class="kanban-body">${cards || '<div class="muted small">—</div>'}</div>
      </div>
    `;
  }).join("");
  return `
    <section class="dash-card">
      <h3>${esc(t("dashboard.ideas_pipeline"))} <span class="muted small">(${ideas.length})</span></h3>
      <div class="kanban">${cols}</div>
    </section>
  `;
}

// --- 6.5 Top tags -----------------------------------------------------------

function renderTopTags() {
  // Внутри этой функции `tag` — имя метки. Глобальная функция `t` из i18n
  // конфликтовала со старой переменной `t`, поэтому переименовали.
  const counter = new Map();
  for (const arr of Object.values(state.entitiesByType)) {
    for (const e of arr) {
      for (const tag of (e.tags || [])) {
        counter.set(tag, (counter.get(tag) || 0) + 1);
      }
    }
  }
  const top = [...counter.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
  if (top.length === 0) {
    return `
      <section class="dash-card">
        <h3>${esc(t("dashboard.top_tags"))} <span class="muted small">(0)</span></h3>
        <p class="muted">${esc(t("dashboard.top_tags_empty"))}</p>
      </section>
    `;
  }
  // Cloud sizes scale by frequency
  const max = top[0][1];
  const cloud = top.map(([tag, n]) => {
    const scale = 0.78 + (n / max) * 0.6;  // 0.78–1.38 rem
    return `
      <a class="chip tag tag-cloud-item" href="#/tag/${encodeURIComponent(tag)}"
         style="font-size:${scale.toFixed(2)}rem">
        ${esc(tag)}
        <span class="muted small">${n}</span>
      </a>
    `;
  }).join("");
  return `
    <section class="dash-card">
      <h3>${esc(t("dashboard.top_tags"))} <span class="muted small">${esc(t("dashboard.top_tags_distinct", { n: counter.size }))}</span></h3>
      <div class="tag-cloud">${cloud}</div>
    </section>
  `;
}

// --- 7. Open questions ------------------------------------------------------

function renderOpenQuestions(md) {
  const html = resolveWikilinks(marked.parse(md || ""));
  return `
    <section class="dash-card">
      <h3>${esc(t("dashboard.open_questions"))}</h3>
      <div class="open-questions markdown">${html}</div>
    </section>
  `;
}

// --- 8. Log timeline --------------------------------------------------------

function renderLogTimeline(entries) {
  if (entries.length === 0) {
    return `<section class="dash-card"><h3>${esc(t("dashboard.log_title"))}</h3>` +
      `<p class="muted">${esc(t("dashboard.log_empty"))}</p></section>`;
  }
  const rows = entries.slice().reverse().map((e) => `
    <li class="log-row">
      <span class="log-date">${esc(e.date)}</span>
      <span class="log-skill chip skill-${esc(skillSlug(e.skill))}">${esc(e.skill)}</span>
      <span class="log-detail">${esc(truncate(e.details, 200))}</span>
    </li>
  `).join("");
  return `
    <section class="dash-card">
      <h3>${esc(t("dashboard.log_title"))} <span class="muted small">${esc(t("dashboard.log_last", { n: entries.length }))}</span></h3>
      <ul class="log-list">${rows}</ul>
    </section>
  `;
}

function skillSlug(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

// --- 9. Quick actions strip (Phase 5: open intent modal) -------------------

// Имена `skill` соответствуют ключам POST /api/intent/{skill} в бэкенде,
// их трогать нельзя. Описание (`desc`) берётся из i18n по ключу `dashboard.action_desc.{skill}`.
const QUICK_ACTIONS = [
  "ingest", "ask", "edit", "check", "ideate", "discover", "exp-design",
];

function renderQuickActions() {
  const cards = QUICK_ACTIONS.map((skill) => `
    <button type="button" class="action-card" data-skill="${esc(skill)}">
      <code>/${esc(skill)}</code>
      <span class="muted small">${esc(t(`dashboard.action_desc.${skill}`))}</span>
    </button>
  `).join("");
  return `
    <section class="dash-card">
      <h3>${esc(t("dashboard.quick_actions"))} <span class="muted small">${esc(t("dashboard.quick_actions_hint"))}</span></h3>
      <p class="muted small">${esc(t("dashboard.quick_actions_text"))}</p>
      <div class="action-grid">${cards}</div>
    </section>
  `;
}

function wireQuickActions() {
  document.querySelectorAll(".action-card[data-skill]").forEach((btn) => {
    btn.addEventListener("click", () => {
      triggerIntent(btn.dataset.skill, {});
    });
  });
}

// --- helpers ---------------------------------------------------------------

function truncate(s, n) {
  s = String(s ?? "");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}
