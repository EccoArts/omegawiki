---
description: Полный конвейер запуска эксперимента — подготовка кода → развёртывание → мониторинг → сбор результатов, поддерживает три режима запуска
argument-hint: <experiment-slug> [--review] [--collect] [--full] [--env local|remote]
---

# /exp-run

> Выполнить эксперимент, спланированный в `wiki/experiments/`.
> **Три режима запуска** под разные сценарии:
> - **По умолчанию (deploy)**: только Phase 1-2 — развернуть и сразу вернуться. Лучше всего для экспериментов на часы/сутки.
> - **`--collect`**: только Phase 3-4 — проверить, закончился ли развёрнутый эксперимент, и собрать результаты, если да (`--check` — алиас).
> - **`--full`**: все четыре фазы сквозняком. Лучше всего для коротких локальных экспериментов на минуты.
>
> Рекомендованный поток: `/exp-run <slug>` для развёртывания → `/exp-status` для мониторинга → `/exp-run <slug> --collect` для сбора.

## Inputs

- `experiment`: slug из `wiki/experiments/`
  - режим deploy: статус обязан быть `planned`
  - режим `--collect`: статус обязан быть `running`
  - режим `--full`: статус обязан быть `planned`
- `--review` (опционально): включить ревью от Review LLM (внешней ревьюер-модели) для кода эксперимента в Phase 1 (валидно в режимах deploy / full)
- `--collect` (опционально): режим сбора — проверить, закончился ли эксперимент, и собрать результаты; `--check` — алиас
- `--full` (опционально): полный режим — все 4 фазы (лучше всего для быстрых локальных экспериментов)
- `--env local|remote` (опционально, по умолчанию `local`): окружение развёртывания
  - `local`: запуск напрямую на локальном GPU
  - `remote`: развернуть на удалённой машине через SSH (нужен `config/server.yaml`)

## Outputs

- **режим deploy**:
  - Код эксперимента: `experiments/code/{slug}/` (генерируется в Phase 1)
  - `wiki/experiments/{slug}.md` — статус: `planned` → `running`
  - **DEPLOY_REPORT** (печатается в терминал) — подтверждение развёртывания, информация о сессии, следующие шаги
  - `wiki/log.md` — дописана запись о развёртывании
- **режим collect** (эксперимент закончился):
  - `wiki/experiments/{slug}.md` — статус: `running` → `completed`; заполнены `outcome`/`key_result`/`date_completed`
  - **RUN_REPORT** (печатается в терминал) — сводка результатов, сравнение метрик, предложения по следующим шагам
  - `wiki/log.md` — дописана запись о сборе
- **режим collect** (эксперимент ещё идёт):
  - В терминал печатается только отчёт о прогрессе; wiki не меняется
- **режим full**: всё, что выводят оба режима — deploy и collect

## Wiki Interaction

### Reads
- `wiki/experiments/{slug}.md` — конфиг эксперимента: `setup`, `metrics`, `baseline`, `hypothesis`, `linked_idea`
- `wiki/ideas/{linked-idea}.md` — `## Approach sketch` связанной идеи (направляет реализацию кода, объясняет назначение эксперимента)
- `wiki/papers/*.md` — детали метода и гиперпараметры из связанных статей (опорный материал для реализации)
- `wiki/experiments/*.md` — другие эксперименты по той же идее (опорный setup, избежать известных ошибок)

### Writes
- `experiments/code/{slug}/` — каталог кода эксперимента (Phase 1, режимы deploy / full)
  - `experiments/code/{slug}/train.py` — главный скрипт обучения/инференса
  - `experiments/code/{slug}/config.yaml` — файл конфига гиперпараметров
  - `experiments/code/{slug}/run.sh` — обёртка запуска (включая `CUDA_VISIBLE_DEVICES` и т.п.)
  - `experiments/code/{slug}/requirements.txt` — зависимости (если отличаются от основного проекта)
- `wiki/experiments/{slug}.md` — обновить `status`, `outcome`, `key_result`, `date_completed`, `run_log`, блок `remote`
- `wiki/log.md` — дописать операционный лог

