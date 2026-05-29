---
description: Сгенерировать научный постер из готового черновика статьи — выжать каждый раздел до одной страницы HTML-постера с рисунками и связками между разделами
argument-hint: "[paper-dir] [--review] [--anonymous] [--no-figures] [--no-logos] [--no-refine]"
---

# /poster

> Сгенерировать научный HTML-постер из готового черновика статьи. Читает `paper/main.tex`,
> файлы разделов и рисунки; собирает промежуточный `dag.json`, совместимый с PaperX;
> сжимает каждый раздел до summary из 2-5 предложений; отбирает репрезентативные рисунки;
> отрисовывает в самодостаточный HTML-постер с авто-подгоняющейся 3-колоночной вёрсткой.

## Inputs

### Базовые

- `paper_dir` (необязательно, по умолчанию `paper/`): каталог LaTeX-проекта, содержит `main.tex` и `sections/`
- `--review` (необязательно): кросс-модельная критика содержимого постера через Review LLM
- `--anonymous` (необязательно): принудительно выставить авторов на «Anonymous» независимо от содержимого `\author{}`, кеша `paper/.author_display.txt` или флага `--authors`
- `--no-figures` (необязательно): рендерить каждый раздел только текстом (полезно для текстоёмких постеров или когда рисунки ещё не готовы)
- `--no-logos` (необязательно): пропустить вопросы о логотипах организации/конференции; в шапке остаётся только текст площадки
- `--no-refine` (необязательно): пропустить Шаг 5.5 «критика-правка» (по умолчанию через Claude выполняется 1 итерация)

### Для опытных (скриптовый запуск; в интерактиве редко нужны)

- `--authors STR`: переопределить строку авторов на постере (например, `--authors "Morrow Yang, Co-Author"`). Полезно для разового переопределения; повседневный режим — кеш `paper/.author_display.txt`, наполненный в Шаге 0 Q1. Игнорируется, если задан также `--anonymous`.
- `--venue STR`: текст площадки в правом блоке шапки (например, `"NeurIPS 2026"`). Пропускает вопрос про venue на Шаге 0.
- `--affiliation-logo PATH` / `--conference-logo PATH`: пути к файлам логотипов (PNG/JPG/PDF); каждый пропускает соответствующий вопрос на Шаге 0.
- `--layout corners|stacked` (по умолчанию `corners`): вёрстка шапки. `corners` = логотип организации слева сверху, логотип конференции справа сверху; `stacked` = оба логотипа в правом блоке `.conf` с текстом площадки сверху.
- `--auto-figures`: пропустить вопросы о рисунках по разделам; для каждого раздела взять самого крупного кандидата (старое поведение). Маркер ⚠ wide на рисунках с экстремальным соотношением сторон (≥ 2.0 или ≤ 0.5) информационный; каждый выбранный рисунок всё равно отрисовывается внутри своего раздела независимо от пропорций.
- `--refine-iterations N` (по умолчанию 1, потолок 2): число проходов «критика-правка» на Шаге 5.5. `0` эквивалентно `--no-refine`. Поднять до 2, если первый проход может не сойтись на плотном контенте.

## Outputs

- `poster/dag.json` — промежуточный формат, совместимый с PaperX (переиспользуется будущими `/slides`, `/pr`)
- `poster/outline.html` — склеенные блоки `<section>` до подстановки в шаблон
- `poster/poster.html` — финальный самодостаточный HTML-постер (открыть в браузере; **Cmd/Ctrl+P → Save as PDF**, если нужен PDF — настройки печати в отчёте Шага 7)
- `poster/poster.png` — рендер-скриншот в 2× от CSS-размеров (по умолчанию 2800×1800) — смотри Шаг 5b
- `poster/images/` — рисунки, скопированные/конвертированные (PDF→PNG @ 200 DPI) из `paper/figures/`
- **POSTER_REPORT** (печатается в терминал)
- `wiki/log.md` — дописанная запись в лог

## Wiki Interaction

### Reads
- `paper/main.tex` + `paper/sections/*.tex` + `paper/figures/` — исходник статьи
- `wiki/outputs/paper-plan-*.md` (необязательно) — нарративная дуга, план рисунков, карта доказательств
- `wiki/ideas/*.md` (необязательно) — hypothesis, novelty argument для открытия постера
- `wiki/experiments/*.md` (необязательно) — ключевые результаты, цифры outcome для броских колонок
- `.claude/skills/shared-references/academic-writing.md` — правила de-AI шлифовки

### Writes
- Каталог `poster/` (все файлы, перечисленные в Outputs)
- `wiki/log.md` — дописывается

### Graph edges created
- Нет (постер — презентационный артефакт, не сущность знаний)

## Workflow

**Предусловие**: убедиться, что `paper/main.tex` существует. Если нет — ошибка с текстом «Run /paper-draft first.»

### Шаг 0: Интерактивная настройка шапки

Цель: собрать текст площадки и (опционально) два логотипа для отрисовки в шапке постера. По любому полю, которое пользователь уже задал через CLI-флаг, вопрос молча пропускается.

Поток использует `AskUserQuestion` для выбора «да/нет/layout», затем спрашивает пути и текст площадки свободной формой (Claude трактует следующее сообщение пользователя как ответ).

1. **Authors** — метаданные на уровне статьи, разрешаются в таком порядке приоритета:

   1. Флаг `--authors STR` → использовать его, не спрашивать, не сохранять.
   2. Флаг `--anonymous` → принудительно «Anonymous», не спрашивать, не сохранять.
   3. Существует `paper/.author_display.txt` → использовать содержимое, не спрашивать. Это кеш «спросить один раз, потом переиспользовать». Будущий `/paper-draft` должен наполнять этот файл на стадии написания; пока этого не происходит — поддерживает Шаг 0 `/poster` (см. ниже).
   4. Поле `content` корня в `dag.json` (взято из `\author{...}` в `main.tex`) непустое И не буквально «Anonymous» → использовать его, не спрашивать.
   5. **Иначе (анонимизированная статья, нет кеша имени)**: СПРОСИТЬ пользователя.

   Поток вопроса (срабатывает только при выполнении условия выше):
   - Через `AskUserQuestion`:
     - `"Keep 'Anonymous' (double-blind submission)"` (Recommended)
     - `"Provide author names (I'll ask for the string)"`
   - Если «Provide author names»: спросить свободным текстом — *«Какую строку авторов вывести? Например, `Morrow Yang, Co-Author Name`. Ответьте строкой или `skip`, чтобы оставить 'Anonymous'.»* Следующее сообщение пользователя трактуется как строка авторов.
   - **Сохранить ответ** в `paper/.author_display.txt` (одна строка, без хвостового перевода строки кроме самой строки). На *следующем* запуске `/poster` файл уже существует → Шаг 0 Q1 молчит. Чтобы поменять позже, пользователь редактирует или удаляет этот файл.
   - Любая ветка («Keep Anonymous» или указанная строка) сохраняется — цель в том, чтобы *больше не задавать вопрос, пока пользователь сам не удалит файл*.

