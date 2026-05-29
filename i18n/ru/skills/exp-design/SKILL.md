---
description: Проектирование экспериментов под идею — очертить гипотезу идеи → спроектировать блоки экспериментов (baseline / validation / ablation / robustness) → построить порядок запуска → опционально ревью от Review LLM → записать в wiki
argument-hint: <idea-slug-or-hypothesis> [--linked-idea <idea-slug>] [--review] [--budget <gpu-hours>]
---

# /exp-design

> По идее (или произвольной текстовой гипотезе) спроектировать полный план экспериментов.
> Центр всего — идея: очертить её гипотезу по трём измерениям — Target (цель), Decomposition (декомпозиция), Threats (угрозы).
> Спроектировать четыре типа блоков экспериментов: baseline (воспроизведение базовой линии), validation (главная проверка), ablation (изоляция факторов), robustness (стресс-тест устойчивости).
> Эксперименты упорядочиваются по зависимостям с решающими «воротами» между стадиями (sanity не прошёл → ранний стоп).
> Опциональное ревью от Review LLM (внешняя ревьюер-модель) проверяет полноту плана. Все эксперименты пишутся в `wiki/experiments/` и обратной ссылкой через поле frontmatter `linked_idea` ссылаются на идею.

## Inputs

- `idea`: одно из:
  - Slug из `wiki/ideas/` (например, `sparse-lora-for-edge-devices`) — рекомендованный путь
  - Произвольная текстовая формулировка гипотезы (допустимо; страница идеи будет создана или сослана)
- `--linked-idea <idea-slug>` (опционально): явная привязка, когда позиционный аргумент — свободный текст, но у пользователя уже есть страница идеи, на которую должен ссылаться каждый новый эксперимент. Эквивалентно передаче slug позиционно; нужно, чтобы SPA (single-page application — одностраничное веб-приложение) могло вызывать `/exp-design --linked-idea <slug>` из читалки идеи.
- `--review` (опционально): включить ревью от Review LLM — проверку полноты плана экспериментов
- `--budget <gpu-hours>` (опционально): общий лимит вычислительного бюджета (часы GPU), влияет на масштаб robustness-экспериментов

## Outputs

- `wiki/experiments/{slug}.md` — одна страница на блок эксперимента (status: `planned`, `linked_idea` заполнен)
- `wiki/graph/edges.jsonl` — новые рёбра `tested_by`: идея → эксперимент
- `wiki/ideas/{slug}.md` — обновлённое поле `linked_experiments`
- `wiki/graph/context_brief.md` — пересобран
- `wiki/graph/open_questions.md` — пересобран
- `wiki/log.md` — добавлена запись в лог
- **EXPERIMENT_PLAN_REPORT** (печатается в терминал) — сводка по блокам экспериментов, порядок запуска, бюджет

## Wiki Interaction

### Reads
- `wiki/ideas/{slug}.md` — гипотеза, подход, риски, аргумент новизны идеи, `origin_gaps`
- `wiki/concepts/*.md` и `wiki/topics/*.md` — ссылаются через `origin_gaps` идеи (концепции/темы, которые эта идея закрывает)
- `wiki/methods/*.md` — релевантные переиспользуемые методы, на которые опирается идея (источник — ссылки в её `## Approach sketch`)
- `wiki/papers/*.md` — для настройки baseline и прежних протоколов экспериментов, через `concepts.key_papers` / `methods.source_papers`
- `wiki/experiments/*.md` — существующие эксперименты (избежать дублирующих проектов, переиспользовать конфиги setup)
- `wiki/graph/context_brief.md` — глобальный контекст
- `wiki/graph/open_questions.md` — пробелы в знаниях (определяют приоритет экспериментов)

### Writes
- `wiki/experiments/{slug}.md` — создать страницы экспериментов (одна на блок); у каждой непустое поле frontmatter `linked_idea`
- `wiki/ideas/{slug}.md` — дописать slug-и новых экспериментов в `linked_experiments`; при необходимости перевести статус из `proposed` в `in_progress`
- `wiki/graph/edges.jsonl` — добавить рёбра `tested_by` (идея → эксперимент)
- `wiki/graph/context_brief.md` — пересобрать
- `wiki/graph/open_questions.md` — пересобрать
- `wiki/log.md` — дописать операционный лог

