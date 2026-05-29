---
description: Посмотреть статус всех запущенных экспериментов; опционально автоматически собрать завершённые эксперименты и продвинуть конвейер дальше
argument-hint: "[--pipeline <slug>] [--collect-ready] [--auto-advance]"
---

# /exp-status

> Единая точка входа для мониторинга статуса экспериментов.
> Сканирует все эксперименты со статусом `running`, делает «живую» проверку по каждому (screen-сессия / SSH)
> и выводит таблицу статусов (alive / anomaly / completed), чтобы подсказать пользователю следующий шаг.
>
> При совместном использовании с `/research --auto` работает как периодический «надсмотрщик», запланированный через CronCreate:
> когда все эксперименты конвейера завершены, автоматически запускает `/research --start-from stage4`.

## Inputs

- Без аргументов (по умолчанию): проверить все эксперименты со статусом `running`, вывести таблицу статусов
- `--pipeline <slug>` (опционально): проверять только эксперименты, относящиеся к указанному конвейеру; дополнительно вывести общий прогресс конвейера
- `--collect-ready` (опционально): автоматически вызвать `/exp-run --collect` для всех экспериментов, у которых сессия уже завершилась
- `--auto-advance` (опционально, требует `--pipeline <slug>`): если у всех экспериментов конвейера статус `completed`,
  автоматически запустить `/research --start-from stage4`, не дожидаясь пользователя

## Outputs

- **Отчёт о статусе** (вывод в терминал, во всех режимах): список экспериментов в состояниях running / anomaly / completed
- `wiki/experiments/{slug}.md` — обновляется (outcome/key_result/status), когда `--collect-ready` запускает Phase 4
- `wiki/outputs/pipeline-progress.md` — `--auto-advance` меняет `current_stage` → `stage4` (это делает изнутри `/research --start-from stage4`)
- `wiki/log.md` — дописана запись о проверке статусов

## Wiki Interaction

### Reads
- `wiki/experiments/*.md` — `status`, frontmatter `remote` (server/session/started), `date_planned`
- `wiki/outputs/pipeline-progress.md` — в режиме `--pipeline` определяет целевые эксперименты и `monitoring_cron_id`

### Writes
- `wiki/experiments/{slug}.md` — обновляется через `/exp-run --collect` в режиме `--collect-ready`
- `wiki/outputs/pipeline-progress.md` — обновляется в `/research`, когда `--auto-advance` запускает Stage 4
- `wiki/log.md` — дописана запись о проверке статусов

### Graph edges created
- Никаких (записи результатов, опосредованно вызванные через `/exp-run --collect`, новых рёбер не создают)

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень wiki-проекта (каталог, содержащий `wiki/`, `raw/`, `tools/`).

### Шаг 1: собрать список целевых экспериментов

1. **Определить область проверки**:
   - Если задан `--pipeline <slug>`:
     - Прочитать `wiki/outputs/pipeline-progress.md`, извлечь список slug из поля `stage3a_deployed`
     - Если файла нет или slug не совпадает — сообщить ошибку, предложить сначала запустить `/research` или указать вручную
   - Иначе:
     - Через Glob просканировать `wiki/experiments/*.md`, отфильтровать по `status == running`

2. **Если запущенных экспериментов нет**:
   - Напечатать дружелюбное сообщение:
     ```
     No running experiments found.
     - To start an experiment: /exp-run <slug>
     - To see all experiments: check wiki/experiments/
     ```
   - Вернуться

### Шаг 2: проверить статус каждого эксперимента

Для каждого целевого эксперимента — параллельно (или последовательно):

1. **Прочитать страницу эксперимента**: из `wiki/experiments/{slug}.md` взять:
   - блок `remote` (если есть, эксперимент удалённый)
   - путь `run_log`
   - `started` (из `remote.started` или `date_planned`, для расчёта прошедшего времени)
   - окружение развёртывания (есть блок `remote` → remote, иначе → local)

2. **Проверить статус процесса**:
   - **Local**: `screen -ls | grep "exp-{slug}"`
     - Вывод есть → `alive: true`
     - Вывода нет → `alive: false` (сессии нет)
   - **Remote**: `python3 tools/remote.py check --name "exp-{slug}"`
     - Разобрать JSON: `alive`, `last_lines`, `anomalies`

3. **Если alive == true**:
   - Подтянуть свежие логи (не более 20 строк):
     - Local: `tail -20 {run_log}`
     - Remote: использовать `last_lines` из ответа команды `check`
   - Извлечь последнюю метрику (loss, accuracy, step и т.п. — grep по последней строке с метрикой)
   - Поискать аномалии (NaN/OOM/Traceback/Inf): использовать поле `anomalies` из `remote.py check` (remote) или ручной grep (local)
   - Посчитать прошедшее время (текущее время − `started`)
   - Классифицировать как: `running` или `anomaly`

4. **Если alive == false**:
   - Классифицировать как: `completed_pending_collect` (сессии нет, но статус в wiki ещё `running`)
   - Если статус в wiki уже `completed` — классифицировать как `collected`

5. **Свести результаты**: построить словарь `{slug: {state, elapsed, latest_metric, anomalies}}`

### Шаг 3: напечатать отчёт о статусе

