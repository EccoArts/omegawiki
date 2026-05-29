---
description: Загрузить статью в wiki — создаёт страницы (papers + concepts + methods + people) и строит все перекрёстные ссылки и рёбра графа. Срабатывает, когда пользователь говорит «ingest», «add this paper», бросает `.pdf` / `.tex` / arXiv-ссылку или просит вшить статью в базу знаний.
argument-hint: <local-path-or-arXiv-URL> [--discover] [--visualize]
---

# /ingest

Превратить одну статью в полностью связанный набор страниц wiki. Выдать корректные сущности и правильные перекрёстные ссылки; семантические аудиты (симметрия обратных ссылок, висячие узлы, проверка значений полей) — это задача `/check`.

Используй эти локальные справочники по необходимости:

- `references/pdf-preprocessing.md` — восстановление arXiv ID, скачивание tex, передача через prepare-paper при прямом бросе PDF
- `references/dedup-policy.md` — правило «слить или создать» для concepts и methods, и граница между shape-проверками `/ingest` и семантическими аудитами `/check`
- `references/cross-references.md` — матрица «прямая/обратная ссылка» и выбор типа ребра «статья → статья»
- `references/init-mode.md` — передача данных от `/init` через манифест и правила параллельной безопасности
- `references/error-handling.md` — fallback на парсинге источника, в API и при коллизии slug

Открыть `runtime/schema/entities.yaml` для описания полей frontmatter и `runtime/templates/{kind}.md.tmpl` для структуры тела страницы. Форма `index.md`, `log.md` и `graph/` — в `runtime/schema/conventions.yaml` и `runtime/schema/edges.yaml`.

## Inputs

- `source`: одно из — arXiv URL (например, `https://arxiv.org/abs/2106.09685`), локальный `.tex`, локальный `.pdf` или `canonical_ingest_path`, переданный из `/init` через `.checkpoints/init-sources.json` (см. `references/init-mode.md`)
- `--discover` (необязательно, по умолчанию **выключено**): после финального отчёта вызвать `/discover --anchor <arxiv-id-этой-статьи>` и добавить шортлист в отчёт как «Связанные статьи, которые имеет смысл загрузить следующими». Никогда не выполняет авто-ingest предложений. В INIT MODE пропускается автоматически. Это флаг, принадлежащий пользователю: не устанавливать его на основании состояния репозитория.
- `--visualize` (необязательно, по умолчанию **выключено**): после шага 7 пересборки перегенерировать артефакты Canvas через `tools/visualize.py generate-canvas`. В INIT MODE пропускается автоматически — родительский `/init` сам делает визуализацию один раз при сведении. Это флаг, принадлежащий пользователю. (Интерактивный веб-граф живёт в SPA `app/modules/graph.js`, отдаётся через `tools/serve.py`; он читает `wiki/graph/` вживую и не требует перегенерации на каждый ingest.)

## Outputs

- Одна полностью связанная страница статьи плюс связанные сущности (concepts, methods, people)
- Рёбра графа и цитаты, дописанные через `tools/research_wiki.py`
- Итоговое сообщение в терминал со счётчиками страниц и рекомендуемыми следующими ingest

## Wiki Interaction

### Reads

- `wiki/index.md` — существующие slug и теги
- `wiki/papers/*.md` — чтобы обнаружить уже загруженную статью
- `wiki/concepts/*.md` и `wiki/foundations/*.md` — для совпадений при дедупликации
- `wiki/methods/*.md` — для совпадений с существующими переиспользуемыми методами
- `wiki/people/*.md` — существующие авторы
- `wiki/topics/*.md` — чтобы привязать статью к существующим темам
- `wiki/graph/open_questions.md` — заметить, что статья закрывает известный пробел

### Writes

- `wiki/papers/{slug}.md` — CREATE
- `wiki/concepts/{slug}.md` — CREATE (новый) или EDIT (дописать `key_papers`, aliases, variants)
- `wiki/methods/{slug}.md` — CREATE (новый, только когда метод именован, переиспользуем и цитируем разными статьями) или EDIT (дописать `source_papers`)
- `wiki/people/{slug}.md` — CREATE (только для importance ≥ 4) или EDIT (дописать в `## Recent work`)
- `wiki/topics/{slug}.md` — только EDIT (никакого CREATE из `/ingest`)
- `wiki/graph/edges.jsonl` — APPEND через инструмент
- `wiki/graph/citations.jsonl` — APPEND через инструмент
- `wiki/graph/context_brief.md` — REBUILD (пропускается в INIT MODE)
- `wiki/graph/open_questions.md` — REBUILD (пропускается в INIT MODE)
- `wiki/index.md` — APPEND
- `wiki/log.md` — APPEND через инструмент
- `wiki/canvases/*.canvas` — CREATE/OVERWRITE (только когда есть `--visualize` и не в INIT MODE)

