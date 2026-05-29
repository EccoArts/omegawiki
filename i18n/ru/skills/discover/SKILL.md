---
description: Построить ранжированный шортлист статей-кандидатов (по якорю, по теме, из текущего состояния wiki или по venue+год), которые пользователь — или вызывающий навык — может решить пропустить через `/ingest`. Использовать, когда пользователь спрашивает «что почитать дальше», «найди статьи похожие на эту», «порекомендуй связанные работы», «что вокруг этой темы», или когда `/ingest` вызван с `--discover`. Сам не загружает; только предлагает.
argument-hint: "(--anchor <id> [--anchor <id>] [--negative <id>] | --topic <str> | --from-wiki | --venue <slug> --year <int>) [--limit N]"
---

# /discover

> Выдать ранжированный шортлист статей-кандидатов из одного из четырёх «посевных» режимов. Показать их пользователю (или вызывающему навыку) с обоснованиями. Никогда не загружать автоматически — `/discover` — это стадия предложения, `/ingest` — стадия действия.

Используй эти локальные справочники по необходимости:

- `references/seed-modes.md` — когда выбирать режим anchor / topic / wiki / venue и как перевести формулировку пользователя
- `references/ranking-signals.md` — на чём оценивает `tools/discover.py` и почему discovery **не** разделяет с `/init` предпочтение в сторону обзоров
- `references/wiki-dedup.md` — как кандидаты фильтруются против `wiki/papers/` и что делать с совпадениями

## Inputs

- `--anchor <id>` (повторяемый): один или несколько ID статей-якорей (предпочтительно arXiv ID; S2 paperIds тоже принимаются). Запускает **anchor mode** — основной кейс, включая поток «что читать дальше» после `/ingest`.
- `--negative <id>` (повторяемый, необязательный): ID, от которых надо «оттолкнуться». Имеет смысл только с `--anchor`.
- `--topic "<str>"`: строка темы/запроса. Запускает **topic mode** — более лёгкая альтернатива планировщику `/init`.
- `--from-wiki`: автоматически вывести «посев» из последних модифицированных статей wiki. Запускает **wiki mode**.
- `--venue <slug>` + `--year <int>`: slug площадки и год (например, `neurips` `2024`). Запускает **venue mode** — ранжирует статьи этого venue/года по релевантности к существующему wiki.
- `--limit N` (необязательно, по умолчанию 10): максимальный размер шортлиста.

Ровно один из `--anchor`, `--topic`, `--from-wiki` или `--venue` обязан быть задан.

## Outputs

- `.checkpoints/discover-{seed-slug}-{YYYY-MM-DD}.json` — полный payload шортлиста, машиночитаемый; seed slug выводится из первого якоря или темы
- человекочитаемое markdown-резюме, выводимое пользователю с обоснованием по каждому кандидату
- `wiki/log.md` — одна append-строка через `tools/research_wiki.py log`, только для прогонов anchor/topic/wiki

`/discover` ничего больше не пишет в `wiki/` и не трогает `raw/`. `from-venue` строже: вообще ничего не пишет в `wiki/`, включая `wiki/log.md`. Решение реально «втащить» кандидата в wiki — за вызывающим (следующий `/ingest`).

## Wiki Interaction

### Reads

- `wiki/papers/*.md` — поле frontmatter `arxiv` (или старое `arxiv_id`) для дедупликации против уже загруженных статей
- времена изменения `wiki/papers/*.md` — для выбора якоря в `--from-wiki`
- `wiki/papers/*.md`, `wiki/concepts/*.md`, `wiki/topics/*.md` — названия и тело для оценки релевантности в venue-режиме

### Writes

- прогоны anchor/topic/wiki: `wiki/log.md` — APPEND через `tools/research_wiki.py log`
- прогоны venue: ничего

### Graph edges created

- ничего. Мутации графа — задача `/ingest`, не `/discover`.

## Workflow

**Предусловие**: рабочая директория содержит `wiki/`, `raw/` и `tools/`. Один раз определить интерпретатор Python и переиспользовать:

```bash
if [ -x .venv/bin/python ]; then
  PYTHON_BIN=.venv/bin/python
elif [ -x .venv/Scripts/python.exe ]; then
  PYTHON_BIN=.venv/Scripts/python.exe
else
  PYTHON_BIN=python3
fi
export PYTHON_BIN
```

### Шаг 1: выбрать «посевной» режим

Перевести запрос пользователя ровно в один из `from-anchors`, `from-topic`, `from-wiki`, `from-venue`. Правило выбора — в `references/seed-modes.md`; коротко:

- пользователь назвал одну или несколько конкретных статей, либо это «продолжение» после `/ingest --discover` → **anchors**
- пользователь дал тему/направление/ключевые слова → **topic**
- пользователь спросил открыто «что почитать дальше» без якоря и без темы → **wiki**
- пользователь попросил статьи с конкретного venue и года → **venue**

Если пользователь дал негативные примеры («не вот эти»), включить их через `--negative` только в anchor-режиме.

### Шаг 2: запустить инструмент discovery

```bash
"$PYTHON_BIN" tools/discover.py from-anchors \
  --id <arxiv-id> [--id <arxiv-id>...] [--negative <id>...] \
  --wiki-root wiki \
  --limit 10 \
  --output-checkpoint .checkpoints/ \
  --markdown
```

Для venue-режима всегда передавать `--wiki-root`, чтобы инструмент мог считать релевантность относительно существующего содержимого. Venue-режим требует не пустой wiki (инструмент чётко падает, если wiki слишком разрежен).

Или для topic / wiki режимов:

```bash
"$PYTHON_BIN" tools/discover.py from-topic "<query>" --wiki-root wiki --limit 10 --output-checkpoint .checkpoints/ --markdown
"$PYTHON_BIN" tools/discover.py from-wiki --wiki-root wiki --limit 10 --output-checkpoint .checkpoints/ --markdown
```

Anchor (и wiki) режим по умолчанию прогоняет три канала S2 на якорь — `recommend` + `references` + `citations`. Именно это содержательно отличает `/discover` от `/daily-arxiv`: references поднимают более старые канонические работы, на которых строился якорь; citations — высокоимпактные продолжения. `--no-citation-expand` ставить только если стоимость API делает выбор в пользу более узкого «только recommend»; качество падает резко.

Инструмент сам собирает кандидатов, делает дедупликацию против wiki, ранжирует и пишет чекпойнт. Всегда передавать `--wiki-root wiki`, чтобы уже загруженные статьи фильтровались — показ дублей тратит время пользователя зря.

Если S2 недоступен в topic-режиме, инструмент продолжит на тех источниках, что ответили; проверьте вывод и сообщите пользователю о деградации. Если все каналы упали — выйти с понятным сообщением, не выдавать пустой шортлист как «настоящую» рекомендацию.

### Шаг 3: показать шортлист

Показать markdown-вывод пользователю. По каждому кандидату нужно достаточно для решения «загружать ли»:

- название и arXiv ID (или S2 paperId как fallback)
- одна строка обоснования (уже выдаёт инструмент: счётчик якорей, влиятельные цитирования, год)
- TLDR, если инструмент его получил (часто есть для кандидатов из topic-режима; в anchor-режиме обычно нет — endpoint recommendations не возвращает TLDR)

Дописать короткую подсказку «следующий шаг»:

```
Чтобы загрузить кандидата: /ingest https://arxiv.org/abs/<arxiv-id>
```

Самим ничего не загружать. Выбор за пользователем.

### Шаг 4: запись в лог

```bash
"$PYTHON_BIN" tools/research_wiki.py log wiki "discover | mode=<anchors|topic|wiki> | seed=<short-desc> | shortlist=<N>"
```

Этот шаг пропускается для `from-venue`; venue-discovery не должен писать в `wiki/` или `raw/`.

## Внутренние вызывающие

`/discover` спроектирован так, чтобы его могли вызывать и пользователи (вручную), и другие навыки (как подпроцесс).

### Из `/ingest --discover`

Когда `/ingest` вызывается с необязательным флагом `--discover` (по умолчанию выключен), он после финального отчёта вызывает `/discover`, передавая arXiv ID только что загруженной статьи как единственный якорь. Шортлист дописывается в отчёт `/ingest` под заголовком «Связанные статьи, которые имеет смысл загрузить следующими». `/ingest` никогда не делает авто-ingest из этого списка.

### Из `/init`

`/init` не вызывает `/discover`. У планировщика `/init` (`tools/init_discovery.py plan`) собственный скоринг, благоприятствующий обзорам, широкому охвату и «опорным» якорям — это уместно для начального построения wiki. Ранжирование `/discover` намеренно другое (без предпочтения обзорам; вес у похожести на якорь и у влиятельных цитирований) и при подмене разбавит шортлист `/init`. Держать их раздельно.

## Constraints

