---
description: Универсальное кросс-модельное ревью — Review LLM (внешняя ИИ-модель) независимо рецензирует любой исследовательский артефакт, выдаёт структурированные оценки, сопоставления с сущностями wiki и рекомендации по улучшению
argument-hint: <путь-или-slug-артефакта> [--difficulty standard|hard|adversarial] [--focus method|evidence|writing|completeness]
---

# /review

> Рецензировать любой исследовательский артефакт (идея, заявка, план эксперимента, черновик статьи, метод)
> через кросс-модельное ревью.
> Использует Review LLM как независимого рецензента. На выходе — структурированная оценка, конкретные
> рекомендации по улучшению и сопоставление с сущностями wiki (какие идеи/методы требуют усиления, какие
> пробелы обнаружены).
> Поддерживает три уровня строгости (standard / hard / adversarial) и четыре фокуса ревью.
> Можно использовать самостоятельно или вызывать из /ideate, /refine, /exp-design.

## Inputs

- `artifact`: рецензируемый артефакт, одно из:
  - slug страницы wiki (например, `sparse-lora-for-edge-devices`; ищется в ideas/experiments/methods/)
  - путь к файлу (например, `wiki/outputs/paper-draft-v1.md`)
  - произвольный текст (вставленная напрямую заявка или описание идеи)
- `--difficulty` (необязательно, по умолчанию `standard`):
  - `standard`: один раунд ревью, выдаёт структурированную обратную связь
  - `hard`: многораундовый диалог (до 3 раундов), Claude парирует каждую слабость
  - `adversarial`: многораундовый диалог (до 3 раундов), Review LLM дополнительно ищет фатальные изъяны, имитируя самого жёсткого рецензента
- `--focus` (необязательно, по умолчанию — всестороннее ревью):
  - `method`: фокус на технической корректности, новизне и реализуемости дизайна метода
  - `evidence`: фокус на достаточности доказательств, строгости экспериментов, поддержке идеи/метода
  - `writing`: фокус на ясности, организации структуры и логике аргументации
  - `completeness`: фокус на отсутствующем содержании (related work, ablations, baselines)

## Outputs

- **Отчёт о ревью** (вывод в терминал):
  - Общая оценка (1-10)
  - Strengths (список плюсов)
  - Weaknesses (список проблем, ранжированных по серьёзности)
  - Questions (вопросы рецензента)
  - Actionable Suggestions (рекомендации по улучшению, ранжированные по приоритету)
  - Wiki Entity Mapping (какие идеи/методы требуют усиления, какие пробелы найдены)
  - Вердикт: `ready` / `needs-work` / `major-revision` / `rethink`
- Если `--difficulty >= hard`: дополнительно история многораундового диалога и финальная пересмотренная оценка
- Этот навык **напрямую wiki не правит**, а только выдаёт список рекомендуемых обновлений wiki

## Wiki Interaction

### Reads
- `wiki/papers/*.md` — найти статьи, цитируемые артефактом, проверить точность цитат
- `wiki/concepts/*.md` — понять технические концепты, участвующие в артефакте
- `wiki/methods/*.md` — проверить текущий статус методов, от которых артефакт зависит
- `wiki/experiments/*.md` — найти связанные результаты экспериментов
- `wiki/ideas/*.md` — если рецензируется идея, проверить её контекст
- `wiki/graph/context_brief.md` — глобальный контекст
- `wiki/graph/open_questions.md` — проверить полноту по карте пробелов
- `.claude/skills/shared-references/cross-model-review.md` — принцип независимости рецензента

### Writes
- **Никаких**. Ревью — операция только-чтение.
  - Результаты выводятся в терминал; пользователь или вызывающий (например, /refine) решают, применять ли их.

### Graph edges created
- **Никаких**.

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень проекта wiki (содержит `wiki/`, `raw/`, `tools/`).

### Шаг 1: загрузить контекст

1. **Разобрать артефакт**:
   - Если slug: последовательно искать `{slug}.md` в `wiki/ideas/`, `wiki/experiments/`, `wiki/methods/`, `wiki/papers/`, `wiki/outputs/`
   - Если путь к файлу: прочитать напрямую
   - Если произвольный текст: использовать напрямую
2. **Определить тип артефакта**: idea / experiment / method / paper-draft / proposal / other
3. **Загрузить релевантный контекст из wiki**:
   - Прочитать `wiki/graph/context_brief.md` для глобальной перспективы
   - Прочитать `wiki/graph/open_questions.md` для списка пробелов знаний
   - Загрузить нужные страницы wiki по типу артефакта:
     - idea → её `origin_gaps` (concepts/topics), смежные статьи
     - experiment → её `linked_idea`, смежные эксперименты
     - method → её `source_papers` и `parent_methods`
     - paper-draft → все цитируемые страницы wiki
