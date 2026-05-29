---
description: Многофазный конвейер генерации исследовательских идей — обзор ландшафта → двухмодельный мозговой штурм → фильтр первого прохода → глубокая валидация → запись в wiki
argument-hint: "[research-direction-or-topic] [--max-ideas N] [--skip-validation] [--auto]"
---

# /ideate

> Генерирует качественные исследовательские идеи через конвейер из 5 фаз, опираясь на базу знаний wiki и внешний поиск.
> Фаза 1 сканирует ландшафт исследования (wiki + WebSearch + S2), Фаза 2 запускает двухмодельный мозговой штурм (Claude + Review LLM независимо),
> Фаза 3 применяет фильтр первого прохода (осуществимость + быстрая проверка новизны), Фаза 4 — глубокая валидация (вызывает /novelty + /review),
> Фаза 5 пишет в wiki (ideas/ + рёбра графа), включая отвергнутые идеи (причины провала пишутся как «память против повторения»).

## Inputs

- `direction` (необязательно): направление исследования, ключевые слова или описание конкретной проблемы. Если пропущено — автоматически выбирается самое ценное направление из open_questions.md.
- `--max-ideas N` (необязательно, по умолчанию 3): максимум идей для записи в wiki
- `--skip-validation`: пропустить Фазу 4 — глубокую валидацию (быстрый режим: только Фазы 1–3 + Фаза 5)
- `--auto`: полностью автоматический режим, без паузы на подтверждение пользователем (используется при вызове из /research)

## Outputs

- `wiki/ideas/{slug}.md` — по одной странице на идею (status: proposed), как для топовых идей, так и для отвергнутых
- `wiki/graph/edges.jsonl` — новые рёбра отношений идея → concept/topic
- `wiki/graph/context_brief.md` — пересобранный сжатый контекст
- `wiki/graph/open_questions.md` — пересобранная карта пробелов в знаниях
- **IDEA_REPORT** (печатается в терминал) — сводка по работе конвейера, ранжированные результаты, оценки новизны

## Wiki Interaction

### Reads
- `wiki/graph/context_brief.md` — глобальный контекст
- `wiki/graph/open_questions.md` — пробелы в знаниях, задают направление идей
- `wiki/ideas/*.md` — существующие идеи, особенно `status=failed` и их `failure_reason` (banlist)
- `wiki/papers/*.md` — существующие методы и результаты из статей
- `wiki/concepts/*.md` — технические concepts, поиск возможностей кросс-доменной комбинации
- `wiki/methods/*.md` — переиспользуемые методы, перебор кандидатов на источники вдохновения
- `wiki/topics/*.md` — карты направлений исследования, SOTA и open-проблемы (включая `### Known gaps` и `### Methodological gaps`)
- `wiki/experiments/*.md` — существующие результаты экспериментов, избегаем дублирования

### Writes
- `wiki/ideas/{slug}.md` — создание новых страниц идей
- `wiki/graph/edges.jsonl` — добавить рёбра отношений идея → concept/topic (addresses_gap, inspired_by)
- `wiki/graph/context_brief.md` — пересборка
- `wiki/graph/open_questions.md` — пересборка
- `wiki/log.md` — дописать лог операции

### Graph edges created
- `addresses_gap`: идея → concept/topic (пробел в знаниях, на который идея нацелена — поле `origin_gaps`)
- `inspired_by`: идея → paper/method/concept (источник вдохновения для идеи)

## Workflow

**Предусловия**:
1. Подтвердить, что рабочий каталог — корень проекта wiki (каталог с `wiki/`, `raw/`, `tools/`).
2. **Проверить зрелость wiki**:
   ```bash
   python3 tools/research_wiki.py maturity wiki/ --json
   ```
   Подстроить последующее поведение под уровень зрелости:
   - **cold**: расширить внешний поиск в Фазе 1 (запросов WebSearch с 5 до 8, лимит S2/DeepXiv с 20 до 30),
     пропустить загрузку внутреннего контекста wiki (он пуст, толку нет), пометить «cold-start mode: усиленный внешний поиск»
   - **warm**: стандартное поведение (по умолчанию)
   - **hot**: сократить внешний поиск в Фазе 1 (запросов WebSearch с 5 до 2, лимит S2/DeepXiv с 20 до 10),
     поднять gap_alignment_bonus в Фазе 3 с +2 до +3, приоритезировать идеи, которые закрывают пробелы, уже перечисленные в open-problem-разделах topic/concept
3. **Снимок состояния wiki** (для отчёта о росте в конце):
   Сохранить JSON, возвращённый `maturity`, в переменную памяти `maturity_before`

