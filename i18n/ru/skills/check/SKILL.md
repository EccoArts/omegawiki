---
description: Сканировать всю wiki, искать проблемы здоровья и выдать отчёт с рекомендациями по уровням срочности (покрывает все типы сущностей из runtime/schema/entities.yaml + согласованность графа)
---

# /check

> Сканирует всю wiki, ищет структурные проблемы, проблемы ссылок, полей и графа, выдаёт ранжированный отчёт с рекомендациями по починке.
> Покрывает каждый тип сущности, объявленный в `runtime/schema/entities.yaml` (papers, concepts, topics, people, ideas, experiments, methods, Summary, foundations), плюс согласованность рёбер графа и цитат. Ключевые проверки: правдоподобность `novelty_score` у идей, полнота `failure_reason` у идей, валидность `linked_idea` у экспериментов.

## Inputs

- Полный каталог wiki (по умолчанию `wiki/`)
- Опционально: флаг `--json` (вывод в формате JSON через `tools/lint.py`)
- Опционально: флаг `--fix` (автоматически чинить детерминированные проблемы)
- Опционально: `--fix --dry-run` (показать, что было бы починено, не применяя изменения)
- Опционально: флаг `--suggest` (показать рекомендации по проблемам, которые автоматически починить нельзя)

## Outputs

- Отчёт линта (выводится прямо пользователю)
- Опциональная запись в файл: `wiki/outputs/lint-report-{date}.md`

## Wiki Interaction

### Reads
- `wiki/papers/*.md` — поля и ссылки страниц статей
- `wiki/concepts/*.md` — поля и ссылки страниц концепций
- `wiki/topics/*.md` — поля и ссылки страниц тем
- `wiki/people/*.md` — поля и ссылки страниц людей
- `wiki/ideas/*.md` — `status`, `novelty_score`, `failure_reason`, `origin_gaps`, `target_venue` у идей
- `wiki/experiments/*.md` — `status`, `linked_idea`, `outcome` у экспериментов
- `wiki/methods/*.md` — `type` у метода, `source_papers`, цепочки `parent`/`child`
- `wiki/Summary/*.md` — поля страниц обзоров
- `wiki/foundations/*.md` — foundations (терминальные — проверяются только входящие ссылки)
- `wiki/graph/edges.jsonl` — проверка согласованности семантических рёбер графа
- `wiki/graph/citations.jsonl` — проверка согласованности библиографических цитат
- `wiki/index.md` — сверка полноты страниц

### Writes
- Не правит контент wiki напрямую (только отчёт, кроме режима `--fix`)
- `wiki/log.md` — запись краткого результата линта через `tools/research_wiki.py log`

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень wiki-проекта (каталог, содержащий `wiki/`, `raw/`, `tools/`).
Выставить `WIKI_ROOT=wiki/`.

### Шаг 1: запустить автоматический линтер

**Режим по умолчанию (только отчёт)**:
```bash
python3 tools/lint.py --wiki-dir wiki/ --json
```

**Режим авто-починки** (когда пользователь задал `--fix`):
```bash
python3 tools/lint.py --wiki-dir wiki/ --fix --json
```
Автоматически чинит детерминированные проблемы (дозаполнение обратных ссылок xref, заполнение пропущенных полей значениями по умолчанию) и выдаёт отчёт о починках.

**Режим предпросмотра** (когда пользователь задал `--fix --dry-run`):
```bash
python3 tools/lint.py --wiki-dir wiki/ --fix --dry-run --json
```
Показывает, что было бы починено, не применяя изменения.

Разобрать JSON-вывод и получить все автоматически обнаруженные проблемы (и результаты починок).

### Шаг 2: структурная полнота (покрыто автоматикой)

Автоматический инструмент проверяет:

1. **Битые wikilink-и**: целевой файл для `[[slug]]` не существует
2. **Сиротские страницы**: страницы без входящих ссылок
3. **Пропущенные обязательные поля** (по каждой сущности из `runtime/schema/entities.yaml`). Источник истины: `runtime.loader.REQUIRED_FIELDS`. Текущий набор:
   - papers: title, slug, tags, importance
   - concepts: title, tags, maturity, key_papers
   - topics: title, tags
   - people: name
   - methods: name, slug, type, tags
   - Summary: title, scope, key_topics
   - ideas: title, slug, status, origin, tags, priority
   - experiments: title, slug, status, linked_idea, hypothesis, tags
   - foundations: title, slug, domain, status

### Шаг 3: валидация значений полей (покрыто автоматикой)

1. **Проверка значений перечислений** (источник — `runtime.loader.VALID_VALUES`):
   - papers.importance ∈ {1,2,3,4,5}
   - concepts.maturity ∈ {stable, active, emerging, deprecated}
   - ideas.status ∈ {proposed, in_progress, tested, validated, failed}
   - ideas.priority ∈ {1,2,3,4,5}
   - experiments.status ∈ {planned, running, completed, abandoned}
   - experiments.outcome ∈ {succeeded, failed, inconclusive}
   - methods.type ∈ {architecture, training, inference, evaluation, data, benchmark, system, optimization, prompting, protocol, other}
   - foundations.status ∈ {mainstream, historical}
2. **`novelty_score` у идеи** (если есть) ∈ [1, 5] (целое)
3. **`failure_reason` у идеи**: должен быть непустым при `status=failed` (память против повторов одних и тех же ошибок)
4. **`linked_idea` у эксперимента**: страница идеи, на которую ссылается, должна существовать

### Шаг 4: симметрия перекрёстных ссылок (покрыто автоматикой)

