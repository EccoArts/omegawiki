---
description: Универсальный многораундовый цикл улучшений — повторно вызывает /review на любом артефакте исследования, разбирает обратную связь, применяет правки, обновляет wiki, пока не достигнута целевая оценка
argument-hint: <slug-или-путь-артефакта> [--max-rounds N] [--target-score N] [--difficulty standard|hard|adversarial] [--focus method|evidence|writing|completeness]
---

# /refine

> Универсальный многораундовый цикл улучшений для любого исследовательского артефакта
> (идея, заявка, план эксперимента, черновик статьи).
> Каждый раунд: вызвать /review для структурированной обратной связи → разобрать действия, которые
> нужно сделать → Claude правит артефакт → обновляются сущности wiki → перепроверка, пока оценка не
> достигнет целевой или не закончатся раунды.
> На выходе — история улучшений и финальная оценка ревью.

## Inputs

- `artifact`: артефакт для улучшения, одно из:
  - slug страницы wiki (ищется в ideas/experiments/methods/outputs/)
  - путь к файлу (например, `wiki/outputs/paper-draft-v1.md`)
- `--max-rounds N` (необязательно, по умолчанию 4): максимальное число раундов
- `--target-score N` (необязательно, по умолчанию 8): целевая оценка ревью (1-10); остановка при достижении
- `--difficulty` (необязательно, по умолчанию `hard`): уровень строгости, пробрасывается в /review
- `--focus` (необязательно): фокус ревью, пробрасывается в /review

## Outputs

- **Улучшенный артефакт** (страница wiki или файл, обновляется на месте)
- **Обновления сущностей wiki** (если ревью обнаружило идеи/методы, требующие усиления, или выявило пробелы)
- **REFINE_REPORT** (вывод в терминал):
  - Траектория оценок по всем раундам
  - Накопительный список исправленных проблем
  - Финальная оценка и вердикт
  - Нерешённые проблемы (если есть)

## Wiki Interaction

### Reads
- `wiki/ideas/*.md` — если артефакт — идея
- `wiki/experiments/*.md` — если артефакт — план эксперимента
- `wiki/methods/*.md` — методы, упомянутые ревью
- `wiki/papers/*.md` — статьи, упомянутые ревью
- `wiki/outputs/*.md` — если артефакт — черновик статьи или иной вывод
- `wiki/graph/context_brief.md` — глобальный контекст, пробрасывается в /review
- `wiki/graph/open_questions.md` — проверить, нужно ли записывать новые пробелы

### Writes
- `wiki/ideas/{slug}.md` — если артефакт — идея, исправить проблемы, найденные ревью
- `wiki/experiments/{slug}.md` — если артефакт — план эксперимента
- `wiki/methods/{slug}.md` — если ревью выявило пробел в методе (например, отсутствие source_papers, слабый Procedure)
- `wiki/outputs/*.md` — если артефакт — черновик статьи или иной вывод
- `wiki/graph/edges.jsonl` — если в ходе правок обнаружены новые отношения
- `wiki/graph/context_brief.md` — пересобрать после каждого раунда, если были изменения в wiki
- `wiki/graph/open_questions.md` — пересобрать после каждого раунда, если были изменения в wiki
- `wiki/log.md` — запись в лог операций

### Graph edges created
- Зависит от содержания правок; могут добавиться: `supports`, `addresses_gap`, `inspired_by` и т.д.

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень проекта wiki (содержит `wiki/`, `raw/`, `tools/`).

### Шаг 1: инициализация

1. **Локализовать артефакт**:
   - Если slug: последовательно искать `{slug}.md` в `wiki/ideas/`, `wiki/experiments/`, `wiki/methods/`, `wiki/outputs/`, `wiki/papers/`
   - Если путь к файлу: прочитать напрямую
   - Записать тип артефакта и путь
2. **Прочитать текущее содержимое**: загрузить полный текст артефакта
3. **Инициализировать переменные отслеживания**:
   - `round = 0`
   - `score_history = []`
   - `fixed_issues = []`
   - `unresolved_issues = []`
   - `wiki_changes = []`

### Шаг 2: цикл итераций

Повторять следующие шаги, пока не выполнится условие остановки:

**Раунд N (N = 1, 2, ..., max-rounds):**

#### 2a. Вызвать /review

```
Skill: review
Args: "<artifact-path-or-content>" --difficulty {difficulty} --focus {focus}
```

Разобрать вывод ревью и извлечь:
- `score` (1-10)
- `verdict` (ready / needs-work / major-revision / rethink)
- `weaknesses` (по серьёзности: critical / major / minor)
- `actionable_items` (ранжированный список)
- `wiki_entity_mapping` (идеи/методы, требующие усиления; выявленные пробелы)

#### 2b. Проверить условия остановки

- **Целевая оценка достигнута**: `score >= target-score` → закончить, выдать финальный отчёт
- **Нет улучшения два раунда подряд**: `score_history[-1] == score_history[-2]` → закончить (сходимость)
- **Достигнут максимум раундов**: `round >= max-rounds` → закончить
- **verdict == ready**: → закончить
- **verdict == rethink и round == 1**: → закончить и предложить переработать (не итерировать артефакт уровня rethink)

#### 2c. Классифицировать пункты действий и применить правки

Классифицировать и обработать каждый пункт действий:

**Категория A — проблемы метода/контента (Claude правит напрямую):**
- Описание метода слишком расплывчатое → добавить детали
- Нет сравнительного анализа → добавить сравнение с baseline
- Неполная аргументация → добавить шаги рассуждения
- Неясное изложение → переписать соответствующие абзацы
- → Править файл артефакта напрямую