### Phase 1: Landscape Scan

Цель: построить полноценную картину целевой области, включая существующие работы, пробелы в знаниях и недавний прогресс.

1. **Загрузить внутренний контекст wiki**:
   - Прочитать `wiki/graph/context_brief.md` (глобальный сжатый контекст)
   - Прочитать `wiki/graph/open_questions.md` (список пробелов в знаниях)
   - Прочитать все `wiki/ideas/*.md`, извлечь:
     - идеи `status=failed` → **banlist** (с `failure_reason`)
     - идеи `status=proposed/in_progress` → **active list** (избегать дублирования)
   - Прочитать `wiki/topics/*.md` и `wiki/concepts/*.md`: собрать буллеты под `## Open problems` (включая `### Known gaps` и `### Methodological gaps`) → **список кандидатов в gaps**
   - Если задан `direction` — отфильтровать до релевантного подмножества

2. **Внешний поиск** (запустить параллельно через Agent tool):
   - **WebSearch**: искать статьи и прогресс по целевому направлению за последние 6 месяцев (3–5 запросов)
   - **Semantic Scholar**:
     ```bash
     python3 tools/fetch_s2.py search "<direction-keywords>" --limit 20
     ```
     Подтянуть детали по топ-5 высокоцитируемым статьям
   - **Семантический поиск DeepXiv**:
     ```bash
     python3 tools/fetch_deepxiv.py search "<direction-keywords>" --mode hybrid --limit 20
     ```
     Подтянуть TLDR и ключевые слова для топ-5 самых релевантных результатов:
     ```bash
     python3 tools/fetch_deepxiv.py brief <arxiv_id>
     ```
     Семантический поиск дополняет ключевой поиск S2 концептуально связанными статьями, которые ключевой поиск может пропустить.
   - **DeepXiv trending papers**:
     ```bash
     python3 tools/fetch_deepxiv.py trending --days 14
     ```
     Trending-статьи показывают зоны фокуса сообщества — полезно, чтобы найти пробелы, заданные трендом.
   - **arXiv latest**: `site:arxiv.org <direction> 2025 2026`
   - **Если DeepXiv недоступен**: пропустить поиск и trending в DeepXiv, опираться только на S2 + WebSearch (откат к исходному поведению).

3. **Скомпилировать landscape-отчёт** (внутренний, не пишется в wiki):
   - Текущие SOTA-методы и их характеристики
   - Известные открытые задачи / нерешённые вызовы
   - Свежие тренды и горячие темы
   - Пробелы в знаниях wiki (из gap_map)
   - Запрещённые направления (из banlist)

### Phase 2: Dual-Model Brainstorm

Цель: генерировать идеи независимо Claude и Review LLM, используя разнообразие, которое даёт разный угол моделей.

**Следовать `shared-references/cross-model-review.md`**: Claude и Review LLM генерируют независимо, не видя вывод друг друга.

1. **Claude генерирует 6–10 идей**:
   - Вход: landscape-отчёт + пробелы wiki + active list + banlist
   - Стратегии:
     - Кросс-доменная комбинация (метод из Topic A + проблема из Topic B)
     - Закрытие пробелов из gap_map и open-problem-разделов topic/concept
     - Опровержение или замена допущений, всплывающих под `### Methodological gaps`
     - Известные ограничения SOTA → направления улучшения
   - Каждая идея содержит: title, hypothesis (1–2 предложения), approach sketch (3–5 предложений), `origin_gaps` (slug концептов / тем, на которые нацелена идея), оценочная feasibility (high/medium/low)

2. **Review LLM независимо генерирует 4–6 идей** (запустить параллельно):
   ```
   mcp__llm-review__chat:
     system: "You are a creative ML researcher brainstorming research ideas.
              Generate novel, concrete, and feasible ideas based on the given context.
              For each idea, provide: title, hypothesis (1-2 sentences),
              approach sketch (3-5 sentences), and feasibility assessment."
     message: |
       ## Research Landscape
       {landscape report from Phase 1 — gaps, SOTA, trends}

       ## Knowledge Gaps
       {gap_map entries}

       ## Banlist (DO NOT revisit these)
       {failed ideas with failure_reason}

       ## Active Ideas (avoid duplicating)
       {proposed/in_progress ideas}

       Generate 4-6 novel research ideas that address the gaps above.
       Focus on ideas that are: (1) genuinely novel, (2) feasible within 3-6 months,
       (3) directly address a knowledge gap.
   ```

