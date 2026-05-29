---
description: «Ворота вердикта» по эксперименту — Review LLM независимо оценивает результаты → 4 пути вердикта → автоматическое обновление status / pilot_result / failure_reason связанной идеи и рёбер графа
argument-hint: <experiment-slug> [--auto]
---

# /exp-eval

> Превратить результаты завершённого эксперимента в обновления знаний wiki.
> Review LLM (внешняя ревьюер-модель) выступает беспристрастным судьёй (по правилам cross-model-review), независимо оценивая, как результаты эксперимента влияют на гипотезу связанной идеи.
> Четыре пути вердикта: supported → идея валидирована / partially_supported → нужны дополнительные эксперименты /
> not_supported → идея провалилась / inconclusive → разбираться дальше.
> Автоматически обновляет у связанной идеи `status`, `pilot_result`, `failure_reason` и рёбра графа.

## Inputs

- `experiment`: slug из `wiki/experiments/` (статус обязан быть `completed`)
- `--auto` (опционально): автоматический режим — не останавливаться на подтверждение пользователя перед обновлением wiki (используется при вызове из `/research`)

## Outputs

- `wiki/ideas/{linked-idea}.md` — обновлены `status`, `pilot_result`, `failure_reason`, `date_resolved`
- `wiki/experiments/{slug}.md` — заполнен раздел `## Idea updates` (фиксирует переход status / pilot_result связанной идеи)
- `wiki/graph/edges.jsonl` — добавлены рёбра `supports` / `invalidates` (эксперимент → идея)
- `wiki/graph/context_brief.md` — пересобран
- `wiki/graph/open_questions.md` — пересобран
- `wiki/log.md` — добавлена запись в лог
- **VERDICT_REPORT** (печатается в терминал) — результат вердикта, сводка изменений в wiki, предложения по следующим шагам

## Wiki Interaction

### Reads
- `wiki/experiments/{slug}.md` — результаты эксперимента: `outcome`, `key_result`, `metrics`, полный раздел Results, `linked_idea`
- `wiki/ideas/{linked-idea}.md` — текущее состояние связанной идеи: `status`, `## Hypothesis`, `## Risks`, прежний `pilot_result`
- `wiki/experiments/*.md` — соседние эксперименты с тем же `linked_idea` (агрегированная оценка)
- `wiki/graph/context_brief.md` — глобальный контекст
- `.claude/skills/shared-references/cross-model-review.md` — принцип независимости ревьюера

### Writes
- `wiki/ideas/{linked-idea}.md` — обновить `status`, `pilot_result`, `failure_reason`, `date_resolved`
- `wiki/experiments/{slug}.md` — заполнить раздел `## Idea updates`
- `wiki/graph/edges.jsonl` — добавить рёбра `supports` / `invalidates` (эксперимент → идея)
- `wiki/graph/context_brief.md` — пересобрать
- `wiki/graph/open_questions.md` — пересобрать
- `wiki/log.md` — дописать операционный лог

### Graph edges created
- `supports`: эксперимент → идея (эксперимент подтверждает гипотезу идеи) — вердикт `supported` или `partially_supported`
- `invalidates`: эксперимент → идея (эксперимент опровергает гипотезу идеи) — вердикт `not_supported`

## Workflow

**Предусловие**:
1. Убедиться, что рабочий каталог — корень wiki-проекта (каталог, содержащий `wiki/`, `raw/`, `tools/`)
2. Убедиться, что статус эксперимента == `completed` (незавершённые эксперименты оценивать нельзя)

### Шаг 1: загрузить контекст

1. **Прочитать страницу эксперимента** `wiki/experiments/{slug}.md`:
   - `outcome` (succeeded/failed/inconclusive)
   - `key_result`
   - slug `linked_idea` (обязателен; при отсутствии — отказаться продолжать)
   - `metrics` и полный раздел `## Results`
   - `hypothesis`

2. **Прочитать связанную идею** `wiki/ideas/{linked-idea}.md`:
   - Текущие `status` и `pilot_result`
   - `## Hypothesis`, `## Approach sketch`, `## Risks`, `## Novelty argument`

