---
description: Засеять `wiki/foundations/` базовыми знаниями предметной области, чтобы последующие запуски /ingest не плодили дублирующиеся страницы концептов для учебникового материала
argument-hint: "[domain] [--add 'concept name']"
---

# /prefill

> Откладывает «фундамент» (классические методы, общепринятые практики, стандартные архитектуры) в `wiki/foundations/` как **терминальные** страницы.
> Foundations по замыслу однонаправленные: другие страницы ссылаются на них, сами foundations обратных ссылок не пишут.

## Trigger

Вручную: `/prefill [domain]` или `/prefill --add "concept name"`.

## Inputs

- `domain` *(позиционный, необязательный)*: предметная область — одно из `general`, `NLP`, `CV`, `ML Systems`, `Robotics`. Если опущен — вывести из тегов в `wiki/topics/`; если `wiki/topics/` пуст — спросить пользователя.
- `--add "<concept>"`: пропустить каталог и засеять ровно один foundation по имени.

## Outputs

- `wiki/foundations/{slug}.md` — одна страница на каждый засеянный концепт
- Обновлённый `wiki/index.md` (секция foundations перегенерируется через `rebuild-index`)
- Запись в `wiki/log.md`

## Wiki Interaction

### Reads
- `wiki/topics/*.md` — для вывода предметной области (когда `domain` опущен)
- `wiki/foundations/*.md` — чтобы пропустить уже засеянные концепты (идемпотентность)
- `.claude/skills/prefill/foundations-catalog.yaml` — список «семян»

### Writes
- `wiki/foundations/{slug}.md` (только новые — никогда не перезаписывать)
- `wiki/index.md` (через `tools/research_wiki.py rebuild-index`)
- `wiki/log.md` (через `tools/research_wiki.py log`)

## Workflow

**Предусловие**: рабочий каталог содержит `wiki/`, `tools/`, `.claude/`. Установить `WIKI_ROOT=wiki/`.

### Шаг 1: определить предметную область

1. Если задан аргумент `domain` → использовать его.
2. Иначе если режим `--add` → область `general`, если пользователь не указал другое.
3. Иначе: прочитать поля `tags` из frontmatter всех `wiki/topics/*.md`; если определилась одна доминирующая область — использовать её; иначе спросить пользователя.

### Шаг 2: загрузить семена

- **Режим каталога**: прочитать `.claude/skills/prefill/foundations-catalog.yaml`. Взять все записи под `domains.{domain}` плюс всё под `domains.general` (общие фундаменты применимы к любой области исследований).
- **Режим `--add`**: синтезировать одно семя `{slug: <slugified concept>, title: <concept>, summary: ""}`. Использовать `python3 tools/research_wiki.py slug "<concept>"` для получения slug.

Для каждого семени проверить `wiki/foundations/{slug}.md`. Если уже есть — **пропустить** (не перезаписывать, не предупреждать).

### Шаг 3: подтянуть фон из Wikipedia

Для каждого оставшегося семени вызвать `tools/fetch_wikipedia.py`:

```bash
python3 tools/fetch_wikipedia.py summary "<title>"
python3 tools/fetch_wikipedia.py sections "<title>"
python3 tools/fetch_wikipedia.py section "<title>" --index <N>   # для нужных разделов
```

- Вызов summary возвращает `{title, extract, url}`.
- Вызов sections возвращает список `{index, line, level}` — выбрать разделы, чьё `line` совпадает (без учёта регистра, подстрокой) с `Variants`, `Types`, `Architecture`, `History`, `Limitations`, `Applications`.
- Код возврата `2` от любого вызова означает **страницу не найдено** — для этого семени откатиться на знания LLM и выставить `source_url: ""` в frontmatter результата.

### Шаг 4: собрать страницу foundation

Отрендерить каждое семя по шаблону ниже. Отличать контент из Wikipedia от контента, восстановленного LLM, дописывая `(LLM analysis)` к разделам без исходного материала из Wikipedia.

```yaml
---
title: "{title}"
slug: "{slug}"
domain: "{domain}"
status: mainstream         # или historical, если семя — устаревшая техника
aliases: []                # перечислить распространённые алиасы, в которых LLM уверена
first_introduced: "{год, если есть в summary Wikipedia, иначе пусто}"
date_updated: "{сегодня}"
source_url: "{url Wikipedia или пусто при 404}"
---

## Definition
{Первый абзац summary Wikipedia или определение от LLM.}

## Intuition
{Объяснение «на пальцах», построенное от определения.}

## Formal notation
{Математика/нотация, извлечённая из Wikipedia, или от LLM с пометкой `(LLM analysis)`.}

## Key variants
{Список из разделов Wikipedia «Variants»/«Types»/«Architecture».}

## Known limitations
{Из Wikipedia + суждение LLM.}

## Open problems
{LLM analysis (LLM analysis)}

## Relevance to active research
{LLM analysis (LLM analysis)}
```

Записать каждый файл в `wiki/foundations/{slug}.md`.

### Шаг 5: обновить навигацию и лог

```bash
python3 tools/research_wiki.py rebuild-index wiki/
python3 tools/research_wiki.py log wiki/ "prefill | {N} foundations created for {domain}"
```

### Шаг 6: отчёт

Напечатать сгруппированное резюме:

```
## Prefill Report — {date}

**Domain**: {domain}
**Created**: {N}  **Skipped (already present)**: {M}

### mainstream
- foundations/gradient-descent — Gradient Descent
- ...

### historical
- foundations/recurrent-neural-networks — Recurrent Neural Networks
```

Напомнить пользователю, что последующие запуски `/ingest` будут дедуплицировать концепты против этих foundations и создавать wikilink-и (`[[foundation-slug]]`) вместо новых страниц концептов.

## Constraints

- **foundations терминальные**: никогда не писать `key_papers`, `related_concepts` или любое исходящее поле-ссылку на странице foundation. Другие страницы могут ссылаться внутрь.
- **никогда не перезаписывать** существующий `wiki/foundations/{slug}.md` (идемпотентные перезапуски).
- **различать источники**: контент из Wikipedia и контент от LLM должны быть визуально различимы в теле страницы.
- **каталог — рекомендательный**: YAML-список семян курируется руками и неполный. Пользователи могут расширять его без правок кода.
- **пишет только в `wiki/foundations/`**: никогда не создаёт страницы под `papers/`, `concepts/`, `topics/` и т.д.

## Error Handling

- **`wiki/foundations/` не существует**: сначала запустить `python3 tools/research_wiki.py init wiki/`.
- **Wikipedia 404**: записать в лог отсутствие страницы, откатиться на знания LLM для этого семени (`source_url: ""`).
- **Сбой сети**: напечатать, какие семена упали, и продолжить с остальными; не валить весь батч.
- **Файл каталога отсутствует**: напечатать ошибку с указанием на `.claude/skills/prefill/foundations-catalog.yaml`.

## Dependencies

### Tools (via Bash)
- `python3 tools/fetch_wikipedia.py summary|sections|section|wikitext "<title>" [--index N]`
- `python3 tools/research_wiki.py slug "<title>"`
- `python3 tools/research_wiki.py rebuild-index wiki/`
- `python3 tools/research_wiki.py log wiki/ "<message>"`

### Catalog
- `.claude/skills/prefill/foundations-catalog.yaml`
