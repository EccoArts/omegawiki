---
description: Разобрать рецензии → атомизировать замечания (Rvx-Cy) → сопоставить с идеями/методами в wiki → проверить доказательства → стресс-тест через Review LLM → собрать рибаттл (ответ автора рецензентам в review-цикле научной статьи)
argument-hint: <файл-рецензии-или-путь> [--paper-slug <slug>] [--venue <venue>] [--stress-test] [--format formal|rich]
---

# /rebuttal

> Разобрать комментарии рецензентов, атомизировать каждое замечание (нумерация Rvx-Cy) и сопоставить
> его с идеей или методом в wiki, проверить достаточность доказательств (прослеживая до экспериментов
> в wiki), сымитировать дополнительные вопросы рецензента через Review LLM (стресс-тест, оценка 1-5)
> и собрать формальный текстовый рибаттл и расширенную версию.
> Контрольные проверки безопасности исключают выдумывание данных, нереалистичные обещания и пропуски замечаний.

> **Рибаттл** — официальный ответ автора на рецензию, который пишется во время review-цикла на крупных
> конференциях машинного обучения (ICLR / NeurIPS и т.п.). Это конкретный жанр текста с жёсткими ограничениями.

## Inputs

- `review`: источник комментариев рецензентов, одно из:
  - путь к файлу (например, `raw/reviews/reviewer1.txt`, `raw/reviews/meta-review.md`)
  - несколько путей через запятую: `raw/reviews/R1.txt,raw/reviews/R2.txt,raw/reviews/R3.txt`
  - текст рецензии, вставленный напрямую
- `--paper-slug` (необязательно): slug связанной статьи в `wiki/outputs/`, используется для поиска PAPER_PLAN
- `--venue` (необязательно): целевая конференция/журнал (ICLR / NeurIPS / ICML / ACL / CVPR); влияет на формат рибаттла и лимиты по словам
- `--stress-test` (необязательно, включено по умолчанию): Review LLM имитирует дополнительные вопросы рецензента; выключается через `--no-stress-test`
- `--format` (необязательно, по умолчанию `formal`): формат вывода
  - `formal`: формальный простой текст (можно сразу вставить в систему подачи)
  - `rich`: расширенная версия (с [[ссылками]] на wiki, детальным разбором, планом улучшений)

## Outputs

