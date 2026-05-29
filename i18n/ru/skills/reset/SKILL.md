---
description: Сбросить состояние wiki до чистого каркаса по областям (wiki / raw / log / checkpoints / all). Полезно во время разработки или для беспечного перезапуска после неудачной настройки.
argument-hint: "--scope wiki|raw|log|checkpoints|all"
---

# /reset

> Сбрасывает wiki до чистого каркаса по областям. Предназначен для итераций при разработке и восстановления после неудачной настройки — это не штатная операция.

## Trigger

Ручной вызов: `/reset --scope wiki` / `--scope raw` / `--scope log` / `--scope checkpoints` / `--scope all`. Несколько областей можно комбинировать через запятую: `--scope wiki,log`.

## Inputs

- `--scope` *(обязательный)*: одно из
  - `wiki` — удалить все `*.md` под `wiki/<entity>/` и `wiki/outputs/`, плюс `wiki/index.md`, `wiki/log.md` и файлы `wiki/graph/`. Сохраняет `.gitkeep` и `wiki/CLAUDE.md`.
  - `raw` — удалить всё под `raw/papers/`, `raw/discovered/`, `raw/tmp/`, `raw/notes/`, `raw/web/` (кроме `.gitkeep`).
  - `log` — сбросить `wiki/log.md` к пустому заголовку.
  - `checkpoints` — очистить состояние батчей через `research_wiki.py checkpoint-clear`.
  - `all` — все области выше.

## Outputs

- Очищенные/сброшенные файлы на диске.
- Сводка в консоль по удалённым и сброшенным файлам.

## Wiki Interaction

### Reads
- Все `wiki/<entity>/*.md` (чтобы перечислить план удаления).
- `raw/<sub>/*` (чтобы перечислить удаления из raw).

### Writes
- Удаляет `wiki/<entity>/*.md` (сохраняет `.gitkeep`).
- Перезаписывает `wiki/index.md`, `wiki/graph/*`, опционально `wiki/log.md`.
- Удаляет `raw/<sub>/*` (кроме `.gitkeep`).

## Workflow

**Предусловия**: рабочий каталог содержит `wiki/`, `tools/`. Задать `WIKI_ROOT=wiki/`.

### Шаг 1: построить план удаления (dry-run, без изменений)

```bash
python3 tools/reset_wiki.py --scope <scope>
```

Команда печатает JSON-план со списком всех файлов, которые были бы удалены или сброшены, **ничего не меняя**. Показать план пользователю, сгруппированным по областям (каталоги сущностей wiki, подкаталоги raw, log, checkpoints).

### Шаг 2: подтвердить у пользователя

Распечатать сводку плана и спросить явное подтверждение:

```
About to delete N files and reset M files. Continue? [y/N]
```

Если пользователь отказывает — выйти. **Никогда не действовать без явного одобрения** — `/reset` разрушителен, и удаления в `raw/` не отслеживаются git.

### Шаг 3: выполнить

```bash
python3 tools/reset_wiki.py --scope <scope> --yes
```

Инструмент печатает JSON-отчёт о статусе (`{deleted_files, reset_files}`).

### Шаг 4: запись в лог (если область `log` не сбрасывалась)

Если выполненная область не включала `log` — дописать запись в лог, чтобы будущие сессии видели, что сброс был:

```bash
python3 tools/research_wiki.py log wiki/ "reset | scope: <scope>"
```

### Шаг 5: отчёт

Распечатать результат и предложить следующие шаги:

```
## Reset complete — scope: <scope>

Deleted: N files
Reset:   M files

Next steps:
- /init       — bootstrap wiki from raw/
- /prefill    — seed foundational background
- /ingest     — add a single source manually
```

## Constraints

- **Подтверждение перед разрушительным действием**: никогда не вызывать `--yes`, не показав план и не спросив пользователя.
- **Сохраняются**: заглушки `.gitkeep`, `wiki/CLAUDE.md`, `.claude/` (навыки не трогаются никогда).
- **Удаления в `raw/` необратимы**: PDF-файлов нет в истории git. Предупреждать пользователя перед выполнением областей `raw` или `all`.
- **`/reset` не трогает `tools/`, `mcp-servers/`, `i18n/`, `.env` и состояние git.**
- **Область обязательна**: действия по умолчанию нет (`/reset` без флага спрашивает область, а не угадывает).

## Error Handling

- **Неизвестная область**: распечатать допустимые области и выйти с ненулевым кодом.
- **Каталог wiki отсутствует**: сообщить и предложить прогнать `/init`.
- **Сбой `checkpoint-clear`**: записать предупреждение в лог, но не валить другие области.

## Dependencies

### Tools (via Bash)
- `python3 tools/reset_wiki.py --scope <scope> [--yes] [--project-root .]` — детерминированный разрушительный помощник
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог
- `reset_wiki.py` очищает `wiki/.checkpoints/*.json` напрямую для области `checkpoints` (без CLI-диспатча — подкоманда `checkpoint-clear` требует конкретного `task_id`, тогда как семантика `/reset --scope checkpoints` — «очистить всё»)
