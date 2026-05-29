---
description: Многоисточниковая проверка новизны — WebSearch + Semantic Scholar + wiki + Review LLM перекрёстно сверяют — на выходе оценка новизны и рекомендации. По флагу --write оценка пишется обратно в страницу идеи.
argument-hint: <описание-идеи-или-slug> [--quick] [--verbose] [--write]
---

# /novelty

> Проверить новизну исследовательской идеи или метода по нескольким источникам. Ищет в WebSearch,
> Semantic Scholar, существующих страницах wiki и в свежих препринтах arXiv, после чего Review LLM
> (внешняя ИИ-модель для независимой проверки) проводит перекрёстную сверку.
> На выходе — оценка новизны (1-5), ближайшие предшествующие работы, точки отличия и рекомендации
> по следующим шагам. Можно использовать самостоятельно или вызывать из `/ideate` Phase 4.

## Inputs

- `target`: одно из следующего:
  - произвольный текст с описанием идеи (абзац или несколько предложений)
  - slug страницы из `ideas/` в wiki (например, `sparse-lora-for-edge-devices`)
  - название статьи или ссылка arXiv (проверить новизну метода этой статьи)
- `--quick`: быстрый режим, пропустить перекрёстную сверку Review LLM (Шаг 3), только поиск
- `--verbose`: выдавать полные результаты поиска, а не только сводки
- `--write` (необязательно, по умолчанию **выключено**): сохранить полученный `novelty_score` во frontmatter цели. **Срабатывает только если `target` — это slug идеи** (то есть `wiki/ideas/{slug}.md` существует). Цели в виде произвольного текста и проверка новизны статей остаются только-чтение независимо от этого флага. Считать флаг принадлежащим пользователю — `/ideate` Phase 4 явно выставляет его при вызове `/novelty`; не выводить его из состояния репозитория.

## Outputs

- **Отчёт о новизне** (вывод в терминал):
  - Оценка новизны (1-5)
  - Список ближайших предшествующих работ (топ-3-5)
  - Точки отличия по каждой такой работе
  - Заключение перекрёстной сверки Review LLM (если не задан --quick)
  - Рекомендация: продолжать / доработать / отбросить
- **Запись на страницу идеи (только когда задан `--write` И цель — slug идеи)**: обновляет поле `novelty_score` во frontmatter `wiki/ideas/{slug}.md` через `tools/research_wiki.py set-meta`. Никакие другие поля не трогаются.

## Wiki Interaction

### Reads
- `wiki/papers/*.md` — поиск существующих статей со схожими методами
- `wiki/concepts/*.md` — проверка пересечения концептов
- `wiki/methods/*.md` — проверка уже описанных методов, пересекающихся с кандидатом
- `wiki/ideas/*.md` — проверка дублирования с существующими идеями (особое внимание полю `failure_reason` у проваленных идей)
- `wiki/graph/context_brief.md` — глобальный контекст в помощь поиску

### Writes
- `wiki/ideas/{slug}.md` (только когда задан `--write` и цель — slug идеи) — выставляется `novelty_score`. Иначе — ничего.
- `wiki/log.md` (только когда происходит запись) — дописать "novelty | wrote novelty_score=N to ideas/{slug}".

### Graph edges created
- **Никаких**.

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень проекта wiki (содержит `wiki/`, `raw/`, `tools/`).

### Шаг 1: извлечь сигнатуру метода

1. **Если цель — slug**: прочитать `wiki/ideas/{slug}.md`, извлечь название, Hypothesis, Approach sketch
2. **Если цель — произвольный текст**: использовать напрямую
3. **Если цель — ссылка arXiv**: скачать abstract, извлечь описание метода
4. Извлечь из цели «сигнатуру метода» — основные элементы метода:
   - **What**: что он делает (задача / цель)
   - **How**: используемый метод (технический подход)
   - **Why novel**: заявленное новшество
5. Сгенерировать 3-5 ключевых слов для последующих поисков

### Шаг 2: поиск по нескольким источникам

Выполнить следующие поиски параллельно (использовать инструмент Agent для параллельности):

