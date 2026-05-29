---
description: Поднять ΩmegaWiki из пользовательских источников плюс опциональное обнаружение новых статей, затем параллельно загрузить итоговый набор статей через /ingest
argument-hint: "[topic] [--no-introduction]"
---

# /init

> Построить wiki из `raw/` детерминированной подготовкой источников, обнаружением под управлением планировщика, черновыми страницами-скелетами для notes/web, и параллельной развёрткой `/ingest` с последующим сведением.

Используй эти локальные справочники по необходимости:

- `references/prepare-and-discovery.md` — поток подготовки, финальный отбор, скачивание и правила манифеста источников
- `references/planner-policy.md` — поведение планировщика и ожидания по «обрезке» от LLM
- `references/parallel-ingest.md` — изоляция через worktree, контракт промпта субагента, слияние и зачистка

## Inputs

- `topic` (необязательно): ключевые слова направления исследования; не указывать, если `raw/` уже определяет стартовый набор
- `--no-introduction` (необязательно): отключить внешнее обнаружение; использовать только когда пользователь явно об этом просит
- Пользовательские источники в `raw/papers/`, `raw/notes/`, `raw/web/`

## Outputs

- Скелет `wiki/` и черновые страницы (Summary, topics, ideas, concepts)
- Подготовленные источники в `raw/tmp/` и `raw/discovered/`
- Страницы финальных статей через параллельные субагенты `/ingest`
- Манифесты `.checkpoints/init-*.json` для возобновления и повтора
- Обновлённые `wiki/index.md`, `wiki/log.md`, `wiki/graph/*`
- Обновлённые артефакты визуализации: `wiki/.obsidian/graph.json` (цветовые группы по типам сущностей) и `wiki/canvases/*.canvas` (best-effort, см. шаг 6). Интерактивное веб-представление графа отдаётся через `tools/serve.py` (SPA), а не пересобирается как отдельный файл.

## Wiki Interaction

### Reads

- `raw/papers/`, `raw/notes/`, `raw/web/`
- `.checkpoints/init-prepare.json` и `.checkpoints/init-sources.json` — для возобновления, планирования и параллельной развёртки
- `wiki/index.md` плюс существующие `wiki/topics/`, `wiki/ideas/`, `wiki/concepts/`, `wiki/methods/` — чтобы избежать дублирования и выровнять скелет

### Writes

- Скелет `wiki/` и черновые страницы
- `raw/tmp/` и `raw/discovered/`
- `wiki/index.md`, `wiki/log.md`, `wiki/graph/*`
- `.checkpoints/init-prepare.json`, `.checkpoints/init-plan.json`, `.checkpoints/init-sources.json` и метаданные чекпойнта `init-session`

### Graph edges created

- сам `/init` создаёт только рёбра уровня скелета — когда они нужны черновым страницам
- все рёбра, привязанные к статьям, делегируются `/ingest`

## Workflow

**Предусловие**: рабочая директория — корень проекта, в нём есть `wiki/`, `raw/` и `tools/`. Установить `WIKI_ROOT=wiki/`. Один раз вычислить `PYTHON_BIN` и переиспользовать для всех Python-команд внутри `/init`, чтобы процесс шёл на том интерпретаторе, который подготовил `setup.sh`:

```bash
# Найти корень проекта через git, чтобы субагенты в worktree всё ещё могли
# найти .venv. .venv в .gitignore, поэтому у субагента с cwd
# ../.worktrees/<branch>/ её нет — без этой проверки он откатится на
# системный python3 и потеряет API-ключи из .env и установленные пакеты
# (deepxiv-sdk и т.д.). git rev-parse --git-common-dir возвращает .git
# главного репозитория независимо от текущего worktree; его родитель — корень проекта.
GIT_COMMON_DIR=$(git rev-parse --git-common-dir 2>/dev/null || true)
PROJECT_ROOT=""
if [ -n "$GIT_COMMON_DIR" ]; then
  PROJECT_ROOT=$(cd "$(dirname "$GIT_COMMON_DIR")" 2>/dev/null && pwd)
fi

if   [ -x "$PROJECT_ROOT/.venv/bin/python" ];         then PYTHON_BIN="$PROJECT_ROOT/.venv/bin/python"
elif [ -x "$PROJECT_ROOT/.venv/Scripts/python.exe" ]; then PYTHON_BIN="$PROJECT_ROOT/.venv/Scripts/python.exe"
elif [ -x .venv/bin/python ];                         then PYTHON_BIN=.venv/bin/python
elif [ -x .venv/Scripts/python.exe ];                 then PYTHON_BIN=.venv/Scripts/python.exe
else                                                       PYTHON_BIN=python3
fi
export PYTHON_BIN
```