- **Никогда не делать авто-ingest**: `/discover` возвращает шортлист и останавливается. Даже когда вызван через `/ingest --discover`, вызывающий показывает результаты, а решает пользователь.
- **Никаких записей содержимого в `wiki/`**: страницы статей, concepts, methods, рёбра графа — это `/ingest`. Прогоны anchor/topic/wiki могут дописать `wiki/log.md`; `from-venue` не пишет в `wiki/` вообще.
- **Никаких записей в `raw/`**: `/discover` не качает статьи. Пользователь сам запускает `/ingest <arxiv-url>`, если хочет кандидата.
- **Всегда дедуплицировать против wiki**: передавать `--wiki-root wiki`, чтобы в шортлисте остались только ещё не загруженные статьи. Показ дублей — самый частый сценарий низкого качества.
- **Ранжирование специфично для discovery**: не импортировать и не дублировать вспомогательные функции скоринга из `tools/init_discovery.py`. У навыков разные цели: `/init` хочет широкое фундаментальное покрытие; `/discover` хочет релевантные *следующие чтения*. См. `references/ranking-signals.md`.
- **Три канала в anchor-режиме**: по умолчанию anchor-режим тянет S2 `recommend` + `references` + `citations` на каждый якорь. Убрать citation-каналы (через `--no-citation-expand`) — значит свернуть результат в смещённый по свежести семантический кластер, сильно пересекающийся с `/daily-arxiv`. Оставлять все три, если стоимость API не блокер. См. `references/ranking-signals.md`.
- **У некоторых эндпоинтов S2 более плоский набор полей**: `/citations`, `/references` и `/recommendations/*` отвергают вложенные селекторы — нет `authors.hIndex`, нет `tldr`. `/paper/{id}` и `/paper/search` их принимают, поэтому кандидаты topic-режима несут полное обогащение; кандидаты anchor-режима, попавшие только через citations/references/recommend, — нет. Это реальное ограничение API, а не баг.
- **Лимиты API действуют**: каждый якорь в anchor-режиме стоит до трёх S2-вызовов (recommend + references + citations). По умолчанию лимит на якорь 50 для recs и по 30 для references/citations. Многоякорный прогон умножается соответственно; с API-ключом (1 запрос/сек) прогон на 3 якорях занимает ~10 секунд.

## Error Handling

- **Все «посевные» каналы упали**: отчитаться о провале, не писать шортлист и не логировать успешный прогон.
- **S2 недоступен, DeepXiv доступен (topic-режим)**: продолжать только на DeepXiv; отметить деградацию в отчёте.
- **S2 вернул ноль рекомендаций для якоря**: продолжать на оставшихся якорях; если все якоря вернули ноль — считать полным провалом.
- **`--from-wiki` не нашёл «якоримых» статей** (`wiki/papers/` пуст или у всех нет `arxiv_id`): сказать, что wiki слишком разрежен для wiki-режима, и предложить topic-режим.
- **`from-venue` на разреженном wiki** (слишком мало терминов извлекается из содержимого): чётко упасть и предложить либо загрузить статьи, либо использовать topic-режим. Venue-режим опирается на существующее содержимое wiki для релевантности; без него ранжирование произвольное.
- **ID якоря битый или неизвестный**: S2 вернёт 404; вывести плохой ID в отчёт и продолжить с оставшимися якорями.

## Dependencies

### Tools (via Bash)

- `"$PYTHON_BIN" tools/discover.py from-anchors --id <id> [--id <id>...] [--negative <id>...] --wiki-root wiki --limit <N> --output-checkpoint .checkpoints/ --markdown`
- `"$PYTHON_BIN" tools/discover.py from-topic "<query>" --wiki-root wiki --limit <N> --output-checkpoint .checkpoints/ --markdown`
- `"$PYTHON_BIN" tools/discover.py from-wiki --wiki-root wiki --limit <N> --output-checkpoint .checkpoints/ --markdown`
- `"$PYTHON_BIN" tools/discover.py from-venue --venue <slug> --year <int> --wiki-root wiki --limit <N> --output-checkpoint .checkpoints/ --markdown`
- `"$PYTHON_BIN" tools/research_wiki.py log wiki "<message>"`

### Skills

- `/ingest` — вызывающий через флаг `--discover`; также действие, которое пользователь делает над выбранным кандидатом
- `/init` — независимый планировщик; не вызывает `/discover`

### External APIs

- Semantic Scholar — recommendations (`/recommendations/v1/papers/forpaper/{id}`, `POST /recommendations/v1/papers/`), search, paper detail (через `tools/fetch_s2.py`)
- DeepXiv — поисковый fallback в topic-режиме (через `tools/fetch_deepxiv.py`, опционально; мягкое падение при недоступности)
- Paper Copilot — публичный GitHub raw JSON (`papercopilot/paperlists`) для списков статей по venue/году. Скрейпинг живого сайта не используется; не «впаивать» датасет в репозиторий. Нормализация venue должна сохранять задокументированные поля релевантности: title, abstract, TLDR, keywords / primary area / topic, track, status, citations, ratings, reviews, URL статьи — когда они присутствуют.
