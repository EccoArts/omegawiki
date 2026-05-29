---
description: Собрать план статьи из графа идей — карта доказательств → нарративная структура → план разделов + план рисунков + план цитирования, обязательная проверка через Review LLM (внешняя модель-ревьюер)
argument-hint: <idea-slugs...> --venue <ICLR|NeurIPS|ICML|ACL|CVPR|IEEE> [--title <working-title>]
---

# /paper-plan

> Собрать план статьи из графа идей в wiki.
> На вход — целевые идеи (status `validated` или `in-progress` с успешными экспериментами), указанная целевая площадка (конференция/журнал). На выходе — карта доказательств из wiki → определение нарративной структуры → план разделов + план рисунков + план цитирования.
> Проверка через Review LLM — обязательный шаг (выступает в роли area chair — председателя секции — и оценивает убедительность плана).
> Записывается как PAPER_PLAN.md в `wiki/outputs/`.
>
> Ключевое отличие: план идёт от графа идей — каждый раздел существует потому, что поддерживает конкретную идею (или её доказательства/методы), а не потому, что «так принято в статьях».

## Inputs

- `ideas`: список слагов целевых идей (через пробел)
  - у каждой идеи должен быть `status: validated` или `in_progress` с хотя бы одним экспериментом `succeeded`
  - если переданы идеи в статусе `proposed` или `invalidated` — предупредить, но продолжить
- `--venue` (обязательно): целевая площадка, определяет лимит страниц и требования к формату
  - поддерживаются: `ICLR` / `NeurIPS` / `ICML` / `ACL` / `CVPR` / `IEEE`
- `--title` (необязательно): рабочее название; если не задано — генерируется из целевых идей

## Outputs

- `wiki/outputs/paper-plan-{slug}-{date}.md` — полный план статьи (PAPER_PLAN.md)
- `wiki/graph/edges.jsonl` — новые рёбра `derived_from` (план → исходные идеи/статьи)
- `wiki/graph/context_brief.md` — пересобран
- `wiki/log.md` — дописанная запись в лог
- **PAPER_PLAN_REPORT** (печатается в терминал) — сводка по плану

## Wiki Interaction

### Reads
- `wiki/ideas/*.md` — Hypothesis, Motivation, Approach sketch, Novelty argument, status, novelty_score, target_venue, linked_experiments, origin_gaps
- `wiki/experiments/*.md` — поддерживающие эксперименты (связаны через `linked_idea`); результаты, метрики, `key_result`
- `wiki/methods/*.md` — методы, на которые ссылается Approach sketch идеи (Mechanism, Procedure, `source_papers`)
- `wiki/papers/*.md` — статьи-источники доказательств (Method, Results, Related)
- `wiki/concepts/*.md` — концепции, на которые указывает `origin_gaps` идеи (Definition, Variants, Comparison)
- `wiki/topics/*.md` — темы, на которые указывает `origin_gaps` идеи (Overview, Open problems)
- `wiki/graph/context_brief.md` — глобальный контекст
- `wiki/graph/open_questions.md` — пробелы в знаниях (фиксировать ограничения статьи)
- `wiki/graph/edges.jsonl` — граф связей (строить логическую цепочку нарратива)
- `.claude/skills/shared-references/academic-writing.md` — принципы письма
- `.claude/skills/shared-references/citation-verification.md` — дисциплина цитирования

### Writes
- `wiki/outputs/paper-plan-{slug}-{date}.md` — файл плана статьи
- `wiki/graph/edges.jsonl` — рёбра `derived_from`
- `wiki/graph/context_brief.md` — пересобран
- `wiki/log.md` — дописанная запись операции

### Graph edges created
- `derived_from`: paper-plan → ideas (из каких идей получен план)
- `derived_from`: paper-plan → papers (какие статьи план цитирует)

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень wiki-проекта (содержит `wiki/`, `raw/`, `tools/`).

### Шаг 1: Загрузить граф идей

1. Прочитать `wiki/ideas/{slug}.md` для всех целевых идей
2. Для каждой идеи обойти:
   - `linked_experiments` → прочитать каждый `wiki/experiments/{slug}.md` (`key_result`, метрики, `outcome`)
   - `origin_gaps` → прочитать каждый `wiki/concepts/{slug}.md` и `wiki/topics/{slug}.md` (фоновый контекст)
   - Wikilink-и в теле раздела `## Approach sketch` → прочитать каждый `wiki/methods/{slug}.md` и `wiki/papers/{slug}.md`
3. Прочитать `wiki/graph/context_brief.md` для глобального контекста
4. Прочитать `wiki/graph/open_questions.md`, чтобы зафиксировать известные ограничения
5. Подгрузить релевантные рёбра из `wiki/graph/edges.jsonl`, чтобы построить отношения между идеями