2. **Текст площадки** — если `--venue` не передан:
   - Спросить: *«Какой текст площадки вывести в шапке постера? Например, `NeurIPS 2026`. Ответьте текстом или `skip`, чтобы оставить пустым.»*
   - Следующее сообщение пользователя берётся дословно. Литеральная строка `skip` (без учёта регистра) трактуется как пустая.

3. **Логотип организации** — если `--affiliation-logo` не передан И не задан `--no-logos`:
   - `AskUserQuestion` с вариантами: `"Yes, I have a logo file"` / `"No, skip the affiliation logo"`.
   - Если «yes»: спросить — *«Какой путь к логотипу организации? (PNG / JPG / PDF; относительный или абсолютный).»* Следующее сообщение пользователя — путь. Проверить, что файл существует; если нет — переспросить один раз с указанием проблемы пути, затем либо принять новый путь, либо трактовать как пропуск.

4. **Логотип конференции/журнала** — если `--conference-logo` не передан И не задан `--no-logos`:
   - Тот же поток, что и для логотипа организации (yes/no через `AskUserQuestion`, путь свободным текстом).

5. **Layout** — если задан хотя бы один логотип И не передан `--layout`:
   - `AskUserQuestion` с вариантами:
     - `"corners — affiliation top-left, conference top-right"` (Recommended)
     - `"stacked — both logos stacked in the right conf area, venue text on top"`
   - Если задан только `--venue` без логотипов: вопрос про layout пропускается (по умолчанию `corners`, используется только слот текста площадки).

6. **Итоговая сводка** — напечатать одну строку:
   - `Header config: authors='{...}', venue='{...}', affiliation={path|none}, conference={path|none}, layout={...}`

Строка авторов применяется на Шаге 5 через `python3 tools/poster.py inject-title --authors "..."`; venue/логотипы — через `python3 tools/poster.py inject-header`.

### Шаг 1: Собрать `dag.json`

```bash
python3 tools/wiki2dag.py build --paper-dir paper/ --output poster/dag.json
```

Добавить `--anonymous`, если пользователь его передал.

Бридж создаёт три типа узлов:
- **Root** (`level: 0`): название статьи в `name`, авторы в `content`, упорядоченные имена разделов в `edge`
- **Section** (`level: 1`): заголовок раздела в `name`, полный текст в `content`, ссылки на рисунки в `visual_node`
- **Visual** (`level: 2`): markdown-ссылка на изображение в `name`, подпись в `content`, размер `WxH` в `resolution`

`wiki2dag.py` сохраняет из статьи:
- **Math**: `$…$`, `$$…$$`, `\(…\)`, `\[…\]` проходят в `content` раздела без изменений, потом рендерятся через KaTeX в HTML постера. Макросы, определённые в `math_commands.tex`, разворачиваются, и любая оставшаяся обёртка `\ensuremath{X}` раскрывается в `$X$`, чтобы KaTeX её подхватил.
- **Цитаты** — *по умолчанию выбрасываются*: маркеры `\citep{key}` / `\citet{...}` зачищаются до пустоты. Реальные постеры конференций уровня CCF-A обычно опускают inline-маркеры цитат, поскольку места под список ссылок нет. Передайте `--citations` в `wiki2dag.py build`, если их нужно вернуть как `[N]` / `[N, M]` (собираются из мапы «bibkey → порядковый номер» по первому появлению). Будущие стили постера с футером ссылок смогут это включить.
- **Таблицы**: окружения `\begin{table}…\end{table}` (включая таблицы, подключённые через `\input{tables/foo}`) конвертируются в живые HTML-блоки `<table class="poster-table">` с подписью booktabs в `<caption>` и обработкой `\multicolumn`, `\textbf`, `\emph`, `\textit`, `\texttt` на уровне ячеек. LLM на Шаге 3 видит этот HTML внутри `SECTION_JSON.content` и обязан вставить его дословно после summary-абзаца (см. Шаг 3). Алгоритм fit() подгоняет шрифты таблиц вместе с основным текстом; если таблица всё равно обрезается, на Шаге 5.5 её увидит DOM-зонд переполнения и подрежет.
- **TikZ-рисунки**: окружения `\begin{figure}`, содержащие `\begin{tikzpicture}` без `\includegraphics{}`, авторастеризуются в `paper/figures/_tikz_<sec>_<label>.png` через `tools/rasterize_latex.py` (`pdflatex` + `pdftoppm`). Получившийся PNG для бриджа — обычный visual node; Шаг 3 его подхватывает как любой другой рисунок. Если в том же окружении присутствует `\includegraphics{}`, приоритет у существующего пути (извлечение TikZ пропускается). Сбои растеризации логируются в stderr, рисунок выбрасывается; остальная сборка продолжается. Кешируется между запусками — удалите PNG, чтобы пересоздать.

### Шаг 2: Собрать WIKI_CONTEXT (опционально)

Цель: опционально привязать промпты выжимки на Шаге 3 к собственным артефактам планирования статьи (формулировка гипотезы, аргумент новизны, цифры ключевых результатов из связанных идей/экспериментов). Всегда показывать, что происходит, — не подтягивать молча.

**Обнаружение + прозрачность**:

- **Файла плана нет**: напечатать одну строку — `Step 2: no paper-plan-*.md found in wiki/outputs/ — Step 3 will run without WIKI_CONTEXT.` Перейти к Шагу 2.5.

- **Файл плана есть**: напечатать одну строку с тем, что найдено, например, `Step 2: found wiki/outputs/paper-plan-2026-05-17.md (3 linked ideas, 2 experiments).` Затем `AskUserQuestion`:
  - `"Yes — adopt as WIKI_CONTEXT grounding"` (Recommended)
  - `"No — distill from paper source only"`

Если пользователь выбрал **Yes**: прочитать в плане площадку, нарративную дугу и слаги связанных идей. Для каждого слага идеи прочитать `wiki/ideas/<slug>.md` — формулировку гипотезы и аргумент новизны. Для каждого связанного `wiki/experiments/*.md` прочитать поля `outcome` и `key_result`. Собрать в одну строку `WIKI_CONTEXT`, разбитую по разделам:

```
[INTRODUCTION]
hypothesis: <одно предложение из идеи>
novelty: <одно предложение из идеи>

[EXPERIMENTS]
key_result: <ключевые цифры из экспериментов>
outcome: <одна строка сводки>
```

Если пользователь выбрал **No**: оставить `WIKI_CONTEXT` пустым.

Этот блок передаётся в промпт Шага 3 в слот `{WIKI_CONTEXT}`. Промпт Шага 3 явно допускает пустой слот.