### Шаг 1: инициализировать структуру wiki

```bash
"$PYTHON_BIN" tools/research_wiki.py init wiki/
```

Создать стандартные каталоги wiki, `graph/`, `outputs/`, `index.md` и `log.md`. Не добавлять здесь второй init-запись в лог.

### Шаг 2: подготовить локальные входы в `raw/tmp/`

```bash
"$PYTHON_BIN" tools/init_discovery.py prepare --raw-root raw --pdf-titles-json .checkpoints/init-pdf-titles.json --output-manifest .checkpoints/init-prepare.json
```

- перед запуском `prepare` осмотреть каждый локальный PDF и записать «передачу для восстановления» в `.checkpoints/init-pdf-titles.json` в виде `{ "raw/papers/foo.pdf": "Восстановленное название" }` или `{ "raw/papers/foo.pdf": { "title": "Восстановленное название", "arxiv_id": "2401.00001" } }`, если уверенно известен arXiv ID
- для нормализации локальной статьи использовать `"$PYTHON_BIN" tools/prepare_paper_source.py --raw-root raw --source <local-path> [--title "<recovered-title>"] [--arxiv-id "<recovered-arxiv-id>"]`
- порядок восстановления локального PDF строгий: переданный arXiv ID или arXiv ID из имени/пути -> восстановленное агентом название через Semantic Scholar -> загруженный arXiv-исходник -> синтетический `.tex`
- если агент дал название PDF — это название считается авторитетным для подготовленного манифеста; названия из скачанных источников — только запасные метаданные и не должны его перетирать
- не использовать метаданные PDF или его текст как подсказку для arXiv ID во время prepare
- названия из метаданных или имени файла могут остаться только как временные отображаемые подписи; они не годятся для поиска по идентичности или по точному названию
- notes/web оставлять по их исходным путям; `/init` читает их напрямую во время планирования
- для каждой локальной статьи установить `canonical_ingest_path` в подготовленный путь `raw/tmp/`, если такой есть; иначе fallback на исходный `raw/papers/...`
- при ошибках декодирования / восстановления названия / скачивания arXiv-исходника записывать предупреждения, а не прерывать `/init`
- дерево решений prepare и правила приоритета источников — в `references/prepare-and-discovery.md`

### Шаг 3: спланировать обнаружение, обрезать финальный набор и записать манифест источников

```bash
"$PYTHON_BIN" tools/init_discovery.py plan [--topic "<topic>"] --mode auto --raw-root raw --wiki-root wiki --prepared-manifest .checkpoints/init-prepare.json --allow-introduction <true|false> --output-plan .checkpoints/init-plan.json
```

- `mode=seeded`, если в манифесте prepare есть хотя бы одна разбираемая локальная статья; иначе `mode=bootstrap`
- `plan` обязан читать `.checkpoints/init-prepare.json`, а не пересканировать `raw/`
- политика планировщика на уровне навыка качественная: предпочитать релевантность, свежесть, связность и охват обзорами
- в seeded-режиме с ограниченным запасом «введённых» работ не переутяжелять старыми «опорными» статьями с большим числом цитирований
- в bootstrap-режиме одна старая каноническая опорная работа может быть полезна, если расширяет охват
- когда доступен поиск DeepXiv, использовать возвращаемый `relevance_score` при оценке инструмента, а не просто упоминать его в тексте
- точные веса ранжирования, константы шортлиста и пороги — это `tools/init_discovery.py`; считать инструмент авторитетом и не переопределять его константы рассуждениями LLM
- прочитать `.checkpoints/init-plan.json` и явно обрезать «слишком жадный» `shortlist` до итоговых **8-10** статей до `fetch`
- перед `fetch` выпустить артефакт явного финального отбора: `shortlist_count`, `final_count` и точный итоговый список `candidate_id` в порядке шортлиста
- если `final_count` вне диапазона **8-10** — остановиться и пересмотреть финальный отбор, если только не активен `--no-introduction` или пользователь уже дал больше 10 разбираемых статей
- если есть `--no-introduction`, использовать эту ветку только когда пользователь явно попросил режим «только локальные»; всё равно вызвать `fetch` с нулём внешних ID, чтобы он записал `.checkpoints/init-sources.json`
- поведение планировщика, ожидания по обрезке и границы «источника истины» — в `references/planner-policy.md`