Проверить все правила двунаправленных ссылок, заданные в `runtime/schema/xref.yaml`:

| Прямая ссылка | Проверяемая обратная ссылка |
|--------------|---------------------|
| `papers ## Related → concepts` | `concepts.key_papers` содержит slug статьи |
| `papers wikilink → people` | `people ## Recent work` содержит slug статьи |
| `topics.key_people → people` | `people ## Research areas` содержит slug темы |
| `concepts.key_papers → papers` | `papers ## Related` содержит slug концепции |
| `ideas.origin_gaps → concepts` | `concepts.linked_ideas` содержит slug идеи |
| `ideas.origin_gaps → topics` | `topics.linked_ideas` содержит slug идеи |
| `experiments.linked_idea → ideas` | `ideas.linked_experiments` содержит slug эксперимента |
| `methods.source_papers → papers` | `papers ## Related` содержит slug метода |
| `methods.parent_methods ↔ methods.child_methods` | взаимность |

### Шаг 5: согласованность рёбер графа (покрыто автоматикой)

1. **Валидность JSON**: каждая строка — корректный JSON
2. **Обязательные поля**: у каждого ребра есть `from`, `to`, `type`
3. **Валидность типа ребра**: семантические рёбра используют актуальные наборы типов с учётом концов; устаревшие типы paper-paper / paper-concept выдают предупреждение о миграции
4. **Уверенность ребра** (confidence): для семантических рёбер paper-paper и paper-concept, добавленных через `/ingest`, обязательно `confidence: high|medium|low`
5. **Слой цитирования**: строки `graph/citations.jsonl` используют `type: cites`, валидные `source`/`date`, концы — статьи, поля `confidence` нет
6. **Висячие узлы**: страницы wiki, на которые ссылаются `from`/`to`, должны существовать

### Шаг 6: качество контента (с помощью LLM)

Что обнаруживает автоматический инструмент:
1. У статей с `importance=5` нет ни одной страницы концепции, которая бы на них ссылалась
2. У концепций с `maturity=stable` всего 1 `key_paper`
3. У тем пустой раздел `## Open problems` (также флажить пустые подразделы `### Known gaps` / `### Methodological gaps`)

Дополнительные суждения LLM (требуют чтения содержимого):
1. **Поиск почти-дубликатов концепций**: пройти по заголовкам и алиасам всех страниц концепций и оценить, есть ли пары, семантически идентичные или очень похожие (например, «attention mechanism» и «self-attention»). Выдать рекомендации к слиянию для подозрительных дубликатов.
2. **Поиск почти-дубликатов методов**: то же упражнение по `wiki/methods/*.md`, сравнивая `name` + `tags` + резюме раздела `## Mechanism`.
3. Поиск противоречивых утверждений (несогласованные описания одного и того же факта на разных страницах)
4. SOTA-записи (state of the art — текущий лучший результат), не обновлявшиеся более 6 месяцев
5. У людей раздел `## Recent work` не обновлялся более 6 месяцев
6. `novelty_score` идеи не согласуется с силой аргументации в её `## Novelty argument` (низкий балл + сильный аргумент или высокий балл + слабый аргумент)
7. Высокоприоритетная идея долго застряла в статусе `proposed` без `linked_experiments`

### Шаг 7: сгенерировать отчёт

Вывод отсортирован по приоритету:

```
## Lint Report — YYYY-MM-DD

**Summary**: N 🔴, M 🟡, K 🔵

### 🔴 Fix Immediately
1. [file] — {issue description}

### 🟡 Recommended Fixes
1. [file] — {issue description}

### 🔵 Optional Improvements
1. [file] — {issue description}
```

Классификация:
- **🔴 Чинить немедленно**: битые ссылки, пропущенные обязательные поля, недопустимые значения перечислений, провалившаяся идея без `failure_reason`, невалидный JSON в рёбрах, `novelty_score` вне диапазона
- **🟡 Рекомендованные починки**: асимметрия xref, висячие рёбра графа, битые ссылки `linked_idea`, неизвестные типы рёбер
- **🔵 Опциональные улучшения**: сиротские страницы, предложения по качеству, пустые разделы

Дописать в лог:
```bash
python3 tools/research_wiki.py log wiki/ "check | report: N 🔴, M 🟡, K 🔵"
```

## Constraints

- **По умолчанию только отчёт**: без `--fix` — только отчёт, никаких изменений
- **`--fix` чинит только детерминированные проблемы**: дозаполнение обратных ссылок xref, заполнение пропущенных полей безопасными значениями по умолчанию. По недетерминированным проблемам выдавать рекомендации (`--suggest`) на утверждение пользователю
- **`raw/` только для чтения**: не править файлы под `raw/`
- **`graph/` только для чтения**: линт не правит файлы графа, только проверяет согласованность
- **Помечать суждения LLM**: автоматические проверки и суждения LLM чётко разделены в отчёте
- **Идемпотентность**: многократный запуск даёт тот же результат (если содержимое wiki не меняется)

## Error Handling

- **`wiki/` не существует**: сообщить об ошибке и предложить запустить `/init`
- **Файлы графа отсутствуют**: пропустить проверки отсутствующих файлов графа, отметить в отчёте
- **Часть каталогов отсутствует**: пропустить проверки отсутствующих каталогов, перечислить их в отчёте

## Dependencies

### Tools (через Bash)
- `python3 tools/lint.py --wiki-dir wiki/ [--json] [--fix] [--dry-run] [--suggest]` — автоматическая структурная проверка + починка (основная зависимость)
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог
- `python3 tools/research_wiki.py stats wiki/` — получить статистику (опционально, для отчёта)