**Категория B — пробелы знаний wiki (предложить внешние операции):**
- Слабый аргумент новизны идеи → предложить перезапуск `/novelty`
- У метода нет source_papers → пометить для разбора `/ingest`
- Отсутствуют цитаты на смежные работы → предложить `/ingest` для добавления статей
- Нужна экспериментальная валидация → предложить запуск `/exp-run`
- → Записать в `unresolved_issues`, перечислить предлагаемые операции в отчёте

**Категория C — правки идей/методов (Claude правит wiki):**
- Ревью выявило недостающую ссылку на концепт в `origin_gaps` идеи → добавить ссылку и обратную `linked_ideas`
- Ревью нашло, что метод не имеет parent/child-отношений → пропатчить страницу метода
- Ревью обнаружило новый пробел → записать в gap_map (через rebuild)
- Ревью обнаружило новое отношение → добавить ребро графа
- → Обновить нужные страницы wiki, записать в `wiki_changes`

**Категория D — вне области (пропустить):**
- Требуются новые экспериментальные данные → не решается в рамках refine
- Требуется суждение эксперта в предметной области → пометить нерешённым
- → Записать в `unresolved_issues`

#### 2d. Обновить отслеживание

- `score_history.append(score)`
- `fixed_issues.extend(category_A_items + category_C_items)`
- `unresolved_issues.extend(category_B_items + category_D_items)`
- `wiki_changes.extend(category_C_changes)`
- `round += 1`

#### 2e. Пересобрать производные данные (если wiki изменился)

Если в этом раунде были изменения wiki (Категория C):
```bash
python3 tools/research_wiki.py rebuild-context-brief wiki/
python3 tools/research_wiki.py rebuild-open-questions wiki/
```

### Шаг 3: финальный отчёт

После окончания итераций сгенерировать REFINE_REPORT:

```markdown
# Refine Loop Report: {artifact title}

## Summary
- **Artifact**: {slug or path}
- **Rounds**: {N} / {max-rounds}
- **Score trajectory**: {score_history, e.g., 5 → 6 → 7 → 8}
- **Final score**: {final_score}/10
- **Final verdict**: {verdict}
- **Termination reason**: {target reached / converged / max rounds / rethink}

## Issues Fixed ({count})

| Round | Issue | Severity | Fix applied |
|-------|-------|----------|-------------|
| 1 | Method description too vague | major | Added specific algorithm steps |
| 1 | Idea novelty argument too thin | major | Flagged [[idea-slug]] for `/novelty` rerun |
| 2 | Missing ablation design | minor | Added ablation plan |

## Wiki Changes Made

| Page | Change | Round |
|------|--------|-------|
| `wiki/methods/{slug}.md` | added missing source_papers link | 1 |
| `wiki/graph/edges.jsonl` | +1 edge (addresses_gap) | 2 |

## Unresolved Issues ({count})

| Issue | Severity | Suggested action |
|-------|----------|------------------|
| Missing experimental validation | critical | Run `/exp-design {slug}` |
| Missing comparison paper | major | Run `/ingest` for {paper-title} |

## Next Steps
- {на основе verdict и нерешённых проблем}
```

Запись в лог:
```bash
python3 tools/research_wiki.py log wiki/ \
  "refine | {artifact-slug} | {N} rounds | score {initial}→{final} | verdict: {verdict}"
```

## Constraints

- **Каждый раунд должен показывать содержательный прогресс**: если оценка не меняется два раунда подряд — останавливаться (защита от бесконечных циклов).
- **Не итерировать rethink**: если verdict первого раунда == rethink — сразу остановиться и предложить переработать.
- **Изменения wiki ограничены рекомендациями ревью**: refine правит только те сущности wiki, которые явно рекомендованы ревью; не расширять область самостоятельно.
- **Нерешённые проблемы должны быть перечислены**: молча не пропускать проблемы, которые цикл не может решить.
- **Сохранять историю улучшений**: `score_history` и `fixed_issues` записываются полностью; промежуточное состояние не выбрасывать.
- **Пробрасывать параметры ревью**: `--difficulty` и `--focus` передаются в /review; поддерживать единые стандарты ревью.
- **Артефакт правится на месте**: правки меняют исходный файл напрямую; копии не создавать.

## Error Handling

- **Артефакт не найден**: попросить пользователя проверить slug или путь, перечислить вероятные страницы-кандидаты.
- **Вызов /review падает**: повторить один раз; если всё равно падает — прервать цикл и выдать накопленную историю улучшений.
- **Запись в wiki падает**: записать ошибку в лог, продолжить со следующим раундом (изменения wiki понижаются до нерешённых).
- **Оценка первого раунда уже >= target-score**: сразу закончить, выдать отчёт (улучшения не нужны).
- **Все проблемы — категории B/D**: цикл не может их решить; закончить и выдать список нерешённых.

## Dependencies

### Tools（via Bash）
- `python3 tools/research_wiki.py rebuild-context-brief wiki/` — пересобрать query_pack
- `python3 tools/research_wiki.py rebuild-open-questions wiki/` — пересобрать gap_map
- `python3 tools/research_wiki.py add-edge wiki/ ...` — добавить ребро графа (если нужно)
- `python3 tools/research_wiki.py log wiki/ "<message>"` — запись в лог

### Skills（via Skill tool）
- `/review` — ревью в каждом раунде (ключевая зависимость)

### Claude Code Native
- `Read` — чтение артефакта и страниц wiki
- `Edit` — правка содержимого артефакта
- `Glob` — поиск артефакта и связанных страниц wiki

### Shared References
- `.claude/skills/shared-references/cross-model-review.md` — косвенная зависимость через /review
