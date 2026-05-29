// Минималистичный модуль локализации для OmegaWiki SPA.
//
// Использование:
//   import { t, currentLang, setLang } from "./i18n.js";
//   const html = `<button>${t("reader.edit_field")}</button>`;
//   const txt  = t("reader.entity_count", { count: 12 });
//
// Поддерживается:
//   * две локали — `ru` (по умолчанию) и `en` (запасной вариант);
//   * плейсхолдеры `{name}` в строках, подставляются через второй аргумент;
//   * сохранение выбора пользователя в localStorage ('omegawiki_lang');
//   * быстрый переход через query-параметр `?lang=en` / `?lang=ru`.
//
// При запросе несуществующего ключа возвращается:
//   1) значение того же ключа из `en` (запасной язык),
//   2) сам ключ как есть — чтобы было видно в UI, чего не хватает.

const DEFAULT_LANG = "ru";
const SUPPORTED = new Set(["ru", "en"]);
const STORAGE_KEY = "omegawiki_lang";

const STRINGS = {
  // ----- Английская локаль (исторические строки + переводы) ------------------
  en: {
    common: {
      loading: "loading…",
      empty: "empty",
      no_entries: "No entries.",
      cancel: "Cancel",
      save: "Save",
      back: "← back",
      open_in_reader: "open in reader →",
      live_reload: "live-reload via SSE",
    },
    boot: {
      loading_wiki: "loading wiki data…",
      failed_title: "Failed to load wiki data",
      failed_hint: "Is the API server running on the same origin? Check tools/serve.py.",
    },
    nav: {
      brand: "OmegaWiki",
      phase: "Phase 1",
      reader: "Reader",
      graph: "Graph",
      dashboard: "Dashboard",
      jump_placeholder: "jump to slug… (Enter)",
      jump_aria: "jump to slug",
      lang_switch: "EN",
      lang_switch_title: "Switch language",
    },
    reader: {
      title: "Reader",
      entity_types: "Entity types",
      help: "Click a card to browse, type a slug into the {jump} box up top, or open one of these directly:",
      help_jump: "jump",
      tag_breadcrumb: "tag:",
      tag_entity_one: "entity",
      tag_entity_many: "entities",
      no_tagged: "No entities tagged {tag}. Add one via \"edit field…\" on any page.",
      outgoing: "Outgoing",
      backlinks: "Backlinks",
      no_outgoing: "(no outgoing edges)",
      no_backlinks: "(no backlinks)",
      open_in_graph: "Open in graph →",
      edit_field: "edit field…",
      edit_field_title: "Edit a frontmatter field",
      add_edge: "+ edge",
      add_edge_title: "Add a graph edge from this entity",
      add_cite: "+ cites",
      add_cite_title: "Add a bibliographic citation from this paper",
      edit_on: "Edit field on",
      edit_field_label: "Field",
      edit_value_label: "Value",
      edit_append_label: "Append to list (use this for adding a single item to {tags}, {aliases}, etc.)",
      edit_save: "Save (PATCH)",
      edge_on: "Add graph edge from",
      edge_to_label: "To (target)",
      edge_to_placeholder: "papers/foo, concepts/bar …",
      edge_type_label: "Edge type",
      edge_evidence_label: "Evidence (optional)",
      edge_evidence_placeholder: "brief justification or quote",
      edge_confidence_label: "Confidence",
      edge_confidence_default: "— (let CLI decide)",
      edge_confidence_high: "high",
      edge_confidence_medium: "medium",
      edge_confidence_low: "low",
      edge_symmetric_label: "Symmetric (only meaningful for paper-paper similar/complementary edges; stored once with sorted endpoints)",
      edge_save: "Save (POST)",
      cite_on: "Add citation from",
      cite_to_label: "Cited paper (target)",
      cite_to_placeholder: "papers/cited-paper-slug",
      cite_source_label: "Source",
      cite_save: "Save (POST)",
      saving: "saving…",
      value_empty: "value is empty",
      target_required: "target is required",
      target_paper_required: "target paper is required",
      target_must_be_slug: "target must be type/slug (e.g. papers/{example})",
      edge_added: "Added edge {edge}: {from} → {to}",
      cite_added: "Added citation: {from} → {to} (source: {source})",
      field_set: "Set {field} to {value} · {path}",
      field_appended: "Added {field}: {value} · {path}",
      error_prefix: "ERROR:",
      placeholder_append: "single value to append (e.g. \"phase4-test\")",
      placeholder_new_value: "new value",
      tag_title_all: "all entities tagged {tag}",
    },
    intent: {
      run_in_claude: "Run /{skill} in Claude Code",
      copy_command: "Copy command",
      close: "Close",
      skill_spec: "Skill spec:",
      copied: "✓ Copied — paste into Claude Code.",
      copy_fallback: "Selected — press Ctrl+C / ⌘C to copy.",
      clipboard_error: "clipboard error: {message}",
      failed: "intent failed: {message}",
    },
    graph: {
      title: "Graph",
      search_placeholder: "Search nodes…",
      entity_types: "Entity types",
      edge_types: "Edge types",
      bfs_depth: "BFS depth",
      clear: "Clear",
      stats_loading: "loading…",
      stats: "{nodes} nodes · {edges} edges",
      hint: "Click: focus + BFS highlight. Dbl-click: open in Reader.",
      load_failed: "Failed to load /api/graph: {message}",
      empty: "No graph data yet — run /ingest first.",
    },
    dashboard: {
      title: "Dashboard",
      loading: "loading dashboard…",
      maturity: "Maturity",
      maturity_unavailable: "unavailable: {message}",
      maturity_detail: "coverage {score} · density {density} · {papers} papers · {ideas} ideas · {completed} completed experiments",
      methods_by_type: "Methods by type",
      methods_empty: "No method pages yet. /ingest creates them when a paper introduces a reusable, namable method.",
      idea_novelty: "Idea novelty",
      idea_novelty_count: "{scored} of {total} scored",
      experiments: "Experiments",
      experiments_empty: "No experiments yet. Use /exp-design in Claude Code to plan one.",
      experiments_th_slug: "Slug",
      experiments_th_status: "Status",
      experiments_th_idea: "Linked idea",
      experiments_th_started: "Started",
      experiments_th_est: "Est.",
      ideas_pipeline: "Ideas pipeline",
      ideas_empty: "No ideas captured yet. Use /ideate in Claude Code to generate from gaps.",
      top_tags: "Top tags",
      top_tags_distinct: "{n} distinct",
      top_tags_empty: "No tags yet. Add one via \"edit field…\" on any entity page.",
      open_questions: "Open questions",
      open_questions_unavailable: "_(open_questions unavailable: {message})_",
      log_title: "Recent activity",
      log_last: "last {n}",
      log_empty: "no log entries",
      maintenance: "Maintenance",
      maintenance_hint: "(regenerate derived state)",
      regen_index: "Rebuild index",
      regen_index_help: "regen wiki/index.md from frontmatter",
      regen_brief: "Rebuild context brief",
      regen_brief_help: "regen wiki/graph/context_brief.md",
      regen_open: "Rebuild open questions",
      regen_open_help: "regen wiki/graph/open_questions.md",
      regen_vis: "Regen visualize",
      regen_vis_help: "regen Obsidian config + Canvas",
      regen_running: "running {kind}…",
      regen_ok: "OK — {kind}: {steps}",
      regen_partial: "partial failure — {kind}: {failed}",
      quick_actions: "Quick actions",
      quick_actions_hint: "(intent helper — does not execute)",
      quick_actions_text: "Skills run inside Claude Code, not from this UI. Click a tile to get a ready-to-paste /skill ... command with the right slug or arxiv-id already filled in (when applicable).",
      headline: {
        papers: "Papers",
        concepts: "Concepts",
        methods: "Methods",
        people: "People",
        experiments: "Experiments",
        ideas: "Ideas",
        edges: "Edges",
      },
      action_desc: {
        ingest: "Add a paper to the wiki",
        ask: "Query the knowledge graph in natural language",
        edit: "Edit wiki content with intent parsing",
        check: "Lint + audit the whole wiki",
        ideate: "Generate research ideas from open questions",
        discover: "Find related papers via citation graph",
        "exp-design": "Plan an experiment for a linked idea",
      },
    },
    entity_label: {
      papers: "Papers",
      concepts: "Concepts",
      topics: "Topics",
      people: "People",
      ideas: "Ideas",
      experiments: "Experiments",
      methods: "Methods",
      Summary: "Summary",
      foundations: "Foundations",
    },
    errors: {
      not_found_title: "Not found",
      not_found_back: "← back to entity types",
      error_title: "Error",
      route_not_found: "route not found: {hash}",
      unknown_type: "unknown entity type: {type}",
      missing_tag: "missing tag name in URL",
      entity_not_found: "entity not found: {type}/{slug}",
    },
  },

  // ----- Русская локаль ------------------------------------------------------
  ru: {
    common: {
      loading: "загружаем…",
      empty: "пусто",
      no_entries: "Записей пока нет.",
      cancel: "Отмена",
      save: "Сохранить",
      back: "← назад",
      open_in_reader: "открыть в читалке →",
      live_reload: "живое обновление по SSE",
    },
    boot: {
      loading_wiki: "загружаем данные вики…",
      failed_title: "Не удалось загрузить данные вики",
      failed_hint: "Запущен ли сервер API на этом же домене? Проверьте tools/serve.py.",
    },
    nav: {
      brand: "OmegaWiki",
      phase: "Фаза 1",
      reader: "Чтение",
      graph: "Граф",
      dashboard: "Сводка",
      jump_placeholder: "перейти к заметке… (Enter)",
      jump_aria: "перейти к заметке",
      lang_switch: "RU",
      lang_switch_title: "Сменить язык интерфейса",
    },
    reader: {
      title: "Чтение",
      entity_types: "Типы записей",
      help: "Нажмите на карточку, чтобы листать список, введите имя заметки в поле {jump} наверху или откройте сразу одну из этих:",
      help_jump: "перейти",
      tag_breadcrumb: "метка:",
      tag_entity_one: "запись",
      tag_entity_many: "записей",
      no_tagged: "Нет записей с меткой {tag}. Добавьте её на любой странице через «редактировать поле…».",
      outgoing: "Исходящие связи",
      backlinks: "Входящие ссылки",
      no_outgoing: "(исходящих связей нет)",
      no_backlinks: "(входящих ссылок нет)",
      open_in_graph: "Открыть в графе →",
      edit_field: "редактировать поле…",
      edit_field_title: "Редактировать поле во фронтматтере",
      add_edge: "+ связь",
      add_edge_title: "Добавить связь графа от этой записи",
      add_cite: "+ цитата",
      add_cite_title: "Добавить библиографическую ссылку от этой статьи",
      edit_on: "Редактирование поля у",
      edit_field_label: "Поле",
      edit_value_label: "Значение",
      edit_append_label: "Добавить в список (для добавления одного значения в {tags}, {aliases} и т.п.)",
      edit_save: "Сохранить (PATCH)",
      edge_on: "Добавить связь графа от",
      edge_to_label: "Цель (куда)",
      edge_to_placeholder: "papers/foo, concepts/bar …",
      edge_type_label: "Тип связи",
      edge_evidence_label: "Обоснование (необязательно)",
      edge_evidence_placeholder: "короткое обоснование или цитата",
      edge_confidence_label: "Уверенность",
      edge_confidence_default: "— (на усмотрение CLI)",
      edge_confidence_high: "высокая",
      edge_confidence_medium: "средняя",
      edge_confidence_low: "низкая",
      edge_symmetric_label: "Симметричная (имеет смысл только для связей similar/complementary между статьями; хранится один раз с упорядоченными концами)",
      edge_save: "Сохранить (POST)",
      cite_on: "Добавить цитирование от",
      cite_to_label: "Цитируемая статья (куда)",
      cite_to_placeholder: "papers/имя-цитируемой-статьи",
      cite_source_label: "Источник",
      cite_save: "Сохранить (POST)",
      saving: "сохраняем…",
      value_empty: "значение пустое",
      target_required: "укажите цель",
      target_paper_required: "укажите цитируемую статью",
      target_must_be_slug: "цель должна быть в формате тип/имя (например, papers/{example})",
      edge_added: "Добавлена связь {edge}: {from} → {to}",
      cite_added: "Добавлено цитирование: {from} → {to} (источник: {source})",
      field_set: "Установлено {field} в {value} · {path}",
      field_appended: "Добавлено {field}: {value} · {path}",
      error_prefix: "ОШИБКА:",
      placeholder_append: "одно значение для добавления (например, \"phase4-test\")",
      placeholder_new_value: "новое значение",
      tag_title_all: "все записи с меткой {tag}",
    },
    intent: {
      run_in_claude: "Запустите /{skill} в Claude Code",
      copy_command: "Скопировать команду",
      close: "Закрыть",
      skill_spec: "Описание навыка:",
      copied: "✓ Скопировано — вставьте в Claude Code.",
      copy_fallback: "Текст выделен — нажмите Ctrl+C / ⌘C для копирования.",
      clipboard_error: "ошибка буфера обмена: {message}",
      failed: "не удалось подготовить команду: {message}",
    },
    graph: {
      title: "Граф",
      search_placeholder: "Поиск узлов…",
      entity_types: "Типы записей",
      edge_types: "Типы связей",
      bfs_depth: "Глубина обхода (BFS)",
      clear: "Сбросить",
      stats_loading: "загружаем…",
      stats: "{nodes} узлов · {edges} связей",
      hint: "Клик: фокус и подсветка соседей. Двойной клик: открыть в читалке.",
      load_failed: "Не удалось загрузить /api/graph: {message}",
      empty: "Граф пуст — сначала запустите /ingest.",
    },
    dashboard: {
      title: "Сводка",
      loading: "загружаем сводку…",
      maturity: "Зрелость",
      maturity_unavailable: "недоступно: {message}",
      maturity_detail: "охват {score} · плотность {density} · {papers} статей · {ideas} идей · {completed} завершённых экспериментов",
      methods_by_type: "Методы по типам",
      methods_empty: "Методов пока нет. /ingest заводит их, когда статья вводит переиспользуемый именованный метод.",
      idea_novelty: "Новизна идей",
      idea_novelty_count: "{scored} из {total} с оценкой",
      experiments: "Эксперименты",
      experiments_empty: "Экспериментов пока нет. Используйте /exp-design в Claude Code, чтобы спланировать первый.",
      experiments_th_slug: "Имя",
      experiments_th_status: "Статус",
      experiments_th_idea: "Связанная идея",
      experiments_th_started: "Начат",
      experiments_th_est: "Оценка",
      ideas_pipeline: "Идеи: воронка",
      ideas_empty: "Идей пока нет. Используйте /ideate в Claude Code, чтобы сгенерировать их из открытых вопросов.",
      top_tags: "Популярные метки",
      top_tags_distinct: "{n} разных",
      top_tags_empty: "Меток пока нет. Добавьте на любой странице через «редактировать поле…».",
      open_questions: "Открытые вопросы",
      open_questions_unavailable: "_(open_questions недоступны: {message})_",
      log_title: "Недавняя активность",
      log_last: "последние {n}",
      log_empty: "записей в логе нет",
      maintenance: "Обслуживание",
      maintenance_hint: "(пересборка производных данных)",
      regen_index: "Пересобрать индекс",
      regen_index_help: "пересобрать wiki/index.md по фронтматтеру",
      regen_brief: "Пересобрать контекстную сводку",
      regen_brief_help: "пересобрать wiki/graph/context_brief.md",
      regen_open: "Пересобрать открытые вопросы",
      regen_open_help: "пересобрать wiki/graph/open_questions.md",
      regen_vis: "Перегенерировать визуализацию",
      regen_vis_help: "перегенерировать конфиг Obsidian + Canvas",
      regen_running: "выполняется {kind}…",
      regen_ok: "Готово — {kind}: {steps}",
      regen_partial: "частичный сбой — {kind}: {failed}",
      quick_actions: "Быстрые действия",
      quick_actions_hint: "(подсказка по интенту — не выполняет)",
      quick_actions_text: "Навыки запускаются внутри Claude Code, а не из этого интерфейса. Нажмите на плитку, чтобы получить готовую к вставке команду /skill ... с уже подставленным slug или arxiv-id (где применимо).",
      headline: {
        papers: "Статьи",
        concepts: "Концепции",
        methods: "Методы",
        people: "Люди",
        experiments: "Эксперименты",
        ideas: "Идеи",
        edges: "Связи",
      },
      action_desc: {
        ingest: "Добавить статью в вики",
        ask: "Спросить граф знаний на естественном языке",
        edit: "Отредактировать содержимое вики по намерению",
        check: "Прогнать линтер и аудит по всей вики",
        ideate: "Сгенерировать идеи из открытых вопросов",
        discover: "Найти похожие статьи через граф цитирований",
        "exp-design": "Спланировать эксперимент под связанную идею",
      },
    },
    entity_label: {
      papers: "Статьи",
      concepts: "Концепции",
      topics: "Темы",
      people: "Люди",
      ideas: "Идеи",
      experiments: "Эксперименты",
      methods: "Методы",
      Summary: "Сводки",
      foundations: "Основы",
    },
    errors: {
      not_found_title: "Не найдено",
      not_found_back: "← назад к типам записей",
      error_title: "Ошибка",
      route_not_found: "маршрут не найден: {hash}",
      unknown_type: "неизвестный тип записи: {type}",
      missing_tag: "в URL не указано имя метки",
      entity_not_found: "запись не найдена: {type}/{slug}",
    },
  },
};

