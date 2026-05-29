---
description: Сгенерировать раздел Related Work из накопленных знаний wiki — тематическая группировка → нарративная структура → вывод в LaTeX, по правилам citation-verification и academic-writing
argument-hint: <research-question-or-idea-slugs> [--format latex|markdown] [--max-papers 30]
---

# /survey

> Сгенерировать раздел Related Work, готовый к прямой вставке в статью, на базе уже накопленных в wiki знаний.
> Тянет материал из `wiki/papers/`, `concepts/`, `topics/`; группирует по направлениям исследования (не «статья за статьёй»).
> Каждая группа завершается фразой о том, чем отличается от текущей работы. Цитаты — по `citation-verification.md`;
> письмо — по правилам Related Work из `academic-writing.md`.
> Поддерживает вывод в LaTeX и Markdown.

## Inputs

- `query`: один из вариантов —
  - описание исследовательского вопроса (свободный текст, например, «parameter-efficient fine-tuning for LLMs»)
  - список slug идей (из `wiki/ideas/`, чтобы организовать related work вокруг конкретных идей)
  - путь к PAPER_PLAN.md (из него вытащить определение раздела Related Work)
- `--format` (необязательно, по умолчанию `latex`): формат вывода
  - `latex`: цитаты `\cite{key}`, можно вставлять прямо в статью
  - `markdown`: цитаты `[[slug]]` (wikilink), для архивации в wiki
- `--max-papers` (необязательно, по умолчанию 30): максимальное число цитируемых статей

## Outputs

- `wiki/outputs/related-work-{slug}-{date}.md` — текст Related Work (архив)
- `wiki/graph/edges.jsonl` — рёбра `derived_from` (если создан новый файл)
- `wiki/log.md` — дописанная запись в лог
- **Вывод в терминал** — текст Related Work для прямой вставки

## Wiki Interaction

### Reads
- `wiki/papers/*.md` — Problem & Context, Key idea, Experiment & Results, Related, My take
- `wiki/concepts/*.md` — Definition, Variants, Comparison, Known limitations
- `wiki/topics/*.md` — Overview, Timeline, Open problems, Seminal works
- `wiki/ideas/*.md` — Hypothesis, Motivation, `origin_gaps` (если вход — слаги идей)
- `wiki/methods/*.md` — Mechanism, Procedure, `source_papers` (когда идеи ссылаются на методы)
- `wiki/index.md` — каталог содержимого, фильтрация по importance
- `wiki/graph/context_brief.md` — глобальный контекст
- `wiki/graph/edges.jsonl` — межстатейные семантические связи (`same_problem_as`, `similar_method_to`, `complementary_to`, `builds_on`, `compares_against`, `improves_on`, `challenges`, `surveys`)
- `.claude/skills/shared-references/academic-writing.md` — правила письма Related Work
- `.claude/skills/shared-references/citation-verification.md` — дисциплина цитирования

### Writes
- `wiki/outputs/related-work-{slug}-{date}.md` — архивный файл
- `wiki/graph/edges.jsonl` — рёбра `derived_from`
- `wiki/log.md` — дописанная запись операции

### Graph edges created
- `derived_from`: related-work output → исходные статьи

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень wiki-проекта (содержит `wiki/`, `raw/`, `tools/`).

### Шаг 1: Найти релевантные знания

1. **Разобрать вход**:
   - Свободный текст: извлечь ключевые слова; сматчить с тегами и заголовками в `wiki/index.md`
   - Slug идей: прочитать `origin_gaps` каждой идеи (concepts/topics), пройти к `concepts.key_papers` и seminal works тем — собрать связанные статьи; также прочитать методы, на которые ссылается `## Approach sketch` идеи, и подтянуть их `source_papers`
   - Путь к PAPER_PLAN: прочитать группировки и цитаты раздела Related Work из плана
2. **Прочитать `wiki/graph/context_brief.md`** для глобального контекста
3. **Прочитать `wiki/graph/edges.jsonl`**: извлечь межстатейные семантические связи (`same_problem_as`, `similar_method_to`, `complementary_to`, `builds_on`, `compares_against`, `improves_on`, `challenges`, `surveys`)
4. **Собрать список кандидатов**:
   - Отсортировать по importance по убыванию из `index.md`
   - Ранжировать по совпадению тегов и предметной области
   - Ограничить до `--max-papers` статей
5. **Если кандидатов < 5**: предупредить «связанных статей недостаточно; рассмотрите сначала `/ingest` ещё статей»

### Шаг 2: Глубокое чтение связанных страниц

Для каждой статьи из списка кандидатов:

1. Прочитать `wiki/papers/{slug}.md`: фокус на Problem & Context, Key idea, Experiment & Results, My take
2. Прочитать связанные `wiki/concepts/*.md`: фокус на Definition, Variants, Comparison
3. Прочитать связанные `wiki/topics/*.md`: фокус на Timeline, Open problems

Зафиксировать для каждой статьи:
- ключевой вклад (одной фразой)
- категория метода (к какому направлению относится)
- отношение к текущей работе (same problem / similar method / complementary / builds on / compares against / improves on / challenges / surveys)
- ограничения (из Limitations или My take)

### Шаг 3: Тематическая группировка

По правилам Related Work в `shared-references/academic-writing.md`:

1. **Группировать по направлениям исследования** (а не «по статьям»):
   - Извлечь естественные группировки из классификации `wiki/topics/` и `concepts/`
   - 3-8 статей в группе
   - Заголовки групп описывают направления (например, «Parameter-Efficient Fine-Tuning»), а не отдельные статьи
2. **Определить порядок групп**:
   - От общего к частному (главное направление → подобласть → ближайшие методы)
   - Либо хронологически (фундаментальные → развитие → последние)