### Graph edges created
- `tested_by`: идея → эксперимент (идея проверяется этим экспериментом). Обратное направление фиксируется полем frontmatter `linked_idea` эксперимента, которое `xref.yaml` разворачивает в список `linked_experiments` идеи.

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень wiki-проекта (каталог, содержащий `wiki/`, `raw/`, `tools/`).

### Шаг 1: загрузить контекст

1. **Разобрать вход «идея»**:
   - Если slug (или передан `--linked-idea`): прочитать `wiki/ideas/{slug}.md`, извлечь разделы `## Motivation`, `## Hypothesis`, `## Approach sketch`, `## Novelty argument`, `## Risks` плюс поля frontmatter `origin_gaps`, `tags`, `target_venue`, `priority`, `novelty_score`.
   - Если свободный текст: использовать его напрямую как описание гипотезы и предупредить, что страница идеи не привязана; пользователю стоит передать `--linked-idea`, чтобы каждый эксперимент нёс slug `linked_idea`. Без slug идеи — завершиться с ошибкой: новая схема требует `linked_idea` у каждого эксперимента.
2. **Загрузить релевантный контекст wiki**:
   - Прочитать `wiki/graph/context_brief.md` (глобальный контекст)
   - Прочитать `wiki/graph/open_questions.md` (пробелы в знаниях)
   - Из `origin_gaps` идеи прочитать каждую `wiki/concepts/{slug}.md` или `wiki/topics/{slug}.md`. По их `key_papers` (у концепций) / `## Seminal works` + `## SOTA tracker` (у тем) восстановить релевантные `wiki/papers/*.md` для настройки baseline.
   - По wikilink-ам из `## Approach sketch` прочитать упомянутые страницы `wiki/methods/{slug}.md` — они показывают, какие переиспользуемые техники наследует идея и какие факторы войдут в ablation.
   - Прочитать существующие `wiki/experiments/*.md`, у которых `linked_idea` равен текущей идее (избежать повторения старых проектов).

### Шаг 2: очертить гипотезу

Разложить раздел `## Hypothesis` идеи по трём измерениям. Результат шага — табличный «лист scope», а не новые страницы wiki: `/exp-design` не создаёт concepts и methods. (Если в ходе очерчивания всплывает недостающая концепция — правильный путь это `/edit` или `/ingest`, а не молчаливое создание здесь.)

1. **Измерение Target** — центральное утверждение идеи, переформулированное как одно проверяемое утверждение. Обычно 1, максимум 2.
2. **Измерение Decomposition** — перечислить каждый независимый фактор в предложенном подходе. Одна строка на фактор; это «скелет» ablation.
3. **Измерение Threats** — известные риски, альтернативные объяснения, граничные условия. Источники: раздел `## Risks` идеи, `## Limitations` исходных статей и любые `## Open problems` связанных концепций/тем. Это «скелет» robustness.

Вывод: markdown-таблица с колонками `dimension | proposition | source (idea section / concept / method / paper)`.

### Шаг 3: спроектировать блоки экспериментов

Спроектировать блоки экспериментов по каждой строке scope. Четыре типа:

**A. Baseline-эксперименты (воспроизведение базовой линии)**:
- Назначение: подтвердить, что проблема существует и базовая линия воспроизводится
- Воспроизвести ключевой эксперимент из наиболее релевантной статьи (находится через `origin_gaps → concept.key_papers` или `## Approach sketch → method.source_papers`)
- Критерий успеха: результаты baseline отклоняются менее чем на 5% от опубликованных значений (этот же порог используется в решающих воротах Stage 1 ниже — не вводить другое число где-либо ещё)
- Вычисления: обычно минимальные

**B. Validation-эксперименты (проверка Target)**:
- Назначение: проверить центральное утверждение идеи поверх baseline
- Метрики: статистически значимое улучшение относительно baseline
- Нужно достаточно прогонов и сидов для надёжности (рекомендация ≥ 3 сидов)
- Вычисления: умеренные