4. **Прочитать cross-model-review.md**: подтвердить принцип независимости Review LLM
5. **Собрать system prompt рецензента** (на основе --focus):

   **Базовый промпт (для всех фокусов):**
   ```
   You are a senior ML researcher reviewing a research artifact.
   Be thorough, specific, and constructive. For every weakness, suggest a concrete fix.
   Score on a 1-10 scale where:
   - 1-3: Fundamental flaws, not salvageable in current form
   - 4-5: Significant issues but core idea may have merit
   - 6-7: Solid work with clear areas for improvement
   - 8-9: Strong work, minor issues only
   - 10: Exceptional, publication-ready
   ```

   **Добавки по фокусу:**
   - `method`: дополнительно оценить техническую корректность, новизну подхода, реализуемость, сравнение с альтернативами
   - `evidence`: дополнительно оценить экспериментальную строгость, статистическую значимость, согласованность идея-доказательства, отсутствующие контроли
   - `writing`: дополнительно оценить ясность, логическое течение, согласованность обозначений, качество рисунков, покрытие related work
   - `completeness`: дополнительно оценить отсутствующие baselines, ablations, датасеты, related work, воспроизводимость

   **Добавка для adversarial (только в этом режиме):**
   ```
   Additionally: actively search for fatal flaws. A fatal flaw is anything that,
   if true, would make the entire contribution invalid (incorrect proof, data leakage,
   unfair comparison, published prior work). If you find one, flag it clearly.
   ```

### Шаг 2: первичное ревью от Review LLM

**Следовать cross-model-review.md**: не отправлять в Review LLM никакие предварительные суждения Claude.

```
mcp__llm-review__chat:
  system: {reviewer system prompt from Step 1}
  message: |
    ## Artifact to Review
    {artifact full text}

    ## Context from Knowledge Base
    {relevant wiki context: related ideas/methods with status, related experiments, gap map entries}

    ## Review Instructions
    Please provide:
    1. **Strengths** (3-5 bullet points)
    2. **Weaknesses** (ranked by severity, each with a concrete suggestion to fix)
    3. **Questions** (things that are unclear or need clarification)
    4. **Score** (1-10 with one-sentence justification)
    5. **Verdict**: ready / needs-work / major-revision / rethink
    6. **Idea-/method-level feedback**: For each idea or method referenced in the artifact, assess whether the evidence/justification is sufficient. List any ideas or methods that need stronger support.
    7. **Knowledge gaps identified**: Any open questions or missing knowledge that would strengthen this work.
```

Записать `threadId`, возвращённый Review LLM (для многораундового диалога в Шаге 3).

### Шаг 3: многораундовый диалог (режимы hard / adversarial)

Пропустить этот шаг, если `--difficulty == standard`.

**Отвечать на каждую слабость, поднятую Review LLM** (до 3 раундов):

**Раунд N (N = 1, 2, 3):**

1. Claude анализирует слабости Review LLM и классифицирует каждую:
   - **Rebuttal**: у Claude есть сильное обоснование или доказательство в wiki, чтобы её парировать → написать парирование
   - **Acknowledge**: слабость реально есть → признать и предложить исправление
   - **Clarify**: слабость основана на недопонимании → дать разъяснение

2. Отправить ответ Claude в Review LLM:
   ```
   mcp__llm-review__chat-reply:
     threadId: {from Step 2}
     message: |
       Thank you for the review. Here are my responses:

       {for each weakness: rebuttal / acknowledgment / clarification}

       Please re-evaluate considering these responses. Update your score if warranted.
       If --difficulty == adversarial: Also, please try harder to find any remaining
       fatal flaws I may have missed.
   ```

3. Review LLM отвечает новой оценкой и пересмотренным баллом

4. Если изменение оценки Review LLM < 0.5 и новых слабостей нет → остановить диалог (сходимость)
5. Если достигнут 3-й раунд → остановить диалог

### Шаг 4: структурированный вывод

Свести результаты Шага 2 + Шага 3 в структурированный отчёт о ревью:

```markdown
# Review Report: {artifact title}

## Meta
- **Artifact type**: {idea / experiment / method / paper-draft / proposal}
- **Difficulty**: {standard / hard / adversarial}
- **Focus**: {method / evidence / writing / completeness / comprehensive}
- **Reviewer**: Review LLM (configured in `.env`)
- **Rounds**: {1 for standard, N for hard/adversarial}

## Score: {final score}/10 — {verdict}

| Verdict | Meaning |
|---------|---------|
| ready | Ready to use or submit directly |
| needs-work | Clear improvement points; usable after fixes |
| major-revision | Core sections need significant revision |
| rethink | Fundamental direction may be flawed; reconsider |

## Strengths
1. {strength 1}
2. {strength 2}
...

## Weaknesses (by severity)

### Critical
- {weakness}: {specific description} → **Fix**: {specific fix suggestion}

### Major
- {weakness}: {specific description} → **Fix**: {specific fix suggestion}

### Minor
- {weakness}: {specific description} → **Fix**: {specific fix suggestion}

## Questions
1. {question}
...

## Wiki Entity Mapping

### Ideas / methods needing stronger support
| Entity | Signal | Issue | Suggested action |
|--------|--------|-------|------------------|
| [[idea-slug]] | novelty_score 2/5 | Novelty argument is thin | Run /novelty rerun |
| [[method-slug]] | source_papers sparse | Missing source paper backing | Ingest the missing paper, then rerun /check |

### Knowledge gaps identified
| Gap | Related to | Suggested action |
|-----|-----------|------------------|
| {description} | [[slug]] | /ingest, /exp-run, or /query |

### Suggested wiki updates
- `wiki/ideas/{slug}.md`: add risk factor from review
- `wiki/methods/{slug}.md`: tighten Tradeoff profile / Limitations
- `wiki/graph/open_questions.md`: will be updated on next rebuild

## Dialogue History (hard/adversarial only)

### Round 1
**Review LLM**: {summary of initial review}
**Claude**: {summary of rebuttals/acknowledgments}

### Round 2
**Review LLM**: {updated assessment}
...

## Actionable Items (ranked)
1. [CRITICAL] {action item}
2. [MAJOR] {action item}
3. [MINOR] {action item}
```

## Constraints

- **Независимость рецензента**: строго следовать `shared-references/cross-model-review.md`; не утекать предварительные суждения Claude в Review LLM.
- **Не править wiki**: ревью выдаёт только рекомендации; никакие страницы wiki не правит. Изменения wiki — задача вызывающего (например, /refine).
- **Оценки должны быть обоснованы**: оценки без обоснования не принимаются.
- **У слабостей должны быть конкретные правки**: каждая слабость обязана содержать конкретное, исполнимое предложение по исправлению; расплывчатой критики не принимать.
- **Сопоставление с сущностями обязательно**: вывод должен содержать секцию Wiki Entity Mapping, сопоставляющую находки ревью с конкретными сущностями wiki (идеи, методы и т.д.).
- **В adversarial режиме обязательно искать фатальные изъяны**: например, полностью опубликованная идентичная работа, неверные доказательства, утечка данных.
- **Многораундовый диалог ограничен 3 раундами**: защита от бесконечных циклов; если за 3 раунда нет сходимости — выдать текущее состояние.
- **При упоминании страниц wiki использовать [[slug]]**: все ссылки на страницы wiki — синтаксисом wikilink.

## Error Handling

- **Артефакт не найден**: попросить пользователя проверить slug или путь, перечислить вероятные страницы-кандидаты.
- **Review LLM недоступен**: понизиться до режима само-ревью Claude; отметить в отчёте «single-model review, cross-model verification unavailable»; рекомендовать пользователю повторить позже с Review LLM.
- **Wiki пуст**: ревью провести как обычно, но в секции Wiki Entity Mapping отметить «wiki empty, no entity mapping available».
- **Артефакт слишком длинный**: если превышает контекстное окно Review LLM — рецензировать по секциям и слить в конце.
- **Review LLM возвращает невалидный ответ**: повторить один раз; если всё равно невалидный — откатиться на само-ревью Claude.
- **Review LLM не сходится в многораундовом диалоге**: принудительно остановить после 3 раундов; выдать оценку и сводку последнего раунда.

## Dependencies

### Tools（via Bash）
- Прямых вызовов инструментов нет (ревью не требует детерминированных инструментов)

### MCP Servers
- `mcp__llm-review__chat` — первичное ревью Review LLM (Шаг 2)
- `mcp__llm-review__chat-reply` — многораундовый диалог Review LLM (Шаг 3)

### Claude Code Native
- `Read` — чтение артефакта и страниц wiki
- `Glob` — поиск страницы wiki, соответствующей артефакту

### Shared References
- `.claude/skills/shared-references/cross-model-review.md` — принцип независимости рецензента (обязателен к прочтению)

### Called by
- `/ideate` Phase 4 (ревью топовых идей)
- `/refine` каждый раунд итерации (ревью текущей версии)
- `/exp-design --review` (ревью плана эксперимента)