```markdown
# Experiment Status — {YYYY-MM-DD HH:MM}

### 🔄 Running ({N})
| Experiment | Elapsed | Latest | Env |
|-----------|---------|--------|-----|
| [[exp-foo-baseline]] | 2.3h | loss: 0.42 | local |
| [[exp-foo-validation]] | 1.1h | step: 1200 | remote (gpu1) |

### ⚠️ Anomaly Detected ({N})
| Experiment | Elapsed | Issue | Action |
|-----------|---------|-------|--------|
| [[exp-foo-ablation]] | 0.8h | NaN loss at step 500 | Run `/exp-run exp-foo-ablation --collect` to inspect |

### ✅ Completed — Pending Collect ({N})
| Experiment | Finished (estimate) |
|-----------|---------------------|
| [[exp-foo-sanity]] | session gone |

### 📦 Already Collected ({N})
| Experiment | Outcome |
|-----------|---------|
| [[exp-foo-old]] | succeeded |

---
### Actions
```bash
# Collect all completed experiments at once:
/exp-status --collect-ready

# Collect a specific experiment:
/exp-run exp-foo-sanity --collect

# Pipeline progress (if in /research):
/exp-status --pipeline {pipeline-slug}
```
```

Дописать в лог:
```bash
python3 tools/research_wiki.py log wiki/ \
  "exp-status | running: {N}, anomaly: {M}, pending-collect: {K}"
```

### Шаг 4: авто-сбор `--collect-ready` (если задан)

Для каждого эксперимента в состоянии `completed_pending_collect` вызвать `/exp-run --collect`:

```
Skill: exp-run
Args: "{slug} --collect"
```

Собирать завершённые эксперименты по очереди (не параллельно, чтобы не было одновременной записи в wiki).

После завершения всех сборов — повторно вывести обновлённый отчёт о статусе.

### Шаг 5: продвижение конвейера `--auto-advance` (если заданы и `--pipeline`, и `--auto-advance`)

1. **Проверить условие завершения конвейера**:
   - Прочитать список `stage3a_deployed` из `wiki/outputs/pipeline-progress.md`
   - Проверить статус каждой страницы `wiki/experiments/{slug}.md`
   - **Условие выполнено**: у всех экспериментов status == `completed`

2. **Если условие не выполнено** (часть экспериментов ещё идёт или ждёт сбора):
   - Напечатать текущий прогресс: `Pipeline {slug}: {M}/{N} experiments completed`
   - Вернуться (не продвигать)
   - Cron сработает снова через 30 минут

3. **Если условие выполнено (все эксперименты завершены)**:

   a. **Напечатать уведомление и запустить Stage 4**:
   - Напечатать:
     ```
     ✅ All experiments completed for pipeline {slug}!
     Advancing to Stage 4 (Verdict & Iteration)...
     ```
   - Дописать в лог:
     ```bash
     python3 tools/research_wiki.py log wiki/ \
       "exp-status | pipeline {slug}: all experiments done, advancing to stage4"
     ```
   - Запустить следующую стадию:
     ```
     Skill: research
     Args: "--start-from stage4"
     ```

## Constraints

- **Только чтение в режиме без `--collect-ready`**: без `--collect-ready` файлы wiki не менять
- **`--auto-advance` требует `--pipeline`**: использовать `--auto-advance` в одиночку нельзя — сообщить об ошибке
- **Проверки статуса должны быть не блокирующими**: каждая проверка эксперимента должна укладываться быстро (одна SSH-проверка или `screen -ls`)
- **Аномалии автоматически не чинить**: `/exp-status` только репортит аномалии; чинить — задача пользователя через `/exp-run --collect`
- **`pipeline-progress.md` обязан существовать**: в режиме `--pipeline` при отсутствии файла — ошибка

## Error Handling

- **Запущенных экспериментов нет**: напечатать дружелюбное сообщение, не ошибку; дать подсказки по следующим шагам
- **`--pipeline`, но `pipeline-progress.md` не существует**: сообщить ошибку «Pipeline progress file not found. Run `/research <direction>` first or check wiki/outputs/»
- **`--auto-advance` без `--pipeline`**: сообщить ошибку «--auto-advance requires --pipeline <slug>»
- **Подключение по SSH упало** (удалённый эксперимент): пометить этот эксперимент как `check_failed`, отметить в отчёте, продолжить проверять остальные
- **`screen -ls` ничего не вернул**: не значит, что эксперимент упал — может быть небольшая задержка; пометить как `completed_pending_collect`
- **`/exp-run --collect` упал** (режим `--collect-ready`): зафиксировать сбой, продолжить сбор остальных, отчитаться обо всех сбоях в конце

## Dependencies

### Skills (через инструмент Skill)
- `/exp-run` — вызов фазы collect в режиме `--collect-ready`
- `/research` — запуск Stage 4 через `--auto-advance`

### Tools (через Bash)
- `python3 tools/remote.py check --name "exp-{slug}"` — проверка статуса удалённого эксперимента
- `python3 tools/remote.py tail-log --name "exp-{slug}" --lines 20` — подтянуть удалённые логи
- `python3 tools/research_wiki.py set-meta <path> <field> <value>` — обновить pipeline-progress
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог
- `screen -ls` — статус локальных процессов
- `tail -20 {log}` — подтянуть локальные логи

### Claude Code Native
- `Read` — читать страницы экспериментов и pipeline-progress
- `Write` — обновлять статус pipeline-progress
- `Glob` — сканировать `wiki/experiments/*.md`
- `Bash` — `screen`/`tail` и прочие системные команды
- `Skill` — вызывать `/exp-run --collect` и `/research`

### Called by
- Расписание CronCreate (создаётся в `/research --auto` Stage 3b: срабатывает раз в 30 минут)
- Прямой вызов пользователем
- `/research` Stage 3b (в интерактивном режиме — как подсказка пользователю)