**C. Ablation-эксперименты (проверка факторов Decomposition)**:
- Назначение: изолировать вклад каждого независимого фактора
- Каждое ablation убирает один фактор и проверяет получившуюся просадку производительности
- N факторов → N экспериментов ablation
- Вычисления: примерно как validation × N

**D. Robustness-эксперименты (отсечение Threats)**:
- Назначение: отсечь известные риски и альтернативные объяснения, проверить, что метод работает в разных условиях
- Измерения вариации: размер модели, датасет, гиперпараметры, домен
- Тестировать как минимум 2 измерения вариации
- Вычисления: зависят от `--budget`

Каждый блок эксперимента несёт:
- `title`: описательный заголовок
- `linked_idea`: slug исходной идеи (обязателен; требуется схемой и проверяется при записи)
- `hypothesis`: конкретная гипотеза, которую проверяет этот эксперимент
- `type`: baseline / validation / ablation / robustness — фиксируется как тег, а не отдельное поле-перечисление frontmatter (поля `type` у экспериментов в схеме нет)
- `setup`: модель, датасет, железо, фреймворк
- `metrics`: список метрик оценки
- `baseline`: базовая линия для сравнения
- `success_criterion`: явный критерий «прошло/не прошло» (живёт в `## Procedure` страницы эксперимента)
- `estimated_gpu_hours`: оценка вычислительного времени
- `seeds`: количество случайных сидов (рекомендация ≥ 3)

### Шаг 4: построить порядок запуска

Отсортировать эксперименты по зависимостям и задать решающие ворота:

```
Stage 0: Sanity check
  └── Маленький запуск (1 эпоха / 100 шагов), чтобы убедиться, что нет багов в коде, данные загружаются, GPU доступен, loss падает
  └── Ворота: sanity не прошёл → стоп, чинить код

Stage 1: Baseline (воспроизведение baseline)
  └── Воспроизвести результаты baseline
  └── Ворота: отклонение baseline > 5% → стоп, проверять реализацию (тот же порог, что и в критерии успеха Шага 3)

Stage 2: Validation (главная проверка)
  └── Проверить центральное утверждение идеи поверх baseline
  └── Ворота: улучшения нет → стоп, разобрать причину (идея может не выдерживать)

Stage 3: Ablation (изоляция факторов)
  └── Несколько ablation могут идти параллельно
  └── Ворота: если ablation одного фактора не показывает эффекта → записать, остальные ablation продолжаются

Stage 4: Robustness (проверка устойчивости)
  └── Запускается только после успеха Stage 2
  └── Масштаб определяется оставшимся `--budget`
```

Вывод:
- Упорядоченный список экспериментов (с зависимостями)
- Условия решающих ворот на каждой стадии
- Общая оценка вычислительного бюджета (если превышает `--budget`, скорректировать масштаб Stage 4)

### Шаг 5: опциональное ревью от Review LLM (`--review`)

Если задан `--review`:

```
mcp__llm-review__chat:
  system: "You are a senior ML researcher reviewing an experiment plan.
           Focus on: missing baselines, missing ablations, unfair comparisons,
           statistical rigor (enough seeds?), and dataset selection.
           For every issue found, suggest a concrete fix."
  message: |
    ## Idea
    {idea title, hypothesis, novelty argument}

    ## Experiment Plan
    {complete experiment plan: scope sheet, blocks, run order, budgets}

    ## Context
    {related papers' experiment setups, concepts/methods the idea inherits}

    ## Review Questions
    1. Are any critical experiments missing?
    2. Are the baselines fair and comprehensive?
    3. Is the ablation design sufficient to isolate each contribution?
    4. Are the success criteria well-defined and reasonable?
    5. Any statistical concerns (sample size, variance, seeds)?
```

Доработать план по обратной связи Review LLM (добавить пропущенные эксперименты, поправить нереалистичные критерии).

### Шаг 6: записать в wiki