// --- определение текущего языка ---------------------------------------------

function detectLang() {
  // 1) query-параметр ?lang=ru|en имеет приоритет (для шеринга ссылок) и
  //    одновременно сохраняется в localStorage, чтобы переключение запомнилось.
  try {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("lang");
    if (q && SUPPORTED.has(q)) {
      try { localStorage.setItem(STORAGE_KEY, q); } catch { /* приватный режим */ }
      return q;
    }
  } catch { /* SSR / отсутствие window */ }

  // 2) сохранённый выбор в localStorage
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && SUPPORTED.has(stored)) return stored;
  } catch { /* ignore */ }

  // 3) значение по умолчанию
  return DEFAULT_LANG;
}

let _lang = detectLang();

export function currentLang() {
  return _lang;
}

// Сменить язык и перезагрузить страницу, чтобы перерисовался index.html
// и все рендеры заново вызвали `t(...)` уже с новым словарём.
export function setLang(lang) {
  if (!SUPPORTED.has(lang)) return;
  try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* ignore */ }
  _lang = lang;
  // Снести `?lang=...` из URL — он одноразовый, дальше работает localStorage.
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("lang");
    window.history.replaceState({}, "", url.toString());
  } catch { /* ignore */ }
  window.location.reload();
}

// --- получение строки по ключу ----------------------------------------------