- **wiki/outputs/rebuttal-{slug}.md** — расширенный рибаттл (с [[wikilink]], трассировкой доказательств, таблицами разбора)
- **wiki/outputs/rebuttal-{slug}.txt** — формальный рибаттл (простой текст, для вставки в систему подачи)
- **wiki/ideas/*.md** / **wiki/methods/*.md** — если замечание вскрывает пробел в доказательствах, дописать подсказку в нужный раздел (`## Risks` / `## Lessons learned` для идей; `## Limitations` для методов)
- **wiki/log.md** — запись в лог

## Wiki Interaction

### Reads
- `wiki/ideas/*.md` — сопоставление замечаний с идеями, проверка связанных экспериментов и аргумента о новизне
- `wiki/methods/*.md` — сопоставление с методами, проверка Mechanism / Procedure / Limitations
- `wiki/experiments/*.md` — поиск результатов экспериментов, поддерживающих идеи (через `linked_idea`)
- `wiki/papers/*.md` — поиск контекста цитирования упомянутых статей
- `wiki/concepts/*.md` — понимание концептуального фона замечаний по методу
- `wiki/outputs/PAPER_PLAN.md` — понимание структуры статьи (из /paper-plan, если задан --paper-slug)
- `wiki/graph/context_brief.md` — глобальный контекст
- `wiki/graph/edges.jsonl` — отношения idea-experiment-paper-method
- `.claude/skills/shared-references/cross-model-review.md` — независимость стресс-теста Review LLM

### Writes
- `wiki/outputs/rebuttal-{slug}.md` — расширенная версия
- `wiki/outputs/rebuttal-{slug}.txt` — формальная текстовая версия
- `wiki/ideas/*.md` / `wiki/methods/*.md` — дописать выявленные рецензентом пробелы в `## Risks` / `## Lessons learned` (идеи) или `## Limitations` (методы); статус идеи молча не менять — только помечать замечания
- `wiki/log.md` — запись в лог

### Graph edges created
- Никаких (рибаттл — операция запроса; граф знаний не меняется).

## Workflow

**Предусловие**:
1. Убедиться, что рабочий каталог — корень проекта wiki (содержит `wiki/`, `raw/`, `tools/`)
2. Прочитать `cross-model-review.md` для подтверждения принципа независимости стресс-теста
3. Сгенерировать slug: `python3 tools/research_wiki.py slug "{paper-slug}-rebuttal"`

### Шаг 1: разобрать комментарии рецензентов

1. **Прочитать текст рецензии**:
   - Если задан путь к файлу(ам): прочитать все указанные файлы
   - Если текст напрямую: использовать как есть
   - Слить комментарии нескольких рецензентов, помечая источник (Reviewer 1/2/3/Meta)

2. **Распознать структуру**:
   - Извлечь у каждого рецензента: общую оценку (Accept/Reject/Borderline), уверенность, summary, Strengths, Weaknesses, вопросы
   - Если формат нестандартный (простой текст) — использовать LLM для разбора в структуру

3. **Выход**: структурированные комментарии по каждому рецензенту

### Шаг 2: атомизировать замечания

Разбить каждый weakness и вопрос на независимые атомарные замечания:

1. **Правила разбиения**:
   - Один weakness может быть сложным предложением с несколькими независимыми замечаниями («метод не имеет ablation-эксперимента и не сравнивается с X» → разбить на 2 замечания)
   - Каждому атомарному замечанию присвоить ID в формате `Rvx-Cy` (Rv1-C1 = Reviewer 1, Concern 1; Rv1-C2 = Reviewer 1, Concern 2)
   - Сохранять номер рецензента, чтобы можно было отследить путь до исходного комментария

2. **Классифицировать каждое замечание**:
   - **evidence**: фактические вопросы об экспериментальных данных или интерпретации результатов
   - **method**: методологические вопросы о дизайне метода или корректности алгоритма
   - **missing**: отсутствующие эксперименты/анализ/сравнения/цитирования
   - **clarity**: неясное изложение, путаница в обозначениях, проблемы с рисунками
   - **scope**: недостаточный вклад, вопросы применимости
   - **novelty**: пересечение с существующими работами, недостаточная новизна
   - **minor**: форматирование, опечатки и прочие мелочи

3. **Оценить серьёзность**: critical / major / minor

4. **Выход**: список атомарных замечаний, каждое содержит {id (Rvx-Cy), reviewer, type, severity, text}

### Шаг 3: сопоставить замечания с идеями/методами в wiki

Для каждого замечания:

1. **Найти связанную идею или метод**:
   - Извлечь ключевые слова из текста замечания
   - Поиск в `wiki/ideas/*.md` и `wiki/methods/*.md` (идея — для вызовов по гипотезе/результатам; метод — для вызовов по дизайну/алгоритму)
   - Прочитать `wiki/graph/edges.jsonl` для нахождения связей idea↔experiment и method↔paper
   - Если прямого соответствия нет — пометить как «unmapped» (нет прямого соответствия сущности)

2. **Проверить статус доказательств**:
   - Для идеи: прочитать `linked_experiments`, посчитать исходы succeeded/inconclusive/failed; прочитать `novelty_score` и `status`
   - Для метода: прочитать `source_papers` и `## Limitations`
   - **Решение**:
     - Sufficient: ≥1 успешный эксперимент для связанной идеи ИЛИ метод подтверждён исходными статьями
     - Partial: эксперименты есть, но результаты смешанные
     - Insufficient: нет поддерживающих экспериментов или скудное покрытие источниками
     - Contradicted: преобладают неудачные/неопределённые эксперименты

3. **Выход**:

| Concern ID | Reviewer | Type | Severity | Entity mapped | Evidence Status | Strategy |
|------------|----------|------|----------|---------------|-----------------|----------|
| Rv1-C1 | R1 | method | critical | [[method-slug]] | sufficient | A |
| Rv1-C2 | R1 | missing | major | [[idea-slug]] | insufficient | B |
| Rv2-C1 | R2 | novelty | major | unmapped | — | D |

### Шаг 4: набросать ответы рибаттла

Набросать ответ на каждое замечание в соответствии со стратегией:

**Стратегия A — доказательств достаточно (отвечать напрямую):**
- Цитировать конкретные результаты и числа из экспериментов (помечать источник так, чтобы можно было отследить до `wiki/experiments/`)
- Указать на доказательства в wiki (преобразовать в цитаты в статье)
- Если замечание основано на недопонимании — вежливо разъяснить, указать на нужную Section в статье

**Стратегия B — доказательств недостаточно (признать + конкретный план):**
- Честно признать, что текущих доказательств недостаточно
- Предложить конкретный план дополнительного эксперимента (можно связать с /exp-design)
- Указать конкретные сроки и требуемые ресурсы
- Не использовать расплывчатые обещания; обязываться только конкретными исполнимыми дополнительными экспериментами

**Стратегия C — проблема в clarity (взять обязательство переписать):**
- Признать неясность изложения
- Привести улучшенную формулировку (показать переписанный текст прямо в рибаттле)
- Перечислить конкретные правки статьи

**Стратегия D — вызов по scope/novelty (аргументировать):**
- Подчеркнуть существенные отличия от существующих работ
- Сослаться на результаты проверки новизны (если есть)
- Указать на различия, которые рецензент мог упустить

**Формат каждого ответа**:
```markdown
**[Rvx-Cy]** {краткая суть замечания}

{текст ответа, 2-5 предложений, с указанием источников для прослеживаемости}
```

**Контрольные проверки безопасности (по каждому ответу)**:
- [ ] Без выдумывания: не фабриковать данные или результаты экспериментов
- [ ] Без нереалистичных обещаний: брать обязательства только по конкретным исполнимым доп. экспериментам
- [ ] Цитируемые данные занесены в wiki/experiments/
- [ ] Если у связанной идеи `status: invalidated` или её эксперименты inconclusive — не делать вид, что она поддержана

### Шаг 5: стресс-тест через Review LLM

**Следовать cross-model-review.md**: не отправлять в Review LLM собственный анализ стратегии Claude.

Если включён `--stress-test` (по умолчанию):

```
mcp__llm-review__chat:
  system: "You are a critical reviewer who has just read a rebuttal to your review
           comments. You are skeptical and will push back on weak responses.
           For each rebuttal response, assess on a scale of 1-5:
           1 = unconvincing (deflection or fabrication suspected)
           2 = weak (vague, no concrete evidence)
           3 = acceptable (addresses concern but could be stronger)
           4 = strong (concrete evidence, clear reasoning)
           5 = fully convincing (compelling evidence, thorough response)
           Also check for overpromise: are commitments specific and feasible?
           Provide a follow-up question for any response scoring <= 3."
  message: |
    ## Original Review Concerns
    {atomic concerns list with Rvx-Cy IDs}

    ## Author Rebuttal
    {drafted rebuttal responses}

    ## Please assess each response (score 1-5) and provide follow-up questions.
```

**Обработка обратной связи от Review LLM**:
- **Оценка 4-5 (убедительно)**: оставить исходный ответ
- **Оценка 3 (приемлемо)**: усилить ответ, добавить детали по подсказке Review LLM
- **Оценка 1-2 (неубедительно/слабо)**: переписать ответ, рассмотреть смену стратегии (A→B, признать недостаточность)

**Второй раунд (если есть ответы с оценкой ≤ 2)**:

```
mcp__llm-review__chat-reply:
  threadId: {previous thread}
  message: |
    We've revised the following responses:
    {revised responses}
    Please re-assess (score 1-5).
```

Максимум 2 раунда стресс-теста. Обработать дополнительные вопросы и обновить ответы.

### Шаг 6: оформление + контрольная проверка

**6a. Сформировать формальный rebuttal-{slug}.txt** (простой текст, под систему подачи):

```
We thank the reviewers for their constructive feedback. We address each concern below.

Reviewer 1:

[Rv1-C1] {concern summary}
{response}

[Rv1-C2] {concern summary}
{response}

Reviewer 2:
...

Summary of Revisions:
- {bulleted list of planned changes}

Additional Experiments (if applicable):
- {new experiments committed to, with timeline}
```

**6b. Сформировать расширенный rebuttal-{slug}.md**:

```markdown
# Rebuttal Analysis: {paper title}

## Coverage Summary
| Concern ID | Type | Severity | Entity | Evidence Status | Review LLM Score | Strategy |
|------------|------|----------|--------|-----------------|------------------|----------|
| Rv1-C1 | method | critical | [[method-slug]] | sufficient | 4/5 | A |
| Rv1-C2 | missing | major | [[idea-slug]] | insufficient | 3/5 | B |

## Responses
### Reviewer 1
**[Rv1-C1]** ...
**[Rv1-C2]** ...

## Evidence Gap Analysis
| Entity | Status / Novelty | Gap | Needed |
|--------|------------------|-----|--------|
| [[idea-slug]] | proposed / novelty 2 | No ablation on dataset X | Run ablation experiment |

## Action Items

### Paper Edits
| Section | Change | Reason |
|---------|--------|--------|
| Section 3.2 | Clarify notation | Rv1-C3 clarity concern |

### Wiki Updates
| Page | Update | Reason |
|------|--------|--------|
| ideas/{slug} | Append concern to `## Risks` | Rv2-C1 evidence gap |

### Suggested Experiments
| Experiment | Linked Idea | Suggested by |
|-----------|-------------|--------------|
| ablation-dataset-x | [[idea-slug]] | Rv1-C2 |

→ Run `/exp-design ablation-dataset-x` to design follow-up

## Review LLM Stress-Test Summary
- Average score: {N}/5
- Scores 4-5: {N}/{total}
- Scores 1-3: {N}/{total} (all revised)

## Safety Checklist
- [x] No fabrication: all cited data exists in wiki/experiments
- [x] No overpromise: all committed experiments are specific and feasible
- [x] Full coverage: {N}/{N} concerns addressed (no omissions)
- [x] Invalidated/inconclusive ideas not presented as supported
```

**6c. Финальная контрольная проверка**:
- **Полное покрытие**: убедиться, что на каждое замечание есть ответ (нет пропусков)
- **Без выдумывания**: каждое процитированное число занесено в `wiki/experiments/` (прослеживаемо)
- **Без нереалистичных обещаний**: обязательства по дополнительным экспериментам конкретны и выполнимы
- **Честность по слабым идеям**: если у связанной идеи `novelty_score <= 2` ИЛИ её эксперименты inconclusive — не делать вид, что доказательств достаточно

**6d. Обновить wiki**:
- Для идей с пробелами в доказательствах: дописать выявленные рецензентом пробелы в `## Risks` (или `## Lessons learned`) в `wiki/ideas/{slug}.md`
- Для методов со слабым покрытием: дописать замечания в `## Limitations` в `wiki/methods/{slug}.md`
- Запись в лог:
  ```bash
  python3 tools/research_wiki.py log wiki/ \
    "rebuttal | {N} concerns addressed | {M} evidence gaps | stress-test avg: {score}/5"
  ```

## Constraints

- **Без выдумывания**: никогда не фабриковать данные или результаты экспериментов. Каждое процитированное число должно быть прослеживаемо до `wiki/experiments/` с пометкой источника.
- **Без нереалистичных обещаний**: обязываться только конкретными исполнимыми дополнительными экспериментами. Использовать «we will run ablation on X with setup Y», а не «we will investigate».
- **Полное покрытие**: на каждое замечание рецензента (Rvx-Cy) должен быть ответ; пропуски блокируют вывод.
- **Прослеживаемость доказательств**: каждое доказательство, упомянутое в ответе, должно прослеживаться до страницы wiki с пометкой исходного slug.
- **Молча не переключать статус связанной идеи**: рибаттл только помечает замечания, дописывая их в `## Risks` / `## Lessons learned` у идей или `## Limitations` у методов; смена статуса — задача `/exp-eval`.
- **Независимость Review LLM**: во время стресс-теста следовать `cross-model-review.md`; не раскрывать стратегию ответа в Review LLM.
- **Формат ID замечаний**: строго использовать формат Rvx-Cy (Rv1-C1, Rv1-C2, Rv2-C1) для прослеживаемости.
- **Конкретные обязательства**: все обязательства по правкам и планы экспериментов должны быть конкретными (конкретная Section, конкретный датасет, явная метрика).
- **Вывод в `wiki/outputs/`**: файлы рибаттла единообразно хранятся в каталоге `wiki/outputs/`.

## Error Handling

- **Файл рецензии не найден**: сообщить об ошибке, перечислить доступные файлы в `raw/reviews/`.
- **Формат рецензии не парсится**: откатиться на обработку простого текста; использовать LLM для извлечения замечаний; отметить в отчёте.
- **Замечание не сопоставляется с идеей/методом (unmapped)**: пометить «unmapped»; ответить всё равно (опираясь на содержание статьи, а не на сущность wiki).
- **Стресс-тест Review LLM недоступен**: пропустить Шаг 5; отметить в отчёте «stress-test skipped: Review LLM unavailable».
- **Доказательств серьёзно не хватает**: если >50% замечаний имеют недостаточные доказательства — предупредить пользователя и предложить сначала добрать эксперименты.
- **Wiki пуст**: предупредить, что база знаний пуста; предложить сначала прогнать /ingest для наполнения идеями, методами и экспериментами.
- **Все ответы получили от Review LLM оценку 1-2**: остановить вывод, сообщить, что нужен пересмотр, предложить сначала добрать эксперименты.

## Dependencies

### Tools（via Bash）
- `python3 tools/research_wiki.py slug "{title}"` — сгенерировать slug рибаттла
- `python3 tools/research_wiki.py log wiki/ "<message>"` — запись в лог

### MCP Servers
- `mcp__llm-review__chat` — первый раунд стресс-теста (Шаг 5)
- `mcp__llm-review__chat-reply` — последующие раунды стресс-теста (Шаг 5)

### Claude Code Native
- `Read` — чтение рецензий, страниц wiki, общих справочников
- `Write` — запись rebuttal-{slug}.md, rebuttal-{slug}.txt
- `Glob` — поиск идей, методов, экспериментов
- `Grep` — поиск в wiki по ключевым словам замечаний

### Shared References
- `.claude/skills/shared-references/cross-model-review.md` — принцип независимости стресс-теста Review LLM

### Suggested follow-up skills
- `/exp-design` — спроектировать дополнительные эксперименты для замечаний с недостатком доказательств
- `/paper-draft` — подготовить переработанную статью (по чек-листу Paper Edits)