3. **Слияние и дедупликация**:
   - Объединить идеи Claude и Review LLM (10–16 кандидатов)
   - Убрать сильно похожие идеи (слить идеи с одинаковым ядром метода, оставить более конкретную)
   - Убрать идеи, пересекающиеся с banlist
   - Убрать идеи, сильно дублирующие active list
   - Выход: 8–12 кандидатов

### Phase 3: First-Pass Filter

Цель: быстро отсеять идеи, которые явно невыполнимы или недостаточно новы.

Применить к каждому кандидату:

1. **Проверка осуществимости**:
   - GPU/вычислительные требования в разумных пределах? (опираться на уже существующие в wiki описания экспериментов)
   - Доступность данных (публичные датасеты против приватных)
   - Сложность реализации (можно сделать за 3–6 месяцев?)
   - Поставить метку feasibility: high/medium/low

2. **Быстрая проверка новизны** (2–3 запроса WebSearch на идею):
   - `"<idea-core-method>" + "<task>"` — поиск по точному совпадению
   - `<component-1> + <component-2>` — поиск комбинации компонентов
   - Если найдена сильно похожая опубликованная работа → отсеять или пометить

3. **Сверка с wiki**:
   - Закрывает ли идея известный пробел из gap_map? (+score)
   - Целит ли идея в `## Open problems` какого-то concept-а или в methodological gap какой-то темы? (+score)
   - Строится ли идея на существующих знаниях wiki (papers / methods / concepts)? (+score)

4. **Решение фильтра**:
   - Отсеять, если: feasibility=low И быстрая проверка новизны нашла похожую опубликованную работу
   - Отсеять, если: сильно коррелирует с каким-то `failure_reason` из banlist
   - Сохранить, если: feasibility >= medium И не отсеяна
   - Выход: 4–6 выживших идей (ранжированных)

### Phase 4: Deep Validation

(Пропустить, если задан `--skip-validation`; сразу к Фазе 5.)

Применить глубокую валидацию к топ-3 идеям из Фазы 3:

1. **Вызвать /novelty `--write`** (по одной за раз):
   ```
   Для каждой топовой идеи:
   Skill: novelty
   Args: "<idea-slug>" --write
   ```
   Флаг `--write` записывает полученный `novelty_score` (1–5) во frontmatter идеи. Запомнить значение для IDEA_REPORT.

2. **Вызвать /review** (для топ-2 идей):
   ```
   Skill: review
   Args: "<idea-full-description>" --difficulty hard --focus method
   ```
   Запомнить review score (1–10) и слабые места

3. **Композитный рейтинг**:
   - Итоговая оценка = novelty_score × 2 + review_score + gap_alignment_bonus
   - gap_alignment_bonus: +2, если идея напрямую целит в запись из gap_map
   - Если novelty_score <= 2 → понизить до «modify needed»
   - Если review_score <= 4 → понизить до «major issues»

4. **Если `--auto` не задан**: показать ранжированные результаты в терминале, дождаться подтверждения или корректировки пользователем

### Phase 5: Write to Wiki

Записать прошедшие валидацию идеи в wiki (включая отсеянные идеи — с зафиксированной причиной отсева).

1. **Записать топовые идеи** (status: proposed):
   Для топ-`--max-ideas` идей:
   ```bash
   # сгенерировать slug
   python3 tools/research_wiki.py slug "<idea-title>"
   ```
   Создать `wiki/ideas/{slug}.md`, **точно следуя схеме**: frontmatter повторяет `runtime/schema/entities.yaml::ideas`, тело — `runtime/templates/ideas.md.tmpl`:
   ```yaml
   ---
   title: "<idea title>"
   slug: "<idea-slug>"
   status: proposed
   origin: "ideate: <short description of the driving gap / open problem / paper>"
   origin_gaps: []           # список [[concept-slug]] или [[topic-slug]] — concept/topic, на которые целит идея
   tags: []                  # 2-5 тегов тем (наследуются из origin_gaps / direction)
   target_venue: ""          # NeurIPS / ICLR / ICML / ACL / COLM — оставить пустым, если не определено
   novelty_score: ""         # 1-5 — пишется /novelty --write в Фазе 4; иначе оставить пустым
   priority: 3               # 1-5 — см. Priority computation ниже
   pilot_result: ""          # пусто, пока /exp-eval не заполнит
   failure_reason: ""        # пусто для proposed-идей
   linked_experiments: []    # пусто, пока /exp-design не создаст эксперименты
   date_proposed: YYYY-MM-DD
   date_resolved: ""         # пусто, пока не validated/failed
   ---
   ```

   **Вычисление priority** (отображение сигналов Фазы 4 в шкалу 1–5):
   - Если `--skip-validation`: по умолчанию `priority = 3`
   - Иначе стартуем с `novelty_score` (1–5 от /novelty)
   - `+1`, если `gap_alignment_bonus > 0` (идея напрямую целит в запись gap_map)
   - `-1`, если `review_score <= 4` (понижение из-за major issues)
   - Зажать в `[1, 5]`

   **Разделы тела** (точно совпадают с `runtime/templates/ideas.md.tmpl` — не переименовывать):
   ```markdown
   ## Motivation
   Which gap / open problem / paper limitation drives this idea. Reference wiki pages via `[[slug]]`.

   ## Hypothesis
   1-2 sentences stating the testable proposition.

   ## Approach sketch
   3-5 sentences on the proposed method. Reference `[[paper-slug]]`, `[[method-slug]]`, or `[[concept-slug]]` for any component borrowed from existing work.

   ## Novelty argument
   Why this idea is genuinely new — what closest prior work (from /novelty) it differs from, and on which axis. One short paragraph.

   ## Target venue
   The intended publication target (e.g. NeurIPS 2026 / ICLR / ICML / ACL / COLM). May be left blank for ideas still being scoped.

   ## Risks
   Feasibility rating (high/medium/low) + top 2-3 risks. Include the main weaknesses surfaced by /review.

   ## Pilot results
   (empty — filled by /exp-eval after running the experiment)

   ## Lessons learned
   (empty — filled by /exp-eval after the idea reaches a terminal status)
   ```