function lookup(dict, key) {
  // Ключ вида "reader.edit_field" режется по точке и идёт вглубь.
  const parts = String(key).split(".");
  let node = dict;
  for (const p of parts) {
    if (node && typeof node === "object" && p in node) node = node[p];
    else return undefined;
  }
  return (typeof node === "string") ? node : undefined;
}

function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m
  );
}

export function t(key, vars) {
  const cur = STRINGS[_lang] || STRINGS[DEFAULT_LANG];
  let s = lookup(cur, key);
  if (s === undefined && _lang !== "en") s = lookup(STRINGS.en, key);
  if (s === undefined) return key;
  return interpolate(s, vars);
}

// Удобная обёртка над `entity_label.*` с фолбэком на сам ключ (имя директории).
// Используется reader.js / graph.js / dashboard.js в местах, где раньше брали
// английский ENTITY_LABEL из schema.js.
export function entityLabel(type) {
  const s = t(`entity_label.${type}`);
  return (s === `entity_label.${type}`) ? type : s;
}

// --- инициализация index.html (data-i18n атрибуты) --------------------------

// Прокатиться по DOM и заменить:
//   * текст элементов с атрибутом data-i18n="..."
//   * placeholder у элементов с data-i18n-placeholder="..."
//   * title у элементов с data-i18n-title="..."
//   * aria-label у элементов с data-i18n-aria="..."
// Используется ровно один раз при загрузке index.html — динамические
// рендеры идут напрямую через `t(...)`.
export function applyDomI18n(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  root.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  root.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.i18nAria));
  });
  // Атрибут lang на <html> — для accessibility и spellcheck браузера.
  try {
    document.documentElement.setAttribute("lang", _lang);
  } catch { /* ignore */ }
}