### Шаг 2.5: Отбор рисунков

Цель: решить, какой рисунок (и нужен ли вообще) идёт в каждый выбранный раздел. Выполняется после сборки `dag.json` и до любой LLM-выжимки, чтобы выбор рисунка стал *входом* для Шага 3, а не догадкой LLM. Каждый рисунок отрисовывается внутри своего раздела; маркер ⚠ wide в манифесте чисто информационный — предупреждение, что рисунок с экстремальным соотношением сторон может смотреться зажато в одной колонке, и пользователь может выбрать другой или пропустить.

**Отбор разделов** (приоритетный список, жёсткий потолок — 6 разделов, чтобы постер читался при 1400×900):

1. **Introduction** (Abstract или первый раздел)
2. **Method** (раздел с описанием подхода)
3. **Primary results** (Experiments / Replication / основной раздел с результатом)
4. **Secondary results / ablation** (если позволяет место)
5. **Analysis / discussion** (одна ключевая инсайт-мысль)
6. **Conclusion** (короткий вывод)

**Разрешение режима**:

- Передан `--no-figures` → режим = `none`; каждый раздел рендерится только текстом. Все вопросы пропустить.
- Передан `--auto-figures` → режим = `auto`; для каждого раздела взять visual с максимальной площадью (W×H из `resolution`). Все вопросы пропустить.
- Иначе → режим = `interactive`. Прогнать манифест + вопросы ниже.

**Напечатать манифест рисунков** (всегда, независимо от режима), например:

```
Figure candidates per section:
  Abstract        — text only
  Introduction    — text only
  Method          — text only
  Experiments     — 2 candidates:
                    [a] layer_curves.png   2378x618  aspect 3.85  ⚠ wide
                    [b] bootstrap.png       974x612  aspect 1.59
  Discussion      — text only
  Conclusion      — text only
```

Соотношение сторон считается из `resolution` (W×H). Маркер ⚠ wide берётся из поля `wide` в `dag.json` (`true`, когда соотношение ≥ 2.0 или ≤ 0.5).

**Интерактивный поток** (только режим `interactive`):

Для каждого раздела решить, что спросить, исходя из числа кандидатов и флага `wide`:

| Кандидаты | Wide? | Действие |
|---|---|---|
| 0 | — | Рисунка нет (вопроса нет, тишина) |
| 1 | любой | Использовать его inline (без вопроса — манифест его уже показал; если `wide`, маркер ⚠ — это и есть предупреждение). Пользователь может перезапустить с `--no-figures`, чтобы убрать. |
| ≥2 | любой | **Спросить Q-Pick** (multi-select): *«Какой рисунок(и) для {Section}?»* — `AskUserQuestion` с `multiSelect: true`, опции: каждый кандидат (метка включает маркер ⚠ wide, если применимо) / `Let Claude decide (pick largest one)` / `No figure`. Пользователь может выбрать один, несколько или все. |

Использовать `AskUserQuestion` для каждого вопроса; потолок — 4 опции суммарно. Когда у раздела 4+ кандидатов, опцию `Let Claude decide` убирают, чтобы остаться в пределах лимита (пользователь и так уже выбирает явно).

**Дополнительный вопрос: компоновка, когда для одного раздела выбрано ≥2 рисунков.** Спросить через `AskUserQuestion` (single-select):

| Опция | Что делает | Когда рекомендовать |
|---|---|---|
| `side-by-side` | Все выбранные рисунки внутри ОДНОГО `<div class="img-section">`; flex-вёрстка шаблона делит горизонтальное пространство поровну. | По умолчанию. Самый экономный для 3-колоночного постера. Работает без правок CSS. |
| `vertical-stack` | По одному `<div class="img-section">` на каждый рисунок, сверху вниз. Каждый рисунок занимает полную ширину колонки. | Когда важна мелкая детализация каждого рисунка; рискует получить высокий раздел + fit() агрессивно сожмёт текст. |
| `after-table` | Используется, когда в разделе ЕСТЬ и `<table class="poster-table">`. Рисунки идут бок-о-бок ПОСЛЕ таблицы. | Раздел плотный по контенту; уважается порядок чтения статьи. |