**Проверка**:
- Если у любой целевой идеи `status: proposed`: предупредить «идея не проверена; статья может не иметь доказательной базы»
- Если у любой целевой идеи пустой `novelty_score` ИЛИ `novelty_score <= 2`: предупредить «новизна идеи слабая; запустить `/novelty` сначала»
- Если ни у одной целевой идеи `linked_experiments` не разрешается в `outcome: succeeded`: ошибка «для плана статьи нужен хотя бы один поддерживающий эксперимент»

### Шаг 2: Собрать карту доказательств из wiki

Сгенерировать структурированную матрицу «идея → доказательства → раздел»:

```markdown
| Idea | Status | linked experiments | Methods/Concepts | Section |
|------|--------|--------------------|------------------|---------|
| [[primary-idea]] | validated | [[exp-main]] (succeeded), [[exp-ablation-1]] (succeeded) | [[method-core]], [[concept-foundation]] | Method + Exp 5.2 |
| [[supporting-idea-1]] | validated | [[exp-ablation-2]] (succeeded) | [[method-component]] | Exp 5.3 (Ablation) |
| [[supporting-idea-2]] | in_progress | [[exp-scaling]] (inconclusive) | [[concept-scaling]] | Exp 5.4 (Scaling) |
```

Связать идеи со структурой статьи по каждой оси:
- **Основная идея** → ключевой вклад, ведёт Abstract + Introduction + Method
- **Декомпозиционные идеи** → факторные вклады, ведут подразделы абляции (абляция — эксперимент с поэтапным отключением компонентов модели для оценки их вклада)
- **Concepts/topics из `origin_gaps`** → фоновое знание, ведут Related Work + Introduction

### Шаг 3: Определить нарративную структуру

Следовать принципу «песочные часы» из `shared-references/academic-writing.md`:

1. **Определить ключевую сюжетную линию статьи**:
   - Gap (берётся из `## Motivation` идеи и `origin_gaps`)
   - Solution (берётся из `## Approach sketch` идеи и связанных методов)
   - Evidence (берётся из результатов `linked_experiments`)
   - Impact (выводится из `novelty_score` идеи + масштаба экспериментов)

2. **Определить угол подачи**:
   - Какую проблему решает статья? (problem-driven vs. method-driven vs. data-driven)
   - Кто основная аудитория? (теория / системы / приложения)
   - Чем отличается от 3 ближайших последних статей?

3. **Установить отображение «раздел → идея»**:
   Каждый раздел обязан поддерживать хотя бы одну идею (или её доказательства/методы). Раздел без идейной поддержки — наполнитель, его следует убрать.

### Шаг 4: Сгенерировать план разделов

Сгенерировать план по требованиям формата площадки; каждый раздел содержит:

```markdown
## 1. Introduction (1.5 pages)

### Ideas addressed
- Gap framing: {existing approaches lack X because Y} (из `origin_gaps`)
- Primary contribution idea: [[primary-idea]]

### Paragraph plan
1. Broad context: {field importance, recent progress}
2. Specific problem: {what's missing, why it matters}
3. Our approach: "In this work, we propose..." + contributions list
4. Results preview: {headline numbers}
5. Paper structure: "The rest of this paper..."

### Key citations
- [[paper-A]] — establishes the problem
- [[paper-B]] — closest prior work (we improve upon)
- [[paper-C]] — our baseline

---

## 2. Related Work (1 page)

### Groupings
- Direction A: {papers, our position}
- Direction B: {papers, our position}
- Direction C: {papers, our position}

### Ideas addressed
- Background concepts/topics from each idea's `origin_gaps` distinguishing this work from prior work

---

## 3. Method (2-3 pages)

### Ideas addressed
- [[primary-idea]]: section 3.1-3.2 (Approach sketch + referenced [[method-slug]])
- [[supporting-idea-1]]: section 3.3

### Subsection plan
- 3.1 Problem formulation: notation, objective
- 3.2 Core approach: intuition → formalism
- 3.3 Component X: design decision + justification
- 3.4 Training/inference details

### Figures
- Figure 1: Overall architecture (mandatory)
- Figure 2: Component X detail (если сложно)

---

## 4. Experiments (2-3 pages)

### Ideas addressed
- [[primary-idea]]: section 4.2 (main results)
- [[supporting-idea-1]]: section 4.3 (ablation)
- [[supporting-idea-2]]: section 4.4 (scaling)

### Subsection plan
- 4.1 Setup: datasets, baselines, metrics, implementation details
- 4.2 Main results: Table 1 (main comparison), [[exp-main]]
- 4.3 Ablation study: Table 2 (component analysis), [[exp-ablation-*]]
- 4.4 Analysis: scaling, robustness, qualitative examples

### Figures/Tables
- Table 1: Main comparison vs baselines
- Table 2: Ablation results
- Figure 3: Scaling curves / qualitative examples

---

## 5. Conclusion (0.5 page)

### Key takeaway
- {one sentence the reader should remember}

### Limitations
- {из gap_map или из `## Risks` каждой идеи}