2. **Записать отсеянные идеи** (status: failed):
   Для идей, отсеянных в Фазе 3/4, тоже создать `wiki/ideas/{slug}.md` по **тому же шаблону**, но с переопределениями:
   - `status: failed`
   - `priority: 1` (отсеянные идеи никогда не блокируют более приоритетную работу)
   - `date_resolved: YYYY-MM-DD` (сегодня)
   - `failure_reason: "[filter] <конкретная причина отсева>"` — префикс `[filter]` отличает отсев на стадии ideate от провалов после эксперимента (которые /exp-eval тегирует иначе). Примеры: `"[filter] highly similar published work exists: <paper-title>"`, `"[filter] insufficient feasibility: GPU requirements too high"`
   - Разделы `## Motivation` и `## Hypothesis` всё равно должны быть заполнены (чтобы будущему сопоставлению с banlist было с чем работать); `## Approach sketch` может быть кратким; `## Expected outcome` и `## Risks` могут пояснить, почему идея отсеяна
   - Эти failed-идеи становятся banlist для будущих прогонов ideate

3. **Добавить рёбра графа**:
   ```bash
   # для каждой идеи: ребро addresses_gap на каждый concept/topic из origin_gaps
   python3 tools/research_wiki.py add-edge wiki/ \
     --from "ideas/{slug}" --to "concepts/{origin-gap-slug}" \
     --type addresses_gap --evidence "Generated by ideate"
   # ...или topics/{origin-gap-slug}, когда цель gap — это topic.

   python3 tools/research_wiki.py add-edge wiki/ \
     --from "ideas/{slug}" --to "papers/{source-paper}" \
     --type inspired_by --evidence "Inspired by method in {paper-title}"
   ```

4. **Пересобрать производные данные**:
   ```bash
   python3 tools/research_wiki.py rebuild-context-brief wiki/
   python3 tools/research_wiki.py rebuild-open-questions wiki/
   ```

