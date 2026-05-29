---
description: Сквозной оркестратор исследования — обнаружение идей → проектирование экспериментов → выполнение → вердикт → написание статьи, с пользовательскими «воротами» (Gate) и состоянием, восстановимым между сессиями
argument-hint: <research-direction-or-brief> [--auto] [--start-from stage1|stage2|stage3|stage3-collect|stage3-check|stage4|stage5] [--skip-paper] [--venue ICLR|NeurIPS|ICML|ACL|CVPR]
---

# /research

> Сквозной оркестратор исследования, собирающий все навыки в единый рабочий процесс.
> Stage 0 (Bootstrap) + 5 стадий + 2 пользовательских «ворот» (Gate), покрывая всю цепочку от пустого wiki до подачи статьи.
> **Минимальный порог входа**: если wiki пустой, Bootstrap запускается автоматически (поиск + авто-ingest 5 статей); вручную `/init` запускать не надо.
> Каждый Gate и Stage сохраняют прогресс в `wiki/outputs/pipeline-progress.md`, поддерживая восстановление между сессиями.
>
> **Stage 3 не блокирующий**: эксперименты разворачиваются, и управление возвращается сразу (в режиме `--auto` автоматически ставится CronCreate для мониторинга раз в 30 минут).
> Когда все эксперименты заканчиваются, Stage 4 запускается автоматически. В любой момент можно проверить прогресс через `/exp-status`.
>
> Режим `--auto` пропускает ручное подтверждение (автоматически выбирает top-1 идею). `--skip-paper` гонит исследование без написания статьи.

## Inputs

- `direction`: описание направления исследования или путь к файлу `RESEARCH_BRIEF.md`
  - Текстовая форма: одно предложение, описывающее направление (например, «sparse LoRA for edge devices»)
  - Файловая форма: структурированный RESEARCH_BRIEF.md (с domain, constraints, target venues)
- `--auto` (необязательно): полностью автоматический режим; Gate 1 авто-выбирает top-1 идею, Gate 2 авто-продолжает, Stage 3b авто-создаёт CronCreate
- `--start-from <stage>` (необязательно): возобновить выполнение с указанной стадии
  - Допустимые значения: `stage1`, `stage2`, `stage3`, `stage3-collect`, `stage3-check`, `stage4`, `stage5`
  - `stage3-collect`: пропустить deploy, сразу перейти к Stage 3c (собрать результаты уже развёрнутых экспериментов)
  - `stage3-check`: только проверка статуса экспериментов (эквивалент `/exp-status --pipeline {slug}`), не продолжать выполнение
  - Требуется наличие `wiki/outputs/pipeline-progress.md`
- `--skip-paper` (необязательно): прогнать только исследование (Stages 1-4), пропустить написание статьи (Stage 5), но всё равно прогнать /exp-eval (Stage 4)
- `--venue` (необязательно): целевая конференция (ICLR / NeurIPS / ICML / ACL / CVPR), пробрасывается в /paper-plan

## Outputs