### Graph edges created

- `paper → concept`: `introduces_concept` / `uses_concept` / `extends_concept` / `critiques_concept` c `confidence`
- `paper → foundation`: `derived_from` (foundation терминальный, обратной ссылки нет)
- `paper → paper`: `same_problem_as` / `similar_method_to` / `complementary_to` / `builds_on` / `compares_against` / `improves_on` / `challenges` / `surveys` c `confidence`
- библиографические `paper → paper`: `cites` в `graph/citations.jsonl`

`tools/research_wiki.py add-edge` отвергает запись без confidence/evidence для семантических рёбер «статья-статья» и «статья-concept», а также отвергает старые типы paper-to-concept или paper-to-paper при новых записях.

## Workflow

**Предусловие**: рабочий каталог содержит `wiki/`, `raw/` и `tools/`. Один раз определить интерпретатор Python и переиспользовать:

```bash
GIT_COMMON_DIR=$(git rev-parse --git-common-dir 2>/dev/null || true)
PROJECT_ROOT=""
if [ -n "$GIT_COMMON_DIR" ]; then
  PROJECT_ROOT=$(cd "$(dirname "$GIT_COMMON_DIR")" 2>/dev/null && pwd)
fi

if   [ -x "$PROJECT_ROOT/.venv/bin/python" ];         then PYTHON_BIN="$PROJECT_ROOT/.venv/bin/python"
elif [ -x "$PROJECT_ROOT/.venv/Scripts/python.exe" ]; then PYTHON_BIN="$PROJECT_ROOT/.venv/Scripts/python.exe"
elif [ -x .venv/bin/python ];                         then PYTHON_BIN=.venv/bin/python
elif [ -x .venv/Scripts/python.exe ];                 then PYTHON_BIN=.venv/Scripts/python.exe
else                                                       PYTHON_BIN=python3
fi
export PYTHON_BIN
```

### Шаг 1: разрешить источник

1. Если `/init` передал `canonical_ingest_path` — войти в **INIT MODE** и использовать этот путь дословно. Не пересканировать `raw/`. См. `references/init-mode.md`.
2. Если источник — arXiv URL, извлечь arXiv ID, через `"$PYTHON_BIN" tools/fetch_s2.py paper <arxiv-id>` восстановить название, затем запустить `"$PYTHON_BIN" tools/init_discovery.py download --raw-root raw --arxiv-id <arxiv-id> --title "<title-or-arxiv-id>"`. Продолжить с возвращённого `canonical_ingest_path`. Помощник сначала пробует arXiv source, при неудаче — PDF; для одной статьи не вызывать `fetch_arxiv.py` — он работает только с RSS.
3. Если источник — локальный `.tex`, использовать его напрямую.
4. Если источник — локальный `.pdf`, прогнать пайплайн препроцессинга из `references/pdf-preprocessing.md` и получить подготовленный `.tex` в `raw/tmp/` до продолжения.

Правило постоянства raw: никогда не копировать и не дублировать файл, уже лежащий в `raw/discovered/`, `raw/tmp/` или `raw/papers/`, в другое поддерево raw.

### Шаг 2: идентичность статьи и обогащение

1. Сгенерировать slug статьи:

   ```bash
   "$PYTHON_BIN" tools/research_wiki.py slug "<paper-title>"
   ```

2. Stop-if-exists: если `wiki/papers/{slug}.md` уже есть и arXiv ID или название совпадают — сообщить и выйти. Если расходятся — разрешить коллизию по `references/error-handling.md`.
3. Если есть arXiv ID, запросить Semantic Scholar:

   ```bash
   "$PYTHON_BIN" tools/fetch_s2.py paper <arxiv-id>
   ```

   Использовать результат для `venue`, `year`, `s2_id`, числа цитирований и обоснования оценки `importance` (1-5).
4. Опциональное обогащение через DeepXiv, если доступно. Тихо пропустить при ошибке:

   ```bash
   "$PYTHON_BIN" tools/fetch_deepxiv.py brief <arxiv-id>
   "$PYTHON_BIN" tools/fetch_deepxiv.py head <arxiv-id>
   "$PYTHON_BIN" tools/fetch_deepxiv.py social <arxiv-id>
   ```

   `brief` инициализирует раздел «Key-idea» И новое поле frontmatter `tldr`; `head` страхует разбор tex-исходника по разделам; `social` — вспомогательный сигнал важности.