### Graph edges created
- **Никаких**. Рёбра `tested_by` между экспериментами и идеями создаёт `/exp-design`.

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень wiki-проекта (каталог, содержащий `wiki/`, `raw/`, `tools/`).

---

### Режим Deploy (по умолчанию, status == planned)

**Phase 1: Prepare**

1. **Прочитать страницу эксперимента**:
   - `wiki/experiments/{slug}.md`: извлечь `setup` (модель, датасет, железо, фреймворк), `metrics`, `baseline`, `hypothesis`
   - Убедиться, что status == `planned`
   - Если статус `running`, направить пользователя в режим `--collect`
   - Если статус `completed`/`abandoned` — отказаться выполнять

2. **Загрузить контекст реализации**:
   - Прочитать `## Approach sketch` связанной идеи (руководство к реализации)
   - Прочитать описание метода в связанных статьях (детали алгоритма)
   - Прочитать другие эксперименты по этой же идее (опорная структура кода)

3. **Сгенерировать код эксперимента** в `experiments/code/{slug}/`:
   - `train.py`: сгенерировать скрипт обучения/оценки по конфигу setup, включая:
     - Разбор аргументов (`argparse`, все гиперпараметры конфигурируемы)
     - Загрузка данных (поддержка `setup.dataset`)
     - Инициализация модели (поддержка `setup.model` и базовой модели baseline)
     - Цикл обучения/инференса
     - Подсчёт метрик (совпадает со списком `metrics`)
     - Сохранение результатов (формат JSON, путь: `results/{slug}/seed_{N}.json`)
     - Контроль случайных сидов (запуски на нескольких сидах)
     - Сохранение и восстановление чекпоинтов (`checkpoints/{slug}/`)
   - `config.yaml`: все гиперпараметры (`learning_rate`, `batch_size`, `epochs`, `seeds` и т.д.)
   - `run.sh`: полная обёртка запуска (включая `CUDA_VISIBLE_DEVICES`, логирование, активацию conda)
   - `requirements.txt`: зависимости, специфичные для эксперимента (если отличаются от requirements основного проекта)

4. **Опциональное ревью кода от Review LLM** (`--review`):
   ```
   mcp__llm-review__chat:
     system: "You are a senior ML engineer reviewing experiment code.
              Focus on: correctness of the training loop, proper evaluation protocol,
              fair baseline comparison, reproducibility (seeds, determinism),
              proper metric computation, and common pitfalls (data leakage,
              wrong split, gradient accumulation bugs)."
     message: |
       ## Experiment
       {experiment title and hypothesis}

       ## Code
       {generated code}

       ## Expected Behavior
       {setup details from wiki page}

       Review for correctness and potential issues.
   ```
   Поправить код по обратной связи Review LLM.

5. **Sanity-check (валидация на маленьком масштабе)**:
   - Запустить на минимальном масштабе (1 эпоха / 100 шагов / маленькая подвыборка)
   - Убедиться: код не падает, данные загружаются, GPU доступен, loss падает
   - Если sanity не прошёл → починить код, повторить один раз; если всё ещё не работает — выдать ошибку и остановиться

**Phase 2: Deploy**

#### Локальный режим (`--env local` или по умолчанию)

1. **Проверить GPU**: `nvidia-smi` — убедиться, что GPU доступен и VRAM хватает
2. **Запустить**:
   ```bash
   screen -dmS exp-{slug} bash -c \
     "cd $(pwd) && bash experiments/code/{slug}/run.sh 2>&1 | tee logs/exp-{slug}.log"
   ```
3. Обновить `wiki/experiments/{slug}.md`:
   - status: `running`
   - run_log: `logs/exp-{slug}.log`