1. **Создать страницы экспериментов**:
   Для каждого блока:
   ```bash
   python3 tools/research_wiki.py slug "<experiment-title>"
   ```
   Создать `wiki/experiments/{slug}.md` строго по `runtime/schema/entities.yaml::experiments` и `runtime/templates/experiments.md.tmpl` — каждое поле frontmatter ниже должно присутствовать, даже пустое, потому что `/exp-run` позже обновляет их через `tools/research_wiki.py set-meta`, а `set-meta` отказывается создавать поля, которых ещё нет:
   ```yaml
   ---
   title: ""
   slug: ""
   status: planned
   linked_idea: "{idea-slug}"   # ОБЯЗАТЕЛЬНО (требуется схемой). Обратная ссылка на wiki/ideas/{idea-slug}.md::linked_experiments через xref.yaml.
   hypothesis: ""
   tags: []                     # включить сюда тег типа: ["baseline"], ["validation"], ["ablation"] или ["robustness"]
   setup:
     model: ""
     dataset: ""
     hardware: ""
     framework: ""
   metrics: []
   baseline: ""
   outcome: ""                  # пусто до Phase 4 в /exp-run — succeeded | failed | inconclusive
   key_result: ""               # пусто до Phase 4 в /exp-run
   date_planned: YYYY-MM-DD
   date_completed: ""           # пусто до Phase 4 в /exp-run
   run_log: ""                  # пусто до Phase 2 в /exp-run
   started: ""                  # пусто до Phase 2 в /exp-run (ISO-метка времени, ставится через set-meta)
   estimated_hours: 0           # 0 до Phase 2 в /exp-run (ставится через set-meta)
   remote:                      # полный блок должен присутствовать, чтобы /exp-run --env remote мог через Edit заполнить вложенные поля
     server: ""
     gpu: ""
     session: ""
     started: ""
     completed: ""
   ---

   ## Objective
   {что этот эксперимент доказывает о связанной идее}

   ## Setup
   {детальный setup: модель, датасет, железо, гиперпараметры}

   ## Procedure
   {пошаговый план выполнения, включая явный критерий успеха}

   ## Results
   (заполнить после /exp-run)

   ## Analysis
   (заполнить после /exp-run)

   ## Idea updates
   (заполнить после /exp-eval — фиксирует переход status / pilot_result связанной идеи)

   ## Follow-up
   {запасные планы: что делать при успехе / провале}
   ```

2. **Добавить рёбра графа**:
   ```bash
   # Для каждого эксперимента, idea → experiment
   python3 tools/research_wiki.py add-edge wiki/ \
     --from "ideas/{idea-slug}" --to "experiments/{slug}" \
     --type tested_by --evidence "Designed by /exp-design"
   ```

3. **Обновить страницу идеи**:
   - Дописать все новые slug-и экспериментов в `linked_experiments` файла `wiki/ideas/{idea-slug}.md`
   - Если статус идеи `proposed` — перевести в `in_progress` через `tools/research_wiki.py transition`

4. **Обновить `index.md`**: дописать записи в категории экспериментов.

5. **Пересобрать производные данные**:
   ```bash
   python3 tools/research_wiki.py rebuild-context-brief wiki/
   python3 tools/research_wiki.py rebuild-open-questions wiki/
   ```