### Шаг 3: записать страницу статьи

Открыть `runtime/schema/entities.yaml` (раздел papers) для набора полей и `runtime/templates/papers.md.tmpl` для порядка разделов тела. Заполнить каждое обязательное поле frontmatter; `cited_by` пока оставить пустым (шаг 5 его наполнит).

Три поля frontmatter, которые новая схема требует заполнить, хотя они не валидируются как обязательные (чтобы старые страницы не падали, но новые ingest обязаны):

- `tldr` — одно предложение, подходящее как строка превью/поиска. Не многошаговый abstract; одно предложение.
- `contribution_type` — список видов вклада из закрытого набора `[method, theory, benchmark, analysis, application, system, position, survey]`. У статьи может быть несколько (например, method + benchmark). Не выдумывать новые значения.
- `datasets` — список имён датасетов/бенчмарков, которые статья использует или вводит (например, `MMLU`, `BFCL`, `AppWorld`). Использовать `[]`, если статья не вводит конкретный датасет; не фабриковать.

Перед записью прогнать **shape-проверку** на frontmatter, который собираешься выдать — не более этого:

- каждое обязательное поле присутствует и не пустое
- `importance` ∈ {1,2,3,4,5}; `maturity` у concepts ∈ задокументированный набор; `type` у methods ∈ задокументированный набор
- значения `contribution_type` все из перечисления выше
- YAML парсится

Shape-проверка намеренно узкая. Симметрия обратных ссылок, обнаружение висячих узлов и кросс-сущностная согласованность — это работа `/check`, не этого навыка.

Разделы тела по порядку: `Problem & Context`, `Key idea`, `Method`, `Experiment & Results`, `Limitations`, `Open questions`, `My take`, `Related`.

Семантика разделов:

- **Problem & Context** — что статья атакует И где стояла область до неё. Два-в-одном.
- **Experiment & Results** — постановка, ключевые метрики и результаты в одном месте. Не ограничиваться «они побили baseline»; приводить цифры и условия.

### Шаг 4: concepts, methods, people

Следовать `references/dedup-policy.md`. Кратко:

1. Для каждого кандидата-concept сначала вызвать `find-similar-concept`.
2. Для каждого кандидата-method (именованная переиспользуемая техника, которую могут цитировать другие статьи) проверить `wiki/methods/` на существующую запись по имени и тегам. Инструмента `find-similar-method` нет — сделать обход каталога и ручное сравнение названий/алиасов по полю `methods.name` в `runtime/schema/entities.yaml`.
3. Предпочитать слияние с лучшим совпадением. Создавать новую страницу только когда приемлемого кандидата нет и важность статьи это оправдывает. Раздел тела `## Method` на странице статьи **всегда** заполняется (это собственный нарратив метода этой статьи); отдельная `wiki/methods/{slug}.md` создаётся только когда техника именуема, переиспользуема и, скорее всего, будет цитироваться другими статьями.
4. Для каждой сущности, которую пишешь или редактируешь, тут же написать обратную ссылку. Матрица обязательств — в `references/cross-references.md`.
5. Создавать `wiki/people/{slug}.md` только для статей с importance ≥ 4. Иначе только дописывать `[[paper-slug]]` статьи в `## Recent work` существующих авторских страниц. Сущности people используют `research_areas` (list_str) и перечисление `type.kind` (`researcher` / `team` / `organization`); присваивать `type.kind = team` или `organization` только когда сама подпись авторов называет команду или организацию (не выводить из аффилиации исследователя).

### Шаг 5: рёбра «статья ↔ статья» и `cited_by`

Пропустить весь этот шаг в INIT MODE — родительский `/init` сделает его при сведении.

```bash
"$PYTHON_BIN" tools/fetch_s2.py references <arxiv-id>
"$PYTHON_BIN" tools/fetch_s2.py citations <arxiv-id>
```

- Для каждой ссылки, чей arXiv ID или название разрешается к существующей `wiki/papers/{slug}.md`, добавить библиографическую строку `cites` в `graph/citations.jsonl`.
- Семантическое ребро «статья-статья» в `graph/edges.jsonl` добавлять только когда в тексте источника есть явный сигнал. Выбор типа ребра — в `references/cross-references.md`. Если ни одно семантическое отношение не подходит — оставить только строку `cites`.
- Для каждой цитаты, уже представленной в wiki, дописать slug цитирующей статьи в `cited_by` этой статьи.
- В финальном отчёте поднять часто цитируемые ссылки без совпадения в wiki, чтобы пользователь решил, стоит ли запустить ещё один `/ingest`.