3. **Загрузить соседние эксперименты** (тот же `linked_idea`):
   - Сделать Glob по `wiki/experiments/*.md`, отфильтровать по `linked_idea == текущая идея`
   - Суммировать их `outcome` (вердикт учитывает весь портфель доказательств, не только этот эксперимент)

4. **Прочитать глобальный контекст**: `wiki/graph/context_brief.md`

5. **Прочитать cross-model-review.md**: подтвердить принцип независимости Review LLM

### Шаг 2: вердикт Review LLM (кросс-модельный вердикт)

**Следовать cross-model-review.md**: не отправлять Review LLM предварительное суждение Claude.

```
mcp__llm-review__chat:
  system: "You are an impartial scientific judge evaluating whether experimental
           results support or refute a research hypothesis. Be rigorous and objective.
           Consider: statistical significance, effect size, experimental validity,
           potential confounds, and whether the results generalize beyond the
           specific setup tested."
  message: |
    ## Idea Hypothesis Under Test
    Title: {idea title}
    Hypothesis: {idea ## Hypothesis section}
    Novelty argument: {idea ## Novelty argument section}
    Current status: {idea status}

    ## Experiment
    Title: {experiment title}
    Hypothesis: {experiment hypothesis}
    Setup: {model, dataset, hardware, framework}
    Metrics: {metrics list}

    ## Results
    {full Results section from experiment page}

    ## Key Finding
    {key_result}

    ## Sibling Experiments on This Idea
    {summary of other experiments' outcomes that share the same linked_idea, if any}

    ## Your Task
    Provide your verdict:
    1. **Verdict**: One of: supported / partially_supported / not_supported / inconclusive
    2. **Evidence strength**: weak / moderate / strong
    3. **Idea status recommendation**: keep current / advance to validated / mark failed
    4. **Key reasoning**: 2-3 sentences explaining your verdict
    5. **Concerns**: Any methodological concerns or limitations
    6. **Suggested next steps**: What would strengthen or clarify this result?
```

Записать вердикт Review LLM.

### Шаг 3: синтез на стороне Claude

1. **Сформировать независимый вердикт Claude** (прочитав вердикт Review LLM, Claude всё равно анализирует независимо):
   - На основе результатов эксперимента, гипотезы идеи и агрегированных доказательств от соседних экспериментов
   - Сформировать собственный вердикт Claude и рекомендацию по статусу идеи

2. **Свести оба вердикта** (по правилам composing из cross-model-review.md):
   - **Оба согласны** (один и тот же вердикт): использовать его, высокая уверенность
   - **Оба расходятся**:
     - Явно обозначить расхождение
     - Брать более консервативный вердикт (`supported` > `partially_supported` > `not_supported`)
     - В отчёте подробно описать причину расхождения
   - **Фатальные находки имеют приоритет**: если хоть одна из сторон обнаружила методологическую проблему (утечка данных, нечестное сравнение) — эта находка важнее всего

3. **Определить финальный вердикт**: verdict + evidence_strength + idea_status_change

### Шаг 4: обновить wiki по вердикту

**Если `--auto` не задан**: сначала показать вердикт и запланированные изменения, дождаться подтверждения пользователя.

#### Путь A: SUPPORTED (эксперимент подтверждает гипотезу идеи)

1. **Обновить идею**:
   - `pilot_result`: короткое резюме `key_result` (1-2 предложения) — дописывать к существующему `pilot_result`, а не перезаписывать, если соседний эксперимент уже что-то туда записал
   - Если идея покрывает одну гипотезу и этот эксперимент — её validation-блок, перевести идею в `validated`:
     ```bash
     python3 tools/research_wiki.py transition wiki/ideas/{linked-idea}.md --to validated
     ```
   - Иначе оставить идею в текущем состоянии жизненного цикла (`tested`, если она уже была там; `in_progress`, если нет).

2. **Добавить ребро графа**:
   ```bash
   python3 tools/research_wiki.py add-edge wiki/ \
     --from "experiments/{slug}" --to "ideas/{linked-idea}" \
     --type supports --evidence "{key_result}"
   ```

3. **Предложить следующие шаги**: `/paper-plan {linked-idea}` или продолжить ablation / robustness-эксперименты

#### Путь B: PARTIALLY_SUPPORTED (частичная поддержка)