Шаблон HTML уже нативно поддерживает и `side-by-side`, и `vertical-stack` (flex-вёрстка плюс возможность нескольких `.img-section` div'ов). `after-table` — это вариант размещения, не новый CSS-класс.

После всех решений напечатать финальную строку-сводку:

```
Figures chosen:
  Experiments → fig2.png + fig3.png (side-by-side)
  Method      → tikz_chain.png (inline)
  (other sections: text only)
```

**Запись решений**: сохранить выбор в in-memory словарь, ключ — отображаемое имя раздела:

```python
{
  "Experiments": {
    "figures": ["images/fig2.png", "images/fig3.png"],   # list, даже если 1
    "alts":    ["<caption fig2>",  "<caption fig3>"],    # parallel list
    "layout":  "inline-multi-side",                       # см. ниже
  },
  "Method": {
    "figures": ["images/tikz_chain.png"],
    "alts":    ["<caption>"],
    "layout":  "inline",                                  # случай одного рисунка
  },
  "Conclusion": {"figures": [], "alts": [], "layout": "none"},
  ...
}
```

Перечисление значений `layout`:
- `"none"` — раздел только текст, без рисунков
- `"inline"` — ровно один рисунок внутри одного `.img-section` (совместимость со старым одно-рисуночным потоком)
- `"inline-multi-side"` — 2+ рисунка внутри ОДНОГО `.img-section` (flex бок-о-бок)
- `"inline-multi-stack"` — 2+ рисунка, каждый в своём `.img-section` (вертикальная стопка)
- `"inline-multi-after-table"` — 2+ рисунка бок-о-бок, размещены ПОСЛЕ любых `<table class="poster-table">` в содержимом раздела

Этот словарь потребляется на Шаге 3 для заполнения переменных промпта по разделам.

### Шаг 3: Сжать разделы постера

Загрузить `poster/dag.json` и словарь решений по рисункам из Шага 2.5. Идти по выбранным узлам-разделам в порядке.

Для каждого выбранного раздела подготовить переменные промпта. Переменные рисунков берутся из словаря решений Шага 2.5 — заново их выводить НЕ нужно.

- `SECTION_JSON`: узел раздела из `poster/dag.json`, у которого поле `visual_node` **удалено** (visual передаётся отдельно). Оставить только `name`, `content`, `level`.
- `LAYOUT`: одно из `"none"` / `"inline"` / `"inline-multi-side"` / `"inline-multi-stack"` / `"inline-multi-after-table"` из `decisions[section_name]["layout"]`. Управляет веткой HTML-шаблона.
- `IMAGE_SRCS`: список источников изображений из `decisions[section_name]["figures"]`, например, `["images/fig2.png", "images/fig3.png"]`. Пустой список, если `LAYOUT == "none"`.
- `ALT_TEXTS`: параллельный список подписей из `decisions[section_name]["alts"]`. Той же длины, что и `IMAGE_SRCS`.
- `WIKI_CONTEXT` (необязательно): короткий блок, собранный на Шаге 2, — формулировка гипотезы, аргумент новизны, цифры ключевых результатов из связанных идей/экспериментов. Пустая строка, если контекст wiki не подгружался.

Запустить следующий промпт для каждого раздела (портирован из PaperX `poster_outline_prompt`, расширен под `LAYOUT` и `WIKI_CONTEXT`):

> You are given a section node JSON (SECTION_JSON) from a paper DAG. The section JSON you see has NO `visual_node` field and must be treated as authoritative.
>
> SECTION_JSON:
> {SECTION_JSON}
>
> LAYOUT: {LAYOUT}    # one of "none" | "inline" | "inline-multi-side" | "inline-multi-stack" | "inline-multi-after-table"
>
> If LAYOUT is not "none", you are also given IMAGE_SRCS (a list of image paths) and ALT_TEXTS (parallel list of captions). The visual content MUST ONLY come from these provided sources (do not invent or substitute any other image). For single-figure layouts (`"inline"`), the lists each have length 1. For multi-figure layouts, length ≥ 2 and the order in the list is the order figures should appear in the rendered HTML (left-to-right for `*-side`, top-to-bottom for `*-stack`).
>
> IMAGE_SRCS: {IMAGE_SRCS}
> ALT_TEXTS: {ALT_TEXTS}
>
> WIKI_CONTEXT (optional, may be empty — use it ONLY to ground concrete numbers/claims, never to invent content not in the section):
> {WIKI_CONTEXT}
>
> **Task**:
> 1. Write ONE concise paragraph summarizing ONLY the section's content for a scientific poster. Constraints: 2–5 sentences, factual, non-hallucinatory, no bullet lists, avoid starting with "This section". The summary must contain no more than 40 words and be written with strong logical coherence and smooth transitions to minimize perplexity.
> 2. Output the HTML block for this section, choosing the template variant matching LAYOUT. Output ONLY the HTML and nothing else.
>
> **Strict output rules**:
> - Output only the HTML for one section (one `<section>` block).
> - Do NOT add markdown fences, explanations, or extra text.
> - The `<div class="section-bar">` must be the section title (use `SECTION_JSON.name`).
> - Replace the sample paragraph with your summary.
> - LAYOUT == `"none"`: output the section block with NO `<div class="img-section">`.
> - LAYOUT == `"inline"`: output the section block with exactly one `<div class="img-section">` containing one `<img>` whose `src` is `IMAGE_SRCS[0]` and `alt` is `ALT_TEXTS[0]`.
> - LAYOUT == `"inline-multi-side"`: output ONE `<div class="img-section">` containing all `<img>` tags in `IMAGE_SRCS` order; the template's flex layout splits them horizontally.
> - LAYOUT == `"inline-multi-stack"`: output MULTIPLE `<div class="img-section">` blocks, one per `<img>`, in `IMAGE_SRCS` order. Stacked top-to-bottom.
> - LAYOUT == `"inline-multi-after-table"`: same as `"inline-multi-side"` (one `.img-section` with all `<img>` tags) but place that `.img-section` AFTER the `<table class="poster-table">` block(s) inside `<div class="section-body">`. Useful when the section's table is the primary artifact and figures serve as visual support.
> - **TABLES**: if `SECTION_JSON.content` contains one or more `<table class="poster-table">…</table>` blocks, include EACH ONE verbatim (preserve the entire block byte-for-byte, including `<caption>`, `<thead>`, `<tbody>`, all `<tr>` / `<th>` / `<td>` tags and their attributes) inside `<div class="section-body">` AFTER your summary `<p>`. Do NOT paraphrase, restructure, or trim the table HTML. Exception — drop a table only if it is obviously too large for one column (> 5 columns AND > 6 rows) AND summarizing 2–3 key cells in prose would preserve the result; in that case, drop the table and call out the key numbers in your summary `<p>`.
>
> **Required HTML templates** (pick the one matching LAYOUT):
>
> *LAYOUT = "none"*:
> ```html
> <section class="section">
>   <div class="section-bar" contenteditable="true">SECTION_TITLE</div>
>   <div class="section-body" contenteditable="true">
>     <p>SUMMARY_TEXT</p>
>   </div>
> </section>
> ```
>
> *LAYOUT = "inline"* (single figure):
> ```html
> <section class="section">
>   <div class="section-bar" contenteditable="true">SECTION_TITLE</div>
>   <div class="section-body" contenteditable="true">
>     <p>SUMMARY_TEXT</p>
>     <div class="img-section">
>       <img src="IMAGE_SRCS[0]" alt="ALT_TEXTS[0]" class="figure" />
>     </div>
>   </div>
> </section>
> ```
>
> *LAYOUT = "inline-multi-side"* (≥2 figures, horizontal):
> ```html
> <section class="section">
>   <div class="section-bar" contenteditable="true">SECTION_TITLE</div>
>   <div class="section-body" contenteditable="true">
>     <p>SUMMARY_TEXT</p>
>     <div class="img-section">
>       <img src="IMAGE_SRCS[0]" alt="ALT_TEXTS[0]" class="figure" />
>       <img src="IMAGE_SRCS[1]" alt="ALT_TEXTS[1]" class="figure" />
>       <!-- repeat for IMAGE_SRCS[2], etc. -->
>     </div>
>   </div>
> </section>
> ```
>
> *LAYOUT = "inline-multi-stack"* (≥2 figures, vertical):
> ```html
> <section class="section">
>   <div class="section-bar" contenteditable="true">SECTION_TITLE</div>
>   <div class="section-body" contenteditable="true">
>     <p>SUMMARY_TEXT</p>
>     <div class="img-section">
>       <img src="IMAGE_SRCS[0]" alt="ALT_TEXTS[0]" class="figure" />
>     </div>
>     <div class="img-section">
>       <img src="IMAGE_SRCS[1]" alt="ALT_TEXTS[1]" class="figure" />
>     </div>
>     <!-- one .img-section per figure -->
>   </div>
> </section>
> ```
>
> *With a table* — when `SECTION_JSON.content` contains
> `<table class="poster-table">`, insert the verbatim table block(s)
> after the summary `<p>`. Default placement order inside
> `<div class="section-body">`:
>   1. summary `<p>`
>   2. `<table class="poster-table">…</table>` (all tables, in source order)
>   3. `<div class="img-section">…</div>` (if LAYOUT requires figures)
>
> If LAYOUT is `"inline-multi-after-table"` the order is the same — the
> name is just a hint that the table is the primary artifact. Example:
> ```html
> <section class="section">
>   <div class="section-bar" contenteditable="true">SECTION_TITLE</div>
>   <div class="section-body" contenteditable="true">
>     <p>SUMMARY_TEXT</p>
>     <table class="poster-table">…verbatim from SECTION_JSON.content…</table>
>     <div class="img-section">
>       <img src="IMAGE_SRCS[0]" alt="ALT_TEXTS[0]" class="figure" />
>       <img src="IMAGE_SRCS[1]" alt="ALT_TEXTS[1]" class="figure" />
>     </div>
>   </div>
> </section>
> ```

Применить de-AI шлифовку по `shared-references/academic-writing.md` (разнообразить начала предложений, убрать сигнатурные слова вроде «leverage», «comprehensive», «delve»). Подтягивать ключевые цифры из `WIKI_CONTEXT`, когда он есть — это делает результаты постера конкретными.

Записать все блоки (в порядке отбора) в `poster/outline.html`.

### Шаг 4: Добавить связки между разделами

Применить следующий промпт к собранному outline (адаптировано из PaperX):

> **Prompt**: You are given an HTML-like poster outline of multiple `<section class="section">` blocks. Each section has a title in `<div class="section-bar">` and main text in the first `<p>` inside `<div class="section-body">`.
>
> Generate one bridging sentence per section from the FIRST up to the SECOND-TO-LAST. Place each at the END of that section's first `<p>` to lead into the NEXT section's topic.
>
> **Output**: a JSON array of strings. Length = (number_of_sections − 1). The i-th string bridges section i to section i+1. Each is one sentence (12–25 words), fluent academic English, no newlines.
>
> **Patterns** to prefer:
> - When the next section introduces/elaborates/substantiates a method or idea: "To introduce / elaborate on / substantiate \<next topic\>, we next present \<next title\>."
> - When the next section is experimental: "Next, we evaluate \<subject\> to demonstrate ..." or "We then conduct experiments on \<task\> to empirically validate ..."
> - Always reference the next section's topic without introducing new technical claims.

Распарсить JSON-массив. Для каждой строки дописать её в конец первого `<p>` соответствующего раздела в `poster/outline.html`. Последний раздел остаётся без связки.

### Шаг 5: Собрать постер

```bash
python3 tools/poster.py build \
  --template templates/poster/poster_template.html \
  --outline poster/outline.html \
  --output poster/poster.html

python3 tools/poster.py inject-title \
  --dag poster/dag.json \
  [--authors "{authors override from Step 0 or --authors flag}"] \
  poster/poster.html
```

Флаг `--anonymous` применяется ещё на Шаге 1 (`wiki2dag.py`) — `dag.json` уже несёт каноническое название/авторов, поэтому `inject-title` по умолчанию читает оттуда. Передайте `--authors`, чтобы переопределить, когда `\author{}` в статье намеренно оставлен пустым (например, ради double-blind) — но на постере нужна реальная строка авторов. `--anonymous` (у `inject-title`) всё равно побеждает над `--authors`, если заданы оба.

```bash
# Применить текст площадки + логотипы из Шага 0. Опускайте флаги, которые пользователь пропустил.
python3 tools/poster.py inject-header \
  --venue "{venue from Step 0}" \
  [--affiliation-logo {path}] \
  [--conference-logo {path}] \
  --layout {corners|stacked} \
  poster/poster.html

python3 tools/poster.py inject-figures \
  --dag poster/dag.json \
  --paper-dir paper/ \
  --poster-dir poster/

python3 tools/poster.py validate poster/poster.html
```

`inject-figures` копирует PNG/JPG-источники дословно и конвертирует PDF-источники в PNG при 200 DPI через `pdftoppm`. `validate` проверяет, что каждый `<img src=...>` разрешается, заголовок непустой, есть минимум 3 раздела, и нет остаточных маркеров `TODO`/`FIXME`/`[UNCONFIRMED]`.

### Шаг 5b: Рендер в PNG

После того как валидация прошла, отрендерить HTML-постер в PNG, чтобы у пользователя был плоский скриншот (он же используется как вход на будущем Шаге 5.5 «критика-правка»):

```bash
python3 tools/poster.py render poster/poster.html
```

Это пишет `poster/poster.png` в 2× от CSS-размеров пикселей (по умолчанию 2800×1800). Переопределяется через `--scale {1,2,3}` (1 = быстрый preview, 3 = качество печати).

**Движок рендера**: предпочитается Playwright (Chromium), когда доступен; иначе fallback на subprocess к системному браузеру. Playwright строго предпочтительнее, поскольку он ждёт **конкретных событий** перед скриншотом — `document.fonts.ready`, все события `load` у `<img>`, и стабильности `flow.scrollWidth` на 10 подряд кадрах анимации (fit() сошёлся). Fallback на subprocess использует `--virtual-time-budget=5000` — таймаут «по стенке», который может проигнорироваться при медленных ответах CDN на Google Fonts / KaTeX. Это та же семантика ожидания, что использует PaperX.

**Установка Playwright** (разово, рекомендуется): `pip install playwright && python -m playwright install chromium`. Без него `render` всё равно работает через subprocess; в выводе будет видно `browser: chromium` (subprocess) vs `browser: playwright-chromium` (предпочтительно).

**Детекция браузера при subprocess-fallback**: Chrome → Edge → Chromium → Firefox (последний шанс). Chrome/Edge/Chromium эквивалентны (тот же движок, идентичные CLI-флаги). Firefox работает, но с двумя оговорками — нет HiDPI-масштабирования (PNG получается 1× независимо от `--scale`) и нет аналога `--virtual-time-budget`. `render` печатает предупреждения в stderr, когда переключается на Firefox.

**Safari не поддерживается** — у него нет CLI-флага headless-скриншота; интеграция требовала бы `safaridriver` + Selenium WebDriver. macOS-только пользователям с одним Safari стоит сделать `brew install --cask google-chrome` (одна команда), чтобы открыть весь пайплайн.

Если поддерживаемого браузера не нашлось, `render` выходит с платформо-специфичными подсказками установки. HTML-постер остаётся пригодным в любом браузере — пользователь всё ещё может `open poster/poster.html` напрямую.

### Шаг 5.5: Критика-правка через Claude (скриншот + отчёт о переполнении DOM)

Цель: доработать HTML, используя одновременно **программный отчёт о переполнении** (источник истины из отрисованного DOM) и **скриншот** (визуальный контекст). Отчёт DOM — это то, что и fit(), и LLM могут пропустить: он измеряет нижнюю/правую границу каждого листового элемента относительно краёв потока и точно сообщает о любых обрезаниях. LLM не может объявить сходимость, пока отчёт показывает обрезание; он обязан подрезать текст, пока отчёт не вернётся чистым.

Применяется автоматически; пользовательского взаимодействия нет.

**Условия пропуска**:
- Передан флаг `--no-refine` → пропустить Шаг 5.5 целиком.
- `--refine-iterations 0` → эквивалентно `--no-refine`.
- Шаг 5b не смог получить `poster/poster.png` (нет поддерживаемого браузера) → пропустить с предупреждением.

**Число итераций**: из `--refine-iterations N` (по умолчанию 1, жёсткий потолок 2). Важно: сходимость определяется по отчёту о переполнении, а не только по стабильности текста — см. ниже Termination.

**Поток одной итерации** (i = 1..N):

1. Убедиться, что `poster/poster.png` отражает текущий `poster/poster.html`. Если HTML был изменён с последнего рендера, перезапустить `python3 tools/poster.py render poster/poster.html`.
2. Запустить `python3 tools/poster.py check-overflow poster/poster.html --output raw/tmp/poster.overflow.json` (черновой путь — в `poster/` лежат только финальные артефакты). Прочитать JSON.
3. **Ранняя сходимость (путь только по отчёту)**: если `i == 1` И `overflow.ok == true` И при внимательном осмотре скриншота не видно очевидных проблем с LaTeX/кодировкой/нумерацией (применить обязательный чек-лист из промпта правки ниже к собственной оценке), МОЖНО объявить сходимость прямо здесь: записать `"converged after 0 iterations — DOM clean, no visible content issues"` и выйти. Пропустите этот shortcut, если есть *любое* сомнение — стоимость одного прохода правки мала по сравнению с отправкой постера с тонкими дефектами.
4. Сохранить `pre_html = <current poster.html>` в памяти — нужно для проверки стабильности текста на сходимости.
5. Прочитать `poster/poster.png` (мультимодально), `poster/poster.html` и `raw/tmp/poster.overflow.json` (отчёт-источник истины о клиппинге).
6. Применить промпт правки ниже. Передавать JSON переполнения в составе промпта — LLM использует его, чтобы *точно* знать, какие разделы подрезать, а не гадать по скриншоту. Использовать Claude (в-сессии, мультимодально). НЕ использовать `mcp__llm-review__chat` — он текстовый, по `mcp-servers/llm-review/server.py`.
7. Распарсить вывод LLM: извлечь HTML из первого fenced-блока ```` ```html ````.
8. Записать пересмотренный HTML обратно в `poster/poster.html`. Сохранить как `post_html`.
9. Перезапустить `python3 tools/poster.py validate poster/poster.html`. Если валидация провалилась — остановиться, поднять проблемы пользователю, оставить HTML как есть.
10. Перерендерить в `poster/poster.png`. Перезапустить `check-overflow --output raw/tmp/poster.overflow.json` → обновлённый отчёт.
11. **Проверка сходимости (нужны ОБА)**:
    - (a) Новый отчёт переполнения показывает `ok == true`, И
    - (b) `pre_html` и `post_html` отличаются менее чем на 50 символов внутри региона `.flow`.

    Если оба: объявить сходимость (`"converged after {i} iteration(s) — DOM clean and prose stable"`) и выйти.

    Если `overflow.ok` всё ещё false: правка **обязательна** для следующей итерации; цикл продолжается, даже если текст стабилен. LLM подрезал недостаточно.

    Если бюджет итераций исчерпан, а `overflow.ok` всё ещё false: остановиться с понятным предупреждением («Step 5.5 ran N iterations but couldn't clear DOM overflow — consider re-running with `--refine-iterations 2`, или подрежьте вручную текст самого длинного раздела в `poster/outline.html`»). Оставить HTML / PNG как есть для проверки пользователем.

**Зачем такая схема**: в предыдущей версии LLM объявлял сходимость по случайному визуальному просмотру уменьшенного PNG. Тонкие клиппинги по краям колонок проскакивали. Отчёт переполнения DOM убирает суждение LLM из *обнаружения* клиппинга — клиппинг теперь измерение, а не догадка. Задача LLM становится конкретно *починить* то, что отчёт пометил, а не ещё и решать, есть ли что чинить.

**Промпт правки** (портирован из PaperX `poster_refinement_prompt`; расширен входом JSON переполнения + обязательным pre-flight чек-листом):

> You are an expert Academic Poster Designer and Web Developer. Your task is to refine an existing HTML poster based on its visual rendering (screenshot), the current HTML code, and a structured DOM overflow report.
>
> **INPUTS**:
> 1. **Current Poster Code (HTML)** — full poster.html
> 2. **Visual Render (PNG screenshot)** — poster.png attached via Read
> 3. **DOM Overflow Report (JSON)** — output of `tools/poster.py check-overflow`. This is **ground truth** about which elements are clipped. If `clipped` is non-empty, you MUST fix each entry.
>
> **MANDATORY PRE-FLIGHT CHECKLIST** — answer BEFORE generating any HTML. Write this as a fenced ```` ```json ```` block first; then below it, output the corrected HTML in a separate ```` ```html ```` block.
>
> ```json
> {
>   "overflow_report_ok": <true|false; copy from the report's "ok" field>,
>   "clipped_count":     <integer; the length of the report's "clipped" array>,
>   "col1_bottom_ok":    <true|false; from the screenshot, is the last text line in col 1 ≥ 10 px above the .poster bottom border AND fully readable?>,
>   "col2_bottom_ok":    <true|false; same check for col 2 — pay specific attention to any figure's x-axis label>,
>   "col3_bottom_ok":    <true|false; same check for col 3>,
>   "latex_leaks":       <list of strings; raw LaTeX patterns you found, e.g. ["\\textbf{x}", "\\citep{key}"] — empty list if none>,
>   "numbering_prefixes": <list of strings; section-bars with leading "1.", "A.", etc. — empty list if none>,
>   "will_revise":       <true|false; if ANY of the above signal a problem, this MUST be true and the HTML block below MUST contain trimming/fixes>
> }
> ```
>
> If `will_revise: false`, your HTML block may be identical to the input.
>
> If `will_revise: true`, the HTML block MUST contain real edits addressing each flagged issue. **Do not output unchanged HTML claiming you fixed it** — that's the failure mode this checklist exists to prevent.
>
> **TASKS** (apply only where flagged by the checklist):
>
> **Task 1: Fix LaTeX / encoding leaks** (when `latex_leaks` non-empty)
> - Replace raw LaTeX with HTML entities or Unicode (`\\textbf{x}` → `<strong>x</strong>`, `\\citep{key}` → `[N]`, `$d_S \\ge 10$` → `d_S ≥ 10`).
>
> **Task 2: Normalize section headers** (when `numbering_prefixes` non-empty)
> - Strip leading `1.`, `2.1`, `A.`, `E.`, `- `, etc. from `<div class="section-bar">` contents.
>
> **Task 3: Fix DOM-reported clipping** (when `overflow_report_ok: false`)
> - The JSON's `clipped` array names every offending element with its `section_title`, `tag`, `bottom_overflow_px`, and a content `preview`. For each clipped element, **trim the corresponding section's prose conservatively** (drop filler words, tighten sentences) until that element fits. Never delete claims, citations, or math expressions.
>
> **Task 4: Fix screenshot-only issues** (when any `colN_bottom_ok: false`)
> - The DOM check has tolerance; visually cramped content (line right against the border) may still pass `overflow.ok: true`. If the screenshot shows this, trim the relevant column's prose by 5–15 words.
>
> **Output requirements**:
> - First, the ```` ```json ```` checklist block (mandatory).
> - Then, the ```` ```html ```` block: complete, runnable HTML.
> - Preserve the CSS, the `<script>` fit algorithm, and font-related settings exactly. Only edit content inside `<section class="section">` and the title/authors slots.
>
> **HTML poster**:
> ```html
> {full content of poster/poster.html}
> ```
>
> **DOM Overflow Report**:
> ```json
> {full content of raw/tmp/poster.overflow.json}
> ```
>
> **Screenshot**:
> *(the contents of poster/poster.png attached via the Read tool — Claude reads it as an image)*

**Условия завершения**:
- **Сходимость (предпочтительно)**: `overflow.ok=true` И диффер текста < 50 символов. Выход нормальный.
- **Потолок итераций достигнут с `overflow.ok=true`**: тоже выход нормальный.
- **Потолок итераций достигнут с `overflow.ok=false`**: остановиться и предупредить пользователя — бюджета не хватило, чтобы убрать весь клиппинг. Подсказать `--refine-iterations 2` или ручную подрезку самого длинного раздела в `poster/outline.html`.
- **В выводе LLM нет JSON-чек-листа** → остановиться, в лог предупреждение («refinement LLM did not produce the mandatory pre-flight checklist»), HTML оставить как есть.
- **В выводе LLM нет HTML fenced-блока** → остановиться, лог-предупреждение, HTML оставить как есть.
- **Валидация падает после правки** → остановиться, поднять проблемы валидации, HTML оставить как есть.
- **LLM объявляет `will_revise: false`, но `overflow.ok` = false** → лог-предупреждение («refinement LLM ignored DOM clipping report»), продолжить со следующей итерацией, если бюджет остался; иначе предупредить пользователя.

### Шаг 6: Опциональная критика Review LLM (`--review`)

Если передан `--review`, отправить HTML-постер в Review LLM:

```
mcp__llm-review__chat
  system: "You are a senior researcher reviewing an academic poster.
           Evaluate: (1) Is the content hierarchy clear? (2) Are key results prominently placed?
           (3) Is each section self-contained and readable? (4) Is the visual balance good (text vs figures)?
           (5) Are transitions between sections logical? (6) Would a passerby understand the contribution in 30 seconds?"
  message: |
    ## Poster HTML
    {full content of poster/poster.html}

    ## DAG
    {full content of poster/dag.json}

    Review for: content completeness, text density, figure selection, narrative flow.
    Flag any section that is unclear, off-topic, or missing key context.
```

Применить правки, отредактировав `poster/outline.html` и заново прогнав Шаг 5. Не зацикливать больше 2 раундов «ревью-правка».

### Шаг 7: Лог и отчёт

```bash
python3 tools/research_wiki.py log wiki/ \
  "poster | generated poster for '{title}' | {N} sections, {M} figures | reviewed: {yes/no}"
```

Напечатать POSTER_REPORT:

```markdown
# Poster Report

## Source
- Paper: {title}
- Authors: {authors}
- Paper directory: {paper_dir}

## Generation
- Sections included: {N}/{total available}
- Figure selection mode: {interactive | auto | none}
- Figures embedded: {M}
- PDF→PNG conversions: {K}
- Header: venue='{venue}', affiliation={path|none}, conference={path|none}, layout={corners|stacked}
- Critique-revise (Step 5.5): {k/N iterations applied | converged after k/N (no material changes) | skipped (--no-refine) | skipped (no headless browser)}
- Review LLM (Step 6): {invoked / skipped}

## Output
- poster/poster.html ← открыть в браузере
- poster/poster.png ← плоский скриншот, 2× CSS (по умолчанию 2800×1800)
- poster/dag.json (промежуточный, переиспользуется /slides /pr)

## Export to PDF
Открыть `poster/poster.html` в Chrome / Edge / Firefox, затем **Cmd+P** (macOS)
или **Ctrl+P** (Win/Linux) → **Save as PDF**. Рекомендуемые настройки печати:
- Layout: **Landscape**
- Paper size: **Custom 1400×900 px** (или Letter / A3 Landscape, если Custom недоступен)
- Margins: **None**
- Scale: **100%** (или «Fit to page», если 100% переполняет)
- Background graphics: **On** (чтобы шапка и section-bars отрисовались с фоном)

## Notes
- {любые предупреждения, например, недостающие рисунки, какие разделы отобраны и т.п.}
```

## Constraints

- **Не править исходники `paper/`**: этот навык read-only к LaTeX-источникам (`main.tex`, `sections/*.tex`, `figures/`, `references.bib`, `math_commands.tex`). Единственные разрешённые записи в `paper/`: (a) `paper/.author_display.txt` — кеш авторов из Шага 0; (b) `paper/figures/_tikz_<sec>_<label>.png` — кеш растеризованных TikZ-рисунков (Шаг 1, см. «TikZ figures» в Шаге 1). Префикс `_tikz_` помечает их как производные от `paper/sections/*.tex`; их безопасно удалять (следующий запуск пересоберёт). Весь остальной вывод — в `poster/`.
- **Не создавать сущности wiki или рёбра графа**: постер — презентационный артефакт.
- **Переиспользовать уже скомпилированные рисунки**: не пересобирать рисунки из `paper/figures/plot_*.py`. Пользователь уже запускал `/paper-compile`.
- **Соблюдать `--anonymous`**: когда задан, авторы становятся «Anonymous» и в `dag.json`, и в шапке постера.
- **Потолок числа разделов**: жёстко 6 разделов, чтобы постер читался при 1400×900. Разделы отбираются по приоритетному списку из Шага 2.5; Related Work / Background / Appendix отбрасываются первыми, когда у статьи разделов больше, чем потолок.
- **Summary в 40 слов**: по `poster_outline_prompt`, абзац каждого раздела ≤ 40 слов до того, как добавляются связки.
- **de-AI шлифовка обязательна**: по `shared-references/academic-writing.md`. Избегать сигнатурных начал («In this work», «We propose», «Our approach»), заменять накачанные глаголы («leverage» → «use», «delve» → «examine»).
- **Строгая подстановка в шаблон**: `tools/poster.py build` подставляет только между `<div class="flow" id="flow">...</div>`; не править CSS шаблона и JavaScript-алгоритм fit().
- **Отбор рисунков по умолчанию интерактивный**: если не передан ни `--auto-figures`, ни `--no-figures`, запускается манифест + поток вопросов на Шаге 2.5. Эти флаги принадлежат пользователю по правилу 5 CLAUDE.md — не выводить их автоматически; если сомневаетесь в режиме, спросите.
- **Никакой специальной вёрстки для широких рисунков**: каждый рисунок отрисовывается inline внутри своего `<section>`. Флаг `wide` на узлах visual — чисто информационный, нужен, чтобы вывести маркер ⚠ в манифесте и дать пользователю выбрать альтернативу или пропустить тесный рисунок. Будущий навык генерации рисунков должен решать проблему соотношения сторон «на стороне источника», производя рисунки, заточенные под постер.

## Error Handling

- **`paper/main.tex` не найден**: ошибка с текстом «Run /paper-draft first to generate the paper.»
- **В `\input{sections/...}` не найдено ни одного раздела**: ошибка со списком файлов, в которых искали; предложить проверить `main.tex` на нестандартные включения разделов.
- **Нет ссылок на рисунки**: продолжать с текстовыми разделами; предупредить в POSTER_REPORT.
- **`pdftoppm` не установлен**: PDF-рисунки не конвертируются; предупредить и предложить `brew install poppler` (macOS) или `apt install poppler-utils` (Linux). Постер всё равно рендерится, но со сломанными ссылками на эти рисунки.
- **Вложенные пути рисунков** (`paper/figures/exp1/foo.pdf`): бридж сейчас сплющивает в `images/foo.png`, и резолвер рисунков смотрит только в `paper/figures/`. Если два рисунка во вложенных каталогах имеют одно и то же имя файла, выигрывает второй. Поддерживается плоская раскладка `paper/figures/`.
- **`PIL`/Pillow не установлен**: разрешения изображений не вычислимы; у visuals в `dag.json` пустой `resolution`. `poster_outline_prompt` теряет тай-брейкер «выигрывает самое высокое разрешение» — Claude выбирает по порядку разделов. Предложить `pip install Pillow`.
- **Валидация падает**: вывести все проблемы в stderr; не удалять частичный вывод. Пользователь может починить outline и перезапустить с Шага 5.
- **Не нашёлся поддерживаемый браузер для `render`**: напечатать платформенные инструкции установки (Chrome / Edge / Chromium рекомендованы; Firefox — fallback) и продолжить. HTML-постер всё равно пригоден; не хватает только PNG. Шаг 5.5 «критика-правка» тоже пропускается (нет скриншота → нечего критиковать). Safari не поддерживается (нет headless CLI).
- **Используется Firefox-fallback**: `render` печатает предупреждения в stderr (нет HiDPI-масштаба, вёрстка может быть не полностью сошедшейся). Вывод функциональный, но качество ниже Chrome/Edge. Подсказать пользователю установить Chromium-браузер для лучшего результата.
- **Битый вывод правки (Шаг 5.5)**: если LLM не вернул fenced ```` ```html ```` блок с валидным `<section>` + `<h1 class="title">`, остановить цикл итерации, оставить HTML без изменений и поднять предупреждение. НЕ перезаписывать HTML битым выводом.
- **Review LLM недостижим**: пропустить Шаг 6, отметить в отчёте, продолжить.

## Dependencies

### Tools (через Bash)
- `python3 tools/wiki2dag.py build --paper-dir <dir> --output <path> [--anonymous] [--citations]` — собрать `dag.json`; `--citations` включает обратно inline-маркеры `[N]` (по умолчанию выбрасываются, на постере нет списка ссылок)
- `python3 tools/poster.py build --template <path> --outline <path> --output <path>` — подставить outline
- `python3 tools/poster.py inject-title --dag <path> <poster.html> [--anonymous] [--authors STR]` — выставить название/авторов; `--authors` перекрывает поле автора из `dag.json`, если статья была анонимизирована в источнике
- `python3 tools/poster.py inject-header <poster.html> [--venue STR] [--affiliation-logo PATH] [--conference-logo PATH] [--layout corners|stacked]` — текст площадки + опциональные логотипы
- `python3 tools/poster.py inject-figures --dag <path> --paper-dir <path> --poster-dir <path>` — копирование/конверсия рисунков
- `python3 tools/poster.py validate <poster.html>` — sanity-проверки
- `python3 tools/poster.py render <poster.html> [--scale 1|2|3] [--output PATH]` — HTML → PNG через headless-браузер (Chrome / Edge / Chromium предпочтительнее, Firefox fallback)
- `python3 tools/poster.py check-overflow <poster.html> [--output PATH]` — DOM-запрос через Playwright на обрезанный контент; выдаёт `poster.overflow.json`. Используется как источник истины на Шаге 5.5.
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог
- `pdflatex` (TeX Live) — нужен для растеризации TikZ-рисунков (Шаг 1); поставить через `brew install --cask mactex` / `apt install texlive-full`. С пакетами `tikz`, `pgfplots`, `standalone`, `booktabs`, `multirow`, `array`, `xcolor`, `amsmath`, `amssymb`. Если отсутствует, TikZ-рисунки внутри `\begin{figure}` без `\includegraphics{}` отбрасываются с предупреждением в stderr; остальная сборка продолжается.
- `pdftoppm` (poppler) — конверсия PDF → PNG при 200 DPI (и для рисунков статьи, и для растеризованных TikZ)
- `pdfinfo` (poppler) — размер страницы PDF для определения разрешения
- Playwright + Chromium (предпочтительно, опционально) — `pip install playwright && python -m playwright install chromium`. Включает ожидания по событиям (fonts/images/fit-stable). Грациозно откатывается, если отсутствует.
- Headless-браузер из системы (fallback) — детектится в таком порядке: Google Chrome → Microsoft Edge → Chromium → Firefox. Chrome/Edge/Chromium эквивалентны; Firefox рендерит только в масштабе 1× и без sync-wait. Safari не поддерживается (нет headless CLI).

### MCP Servers
- `mcp__llm-review__chat` — опциональное кросс-модельное ревью (`--review`)

### Claude Code Native
- `Read` — чтение `.tex`, `dag.json`, `outline.html`
- `Write` — запись `outline.html`
- `Edit` — применение связок к `outline.html`
- `Bash` — вызов `wiki2dag`, `poster`, `research_wiki`

### Shared References
- `.claude/skills/shared-references/academic-writing.md` — стандарты de-AI шлифовки
- `.claude/skills/shared-references/cross-model-review.md` — протокол Review LLM (при `--review`)

### Called by
- Ручной вызов пользователем
- Будущее: `/research` Stage 5b (после paper-compile)