Затем:

```bash
"$PYTHON_BIN" tools/init_discovery.py fetch --raw-root raw --plan-json .checkpoints/init-plan.json --prepared-manifest .checkpoints/init-prepare.json --output-sources .checkpoints/init-sources.json --id <candidate-id> --id <candidate-id>
```

- внешние статьи, скачанные `/init`, идут в `raw/discovered/`, никогда не в `raw/papers/`
- никогда не качать статью, которая уже представлена подготовленным локальным источником в `raw/tmp/`
- `.checkpoints/init-sources.json` — единственный источник истины для порядка ingest на дальнейших шагах

### Шаг 4: создать скелетные страницы до загрузки статей

Создать одну `wiki/Summary/{area}.md`, нужные `wiki/topics/{slug}.md` и предварительные `ideas/`, `concepts/`, и (опционально) `methods/` из notes/web, когда это оправдано.

Правила:

- notes/web авторитетны для пользовательских намерений, но не для уверенности по литературе
- каждая страница, выведенная из notes/web, обязана содержать эту строку сразу после frontmatter:

```markdown
Provisional note: seeded from raw/notes or raw/web during /init; pending validation from ingested papers.
```

- `topics/`: создавать, если направление явно задано или повторяется
- `ideas/`: создавать, если пользователь излагает или сильно намекает на направление исследования или гипотезу
- `concepts/`: создавать только когда механизм повторяется в notes/web или встречается один раз в notes/web и один раз в финальном наборе статей
- `methods/`: не создавать из `/init`, если пользователь явно не назвал в notes/web переиспользуемый, цитируемый метод; продвижение методов из статей в переиспользуемые сущности — задача `/ingest`
- `/prefill` — необязательная фоновая подготовка, не часть `/init`
- `/init` не должен создавать страницы `people/` напрямую и не должен автосоздавать foundations

### Шаг 5: параллельная загрузка статей с изоляцией через worktree

Источники статей для этого шага берутся строго из `.checkpoints/init-sources.json`:

- `origin=user_local`: канонический подготовленный `.tex` в `raw/tmp/`, если есть; иначе fallback на `raw/papers/...`
- `origin=introduced`: скачанные каталоги или PDF в `raw/discovered/`

Контракт параллельного ingest:

- застешить (stash) посторонние «грязные» файлы до развёртки, затем записать `stash_ref`, `base_branch` и `base_commit` в метаданные чекпойнта
- закоммитить свежесозданный скелет и init-манифесты до развёртки, чтобы `BASE_COMMIT` реально содержал страницы, манифесты и handoff-метаданные, от которых будут ответвляться субагенты
- проверить, что `.gitattributes` содержит `merge=union` для `wiki/log.md`, `wiki/graph/edges.jsonl`, `wiki/graph/citations.jsonl` и `wiki/index.md` до создания worktree
- worktree-режим `/init` обязан работать с именованной ветки, а не из detached HEAD
- создавать каждый worktree из `BASE_COMMIT`, а не из уже выгруженной `BASE_BRANCH`
- промпты субагентов используют **только относительные пути**, а рабочий каталог shell субагента — путь worktree (`$WT_PATH`), а не корень главного репозитория
- выполнить `/ingest` ровно для одного переданного пути источника; не обходить `/ingest`
- в режиме INIT MODE использовать переданный канонический путь ровно как есть
- пропустить `fetch_s2.py citations`
- пропустить `fetch_s2.py references`
- пропустить `rebuild-index` в каждом субагенте
- пропустить `rebuild-context-brief` в каждом субагенте
- пропустить `rebuild-open-questions` в каждом субагенте
- пропустить записи в topic, подверженные конфликтам
- закоммитить результат ingest внутри worktree до выхода, чтобы при сведении был реальный per-paper коммит, а не пустая ветка
- команды worktree, порядок слияния, fan-in и зачистка — в `references/parallel-ingest.md`