6. **Дописать в лог**:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "exp-design | {N} experiments designed for idea {slug} | linked_idea: {slug}"
   ```

7. **Вывести EXPERIMENT_PLAN_REPORT в терминал**:
   ```markdown
   # Experiment Plan Report

   ## Target Idea
   - Idea: [[idea-slug]]
   - Hypothesis: {hypothesis}
   - Novelty score: N/5 (or "—" if not yet scored)

   ## Scoped Hypothesis
   | Dimension | Proposition | Source |
   |-----------|-------------|--------|
   | target | {target proposition} | idea ## Hypothesis |
   | decomposition | {factor 1} | method [[method-slug]] |
   | decomposition | {factor 2} | method [[method-slug]] |
   | threat | {known risk} | idea ## Risks / concept ## Open problems |

   ## Experiment Blocks
   | # | Experiment | Type | Linked idea | GPU-hrs | Stage |
   |---|-----------|------|-------------|---------|-------|
   | 1 | [[baseline-slug]] | baseline | idea-slug | 2 | 1 |
   | 2 | [[validation-slug]] | validation | idea-slug | 8 | 2 |
   | 3 | [[ablation-1-slug]] | ablation | idea-slug | 8 | 3 |
   | 4 | [[robustness-slug]] | robustness | idea-slug | 16 | 4 |

   ## Run Order
   Stage 0: Sanity → Stage 1: Baseline → Stage 2: Validation → Stage 3: Ablation → Stage 4: Robustness
   Decision gates at each stage boundary.

   ## Budget
   - Total estimated: {N} GPU-hours
   - Budget limit: {--budget or "unlimited"}

   ## Next Steps
   - Run `/exp-run [[baseline-slug]]` to start Stage 1
   - After each stage, run `/exp-eval` to update the linked idea's status / pilot_result
   ```

## Constraints

- **Каждый эксперимент обязан ссылаться на идею**: `linked_idea` требуется и схемой, и контрактом этого навыка. Если страницы идеи нет — отказаться проектировать эксперименты; направить пользователя сначала запустить `/ideate` или написать страницу идеи.
- **Никаких дублей экспериментов**: перед созданием просканировать `wiki/experiments/*.md` на наличие экспериментов с теми же `linked_idea` + `hypothesis`.
- **Очерченные утверждения не сохраняются**: таблица измерений из Шага 2 — артефакт планирования, а не запись в wiki. Не создавать новые страницы concepts/methods/topics из `/exp-design`.
- **Критерии успеха должны быть количественными**: критерий успеха каждого блока обязан содержать конкретное число (например, «> 2% улучшения точности»). Помещать его в тело раздела `## Procedure`.
- **Минимум 3 сида**: эксперименты, где нужна статистическая надёжность (validation, ablation), обязаны задавать ≥ 3 случайных сида.
- **Рёбра графа — через `tools/research_wiki.py`**: руками `edges.jsonl` не править.
- **Жизненный цикл идеи движется только вперёд**: `proposed → in_progress`, необратимо (управляется `entities.yaml::ideas.lifecycle`).
- **Уникальность slug**: перед созданием проверить, что slug ещё не занят.

## Error Handling

- **Идея не найдена**: попросить пользователя проверить slug, перечислить кандидатов в `wiki/ideas/`.
- **Свободный текст без `--linked-idea`**: отказаться продолжать — направить пользователя сначала к `/ideate` либо передать `--linked-idea`.
- **Похожий эксперимент уже есть**: перечислить существующие эксперименты, спросить пользователя — добавлять или пропустить.
- **Review LLM недоступен** (в режиме `--review`): пропустить Шаг 5, отметить в отчёте «unreviewed — Review LLM unavailable».
- **Бюджета не хватает**: уменьшить масштаб robustness-экспериментов Stage 4, отметить фактическое распределение бюджета в отчёте.
- **Конфликт slug**: дописать числовой суффикс (например, `sparse-lora-ablation-v2`).
- **Wiki пустая**: продолжать в штатном режиме, но baseline-эксперименты не имеют опорных результатов для сравнения; рекомендовать сначала прогнать `/ingest` по релевантным статьям.

## Dependencies

### Tools (через Bash)
- `python3 tools/research_wiki.py slug "<title>"` — сгенерировать slug
- `python3 tools/research_wiki.py add-edge wiki/ ...` — добавить ребро графа
- `python3 tools/research_wiki.py transition wiki/ideas/{slug}.md --to in_progress` — продвинуть жизненный цикл идеи
- `python3 tools/research_wiki.py set-meta wiki/ideas/{slug}.md linked_experiments [<slug>] --append` — обновить `linked_experiments` у идеи
- `python3 tools/research_wiki.py rebuild-context-brief wiki/` — пересобрать query_pack
- `python3 tools/research_wiki.py rebuild-open-questions wiki/` — пересобрать gap_map
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог

### MCP Servers
- `mcp__llm-review__chat` — ревью плана экспериментов в Шаге 5 (опционально)

### Claude Code Native
- `Read` — читать страницы wiki
- `Glob` — искать существующие эксперименты

### Shared References
- `.claude/skills/shared-references/cross-model-review.md` — независимость ревью от Review LLM в Шаге 5 (если включено)

### Called by
- `/research` Stage 2 (стадия проектирования экспериментов)
- Прямой вызов пользователем
- Кнопка-действие на странице идеи в SPA (`/exp-design --linked-idea <idea-slug>` через `tools/serve.py`)