- **Обновления wiki** (делегируются субнавыкам): ideas/, experiments/, methods/, outputs/, graph/
- **wiki/outputs/pipeline-progress.md** — снимок прогресса конвейера (для восстановления)
- **wiki/outputs/PIPELINE_REPORT.md** — полный отчёт по конвейеру
- **Каталог paper/** (если не `--skip-paper`) — статья, готовая к подаче
- **wiki/log.md** — запись в лог после каждой стадии

## Wiki Interaction

### Reads
- `wiki/graph/context_brief.md` — глобальный контекст (передаётся субнавыкам)
- `wiki/graph/open_questions.md` — пробелы в знании (передаются в /ideate)
- `wiki/ideas/*.md` — выбор в Gate 1, вердикт Stage 4, планирование статьи Stage 5
- `wiki/experiments/*.md` — проверки статуса в Stage 3-4
- `wiki/methods/*.md` — контекст для написания статьи в Stage 5
- `wiki/outputs/pipeline-progress.md` — восстановление состояния для --start-from
- `wiki/papers/*.md` — контекст для написания статьи в Stage 5

### Writes
- `wiki/outputs/pipeline-progress.md` — сохранение прогресса на каждом Gate (записи сущностей wiki делегируются субнавыкам)
- `wiki/outputs/PIPELINE_REPORT.md` — финальный отчёт
- `wiki/log.md` — добавление записей в лог
- Все остальные записи сущностей wiki делегируются субнавыкам (не писать напрямую в ideas/experiments/methods/)

### Graph edges created
- Напрямую — никаких; все рёбра графа делегированы субнавыкам (/ideate, /exp-design, /exp-eval каждый создают свои рёбра)

## Workflow

**Предусловие**:
1. Убедиться, что рабочий каталог — корень проекта wiki (содержит `wiki/`, `raw/`, `tools/`)
2. Если задан `--start-from` — прочитать `wiki/outputs/pipeline-progress.md` для восстановления состояния

### Шаг 0: инициализация

1. **Разобрать вход**:
   - Если путь к файлу: прочитать RESEARCH_BRIEF.md, извлечь direction, domain, constraints, target_venue
   - Если текст: использовать как direction; domain/constraints оставить пустыми
   - Сгенерировать slug: `python3 tools/research_wiki.py slug "{direction}"`

2. **Обнаружение авто-восстановления** (когда `--start-from` не указан):
   - Если `wiki/outputs/pipeline-progress.md` существует и `status == running`:
     - Прочитать direction, current_stage, started, slug
     - Через AskUserQuestion спросить пользователя:
       ```
       Unfinished pipeline detected:
       Direction: {direction}
       Current stage: {current_stage}
       Started: {started}

       [1] Resume from {current_stage} (recommended)
       [2] Start a new pipeline (will overwrite old progress)
       [3] View experiment status first (/exp-status --pipeline {slug})
       ```
     - Если --auto или пользователь выбирает [1]: автоматически выставить `--start-from {current_stage}`, продолжить
     - Если пользователь выбирает [2]: продолжить созданием нового pipeline (перезаписать старый файл прогресса)
     - Если пользователь выбирает [3]: вызвать `/exp-status --pipeline {slug}`, затем выйти, не продолжая

3. **Проверить восстановление** (когда `--start-from` указан):
   - Если `wiki/outputs/pipeline-progress.md` существует:
     - Прочитать файл прогресса, восстановить idea_slug, experiment_slugs, stage3a_deployed, linked_idea_slugs, monitoring_cron_id
     - Перейти на указанную стадию
   - Если файла прогресса нет: сообщить об ошибке и выйти; попросить пользователя сначала прогнать полный pipeline
   - **`--start-from stage3-check`**: эквивалент вызова `/exp-status --pipeline {slug}`; показать статус и выйти
   - **`--start-from stage3-collect`**: пропустить Stage 3a+3b; сразу к Stage 3c (собрать уже развёрнутые эксперименты)

3. **Создать файл прогресса** `wiki/outputs/pipeline-progress.md`:
   ```yaml
   ---
   slug: "{pipeline-slug}"
   direction: "{research direction}"
   status: running
   current_stage: stage1
   started: YYYY-MM-DD
   mode: auto|interactive
   skip_paper: true|false
   venue: "{venue}"
   idea_slug: ""
   experiment_slugs: []
   stage3a_deployed: []
   linked_idea_slugs: []
   iteration_count: 0
   ---
   ## Stage Log
   - Stage 0 (Bootstrap): skipped
   - Stage 1: pending
   - Gate 1: pending
   - Stage 2: pending
   - Stage 3a (Deploy): pending
   - Stage 3b (Await): pending
   - Stage 3c (Collect): pending
   - Stage 4: pending
   - Gate 2: pending
   - Stage 5: pending
   ```

4. **Дописать в лог**:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "research | started | direction: {direction} | mode: {auto|interactive}"
   ```

5. **Снимок состояния wiki** (для отчёта о росте в Step Final):
   ```bash
   python3 tools/research_wiki.py maturity wiki/ --json
   ```
   Сохранить возвращённый JSON в переменную памяти `maturity_before`.

### Stage 0: Bootstrap (запускается автоматически при пустом wiki)

**Условие запуска**: выполнить `python3 tools/research_wiki.py maturity wiki/ --json`. Если `level == "cold"` и `papers < 3`: автоматически войти в Bootstrap. Иначе пропустить и идти к Stage 1.

1. **Инициализировать структуру wiki** (если ещё не инициализирована):
   ```bash
   python3 tools/research_wiki.py init wiki/
   ```

2. **Найти релевантные статьи** (использовать инструмент Agent с 3 параллельными поисками):
   - DeepXiv: `python3 tools/fetch_deepxiv.py search "{direction}" --mode hybrid --limit 20`
   - Semantic Scholar: `python3 tools/fetch_s2.py search "{direction}" --limit 20`
   - arXiv: `python3 tools/fetch_arxiv.py` (с ключевыми словами direction)
   - Если DeepXiv недоступен — пропустить, использовать только S2 + arXiv

3. **Слить, ранжировать и выбрать топ-5**:
   - Дедупликация по arxiv_id
   - Приоритет ранжирования: relevance score DeepXiv > число цитирований S2 > свежесть
   - Выбрать топ-5 (5 — минимальный порог для cold→warm)

4. **Авто-ingest каждой статьи**:
   ```
   Skill: ingest
   Args: "{arxiv_url_or_path}"
   ```
   После каждого ingest показывать прогресс: `[{i}/5] Ingested: {paper_title}`

5. **Пересобрать производные данные**:
   ```bash
   python3 tools/research_wiki.py rebuild-context-brief wiki/
   python3 tools/research_wiki.py rebuild-open-questions wiki/
   ```

6. **Отчёт Bootstrap**:
   ```bash
   python3 tools/research_wiki.py maturity wiki/ --json
   ```
   В терминал:
   ```
   Bootstrap complete:
   Papers: {N} | Concepts: {K} | Methods: {Mt} | Edges: {E}
   Maturity: cold → {new_level}
   Proceeding to Stage 1: Idea Discovery...
   ```

7. **Лог + обновление прогресса**:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "research | stage0-bootstrap | auto-ingested {N} papers | maturity: {level}"
   python3 tools/research_wiki.py set-meta \
     wiki/outputs/pipeline-progress.md current_stage stage1
   ```

### Stage 1: обнаружение идей

Вызов `/ideate`:

```
Skill: ideate
Args: "{direction}" --domain {domain}
```

**После завершения**:
1. Прочитать сгенерированные идеи, отсортированные по приоритету
2. Обновить pipeline-progress: Stage 1 → completed, записать slugs сгенерированных идей
3. Дописать в лог

### Gate 1: выбор идеи

**Если режим `--auto`**:
- Автоматически выбрать идею с максимальным приоритетом (top-1)
- Вывести результат выбора в терминал, не ждать подтверждения

**Если интерактивный режим**:
- Показать список всех сгенерированных идей (slug, title, priority, novelty score)
- Через AskUserQuestion попросить выбрать одну идею (или ввести «stop», чтобы остановиться)
- Если выбран stop: сохранить прогресс, завершить pipeline

**Сохранить прогресс**:
- Обновить pipeline-progress: Gate 1 → passed, записать idea_slug
- Обновить статус выбранной идеи: proposed → in_progress

### Stage 2: проектирование экспериментов

Вызов `/exp-design`:

```
Skill: exp-design
Args: "{idea_slug}" --review
```

**После завершения**:
1. Прочитать slugs сгенерированных экспериментов (страницы в wiki/experiments/, где linked_idea == idea_slug)
2. Обновить pipeline-progress: Stage 2 → completed, записать experiment_slugs

### Stage 3: выполнение экспериментов (не блокирующий)

Stage 3 делится на три подстадии — это позволяет экспериментам бежать в фоне асинхронно, не блокируя сессию.

#### Stage 3a: развернуть все

Развернуть каждый эксперимент в порядке запуска (baseline → validation → ablation → robustness) вызовом `/exp-run {experiment_slug}` (deploy-режим по умолчанию, фазы 1+2):

```
Skill: exp-run
Args: "{experiment_slug}"
```

(deploy-режим по умолчанию, фазы 1+2: возвращается сразу после развёртывания, не ждёт окончания эксперимента)

**После каждого развёртывания**:
- Записать результат развёртывания (success/failure) в память
- Если deploy упал: записать в pipeline-progress с предупреждением (для baseline-deploy — более жёсткое предупреждение), но **продолжить разворачивать оставшиеся эксперименты** (не прерывать)

**После того как все развёртывания завершены**, обновить pipeline-progress.md:
```bash
python3 tools/research_wiki.py set-meta \
  wiki/outputs/pipeline-progress.md current_stage stage3-await
python3 tools/research_wiki.py set-meta \
  wiki/outputs/pipeline-progress.md stage3a_deployed \
  "[{experiment_slug_1}, {experiment_slug_2}, ...]"
```
Дописать в лог:
```bash
python3 tools/research_wiki.py log wiki/ \
  "research | stage3a | deployed {N} experiments | pipeline: {slug}"
```

#### Stage 3b: ожидание (не блокирующее)

После того как все эксперименты развёрнуты, вычислить ETA, сохранить прогресс и закрыть текущую сессию.

1. Обновить pipeline-progress:
   ```bash
   python3 tools/research_wiki.py set-meta \
     wiki/outputs/pipeline-progress.md current_stage stage3-await
   ```
2. **Посчитать ожидаемое время окончания каждого эксперимента**:
   Для каждого развёрнутого эксперимента прочитать `started` и `estimated_hours` из frontmatter:
   - `eta = started + estimated_hours`
   - `recommended_return = max(all etas) + буфер 30 минут, округлённый вверх до часа или получаса`
3. Дописать в лог:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "research | stage3b | awaiting {N} experiments | latest eta: {YYYY-MM-DD HH:MM} | pipeline: {slug}"
   ```
4. Вывести инструкции, затем **завершить текущую сессию**:
   ```
   Stage 3a complete: {N} experiments all deployed:

   Experiment                      Environment     Est. Duration   Est. Completion
   ──────────────────────────────  ──────────────  ─────────────   ───────────────
   exp-foo-baseline                local           ~8h             Tomorrow 09:30
   exp-foo-validation              remote (gpu1)   ~6h             Today 23:00
   exp-foo-ablation                local           ~4h             Today 21:00

   Latest completion: Tomorrow 09:30 (exp-foo-baseline)
   Recommended time to return: Tomorrow 10:00+

     /exp-status                              ← confirm all experiments complete
     /research --start-from stage3-collect    ← collect results and continue

   Progress saved to wiki/outputs/pipeline-progress.md; current session can be closed.
   ```

#### Stage 3c: сбор (запускается после окончания экспериментов)

**Запуск**: пользователь вручную выполняет `/research --start-from stage3-collect`

Для каждого развёрнутого эксперимента (читать из списка `stage3a_deployed`):
```
Skill: exp-run
Args: "{experiment_slug} --collect"
```

(Collect-режим, фазы 3+4: проверить статус завершения и собрать результаты)

**Решение после каждого collect**:
- Если outcome == failed и это baseline-эксперимент → **прервать pipeline**, сообщить, что baseline не воспроизводится
- Если outcome == failed и это validation-эксперимент → записать сбой, продолжить сбор оставшихся, идти в Stage 4 для оценки
- Если outcome == inconclusive → записать и продолжить

**После того как все collect выполнены**:
- Обновить pipeline-progress: Stage 3 → completed
  ```bash
  python3 tools/research_wiki.py set-meta \
    wiki/outputs/pipeline-progress.md current_stage stage4
  ```
- Дописать в лог:
  ```bash
  python3 tools/research_wiki.py log wiki/ \
    "research | stage3c | collected {N} experiments | pipeline: {slug}"
  ```
- Перейти к Stage 4

### Stage 4: вердикт и итерации

Вызов `/exp-eval` для каждого завершённого эксперимента:

```
Skill: exp-eval
Args: "{experiment_slug}" --auto
```

**Оценить, достаточно ли доказательств у связанной идеи**:
1. Прочитать текущий статус основной связанной идеи (и любых поддерживающих идей)
2. Решить, нужна ли итерация:
   - **Достаточно** (основная связанная идея перешла в `validated` ИЛИ ≥1 поддерживающий эксперимент имеет `outcome=succeeded`) → переход к Gate 2
   - **Недостаточно** (идея осталась `proposed` и все связанные эксперименты `failed`/`inconclusive`, или идея `invalidated`) → войти в итерацию

**Путь итерации** (при недостаточных доказательствах, до 1 повторной попытки):
1. Проанализировать причину сбоя
2. Вызвать `/refine`, чтобы улучшить план эксперимента:
   ```
   Skill: refine
   Args: "{experiment_plan_slug}" --max-rounds 2 --focus evidence
   ```
3. Перезапустить Stage 3 → Stage 4 для новых/изменённых экспериментов
4. Максимум 2 итерации (защита от бесконечных циклов); каждая стадия имеет не более 1 авто-повтора

**После завершения**:
- Обновить pipeline-progress: Stage 4 → completed, записать linked_idea_slugs

### Gate 2: подтвердить готовность к статье

**Если `--skip-paper`**: пропустить Gate 2 и Stage 5, сразу сгенерировать финальный отчёт

**Если режим `--auto`**: автоматически продолжить, войти в Stage 5

**Если интерактивный режим**:
- Показать сводку по статусу идеи:
  ```
  Idea: {slug} | Status: {status} | Novelty: {novelty_score}
  Linked experiments: {count} ({succeeded}/{inconclusive}/{failed})
  ```
- Через AskUserQuestion спросить пользователя: готов к статье / нужны ещё эксперименты / стоп
- Если «ещё эксперименты»: вернуться к Stage 2 для пересборки плана
- Если «стоп»: сохранить прогресс, сгенерировать финальный отчёт (без статьи)

**Сохранить прогресс**:
- Обновить pipeline-progress: Gate 2 → passed

### Stage 5: написание статьи

Вызвать субнавыки по порядку: /paper-plan → /paper-draft → /refine → /paper-compile

**5a. Вызов /paper-plan**:
```
Skill: paper-plan
Args: "{linked_idea_slugs}" --venue {venue}
```
(передаёт slug(s) валидированной идеи, собранные в Stage 4, в /paper-plan)

**5b. Вызов /paper-draft**:
```
Skill: paper-draft
Args: "wiki/outputs/PAPER_PLAN.md" --review
```

**5c. Вызов /refine для статьи**:
```
Skill: refine
Args: "paper/main.tex" --max-rounds 3 --target-score 8 --focus writing
```

**5d. Вызов /paper-compile**:
```
Skill: paper-compile
Args: "paper/"
```

**После завершения**:
- Обновить pipeline-progress: Stage 5 → completed, status: completed

### Step Final: отчёт по конвейеру

Сгенерировать `wiki/outputs/PIPELINE_REPORT.md`:

```markdown
# Research Pipeline Report

## Stage Summary
| Stage | Status | Duration |
|-------|--------|----------|
| Stage 0: Bootstrap | completed/skipped | ... |
| Stage 1: Idea Discovery | completed | ... |
| Gate 1: Idea Selection | passed | ... |
| Stage 2: Experiment Design | completed | ... |
| Stage 3a: Deploy Experiments | completed | ... |
| Stage 3b: Await (async) | completed | ... |
| Stage 3c: Collect Results | completed | ... |
| Stage 4: Verdict | completed | ... |
| Gate 2: Paper Ready | passed | ... |
| Stage 5: Paper Writing | completed | ... |

## Selected Idea
- **Idea**: [[{idea_slug}]] — {idea title}
- **Priority**: {N}
- **Novelty score**: {score}

## Idea Trail
| Idea | Initial Status | Final Status | Novelty (start → end) |
|------|----------------|--------------|------------------------|
| [[{slug}]] | proposed | validated | 3 → 4 |

## Experiment Results
| Experiment | Outcome | Key Result |
|-----------|---------|------------|
| [[{slug}]] | succeeded | {result} |

## Iteration History
- Total iterations: {N}
- Reason for iteration: {idea evidence insufficient / ...}

## Deliverables
- Ideas: +{N} created, {N} validated
- Experiments: +{N} created, {N} completed
- Methods: +{N} created/updated
- Graph edges: +{N}
- Paper: paper/main.pdf (if applicable)

## Wiki Growth (pipeline total)
| Metric | Before | After | Delta |
|--------|--------|-------|-------|
| Papers | {N} | {N} | +{N} |
| Methods | {N} | {N} | +{N} |
| Ideas | {N} | {N} | +{N} |
| Experiments | {N} | {N} | +{N} |
| Edges | {N} | {N} | +{N} |
| Maturity | {level} | {level} | {status} |
| Coverage | {%} | {%} | +{%} |
(Данные — сравнение `maturity_before` из Step 0 со свежим вызовом `maturity --json` здесь. Показываются только строки с дельтой != 0.)

## Next Steps
- {рекомендации, основанные на оставшихся пробелах или нерешённых проблемах}
```

Дописать в лог:
```bash
python3 tools/research_wiki.py log wiki/ \
  "research | completed | idea: {slug} | linked ideas: {N} updated | paper: {yes/no}"
```

Обновить pipeline-progress: status: completed

## Constraints

- **Оркестратор не правит сущности wiki напрямую и не встраивает логику субнавыков**: все изменения wiki делегированы субнавыкам; конвейер только координирует, вызывая их через инструмент Skill
- **Gates и Stages обязаны сохранять прогресс**: каждый Gate и Stage обязан сохранять pipeline-progress.md при завершении или входе в await
- **Сбои deploy в Stage 3a не прерывают**: записать предупреждение и продолжить разворачивать; не завершать преждевременно (прерывание происходит на сбое сбора baseline)
- **Сбой сбора baseline прерывает**: в Stage 3c, если outcome baseline == failed, прервать pipeline
- **Stage 3b завершает сессию**: после завершения Stage 3b текущая сессия заканчивается; не ждать экспериментов дальше
- **Максимум 2 итерации**: Stage 4 итерируется не больше 2 раз, чтобы избежать бесконечных циклов
- **--auto не пропускает вычисления**: auto-режим пропускает только подтверждения пользователя, не вычислительные шаги
- **--skip-paper всё равно запускает /exp-eval в Stage 4**: обновления idea/experiment должны быть выполнены даже без написания статьи
- **Пробрасывать параметры субнавыкам**: корректно передавать domain, --venue и прочие параметры
- **Логировать каждую Stage**: после завершения каждой Stage добавлять запись в log.md
- **Не перезапускать завершённые стадии**: --start-from пропускает уже завершённые стадии
- **Файл прогресса в wiki/outputs/pipeline-progress.md**: постоянное местоположение для удобства поиска и восстановления
- **Авто-восстановление по умолчанию**: если --start-from не задан и есть незавершённый pipeline, по умолчанию спросить пользователя о возобновлении, а не начинать заново

## Error Handling

- **pipeline-progress отсутствует, но указан --start-from**: сообщить об ошибке; попросить пользователя сначала прогнать полный pipeline
- **pipeline-progress битый или с неверным форматом**: попытаться вывести прогресс из текущего состояния wiki (прочитать статусы ideas/experiments), восстановиться до ближайшего Gate
- **Вызов субнавыка упал**: записать ошибку в pipeline-progress, отчитаться о провалившейся стадии, предложить --start-from для возобновления
- **Сгенерировать ни одну идею не удалось**: прервать pipeline; предложить пользователю сменить направление исследования
- **Все deploy экспериментов упали**: прервать pipeline (Stage 3a); сгенерировать отчёт о провале; предложить проверить настройку GPU/SSH
- **Сбор baseline в Stage 3c упал**: прервать pipeline; сообщить, что baseline не воспроизводится; предложить перезапустить /exp-design
- **Сбор всех экспериментов упал (не baseline)**: всё равно идти в Stage 4 на оценку (считать сбои тоже доказательством)
- **Пользователь выбрал stop на Gate**: сохранить прогресс в pipeline-progress; сгенерировать частичный отчёт
- **RESEARCH_BRIEF.md с неверным форматом**: откатиться к чистому текстовому direction; игнорировать структурированные поля
- **Wiki пуст (нет papers/concepts)**: авто-запустить Stage 0 Bootstrap (поиск + авто-ingest 5 статей)
- **После итерации доказательств идеи всё ещё недостаточно**: пометить отчёт «idea evidence insufficient after max iterations»; решение продолжать остаётся за пользователем
- **Пользователь выбрал «просмотр статуса» в авто-восстановлении [3]**: вызвать `/exp-status --pipeline {slug}`, потом выйти, не начиная новый pipeline

## Dependencies

### Skills (via Skill tool)
- `/ingest` — авто-ingest в Stage 0 Bootstrap
- `/ideate` — обнаружение идей в Stage 1
- `/exp-design` — проектирование экспериментов в Stage 2
- `/exp-run` — Stage 3a (deploy-режим) и Stage 3c (--collect-режим)
- `/exp-status` — пользователь вручную проверяет прогресс; `--auto-advance` может автоматически запустить Stage 4, когда всё готово
- `/exp-eval` — вердикт в Stage 4
- `/refine` — итерация в Stage 4 + улучшение статьи в Stage 5
- `/paper-plan` — планирование статьи в Stage 5
- `/paper-draft` — написание статьи в Stage 5
- `/paper-compile` — компиляция статьи в Stage 5

### Tools (via Bash)
- `python3 tools/research_wiki.py slug "{title}"` — сгенерировать slug для pipeline
- `python3 tools/research_wiki.py set-meta <path> <field> <value>` — обновить поля pipeline-progress
- `python3 tools/research_wiki.py log wiki/ "<message>"` — добавить запись в лог
- `python3 tools/research_wiki.py maturity wiki/ --json` — проверить зрелость wiki (триггер Stage 0 + отчёт о росте)
- `python3 tools/research_wiki.py init wiki/` — инициализировать структуру wiki (Stage 0)
- `python3 tools/fetch_deepxiv.py search "{query}" --mode hybrid --limit 20` — семантический поиск DeepXiv (Stage 0)
- `python3 tools/fetch_s2.py search "{query}" --limit 20` — поиск Semantic Scholar (Stage 0)
- `python3 tools/fetch_arxiv.py` — поиск через RSS arXiv (Stage 0)

### MCP Servers
- Напрямую — нет; все обращения к Review LLM идут косвенно через субнавыки

### Claude Code Native
- `Read` — чтение pipeline-progress, страниц wiki, RESEARCH_BRIEF
- `Write` — запись pipeline-progress, PIPELINE_REPORT
- `Glob` — поиск experiments, ideas, methods
- `Skill` — вызов субнавыков (ключевая возможность)
- `AskUserQuestion` — взаимодействие с пользователем на Gates и при авто-восстановлении
