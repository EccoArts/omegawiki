---
description: Сгенерировать и обновить артефакты визуализации — конфиг графа Obsidian и Canvas-карты знаний. Интерактивное веб-представление графа живёт в SPA app/modules/graph.js (отдаётся через tools/serve.py).
argument-hint: [--obsidian] [--canvas] [--focus <node_id>] [--depth N] [--types <page-type,...>] [--edge-types <edge-type,...>] [--all]
---

# /visualize

> Сгенерировать артефакты визуализации для графа знаний OmegaWiki.
> Производит конфиг графа Obsidian (цветовые группы по типам сущностей) и выверенные
> Canvas-представления с подписанными типизированными рёбрами. Для интерактивного
> веб-исследования используется представление Graph в SPA (`tools/serve.py`, затем `#/graph`).

## Inputs

- `--obsidian` (необязательно): сгенерировать/обновить `.obsidian/graph.json` с цветовыми группами по типам сущностей
- `--canvas` (необязательно): сгенерировать Obsidian Canvas (`.canvas`) из данных графа с подписанными рёбрами
- `--focus <node_id>` (необязательно): центрировать canvas на конкретном узле (например, `methods/my-method`)
- `--depth N` (необязательно): глубина BFS для сфокусированного canvas (по умолчанию: 2)
- `--types <list>` (необязательно): отфильтровать узлы по этим типам страниц, через запятую (например, `papers,concepts`)
- `--edge-types <list>` (необязательно): отфильтровать рёбра по этим семантическим типам, через запятую (например, `builds_on,surveys`)
- `--all` (необязательно, по умолчанию если флагов нет): сгенерировать все артефакты визуализации

## Outputs

- `wiki/.obsidian/graph.json` — цветовой конфиг графа Obsidian (цветовые группы по типам сущностей)
- `wiki/.obsidian/app.json` — настройки приложения Obsidian (создаётся только если не существует)
- `wiki/canvases/knowledge-map.canvas` — полная карта знаний Canvas с подписанными рёбрами
- `wiki/canvases/idea-evidence.canvas` — Canvas, центрированный на ideas
- `wiki/canvases/focus-{node-id}.canvas` — сфокусированный Canvas (когда задан --focus)
- Вывод в консоль: рекомендации по плагинам Obsidian и инструкции по настройке

Standalone-HTML-эксплорер (`wiki/graph-view.html`) выведен из эксплуатации; представление Graph в SPA
`app/modules/graph.js` (отдаётся через `tools/serve.py`) покрывает тот же сценарий и живёт в той же
кодовой базе, что и остальной фронтенд.

## Wiki Interaction

### Reads

- `wiki/graph/edges.jsonl` — типизированные семантические рёбра
- `wiki/graph/citations.jsonl` — библиографические цитаты статей
- `wiki/*/` — все каталоги сущностей для метаданных страниц (frontmatter)
- `config/visualize.json` — цветовая палитра и предпочтения визуализации

### Writes

- `wiki/.obsidian/graph.json` — CREATE/OVERWRITE (локальный артефакт, в .gitignore; перегенерируется при каждом запуске из `config/visualize.json`)
- `wiki/.obsidian/app.json` — только CREATE (никогда не перезаписывать пользовательские настройки; в .gitignore)
- `wiki/canvases/*.canvas` — CREATE/OVERWRITE (локальный артефакт, в .gitignore)

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень проекта wiki (содержит `wiki/`, `raw/`, `tools/`).
Установить `WIKI_ROOT=wiki/`.

### Шаг 0: проверить, что данные графа есть

Проверить, что `wiki/graph/edges.jsonl` существует и не пуст. Если пуст — сообщить, что данных графа
пока нет, и предложить сначала запустить `/ingest`.

### Шаг 1: сгенерировать конфиг Obsidian (--obsidian или --all)

```bash
python3 tools/visualize.py generate-obsidian-config wiki/
```

Создаёт `.obsidian/graph.json` с 9 цветовыми группами по типам сущностей и запросами `path:{entity_type}`.
Создаёт `.obsidian/app.json`, только если файла ещё нет.

### Шаг 2: сгенерировать Canvas-представления (--canvas или --all)

Полная карта знаний:

```bash
python3 tools/visualize.py generate-canvas wiki/
```

Сфокусированный canvas (по центру — конкретный узел):

```bash
python3 tools/visualize.py generate-canvas wiki/ --focus <node_id> --depth <N>
```

**Логика BFS для `--focus`**: от целевого узла запустить поиск в ширину по
`edges.jsonl` + `citations.jsonl`, собирая все узлы и рёбра в пределах `--depth` шагов.
Рендерить только этот подграф окрестности. Если `node_id` не найден — прервать и показать
5 ближайших по slug совпадений.

**Раскладка Canvas**: группировать узлы по `page_type` в колонки; внутри колонки сортировать по
`importance` по убыванию (1–5, по умолчанию 3). Отслеживать ограничивающие прямоугольники, чтобы избежать наложений.

Схема узла Canvas:

```json
{
  "id": "<slug>",
  "type": "file",
  "file": "<relative-path-to-md>",
  "x": <int>,
  "y": <int>,
  "width": 200,
  "height": 60,
  "color": "<obsidian-color-id>"
}
```

Схема ребра Canvas:

```json
{
  "id": "<source>-<target>-<edge-type>",
  "fromNode": "<slug>",
  "toNode": "<slug>",
  "label": "<edge-type>"
}
```

Если задан `--types` — отбросить узлы не из списка и отбросить рёбра, у которых источник или цель отброшены.
Если задан `--edge-types` — отбросить рёбра не из списка.

### Шаг 3: представление Graph в SPA (заменяет упразднённый generate-html)

Прежний standalone-HTML-эксплорер выведен из эксплуатации. Для интерактивного веб-исследования
запускать SPA-бэкенд:

```bash
python3 tools/serve.py
# Затем открыть http://127.0.0.1:8765/#/graph
```

Представление Graph в SPA (`app/modules/graph.js`) — это полноценный ES-модуль с теми же
Cytoscape + force layout + фильтры + BFS-поиск, что и у старого single-page-генератора, плюс
интегрированная навигация по двойному клику к представлению Reader в SPA. `/visualize` больше
не перегенерирует `wiki/graph-view.html`.

### Шаг 4: показать рекомендации

```bash
python3 tools/visualize.py list-recommendations
```

Печатает рекомендованные плагины Obsidian (Graph Analysis, Dataview, Excalidraw) и инструкции по настройке.

### Шаг 5: записать в лог

```bash
python3 tools/research_wiki.py log wiki/ "visualize | generated: [list of artifacts]"
```

Стандартный формат записи в лог:

```markdown
## [YYYY-MM-DD] /visualize | <format> — <n> nodes, <m> edges<focus-note>
```

Где `<focus-note>` — это ` (focus: <node_id>, depth <N>)`, когда использовался `--focus`, или пусто иначе.

## Цветовая палитра

### Цвета узлов (по page_type)

| page_type     | HTML hex  | Obsidian color ID |
| ------------- | --------- | ----------------- |
| `papers`      | `#4C9BE8` | `"1"`             |
| `concepts`    | `#F4A261` | `"2"`             |
| `topics`      | `#2A9D8F` | `"3"`             |
| `people`      | `#E76F51` | `"4"`             |
| `ideas`       | `#A8DADC` | `"5"`             |
| `experiments` | `#9B5DE5` | `"6"`             |
| `methods`     | `#84CC16` | `"3"`             |
| `Summary`     | `#90BE6D` | `"4"`             |
| `foundations` | `#B5B5B5` | `"6"`             |

### Цвета рёбер (HTML-режим, по семантической категории)

| Категория   | Типы                                                                 | Hex       |
| ----------- | -------------------------------------------------------------------- | --------- |
| Similarity  | `same_problem_as`, `similar_method_to`, `complementary_to`           | `#ADB5BD` |
| Lineage     | `builds_on`, `extends_concept`, `derived_from`, `inspired_by`        | `#4C9BE8` |
| Comparison  | `compares_against`, `improves_on`, `challenges`, `critiques_concept` | `#E76F51` |
| Survey      | `surveys`                                                            | `#2A9D8F` |
| Concept use | `introduces_concept`, `uses_concept`                                 | `#F4A261` |
| Evidence    | `supports`, `contradicts`, `tested_by`, `invalidates`                | `#9B5DE5` |
| Gap         | `addresses_gap`                                                      | `#F9C74F` |
| Citation    | `cites`                                                              | `#B5B5B5` |

## Constraints

- Никогда не редактировать `wiki/graph/` вручную — только читать
- `config/visualize.json` принадлежит пользователю — никогда не перезаписывать
- `.obsidian/app.json` создаётся только если его нет (уважать пользовательские настройки)
- Файлы Canvas перегенерируются при каждом запуске (идемпотентная перезапись)
- Никаких внешних Python-зависимостей не требуется (только stdlib)
- `wiki/.obsidian/` и `wiki/canvases/` в .gitignore как локальные артефакты; источник истины — `config/visualize.json` + `wiki/graph/`. Шаг 6 в `/init` и прямые вызовы `/visualize` перегенерируют их детерминированно — никогда не коммитить.

## Error Handling

- **Нет данных графа**: сообщить пользователю, что сначала надо запустить `/ingest`, чтобы построить базу знаний
- **config/visualize.json отсутствует**: сообщить об ошибке; файл должен лежать в `config/visualize.json`
- **Узел --focus не найден**: прервать с `Error: node "<node_id>" not found`; вывести 5 ближайших по slug
- **Нет узлов после фильтрации**: прервать с резюме применённых фильтров и доступных типов
- **Canvas > 500 узлов**: предупредить, что большие canvas могут тормозить; предложить `--focus` или `--types` для сужения
- **Каталог сущности отсутствует**: тихо пропустить, обрабатывать только существующие каталоги
- **Битые строки JSONL**: тихо пропустить, продолжить обработку оставшихся строк
- **wiki/canvases/ отсутствует**: создать каталог перед записью

## Dependencies

### Tools (via Bash)

- `python3 tools/visualize.py generate-obsidian-config wiki/` — конфиг Obsidian
- `python3 tools/visualize.py generate-canvas wiki/ [--focus <node_id>] [--depth N]` — генерация Canvas
- `python3 tools/visualize.py list-recommendations` — рекомендации по плагинам
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать запись в лог
- `python3 tools/serve.py` — локальный SPA-сервер (представление Graph по `#/graph`)