1. **Обновить идею**:
   - `pilot_result`: дописать короткую заметку (1-2 предложения), что подтверждено и чего ещё не хватает
   - Жизненный цикл остаётся в текущем состоянии (`in_progress` или `tested`)

2. **Добавить ребро графа**:
   ```bash
   python3 tools/research_wiki.py add-edge wiki/ \
     --from "experiments/{slug}" --to "ideas/{linked-idea}" \
     --type supports --evidence "Partially supported: {limitation}"
   ```

3. **Предложить дополнительные эксперименты**:
   - Указать, каких доказательств не хватает
   - Предложить через `/exp-design --linked-idea {linked-idea}` спроектировать дополнительные эксперименты
   - Если замечания Review LLM можно разрешить экспериментом, предложить конкретное направление

#### Путь C: NOT_SUPPORTED (эксперимент опровергает гипотезу идеи)

1. **Обновить идею**:
   - Перевести в `failed`:
     ```bash
     python3 tools/research_wiki.py transition wiki/ideas/{linked-idea}.md --to failed --reason "<concrete reason>"
     ```
     `transition` требует непустое `--reason`; подать сюда сведённую причину провала. Команда `transition` сама пишет `failure_reason` и `date_resolved`.
   - Замечание: `failure_reason` — память против повтора одних и тех же ошибок — обязан содержать конкретную причину, а не размытое «не сработало».

2. **Добавить ребро графа**:
   ```bash
   python3 tools/research_wiki.py add-edge wiki/ \
     --from "experiments/{slug}" --to "ideas/{linked-idea}" \
     --type invalidates --evidence "{failure_reason}"
   ```

3. **Предложить следующие шаги**:
   - Разобрать причину провала
   - Рассмотреть смену направления (новая идея, закрывающая тот же пробел, но обходящая известный провал)
   - Предложить `/ideate` для генерации альтернатив

#### Путь D: INCONCLUSIVE (результаты неоднозначны)

1. **Не менять статус идеи**: доказательств для суждения недостаточно

2. **Обновить страницу эксперимента**: `outcome` уже `inconclusive` (выставлен в `/exp-run`)

3. **Предложить разбор**:
   - Проблема в данных? Баг в реализации? Не та метрика?
   - Слишком большой разброс? Нужно больше сидов?
   - Setup эксперимента не соответствует гипотезе идеи?

4. **Статус идеи не меняется**: сохранить текущий статус

#### Все пути (общие шаги)

1. **Заполнить раздел `## Idea updates` страницы эксперимента** (фиксирует изменения связанной идеи):
   ```markdown
   ## Idea updates
   - **Verdict**: {supported/partially_supported/not_supported/inconclusive}
   - **Linked idea**: [[{linked-idea}]] status {old} → {new}
   - **Judge agreement**: {Claude and Review LLM agreed / disagreed on ...}
   - **Date**: YYYY-MM-DD
   ```

2. **Обновить `index.md`** (если статус идеи поменялся)

3. **Пересобрать производные данные**:
   ```bash
   python3 tools/research_wiki.py rebuild-context-brief wiki/
   python3 tools/research_wiki.py rebuild-open-questions wiki/
   ```