4. **Оценить время выполнения** и записать в frontmatter:
   Оценка по `setup.hardware` (модель/число GPU), `setup.model` (число параметров), `setup.dataset` (масштаб):

   | Типовой сценарий | Оценочный диапазон |
   |-----------------|-----------------|
   | Один GPU + маленький датасет (CIFAR / небольшой NLP-бенчмарк) | 0,5 – 3 часа |
   | Один A100 + средний датасет (ImageNet / GLUE) | 4 – 12 часов |
   | Несколько GPU или дообучение крупной модели (≥7B) | 8 – 48 часов |

   ```bash
   python3 tools/research_wiki.py set-meta \
     wiki/experiments/{slug}.md started "{YYYY-MM-DDTHH:MM}"
   python3 tools/research_wiki.py set-meta \
     wiki/experiments/{slug}.md estimated_hours {N}
   ```
5. Дописать в лог:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "exp-run | deployed {slug} | env: local | session: exp-{slug} | eta: {N}h"
   ```

#### Удалённый режим (`--env remote`)

**Предусловие**: пользователь настроил `config/server.yaml`.

1. **Подтвердить связность**: `python3 tools/remote.py status`
   - Если недоступен → сообщить об ошибке и предложить проверить `config/server.yaml`
2. **Найти свободный GPU**: `python3 tools/remote.py gpu-status`
   - Если свободных GPU нет → показать загрузку каждого GPU, предложить подождать
3. **Синхронизировать код**: `python3 tools/remote.py sync-code`
4. **Установить зависимости** (первый раз или если requirements поменялись): `python3 tools/remote.py setup-env`
5. **Запустить удалённый эксперимент**:
   ```bash
   python3 tools/remote.py launch \
     --name "exp-{slug}" \
     --cmd "bash experiments/code/{slug}/run.sh" \
     --gpu {gpu_index}
   ```
6. Обновить frontmatter `wiki/experiments/{slug}.md` — все поля ниже уже существуют (пустыми), потому что `/exp-design` записал полный шаблон CLAUDE.md:
   ```bash
   # Скалярные поля верхнего уровня — через set-meta
   python3 tools/research_wiki.py set-meta wiki/experiments/{slug}.md status running
   python3 tools/research_wiki.py set-meta wiki/experiments/{slug}.md run_log "logs/exp-{slug}.log"
   ```

   Вложенный блок `remote:` через `set-meta` не обновляется (`set-meta` работает только со скалярными полями верхнего уровня). Использовать инструмент `Edit` напрямую, чтобы заменить пять пустых значений подполей на месте. Заранее существующий блок в файле выглядит так:
   ```yaml
   remote:
     server: ""
     gpu: ""
     session: ""
     started: ""
     completed: ""
   ```
   Сделать пять вызовов `Edit` (по одному на подполе), чтобы выставить `server`, `gpu`, `session`, `started`. Оставить `completed: ""` — это поле заполняет Phase 4. Если блока `remote:` в файле нет — значит `/exp-design` не записал полный шаблон CLAUDE.md; остановиться и сообщить об ошибке, а не пытаться дописать блок здесь (дозапись сломает канонический порядок и порушит будущие правки).

7. **Оценить время выполнения** и записать в frontmatter (та же логика оценки, что и в локальном режиме):
   ```bash
   python3 tools/research_wiki.py set-meta \
     wiki/experiments/{slug}.md started "{YYYY-MM-DDTHH:MM}"
   python3 tools/research_wiki.py set-meta \
     wiki/experiments/{slug}.md estimated_hours {N}
   ```
8. Дописать в лог:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "exp-run | deployed {slug} | env: remote | server: {host} | gpu: {gpu} | eta: {N}h"
   ```

**Вывести DEPLOY_REPORT в терминал**:

```markdown
# Deploy Report: {experiment title}

### Status: DEPLOYED ✅

- Session: exp-{slug}
- Environment: local | remote ({host} GPU {gpu})
- Log file: logs/exp-{slug}.log
- Code: experiments/code/{slug}/
- Estimated: ~{N}h (expected completion: {YYYY-MM-DD HH:MM})

### Next Steps

1. Monitor progress: `/exp-status`
2. Check this experiment: `/exp-run {slug} --collect`
3. In /research pipeline: progress saved to wiki/outputs/pipeline-progress.md

### Quick Commands
```bash
# Local: check if still running
screen -ls | grep exp-{slug}

# Local: tail log
tail -f logs/exp-{slug}.log
```
```

---