### Future work
- {из gap_map open questions и `## Lessons learned` каждой идеи}
```

**Бюджет страниц**: распределяется по `--venue` (смотри таблицу площадок в `academic-writing.md`); сумма страниц по разделам ≤ лимит основного текста площадки.

### Шаг 5: План рисунков

Спроектировать каждый запланированный рисунок/таблицу:

```markdown
## Figure Plan

### Figure 1: System Architecture
- Type: diagram
- Source: описание из раздела Method
- Style: блок-схема с подписанными компонентами
- Size: full width (1 колонка = ширина текста)

### Table 1: Main Results
- Type: comparison table
- Source: [[exp-main]] key_result + baselines
- Columns: Method | Metric-1 | Metric-2 | ...
- Rows: baselines + ours (наша — жирным)
- Notes: лучший — жирным, второй — подчёркиванием, стрелки ↑/↓ для направления

### Figure 3: Scaling Analysis
- Type: line plot
- Source: результаты [[exp-scaling]]
- X-axis: ось масштаба (размер модели / размер данных)
- Y-axis: метрика производительности
- Lines: наша vs baseline, с полосами погрешностей
```

### Шаг 6: План цитирования

По `shared-references/citation-verification.md`:

1. Перечислить все статьи wiki, на которые ссылается план через `[[slug]]`
2. Для каждой статьи заранее подтянуть BibTeX:
   - Сначала DBLP, затем CrossRef, затем S2
   - Успех: записать ключ BibTeX + источник
   - Неудача: пометить `[UNCONFIRMED]`
3. Сгенерировать отчёт по покрытию цитат:
   ```
   Citations: 15 total, 12 verified (DBLP: 8, CrossRef: 3, S2: 1), 3 [UNCONFIRMED]
   ```
4. Для записей `[UNCONFIRMED]` дать рекомендованные URL для ручной проверки

### Шаг 7: Проверка через Review LLM (обязательно)

```
mcp__llm-review__chat:
  system: "You are an area chair at {venue} reviewing a paper outline.
           Assess: Is the narrative convincing? Does every section serve a clear purpose?
           Are the experiments sufficient to support the paper's central ideas?
           Is the related work coverage adequate?
           Are there obvious gaps that reviewers will attack?
           Provide specific suggestions for strengthening the outline."
  message: |
    ## Paper Outline
    {complete outline from Step 4}

    ## Evidence Map
    {evidence map from Step 2}

    ## Figure/Table Plan
    {plan from Step 5}

    ## Citation Coverage
    {report from Step 6}

    ## Questions for Review
    1. Is the narrative arc (gap → solution → evidence → impact) convincing?
    2. Are any ideas under-supported? Which experiments are missing?
    3. Is the related work grouping appropriate? Missing directions?
    4. Will the page budget work? Any section too long/short?
    5. Are the figures/tables sufficient to tell the story?
```

Доработать план по фидбеку Review LLM (добавить разделы, поправить бюджет страниц, добавить рисунки/таблицы, исправить нарративную структуру).

### Шаг 8: Записать в wiki

1. **Сгенерировать slug**:
   ```bash
   python3 tools/research_wiki.py slug "<working-title>"
   ```

2. **Записать PAPER_PLAN.md**:
   Создать `wiki/outputs/paper-plan-{slug}-{date}.md`, содержащий:
   - Метаданные (площадка, название, дата, целевые идеи)
   - Evidence Map (Шаг 2)
   - Полный план разделов (Шаг 4, с правками Review LLM)
   - План рисунков/таблиц (Шаг 5)
   - План цитирования + отчёт о покрытии (Шаг 6)
   - Сводку фидбека Review LLM (Шаг 7: ключевой фидбек и журнал внесённых правок)

3. **Добавить рёбра графа**:
   ```bash
   # план → целевая идея
   python3 tools/research_wiki.py add-edge wiki/ \
     --from "outputs/paper-plan-{slug}-{date}" --to "ideas/{primary-idea}" \
     --type derived_from --evidence "Paper plan built from this idea"

   # план → ключевые статьи
   python3 tools/research_wiki.py add-edge wiki/ \
     --from "outputs/paper-plan-{slug}-{date}" --to "papers/{paper-slug}" \
     --type derived_from --evidence "Paper plan cites this paper"
   ```

4. **Пересобрать производные данные**:
   ```bash
   python3 tools/research_wiki.py rebuild-context-brief wiki/
   ```

5. **Дописать в лог**:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "paper-plan | {venue} paper outline for [[{slug}]] | ideas: {idea-list} | citations: {verified}/{total}"
   ```