**Источник A — Web Search (5+ запросов):**
1. Прямой запрос: `"<method-name>" + "<task>"` — точная фраза
2. Запрос по компонентам: `<component-1> + <component-2> + <domain>` — поиск комбинации компонентов
3. Обзорный запрос: `"survey" OR "review" + <task-area> + 2024 2025`
4. Запрос по конкурентам: `<alternative-approach> + <same-task>`
5. Свежий запрос: `<method-keywords> + arXiv + 2025 2026`

**Источник B — Semantic Scholar + DeepXiv:**
```bash
python3 tools/fetch_s2.py search "<method-keywords>" --limit 20
python3 tools/fetch_deepxiv.py search "<method-keywords>" --mode hybrid --limit 20
```
Слить результаты обоих источников (дедупликация по arxiv_id). Гибридный семантический поиск DeepXiv находит близкие по смыслу работы, которые ключевой поиск S2 может пропустить.
- Подтянуть детали и TLDR (краткое резюме одной фразой) для топ-5:
```bash
python3 tools/fetch_s2.py paper <s2_id>
python3 tools/fetch_deepxiv.py brief <arxiv_id>
```
TLDR от DeepXiv помогает быстро оценить сходство метода.
**Если DeepXiv недоступен**: откатиться только на поиск S2 (исходное поведение).

**Источник C — внутренний поиск по wiki:**
1. Просканировать разделы Key idea и Method всех страниц в `wiki/papers/`
2. Просканировать Definition и Variants в `wiki/concepts/`
3. Просканировать всё содержимое `wiki/ideas/`, обращая особое внимание на:
   - идеи со status = failed и их failure_reason (защита от повторения)
   - идеи со status = proposed/in_progress (избежать внутреннего дублирования)
4. Прочитать `wiki/graph/context_brief.md` для глобальной перспективы

**Источник D — свежие препринты arXiv:**
- Использовать WebSearch: `site:arxiv.org <method-keywords> 2025 2026`

### Шаг 3: перекрёстная сверка через Review LLM

(Пропустить, если задан `--quick`)

Отправить следующее в Review LLM для независимой оценки:

```
mcp__llm-review__chat:
  system: "You are a senior ML researcher assessing the novelty of a proposed method.
           Be rigorous: if the method is essentially a recombination of known techniques
           with minor changes, score it low. Only score 4-5 if there is a genuinely new
           insight or formulation."
  message: |
    ## Proposed Method
    {method signature from Step 1}

    ## Existing Similar Work Found
    {top 5 similar works from Step 2, with title + one-line summary}

    ## Questions
    1. Is this method genuinely novel, or a minor variation of existing work?
    2. What is the closest existing work and what's the real difference?
    3. Novelty score 1-5 with justification.
    4. If score <= 2, what modification could increase novelty?
```

### Шаг 4: сгенерировать отчёт о новизне

Свести результаты поиска из Шага 2 и оценку Review LLM из Шага 3 в структурированный отчёт:

```markdown
# Novelty Report: {idea title}

## Score: {1-5}/5 — {label}

| Score | Label | Meaning |
|-------|-------|---------|
| 1 | Published | Highly similar published work exists |
| 2 | Very Similar | Very similar method exists, only minor differences |
| 3 | Incremental | Clear incremental contribution over existing work |
| 4 | Novel Combination | Creatively combines existing techniques, producing new insight |
| 5 | Fundamentally New | Proposes an entirely new paradigm or formulation |

## Closest Prior Work

1. **{title}** ({year}) — {one-sentence description of the similarity}
   - Difference: {key distinction between this method and the prior work}
   - Wiki link: [[slug]] (if it exists)
2. ...

## Review LLM Assessment
{summary of Review LLM's independent judgment}

## Anti-repetition Check
- Failed ideas in wiki: {list relevant failed ideas with failure_reason}
- In-progress ideas in wiki: {list potentially overlapping ideas}

## Recommendation
- **{proceed / modify / abandon}**
- Rationale: {one paragraph}
- If modify: suggested differentiation directions: {specific suggestions}
```