5. **Дописать лог**:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "ideate | {N} ideas proposed, {M} ideas filtered out | direction: {direction}"
   ```

6. **Распечатать IDEA_REPORT в терминал**:
   ```markdown
   # Idea Generation Report

   ## Pipeline Summary
   - Direction: {direction}
   - Phase 1: Scanned {N} external papers, {M} wiki gaps identified
   - Phase 2: Generated {X} candidates (Claude: {a}, Review LLM: {b})
   - Phase 3: {Y} survived initial filter (from {X})
   - Phase 4: Deep validation on top {Z}
   - Phase 5: {K} ideas written to wiki

   ## Top Ideas (ranked)

   | Rank | Idea | Novelty | Review | Gap Align | Status |
   |------|------|---------|--------|-----------|--------|
   | 1 | [[slug]] | 4/5 | 7/10 | +2 | proposed |
   | 2 | [[slug]] | 3/5 | 6/10 | +0 | proposed |

   ## Filtered Out
   | Idea | Reason | Status |
   |------|--------|--------|
   | [[slug]] | Similar published work exists | failed |
   | [[slug]] | GPU requirements too high | failed |

   ## Suggested Next Steps
   - Run `/exp-design {top-idea-slug}` to design experiments
   - Run `/novelty` on any idea before investing time

   ## Wiki Growth
   | Metric | Before | After | Delta |
   |--------|--------|-------|-------|
   | Papers | {before} | {after} | +{delta} |
   | Methods | {before} | {after} | +{delta} |
   | Ideas | {before} | {after} | +{delta} |
   | Edges | {before} | {after} | +{delta} |
   | Maturity | {before_level} | {after_level} | {unchanged/upgraded} |
   (Показываются только строки с delta != 0. Данные считаются сравнением `maturity_before` из шага предусловий со свежим вызовом `maturity --json` здесь.)
   ```

## Constraints

- **Авто-переключение в cold-start, когда wiki «холодный»**: расширить внешний поиск (WebSearch 8 запросов, лимит S2/DeepXiv 30), не блокировать выполнение
- **У каждой идеи должна быть «привязка» к wiki**: каждая идея должна ссылаться минимум на 2 страницы wiki (paper / concept / method / topic)
- **Banlist должен быть загружен**: Фаза 1 обязана читать `failure_reason` failed-идей; Фазы 2/3 обязаны проверять пересечение
- **Независимость Review LLM**: в Фазе 2 Review LLM не видит список идей Claude (cross-model-review.md)
- **Отсеянные идеи тоже пишутся в wiki**: status=failed + failure_reason, как память против повторения
- **Без фабрикаций**: все идеи должны выводиться из существующих знаний wiki или результатов внешнего поиска; не изобретать несуществующие статьи или методы
- **Уникальность slug**: перед созданием проверить, не существует ли такой же slug в `wiki/ideas/`
- **Рёбра графа — через tools/research_wiki.py**: вручную не править `edges.jsonl`

## Error Handling

- **Wiki пуст**: продолжать с внешним поиском (Фаза 1 источники B/C/D), но пропустить внутренний контекст wiki; предложить пользователю сначала наполнить базу знаний
- **WebSearch недоступен**: пропустить внешний поиск, генерировать идеи только из внутренних знаний wiki (деградированный режим, отметить в отчёте)
- **API Semantic Scholar недоступен**: пропустить поиск S2, компенсировать DeepXiv + WebSearch
- **API DeepXiv недоступен**: пропустить поиск и trending в DeepXiv, откатиться к S2 + WebSearch (исходное поведение)
- **Review LLM недоступен**: Фаза 2 использует только Claude (без разнообразия двух моделей, отметить в отчёте)
- **/novelty упал**: если novelty упал на одной идее в Фазе 4 — пометить «novelty unverified» и продолжить
- **/review упал**: если review упал в Фазе 4 — пометить «unreviewed» и продолжить; порекомендовать пользователю запустить /review вручную
- **Конфликт slug**: если такой же slug уже есть в `wiki/ideas/` — дописать числовой суффикс (например, `sparse-lora-v2`)
- **Все идеи отсеяны**: всё равно записать в wiki (status: failed); в отчёте рекомендовать расширить направление поиска или сделать /ingest большего числа статей

## Dependencies

### Tools（via Bash）
- `python3 tools/research_wiki.py maturity wiki/ --json` — проверка зрелости wiki + Growth Report
- `python3 tools/research_wiki.py slug "<title>"` — генерация slug
- `python3 tools/research_wiki.py add-edge wiki/ ...` — добавить ребро графа
- `python3 tools/research_wiki.py rebuild-context-brief wiki/` — пересборка query_pack
- `python3 tools/research_wiki.py rebuild-open-questions wiki/` — пересборка gap_map
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог
- `python3 tools/fetch_s2.py search "<query>" --limit 20` — поиск в Semantic Scholar
- `python3 tools/fetch_deepxiv.py search "<query>" --mode hybrid --limit 20` — семантический поиск DeepXiv
- `python3 tools/fetch_deepxiv.py brief <arxiv_id>` — получить TLDR статьи
- `python3 tools/fetch_deepxiv.py trending --days 14` — тренды статей

### Skills（via Skill tool）
- `/novelty` — глубокая валидация новизны в Фазе 4
- `/review` — кросс-модельное ревью в Фазе 4

### MCP Servers
- `mcp__llm-review__chat` — независимый мозговой штурм Review LLM в Фазе 2

### Claude Code Native
- `WebSearch` — внешний поиск в Фазе 1, быстрая проверка новизны в Фазе 3
- `Agent` tool — параллельный поиск в Фазе 1, параллельный мозговой штурм в Фазе 2

### Shared References
- `.claude/skills/shared-references/cross-model-review.md` — принцип независимости Review LLM в Фазе 2