6. **Вывести PAPER_PLAN_REPORT в терминал**:
   ```markdown
   # Paper Plan Report

   ## Meta
   - Title: {working title}
   - Venue: {venue}
   - Page limit: {N} pages
   - Date: {date}

   ## Ideas → Sections
   | Idea | Status / Novelty | Section |
   |------|------------------|---------|
   | [[primary]] | validated / 4 | Method + Exp 5.2 |
   | [[supporting-1]] | validated / 3 | Exp 5.3 |

   ## Page Budget
   | Section | Pages | Ideas |
   |---------|-------|-------|
   | Introduction | 1.5 | gap, contribution |
   | Related Work | 1.0 | context |
   | Method | 2.5 | primary, supporting |
   | Experiments | 2.5 | all |
   | Conclusion | 0.5 | — |

   ## Figures/Tables: {N} planned
   ## Citations: {verified}/{total} verified, {verify_count} [UNCONFIRMED]
   ## Review LLM Review: score {X}/10, verdict: {verdict}

   ## Next Steps
   - Запустить `/paper-draft wiki/outputs/paper-plan-{slug}-{date}.md`, чтобы сделать черновик
   - Закрыть {verify_count} цитат [UNCONFIRMED] до запуска /paper-compile
   ```

## Constraints

- **`--venue` обязателен**: лимиты страниц и требования к формату сильно различаются по площадкам; пропускать нельзя
- **Хотя бы одно экспериментальное доказательство**: чисто теоретических идей недостаточно для эмпирической статьи; нужен минимум один поддерживающий эксперимент
- **Бюджет страниц должен быть выполним**: сумма страниц по разделам ≤ лимит основного текста площадки; иначе корректировать (ужать или вынести в приложение)
- **Проверка через Review LLM обязательна**: пропускать нельзя; ловить проблемы на этапе плана — самая дешёвая стадия
- **Все цитаты — из wiki**: каждая статья в плане цитирования должна существовать в `wiki/papers/`
- **Маппинг «idea → section» обязан быть полным**: каждая целевая идея должна появиться хотя бы в одном разделе
- **У каждого раздела обязана быть идея**: раздел без идейной поддержки — наполнитель, его следует убрать или слить
- **Рёбра графа — через `tools/research_wiki.py`**: не править `edges.jsonl` руками
- **Цитаты — через `[[slug]]`**: все цитаты в плане используют синтаксис wikilink

## Error Handling

- **Недостаточный статус идеи**: если все идеи `proposed` — ошибка «идеи не проверены; сначала запустите эксперименты»
- **Нет экспериментального доказательства**: ошибка «нужен хотя бы один экспериментальный результат»; предложить сначала запустить `/exp-design` + `/exp-run`
- **Недостаточно статей в wiki**: если в плане цитирования меньше 5 статей wiki — предупредить «покрытие related work недостаточное; рассмотрите `/ingest` ещё статей»
- **Превышен бюджет страниц**: автоматически перенести менее приоритетные разделы в план приложения; отчитаться о правке
- **Review LLM недоступен**: откатиться к самоконтролю Claude; в отчёте пометить «one-model review — кросс-модельная сверка недоступна»
- **Подтягивание BibTeX упало**: пометить `[UNCONFIRMED]`; сводно вынести в отчёт плана цитирования
- **Конфликт slug**: добавить суффикс с датой
- **Целевая идея не найдена**: ошибка; перечислить кандидатов в `wiki/ideas/`

## Dependencies

### Tools (через Bash)
- `python3 tools/research_wiki.py slug "<title>"` — сгенерировать slug
- `python3 tools/research_wiki.py add-edge wiki/ ...` — добавить ребро графа
- `python3 tools/research_wiki.py rebuild-context-brief wiki/` — пересобрать query_pack
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог
- `python3 tools/fetch_s2.py search "<title>"` — поиск Semantic Scholar (резервный путь плана цитирования)

### MCP Servers
- `mcp__llm-review__chat` — проверка плана на Шаге 7 (обязательно)

### Claude Code Native
- `Read` — чтение страниц wiki
- `Glob` — поиск ideas, experiments, methods, papers
- `WebFetch` — подтягивание BibTeX из DBLP / CrossRef (Шаг 6)

### Shared References
- `.claude/skills/shared-references/academic-writing.md` — нарративная структура и принципы дизайна разделов
- `.claude/skills/shared-references/citation-verification.md` — правила подтягивания и проверки цитат

### Called by
- `/research` Stage 5 (стадия написания статьи)
- Ручной вызов пользователем