### Шаг 6: темы и индекс

1. Сопоставить теги статьи с существующими `wiki/topics/*.md`. Для каждого совпадения:
   - importance ≥ 4 → дописать в `## Seminal works` темы
   - importance < 4 → дописать в `## SOTA tracker` или `## Recent work` по году
   - если статья напрямую закрывает перечисленную open-проблему (в `## Open problems` / `### Known gaps` / `### Methodological gaps`), отметить эту строку на странице темы
2. Не создавать новые страницы тем из `/ingest` — создание тем — задача `/init` и `/edit`.
3. Дописать в `wiki/index.md` записи по новым или изменённым страницам в их категории. Формат: каждый вид сущности — ключ верхнего уровня в YAML (как в `runtime/schema/entities.yaml`), а под ним `- slug: <slug>`.

### Шаг 7: лог и пересборка

```bash
"$PYTHON_BIN" tools/research_wiki.py log wiki/ "ingest | added papers/<slug> | updated: <list>"
```

Кроме INIT MODE:

```bash
"$PYTHON_BIN" tools/research_wiki.py rebuild-context-brief wiki/
"$PYTHON_BIN" tools/research_wiki.py rebuild-open-questions wiki/
```

### Шаг 7.5: опциональная визуализация (только если задан `--visualize`)

Пропускать, если пользователь явно не задал `--visualize`. Также пропускать в INIT MODE — родительский процесс `/init` перегенерирует Canvas + HTML один раз при сведении, отдельные субагенты не должны дублировать работу и рисковать одновременной записью.

Когда активен — перегенерация Canvas + HTML (best-effort; падение visualize не должно валить `/ingest`):

```bash
"$PYTHON_BIN" tools/visualize.py generate-canvas wiki/ \
  || echo "WARN: visualize generate-canvas failed; run /visualize manually" >&2
```

`--obsidian` здесь не перегенерируется — `wiki/.obsidian/graph.json` — это статический конфиг проекта, меняется только при изменении палитры в `config/visualize.json`; для этого случая вручную запустить `/visualize --obsidian`.

### Шаг 8: отчёт

Выдать одно компактное резюме: созданные страницы, обновлённые страницы, добавленные рёбра графа, обнаруженные противоречия (если есть), часто цитируемые ссылки, которых пока нет в wiki (рекомендованные следующие ingest). Закрыть строкой:

```
Wiki: +1 paper, +{N} methods, +{M} concepts, +{K} edges
```

### Шаг 9: опциональное обнаружение (только если задан `--discover`)

Пропускать, если пользователь явно не задал `--discover`. Также пропускать в INIT MODE — родительский процесс `/init` сам решает, запускать ли обнаружение при сведении.

Когда активен, вызвать `/discover` с только что загруженной статьёй как единственным якорем:

```bash
"$PYTHON_BIN" tools/discover.py from-anchors \
  --id <arxiv-id-of-this-paper> \
  --wiki-root wiki \
  --limit 10 \
  --output-checkpoint .checkpoints/ \
  --markdown
```

Markdown-вывод дописать в отчёт под заголовком вроде «Связанные статьи, которые имеет смысл загрузить следующими». Никакого авто-ingest из шортлиста — выбор за пользователем. Если обнаружение падает (S2 недоступен, все каналы пусты), отметить падение одной строкой и продолжить — провал `/discover` не должен валить успешный `/ingest`.

## Constraints

- `raw/papers/`, `raw/notes/`, `raw/web/` принадлежат пользователю и доступны только на чтение. Прямой локальный `/ingest` может добавлять подготовленные «сайдкары» в `raw/tmp/`; прямой arXiv-ingest может писать скачанные source-артефакты в `raw/discovered/`. INIT MODE считает весь `raw/` только-чтением.
- `wiki/graph/` принадлежит инструментам. Редактировать только через `tools/research_wiki.py`.
- Slug всегда из `tools/research_wiki.py slug`. Никогда не делать руками.
- Каждая прямая ссылка в тот же ход пишет обратную — инвариант двунаправленных ссылок wiki. Единственное исключение — ссылки на `wiki/foundations/`, они терминальные.
- В INIT MODE не писать обратные ссылки в страницы, которые уже существуют (созданы соседним worktree или скелетом). Записывать отношение только через `tools/research_wiki.py add-edge`; родительский `/init` дозаполнит обратные ссылки при сведении.
- Приоритет источника: `.tex` > `.pdf` > vision API. Никогда не делать ingest из PDF, если есть пригодный `.tex`.
- Ingest консервативен по новым сущностям:
  - importance < 4: не более **1** нового concept и **1** нового method на статью
  - importance ≥ 4: не более **3** новых concepts и **2** новых methods на статью
  - Лишних кандидатов сливать в ближайшую существующую запись или оставить, чтобы `/check` пометил. Обоснование и правила сопоставления — `references/dedup-policy.md`.