**Правила выставления оценки (составное суждение):**
- Взять меньшую из двух: оценка Claude по результатам поиска и оценка Review LLM (консервативный принцип)
- Если в wiki есть проваленная идея, чья failure_reason пересекается с этой → снизить оценку на 1
- Если в wiki есть сильно пересекающаяся idea в статусе in_progress → пометить как abandon (внутреннее дублирование)

### Шаг 5: сохранить оценку (только когда задан `--write` И цель — slug идеи)

Полностью пропустить этот шаг, если цель — произвольный текст или slug статьи, или если `--write` не задан. Иначе:

```bash
python3 tools/research_wiki.py set-meta wiki/ideas/{slug}.md novelty_score {N}
python3 tools/research_wiki.py log wiki/ "novelty | wrote novelty_score=${N} to ideas/${slug}"
```

Где `{N}` — целое число 1-5 по правилам составной оценки выше. Если `set-meta` падает с ошибкой (например, поле отсутствует в существующей странице, потому что она создана до этой версии схемы) — отразить ошибку в отчёте, а не молча её проглатывать.

## Constraints

- **По умолчанию только-чтение**: без `--write` проверка новизны выдаёт только отчёт в терминал; никакой контент wiki не правится.
- **`--write` — единственный путь записи**: при установке флага пишутся только `novelty_score` и `wiki/log.md`. Никакие другие поля страницы идеи (status, priority, разделы тела и т.д.) не трогать.
- **`--write` не имеет смысла для не-идей**: если цель — произвольный текст или slug статьи, флаг `--write` игнорируется и выдаётся отчёт только-чтение.
- **Консервативная оценка**: лучше недооценить новизну, чем переоценить — иначе тратится силы на уже известное.
- **Обязательно проверять проваленные идеи**: идеи со status=failed в `wiki/ideas/` — важный сигнал против повторения.
- **Покрытие поиска**: минимум 5 разных запросов WebSearch + Semantic Scholar + внутренний поиск по wiki.
- **Независимость Review LLM**: при отправке в Review LLM не включать собственное суждение Claude о новизне; пусть Review LLM оценивает независимо.
- **Цитировать только реальные источники**: вся предшествующая работа, упомянутая в отчёте, должна быть реальной (возвращённой WebSearch/S2); не выдумывать.

## Error Handling

- **WebSearch недоступен**: пропустить источники A и D, опираться только на S2 + поиск по wiki; отметить ограниченность покрытия в отчёте.
- **API Semantic Scholar недоступен**: пропустить часть S2, использовать DeepXiv + WebSearch как компенсацию.
- **API DeepXiv недоступен**: пропустить часть DeepXiv, опираться на S2 + WebSearch (откат к исходному поведению).
- **Review LLM недоступен**: пропустить Шаг 3; пометить в отчёте «Review LLM cross-verify unavailable, single-model assessment only».
- **Wiki пуст**: внешний поиск всё равно выполнить; в секции внутреннего поиска по wiki пометить «wiki empty».
- **Slug идеи не найден**: попросить пользователя проверить slug, перечислить доступные slug в `wiki/ideas/`.

## Dependencies

### Tools（via Bash）
- `python3 tools/fetch_s2.py search "<query>" --limit 20` — поиск по ключевым словам в Semantic Scholar
- `python3 tools/fetch_s2.py paper <s2_id>` — получить детали статьи
- `python3 tools/fetch_deepxiv.py search "<query>" --mode hybrid --limit 20` — семантический поиск DeepXiv
- `python3 tools/fetch_deepxiv.py brief <arxiv_id>` — получить TLDR статьи для оценки сходства
- `python3 tools/research_wiki.py set-meta wiki/ideas/{slug}.md novelty_score <1-5>` — только если задан `--write` и цель — slug идеи
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог при записи

### MCP Servers
- `mcp__llm-review__chat` — перекрёстная сверка через Review LLM (Шаг 3)

### Claude Code Native
- `WebSearch` — поиск по нескольким запросам (Шаг 2, источники A + D)
- инструмент `Agent` — параллельное выполнение поиска по нескольким источникам (Шаг 2)

### Shared References
- `.claude/skills/shared-references/cross-model-review.md` (создан в Phase 2, принцип независимости Review LLM)