### Режим Collect (`--collect` или `--check`, status == running)

**Phase 3: мониторинг / проверка статуса запуска**

1. **Прочитать информацию о развёртывании**: из frontmatter `wiki/experiments/{slug}.md` взять окружение (local или remote) и имя сессии.

2. **Проверить, жив ли процесс**:
   - **Local**: `screen -ls | grep exp-{slug}`
   - **Remote**: `python3 tools/remote.py check --name "exp-{slug}"`, разобрать поле `alive`

3. **Если эксперимент ещё идёт (alive == true)**:
   - Подтянуть свежие логи:
     - Local: `tail -30 logs/exp-{slug}.log`
     - Remote: `python3 tools/remote.py tail-log --name "exp-{slug}" --lines 30`
   - **Поиск аномалий**:
     - NaN в loss: ищем `loss: nan`
     - OOM: `CUDA out of memory`
     - Traceback: трассировка исключения Python
     - Inf в loss: `loss: inf`
   - **Попытка автоматической починки** (если найдена аномалия, не более 1 попытки):
     - NaN/расходящийся loss → продолжить с последнего чекпоинта, снизить learning rate
     - OOM → уменьшить batch size, перезапустить
   - **Вывести отчёт о прогрессе** (wiki не менять, только репорт):
     ```
     Experiment {slug}: RUNNING
     Progress: step {N} / epoch {E}
     Latest metric: {metric} = {value}
     Anomalies: {none | NaN detected | ...}
     Estimated remaining: ~{N} hours
     Run `/exp-status` to monitor all running experiments.
     ```
   - **Вернуться** (Phase 4 не выполнять)

4. **Если эксперимент закончился (alive == false / сессии нет)**:
   - Идти в Phase 4

**Phase 4: сбор результатов**

1. **Скачать удалённые результаты** (только в remote-режиме):
   ```bash
   python3 tools/remote.py pull-results \
     --remote-path "results/{slug}/" \
     --local-path "./results/{slug}/"

   python3 tools/remote.py pull-results \
     --remote-path "logs/exp-{slug}.log" \
     --local-path "./logs/"
   ```

2. **Проверить наличие файлов результатов**: `results/{slug}/seed_*.json`

3. **Разобрать результаты**:
   - Прочитать файлы результатов (JSON)
   - Посчитать среднее ± стандартное отклонение по каждой метрике (по сидам)
   - Сравнить с baseline, посчитать дельту улучшения

4. **Обновить страницу эксперимента** `wiki/experiments/{slug}.md`:
   - status: `completed`
   - outcome: `succeeded` / `failed` / `inconclusive`
     - succeeded: все критерии успеха выполнены
     - failed: ключевые метрики не достигли цели
     - inconclusive: смешанные результаты или слишком большой разброс
   - key_result: одно предложение о ключевом выводе
   - date_completed: сегодняшняя дата
   - Заполнить раздел `## Results`: полная таблица результатов
   - Заполнить раздел `## Analysis`: предварительный анализ
   - Если remote-режим: обновить таймстамп `remote.completed`

5. **Дописать в лог**:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "exp-run | completed {slug} | outcome: {outcome} | key: {key_result}"
   ```

6. **Вывести RUN_REPORT в терминал**:
   ```markdown
   # Run Report: {experiment title}

   ## Outcome: {succeeded / failed / inconclusive}

   ## Results
   | Metric | Baseline | Ours (mean±std) | Δ |
   |--------|----------|-----------------|---|
   | {metric} | {baseline-value} | {mean}±{std} | +{delta} |

   ## Key Finding
   {key_result}

   ## Next Steps
   - Run `/exp-eval {slug}` to update the linked idea in wiki
   - {if succeeded: proceed to next experiment in plan}
   - {if failed: analyze failure, consider /exp-design revision}
   ```

---

### Режим Full (`--full`, status == planned)

Выполнить все 4 фазы подряд (Phase 1 → Phase 2 → Phase 3 → Phase 4), не возвращаясь.

Когда применять: быстрые локальные эксперименты на CPU/GPU, заканчивающиеся за минуты (sanity-проверки, проверки на игрушечном датасете и т.п.).

В Phase 3 вместо проверки «ещё идёт ли?» ждать, пока screen-сессия фактически завершится, прежде чем выполнить Phase 4:
```bash
# Ждём, пока сессия закроется (опрос)
while screen -ls | grep -q "exp-{slug}"; do
  sleep 30