- Страница `methods/` оправдана только когда техника **именована**, **переиспользуема** и **цитируема** будущей статьёй. Раздел тела `## Method` страницы статьи фиксирует её собственный нарратив; не дублировать его как methods-сущность, если метод не заслужил переиспользование.
- `/ingest` делает shape-проверку своего вывода (обязательные ключи, диапазоны перечислений, парсинг YAML) и на этом останавливается. Симметрия обратных ссылок, висячие узлы и полные семантические аудиты — задача `/check`. Не дублировать их здесь.
- Считать, что другой `/ingest` может работать одновременно в соседнем worktree. Все записи в общие файлы (`graph/edges.jsonl`, `graph/citations.jsonl`, `index.md`, `log.md`) обязаны идти через `tools/research_wiki.py` или использовать append-only-семантику. См. `references/init-mode.md`.
- В INIT MODE пропускать `fetch_s2.py citations`, `fetch_s2.py references` и команды `rebuild-*` — родительский `/init` сделает их один раз после сведения.
- В INIT MODE также пропускать шаг 7.5 визуализации, даже если задан `--visualize`; родительский `/init` перегенерирует Canvas + HTML один раз при сведении, чтобы избежать одновременных записей из соседних worktree.

## Error Handling

См. `references/error-handling.md`. Главное: при падении парсинга источника каскад tex → PDF → vision API → передача пользователю; при сбоях S2 `importance` по умолчанию 3, наполнение цитат пропускается; при сбоях DeepXiv обогащение тихо пропускается; коллизии slug закрываются числовым суффиксом.

## Dependencies

### Tools (via Bash)

- `"$PYTHON_BIN" tools/research_wiki.py slug "<title>"`
- `"$PYTHON_BIN" tools/research_wiki.py find-similar-concept wiki/ "<title>" --aliases "<a,b,c>"`
- `"$PYTHON_BIN" tools/research_wiki.py add-edge wiki/ --from <id> --to <id> --type <type> --evidence "<text>" [--confidence high|medium|low]`
  - `--confidence high|medium|low` обязателен для семантических рёбер «статья-статья» и «статья-concept».
- `"$PYTHON_BIN" tools/research_wiki.py add-citation wiki/ --from papers/<citing> --to papers/<cited> --source semantic_scholar`
- `"$PYTHON_BIN" tools/research_wiki.py log wiki/ "<message>"`
- `"$PYTHON_BIN" tools/research_wiki.py rebuild-context-brief wiki/`
- `"$PYTHON_BIN" tools/research_wiki.py rebuild-open-questions wiki/`
- `"$PYTHON_BIN" tools/prepare_paper_source.py --raw-root raw --source <local-path> [--title "<recovered-title>"] [--arxiv-id "<recovered-arxiv-id>"]`
- `"$PYTHON_BIN" tools/init_discovery.py download --raw-root raw --arxiv-id <id> --title "<title-or-id>"` — скачать одиночную статью с arXiv (source/PDF) в `raw/discovered/`
- `"$PYTHON_BIN" tools/fetch_s2.py paper|citations|references <arxiv-id>`
- `"$PYTHON_BIN" tools/fetch_deepxiv.py brief|head|social <arxiv-id>`
- `"$PYTHON_BIN" tools/discover.py from-anchors --id <arxiv-id> --wiki-root wiki --limit 10 --output-checkpoint .checkpoints/ --markdown` — только при `--discover`
- `"$PYTHON_BIN" tools/visualize.py generate-canvas wiki/` — только при `--visualize` и не в INIT MODE

### Shared References

- `.claude/skills/shared-references/citation-verification.md`

### Skills

- `/init` — вызывает `/ingest` в параллельных субагентах через INIT MODE
- `/check` — аудит состояния wiki после `/ingest`; владеет всеми семантическими проверками, которые `/ingest` намеренно не делает
- `/discover` — опциональное продолжение при `--discover`; даёт шортлист связанных статей, которые пользователь может захотеть загрузить
- `/visualize` — Шаг 7.5 (при `--visualize` и не в INIT MODE) перегенерирует Canvas + HTML прямым вызовом `tools/visualize.py` (best-effort)

### External APIs

- Semantic Scholar (через `tools/fetch_s2.py`)
- DeepXiv (через `tools/fetch_deepxiv.py`, опционально; мягкое падение)
- arXiv (загрузка source)