### Шаг 6: сведение, пересборка и финальный отчёт

После завершения всех субагентов:

- последовательно слить ветки worktree в `BASE_BRANCH`
- настоящие конфликты concept / method разрешать консервативно: сливать, а не плодить почти-дубли
- выполнить:

```bash
"$PYTHON_BIN" tools/research_wiki.py dedup-edges wiki/
"$PYTHON_BIN" tools/research_wiki.py dedup-citations wiki/
"$PYTHON_BIN" tools/research_wiki.py rebuild-index wiki/
"$PYTHON_BIN" tools/research_wiki.py rebuild-context-brief wiki/
"$PYTHON_BIN" tools/research_wiki.py rebuild-open-questions wiki/
"$PYTHON_BIN" tools/lint.py --wiki-dir wiki/ --fix
```

Затем перегенерировать артефакты визуализации (best-effort; падение visualize не должно валить `/init`). `generate-obsidian-config` переписывает `wiki/.obsidian/graph.json` из `config/visualize.json`, чтобы цветовые группы по типам сущностей оставались синхронизированы с конфигом времени выполнения — graph-вью Obsidian показывает узлы без цвета, если `colorGroups` пуст, поэтому этот шаг сохраняет читаемость графа между пересборками.

```bash
"$PYTHON_BIN" tools/visualize.py generate-obsidian-config wiki/ \
  || echo "WARN: visualize generate-obsidian-config failed; run /visualize manually" >&2
"$PYTHON_BIN" tools/visualize.py generate-canvas wiki/ \
  || echo "WARN: visualize generate-canvas failed; run /visualize manually" >&2
```

Отдельно отчитаться о:

- пользовательских статьях, загруженных через подготовленные пути `raw/tmp/`
- пользовательских статьях, упавших обратно к исходным путям `raw/papers/`
- найденных извне статьях из `raw/discovered/`
- черновых страницах, заведённых из notes/web
- страницах, созданных `/ingest`
- страницах, обновлённых `/ingest`
- пропущенных или упавших статьях
- статусе обновления визуализации (Canvas + HTML удались, либо где было предупреждение)

Если есть `stash_ref` — pop в конце. Если pop падает, оставить чекпойнт и сообщить об ошибке.

## Constraints

- Не выводить `--no-introduction` из состояния репозитория. Использовать только когда пользователь явно попросил отключить внешнее обнаружение.
- `raw/papers/`, `raw/notes/`, `raw/web/` — входы, принадлежащие пользователю
- `raw/tmp/` и `raw/discovered/` — сгенерированные зоны передачи; прямой локальный `/ingest` тоже может подготовить переиспользуемые локальные «сайдкары» в `raw/tmp/`
- `/init` может писать внешние статьи только в `raw/discovered/`; `/init` и прямой локальный `/ingest` могут писать сгенерированные подготовленные локальные источники в `raw/tmp/`
- `/prefill` — необязательная фоновая подготовка, не часть `/init`
- ни один навык кроме `/prefill` не может автоматически создавать foundations
- `/init` не должен создавать страницы `people/` напрямую
- страницы, выведенные из notes/web, считаются предварительными и обязаны нести точную строку-уведомление выше
- доказательства из статей побеждают notes/web при консолидации concept и извлечении method
- весь ingest статей обязан проходить через параллельные субагенты `/ingest` с изоляцией через worktree
- Шаг 5 обязан читать входы из `.checkpoints/init-sources.json`, а не сканировать каталоги ad hoc
- точная детерминированная политика планировщика — это `tools/init_discovery.py`, а не дубли констант в навыке

## Error Handling