done
# Сессии нет, переходим к Phase 4
```

---

## Constraints

- **Режим deploy принимает только эксперименты со статусом `planned`**: если статус `running` — направить в `--collect`; если `completed` — отказаться
- **Режим collect принимает только эксперименты со статусом `running`**: если статус `planned` — направить сначала развернуть; если `completed` — сообщить, что уже завершён
- **Режим collect: пока alive — wiki не писать**: только репортить прогресс, никакие файлы wiki не менять
- **Код кладётся в `experiments/code/{slug}/`**: не писать в корень проекта или куда-либо ещё
- **Не обновлять статус связанной идеи**: результаты эксперимента пишутся только в страницы `experiments/`; обновлять идею — задача `/exp-eval`
- **Sanity-check обязан пройти**: провал sanity в Phase 1 блокирует развёртывание (если только пользователь явно не переопределит)
- **Результаты обязательно сохраняются**: все результаты — JSON в `results/{slug}/seed_{N}.json`
- **Результаты по нескольким сидам — через среднее**: сообщать `mean ± std`, а не результат одного запуска
- **Рёбра графа тут не создаются**: рёбра `tested_by` создал `/exp-design`
- **Авто-починка ограничена 1 попыткой**: чтобы не было бесконечных циклов перезапуска

## Error Handling

- **Эксперимент не найден**: попросить пользователя проверить slug, перечислить кандидатов в `wiki/experiments/` (статус `planned` или `running`)
- **Режим deploy, но статус == running**: подсказать «уже запущен — используйте `/exp-run {slug} --collect` для проверки статуса»
- **Режим collect, но статус == completed**: подсказать «уже завершён — запустите `/exp-eval {slug}` напрямую»
- **GPU недоступен**: сообщить об ошибке, предложить `--env remote` или дождаться освобождения GPU
- **Review LLM недоступен** (в режиме `--review`): пропустить ревью кода, отметить «unreviewed» в DEPLOY_REPORT
- **Sanity-check не прошёл**: сообщить детальную ошибку, попробовать одну автоматическую починку, при повторном провале остановиться и предложить ручную отладку
- **Не удалось подключиться удалённо**: сообщить ошибку SSH, предложить проверить настройки подключения и `config/server.yaml`
- **Файлы результатов отсутствуют** (режим collect): сообщить, у каких сидов нет результатов; обобщать имеющиеся как обычно; если успешных сидов меньше 2 — пометить `inconclusive`
- **Эксперимент упал** (в режиме collect обнаружен traceback): включить в отчёт информацию о падении и направления возможной починки
- **Таймаут ожидания в режиме `--full`**: если screen-сессия живёт дольше 2× от оценочного времени, предупредить пользователя, но не закрывать насильно

## Dependencies

### Skills (через инструмент Skill)
- Прямых вызовов суб-навыков нет

### Tools (через Bash)
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог
- `python3 tools/remote.py <command>` — удалённые операции (`status`, `gpu-status`, `sync-code`, `setup-env`, `launch`, `check`, `tail-log`, `pull-results`)
- `nvidia-smi` — состояние локального GPU
- `screen` — управление локальными фоновыми процессами

### Configuration
- `config/server.yaml` — конфиг удалённого сервера (нужен только с `--env remote`)

### MCP Servers
- `mcp__llm-review__chat` — ревью кода в Phase 1 (опционально, с `--review`)

### Claude Code Native
- `Read` — читать страницы wiki и файлы логов
- `Write` — писать код эксперимента в `experiments/code/{slug}/`
- `Bash` — выполнять команды развёртывания, мониторить процессы

### Called by
- `/research` Stage 3a (режим deploy) и Stage 3c (режим collect)
- `/exp-status --collect-ready` (режим collect)
- Прямой вызов пользователем