3. **Определить порядок внутри группы**:
   - По годам по возрастанию (показать прогресс)
   - Важные статьи: 2-3 предложения; второстепенные: 1 предложение
4. **Зафиксировать отношение каждой группы к текущей работе**:
   - Завершать каждую группу одной фразой: «Unlike these approaches, our method...» или «We build upon X by...»

### Шаг 4: Сгенерировать абзацы

По `shared-references/academic-writing.md`:

1. **Один-два абзаца на группу**:
   - Открытие: фон и важность направления
   - Тело: раскрыть вклад каждой статьи в порядке внутри группы
   - Закрытие: позиционирование относительно текущей работы (обязательно)

2. **Формат цитат**:
   - `--format latex`: `\cite{key}`, ключ генерируется по правилам именования из `citation-verification.md`
   - `--format markdown`: `[[slug]]`

3. **Стандарты письма**:
   - Никаких плоских перечислений («X сделал Y. Z сделал W.»)
   - У каждого абзаца — тематическая фраза
   - Использовать противительные связки («While X focuses on..., Y addresses...»)
   - Никакой «AI-сигнатурной» лексики (смотри список de-AI в `academic-writing.md`)

4. **de-AI шлифовка** (de-AI — вычистка фраз, характерных для машинной генерации текста):
   - Сканировать и заменять «AI-сигнатурную» лексику
   - Разнообразить начала предложений
   - Убрать предложения-наполнители

### Шаг 5: Подготовка BibTeX (только для `--format latex`)

Если формат вывода — LaTeX, по `shared-references/citation-verification.md`:

1. Собрать все цитаты `\cite{key}`
2. Для каждого ключа попытаться подтянуть BibTeX: DBLP → CrossRef → S2
3. Verified: записать BibTeX
4. Unverified: пометить `[UNCONFIRMED]`
5. Вывести список записей BibTeX (можно дописать в `paper/references.bib`)
6. Отчитаться о покрытии цитат

### Шаг 6: Архивация

1. **Сгенерировать slug**:
   ```bash
   python3 tools/research_wiki.py slug "<query-keywords>"
   ```

2. **Записать архивный файл**:
   Создать `wiki/outputs/related-work-{slug}-{date}.md`:
   ```yaml
   ---
   title: "Related Work: {topic}"
   type: related-work
   format: {latex|markdown}
   paper_count: {N}
   date_generated: YYYY-MM-DD
   ---
   ```
   Тело — полный текст Related Work.
   Если формат `latex` — дописать записи BibTeX как приложение.

3. **Добавить рёбра графа**:
   ```bash
   # output → каждая процитированная статья
   python3 tools/research_wiki.py add-edge wiki/ \
     --from "outputs/related-work-{slug}-{date}" --to "papers/{paper-slug}" \
     --type derived_from --evidence "Cited in related work section"
   ```

4. **Дописать в лог**:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "survey | {topic} | {N} papers, {G} groups, format: {format}"
   ```

5. **Вывод в терминал**: полный текст Related Work + статистика покрытия цитат

## Constraints

- **Цитировать только статьи, уже находящиеся в wiki**: не выдумывать цитаты; каждый `\cite{}` или `[[slug]]` должен соответствовать странице в `wiki/papers/`
- **Группировать по теме, а не плоским списком**: каждый абзац покрывает направление, а не «Paper A did X. Paper B did Y.»
- **У каждой группы должна быть позиционирующая фраза**: указать связь с текущей работой (в конце — отличие или преемственность)
- **Предупреждать, если кандидатов < 5**: сначала предложить пользователю `/ingest` ещё статей
- **BibTeX — по `citation-verification.md`**: не генерировать «из памяти LLM» (только при `--format latex`)
- **de-AI шлифовка обязательна**: после генерации обязательно прогнать проход шлифовки
- **Архивация в `outputs/`**: не править напрямую страницы `wiki/papers/`, `concepts/`, `topics/`
- **Рёбра графа — через `tools/research_wiki.py`**: не править `edges.jsonl` руками

## Error Handling

- **Меньше 3 статей в wiki**: ошибка; предложить сначала `/ingest` достаточного числа статей
- **Нет совпадающих статей**: расширить область поиска (ослабить совпадение тегов); если всё равно нет — ошибка
- **Все запросы BibTeX упали** (формат latex): использовать заглушки `[UNCONFIRMED]`; отчитаться о числе
- **Несоответствие формата PAPER_PLAN**: проигнорировать предложенные группировки; использовать автоматическую группировку
- **Конфликт slug**: добавить суффикс с датой

## Dependencies

### Tools (через Bash)
- `python3 tools/research_wiki.py slug "<title>"` — сгенерировать slug
- `python3 tools/research_wiki.py add-edge wiki/ ...` — добавить ребро графа
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог
- `python3 tools/fetch_s2.py search "<title>"` — резервный путь для BibTeX (поиск через S2)

### MCP Servers
- Нет (для survey Review LLM не нужен; для отдельной проверки использовать `/review --focus writing`)

### Claude Code Native
- `Read` — чтение страниц wiki
- `Glob` — поиск ideas, methods, concepts, topics, papers
- `WebFetch` — подтягивание BibTeX из DBLP / CrossRef (только при `--format latex`)

### Shared References
- `.claude/skills/shared-references/academic-writing.md` — правила письма Related Work + de-AI шлифовка
- `.claude/skills/shared-references/citation-verification.md` — подтягивание BibTeX + протокол `[UNCONFIRMED]`

### Called by
- `/paper-draft` Шаг 3 (раздел Related Work может быть делегирован этому навыку)
- Ручной вызов пользователем