- **В `raw/papers/` нет разбираемой статьи**: войти в bootstrap-режим
- **`raw/notes/` и `raw/web/` пусты**: пропустить черновую посевную, продолжить
- **PDF не разбирается в prepare**: оставить локальный источник, записать предупреждение в `.checkpoints/init-prepare.json`, при необходимости откатиться на исходный путь
- **Не удалось уверенно восстановить название PDF**: убрать `--title`, разрешить восстановление arXiv ID только по имени/пути, потом — прямо к синтетическому `.tex`; любое название из метаданных или имени файла остаётся только для отображения
- **В `raw/notes/` или `raw/web/` обнаружено китайское содержимое**: продолжать, но сохранить предупреждение планировщика, что извлечение и ранжирование notes/web могут быть менее надёжными, а ранжирования и черновые страницы считать менее уверенными
- **S2 или DeepXiv недоступны**: планировщик откатывается на оставшиеся источники; сохранить предупреждение в чекпойнт плана и отметить в отчёте, что обнаружение деградировало
- **Внешнее скачивание не удалось для одной статьи**: оставить остальной финальный набор и сообщить о падении
- **Падение ingest для одной статьи**: записать в чекпойнт, пропустить, продолжить остальные, и упомянуть в отчёте
- **Текущий выгруженный коммит — detached HEAD**: остановиться до развёртки worktree и попросить пользователя сначала переключиться на или создать именованную ветку
- **stash pop падает**: сохранить метаданные чекпойнта и сообщить шаг ручного восстановления
- **Перегенерация визуализации падает**: предупредить и продолжить; никогда не валить `/init`. Пользователь может отдельно запустить `/visualize --canvas --html` и разобраться

## Dependencies

### Tools (via Bash)

- `"$PYTHON_BIN" tools/research_wiki.py init wiki/`
- `"$PYTHON_BIN" tools/research_wiki.py checkpoint-set-meta wiki/ init-session <key> <value>`
- `"$PYTHON_BIN" tools/research_wiki.py checkpoint-save/load/clear wiki/ init-session ...`
- `"$PYTHON_BIN" tools/research_wiki.py dedup-edges wiki/`
- `"$PYTHON_BIN" tools/research_wiki.py dedup-citations wiki/`
- `"$PYTHON_BIN" tools/research_wiki.py rebuild-index wiki/`
- `"$PYTHON_BIN" tools/research_wiki.py rebuild-context-brief wiki/`
- `"$PYTHON_BIN" tools/research_wiki.py rebuild-open-questions wiki/`
- `"$PYTHON_BIN" tools/research_wiki.py log wiki/ "<message>"`
- `"$PYTHON_BIN" tools/prepare_paper_source.py --raw-root raw --source <local-path> [--title "<recovered-title>"]`
- `"$PYTHON_BIN" tools/init_discovery.py prepare --raw-root raw --pdf-titles-json .checkpoints/init-pdf-titles.json --output-manifest .checkpoints/init-prepare.json`
- `"$PYTHON_BIN" tools/init_discovery.py plan [--topic "<topic>"] --mode auto --raw-root raw --wiki-root wiki --prepared-manifest .checkpoints/init-prepare.json --allow-introduction <true|false> --output-plan .checkpoints/init-plan.json`
- `"$PYTHON_BIN" tools/init_discovery.py fetch --raw-root raw --plan-json .checkpoints/init-plan.json --prepared-manifest .checkpoints/init-prepare.json --output-sources .checkpoints/init-sources.json --id <candidate-id>`
- `"$PYTHON_BIN" tools/lint.py --wiki-dir wiki/ --fix`
- `"$PYTHON_BIN" tools/visualize.py generate-obsidian-config wiki/`
- `"$PYTHON_BIN" tools/visualize.py generate-canvas wiki/`

### Skills

- `/ingest` — одна статья на субагента, в INIT MODE
- `/visualize` — на шаге 6 сведение перегенерирует цветовые группы Obsidian, Canvas и HTML вызовами `tools/visualize.py` напрямую (best-effort); пользователь может позже сам вызвать `/visualize` для `--focus` или для повторного рендера после правки `config/visualize.json`

### External APIs used by `init_discovery.py`

- Semantic Scholar
- DeepXiv (опционально)
- эндпоинты загрузки arXiv