4. **Дописать в лог**:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "exp-eval | {slug} → ideas/{linked-idea} | verdict: {verdict} | idea status: {old}→{new}"
   ```

5. **Вывести VERDICT_REPORT в терминал**:
   ```markdown
   # Verdict Report: {experiment title}

   ## Verdict: {SUPPORTED / PARTIALLY_SUPPORTED / NOT_SUPPORTED / INCONCLUSIVE}

   ## Judge Assessment
   | | Claude | Review LLM | Final |
   |---|-------|------|-------|
   | Verdict | {verdict} | {verdict} | {verdict} |
   | Idea status rec | {rec} | {rec} | {rec} |
   | Evidence strength | {strength} | {strength} | {strength} |

   ## Key Reasoning
   {2-3 sentences from Review LLM + Claude synthesis}

   ## Wiki Changes
   | Entity | Field | Before | After |
   |--------|-------|--------|-------|
   | ideas/{slug} | status | {old} | {new} |
   | ideas/{slug} | pilot_result | {old} | {new} |

   ## Graph Edges Added
   - experiments/{slug} → ideas/{linked-idea} (supports/invalidates)

   ## Concerns
   {methodological concerns from Review LLM}

   ## Next Steps
   - {path-specific suggestions}

   ## Wiki Growth
   | Metric | Before | After | Delta |
   |--------|--------|-------|-------|
   | Ideas validated | {before} | {after} | +{delta} |
   | Ideas failed | {before} | {after} | +{delta} |
   | Edges | {before} | {after} | +{delta} |
   | Maturity | {level} | {level} | {unchanged/upgraded} |
   (Данные — сравнение вызовов `python3 tools/research_wiki.py maturity wiki/ --json` в начале Шага 1 и в конце Шага 4.)
   ```

## Constraints

- **Обрабатывать только завершённые эксперименты**: эксперименты со статусом != `completed` отклонять; направить пользователя сначала к `/exp-run`.
- **`linked_idea` обязателен**: отказаться оценивать эксперимент с пустым `linked_idea` (новая схема это требует; если такой попался — это артефакт до рефакторинга, чинится вручную).
- **Независимость ревьюера**: строго следовать cross-model-review.md — не отправлять Review LLM предварительное суждение Claude.
- **`failure_reason` должен быть конкретным**: при пути `not_supported` `failure_reason` нельзя оставлять размытым (например, «experiment failed») — обязан называть конкретную причину. `transition --reason` отвергает пустую строку.
- **Жизненный цикл идеи только вперёд**: `proposed → in_progress → tested → validated/failed`. Использовать `tools/research_wiki.py transition` (а не прямую запись в frontmatter), чтобы прогнать валидатор жизненного цикла.
- **Рёбра графа — через `tools/research_wiki.py`**: руками `edges.jsonl` не править.
- **Принцип консервативности**: когда вердикты Claude и Review LLM расходятся — брать более консервативный.
- **Оценивать с учётом всех соседних экспериментов**: учитывать не только текущий эксперимент, но и остальные с тем же `linked_idea`.

## Error Handling

- **Эксперимент не найден**: попросить пользователя проверить slug, перечислить кандидатов в `wiki/experiments/` со статусом `completed`.
- **Эксперимент не завершён**: сообщить статус, предложить запустить `/exp-run {slug}` или `/exp-run {slug} --check`.
- **`linked_idea` отсутствует**: отказаться продолжать; направить пользователя выставить `linked_idea` через `/edit`.
- **Страница связанной идеи не существует**: сообщить о висячей ссылке; отказаться обновлять — рекомендовать сначала создать страницу идеи через `/edit` или `/ideate`.
- **Review LLM недоступен**: откатиться на одиночный вердикт Claude, отметить в отчёте «single-model verdict, cross-model verification unavailable», предложить пользователю подтвердить позже.
- **Идею изменил другой эксперимент**: перечитать актуальное состояние перед переходом; не перезаписывать более продвинутую стадию жизненного цикла менее продвинутой.
- **Данных результатов нет**: если раздел Results страницы эксперимента пуст — попросить пользователя сначала запустить `/exp-run {slug} --check`.

## Dependencies

### Tools (через Bash)
- `python3 tools/research_wiki.py transition wiki/ideas/{slug}.md --to validated|failed [--reason "..."]` — продвинуть жизненный цикл идеи
- `python3 tools/research_wiki.py set-meta wiki/ideas/{slug}.md pilot_result "<text>"` — обновить `pilot_result`
- `python3 tools/research_wiki.py add-edge wiki/ ...` — добавить ребро графа
- `python3 tools/research_wiki.py rebuild-context-brief wiki/` — пересобрать query_pack
- `python3 tools/research_wiki.py rebuild-open-questions wiki/` — пересобрать gap_map
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог

### MCP Servers
- `mcp__llm-review__chat` — независимый вердикт Review LLM в Шаге 2

### Claude Code Native
- `Read` — читать страницы wiki
- `Glob` — искать соседние эксперименты с тем же `linked_idea`
- `Edit` — обновлять страницы wiki

### Shared References
- `.claude/skills/shared-references/cross-model-review.md` — принцип независимости Review LLM (обязательно к прочтению)

### Called by
- `/research` Stage 4 (стадия вердикта и итераций)
- Прямой вызов пользователем
