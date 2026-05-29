---
description: Интерактивная настройка API-ключей — читает текущее состояние .env и проводит вас через настройку Semantic Scholar, DeepXiv и Review LLM
---

# /setup

> Проводит вас через настройку необязательных API-ключей ΩmegaWiki.
> Читает текущий `.env`, показывает, что настроено и что нет, и помогает настроить
> каждый ключ с понятным объяснением, что он делает и как его получить.
> Безопасно запускать повторно — обновляются только те ключи, которые вы выберете.

## Inputs

- Аргументы не требуются
- Читает: `.env` (текущее состояние конфигурации)
- Читает: `config/setup-guide.md` (справочник, что делает каждый ключ)

## Outputs

- Обновлённый `.env` с заново настроенными ключами
- Резюме текущего статуса конфигурации

## Wiki Interaction

### Reads
- Ничего (setup запускается до того, как wiki может существовать)

### Writes
- Ничего (не трогает wiki)

## Workflow

### Шаг 1: прочитать справочник конфигурации

Прочитать `config/setup-guide.md` — туда вынесен полный справочник по всем настраиваемым ключам:
что делает каждый, какие навыки его используют, как получить и какое поведение при его отсутствии.

### Шаг 2: определить текущее окружение

Выполнить, чтобы понять, что уже настроено:

```bash
python3 -c "
import sys, os
sys.path.insert(0, 'tools')
try:
    import _env
except Exception:
    pass
keys = {
    'SEMANTIC_SCHOLAR_API_KEY': 'Semantic Scholar',
    'DEEPXIV_TOKEN':            'DeepXiv',
    'LLM_API_KEY':              'Review LLM (API key)',
    'LLM_BASE_URL':             'Review LLM (base URL)',
    'LLM_MODEL':                'Review LLM (model)',
}
for k, label in keys.items():
    v = os.environ.get(k, '').strip()
    print(f'SET:{k}' if v else f'UNSET:{k}')
"
```

Также определить состояние Python-окружения и `.venv`:
```bash
ls .venv/ 2>/dev/null && echo "venv:present" || echo "venv:absent"
python3 --version
```

### Шаг 3: показать статус конфигурации

Показать пользователю понятное резюме, сгруппированное по статусу:

```
ΩmegaWiki Configuration Status
================================
✓  ANTHROPIC_API_KEY      — managed by Claude Code (claude login)

Recommended:
✗  Semantic Scholar        — not set  (citation expansion 3x slower — get free key)

Optional:
✗  DeepXiv                 — not set  (semantic search unavailable)
✗  Review LLM              — not set  (cross-model review unavailable)
```

Спросить: «Что хотите настроить? (Любой пункт можно пропустить.)»

### Шаг 4: настроить каждый ключ (по выбору пользователя)

Для каждого ключа, который пользователь хочет настроить, использовать соответствующий под-поток ниже.
Перед записью в `.env` всегда просить подтверждение.

---

#### 4a: API-ключ Semantic Scholar

**Пояснение**: «Semantic Scholar даёт данные цитирований и поиск статей.
Используется в /ingest, /init, /novelty, /ideate. Бесплатный.
**Рекомендуется** — без него /init работает в 3 раза медленнее, а расширение цепочки цитирований сильно менее эффективно.»

**Как получить**: «Зайти на https://www.semanticscholar.org/product/api, нажать ‘Get API Key’. Это бесплатно.»

**Спросить**: «Есть API-ключ Semantic Scholar? (вставить или ‘skip’)»

**Если дан**, записать в `.env`:
```python
# Прочитать текущий .env, обновить или дописать SEMANTIC_SCHOLAR_API_KEY=<value>
```
Использовать инструмент Edit для обновления `.env`:
- Если строка `SEMANTIC_SCHOLAR_API_KEY=` уже есть (даже пустая) — заменить
- Иначе дописать `SEMANTIC_SCHOLAR_API_KEY=<value>`

---

#### 4b: токен DeepXiv

**Пояснение**: «DeepXiv включает семантический поиск статей, AI-резюме статей (TLDR)
и обнаружение трендовых работ. Используется в /daily-arxiv, /novelty, /ideate, /ingest, /init.
Без него навыки падают на arXiv RSS + Semantic Scholar — всё продолжает работать.»

**Предложить три варианта**:
1. **Авторегистрация** (рекомендуется, бесплатно, мгновенно): прогнать регистрацию инлайн
2. **Вставить готовый токен**: пользователь даёт свой токен
3. **Пропустить**: настроить позже

**Для варианта 1 — авторегистрация**, выполнить:
```bash
python3 -c "
import sys, json
from uuid import uuid4
try:
    import requests
except ImportError:
    print('ERROR: requests not installed', file=sys.stderr)
    sys.exit(1)

suffix = uuid4().hex[:10]
payload = {
    'sdk_secret': 'UuZp0i83svQU7_naUEexczc-X3NWv7lvNkD8e3sPyng',
    'name': f'deepxiv_{suffix}',
    'email': f'{suffix}@example.com',
}
try:
    resp = requests.post('https://data.rag.ac.cn/api/register/sdk', json=payload, timeout=30)
    resp.raise_for_status()
    result = resp.json()
except Exception as e:
    print(f'ERROR: {e}', file=sys.stderr)
    sys.exit(1)

if not result.get('success'):
    print(f'ERROR: {result.get(\"message\", \"unknown\")}', file=sys.stderr)
    sys.exit(1)

token = result.get('data', {}).get('token', '')
daily_limit = result.get('data', {}).get('daily_limit', 1000)
if not token:
    print('ERROR: no token in response', file=sys.stderr)
    sys.exit(1)

print(token)
print(f'daily_limit:{daily_limit}', file=sys.stderr)
"
```
stdout → значение токена; stderr → человекочитаемый статус (не подавлять, отдавать наверх).

Если регистрация прошла, записать токен в `.env`. Если упала — показать ошибку и
предложить вставить токен вручную.

---

#### 4c: Review LLM

**Пояснение**: «Review LLM подключает ΩmegaWiki ко второй AI-модели для независимого
состязательного ревью. Используется в /review, /novelty, /ideate, /paper-plan, /paper-draft,
/rebuttal, /refine, /exp-eval, /exp-design и для рекомендаций в /daily-arxiv.
Работает с любым OpenAI-совместимым API.
Без него навыки пропускают шаг кросс-модельного ревью (всё продолжает работать).»

**Показать таблицу провайдеров** из `config/setup-guide.md` (раздел Key 3).

**Уточнить, что значит ‘OpenAI-совместимый’**, если пользователь спрашивает: любой API, принимающий
`POST /chat/completions` с `{"model": "...", "messages": [...]}` в формате OpenAI.

**Спросить**:
1. `LLM_BASE_URL` — например, `https://api.deepseek.com/v1`
2. `LLM_API_KEY` — API-ключ соответствующего провайдера
3. `LLM_MODEL` — имя модели, например, `deepseek-chat`

**Проверить формат**: базовый URL должен начинаться с `http://` или `https://` и заканчиваться на `/v1`
(или похожий путь). Если выглядит неправильно — попросить подтверждение до записи.

**Записать все три** в `.env` после подтверждения пользователя.

**После записи**: напомнить пользователю, что MCP-сервер Review LLM стартует вместе с Claude Code
и читает `.env` в этот момент — изменения вступят в силу только после перезапуска Claude Code.

---

#### 4d: категории arXiv (только если пользователь спросит)

У этого ключа разумное значение по умолчанию (`cs.LG,cs.CV,cs.CL,cs.AI,stat.ML`). Настраивать его
только если пользователь явно об этом просит или его область исследований явно за пределами ML/AI.

---

### Шаг 5: проверить конфигурацию

После того как пользователь закончит настройку, прогнать проверку из `config/setup-guide.md`:

```bash
python3 -c "
import sys, os
sys.path.insert(0, 'tools')
try:
    import _env
except Exception:
    pass
keys = ['SEMANTIC_SCHOLAR_API_KEY', 'DEEPXIV_TOKEN', 'LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL']
for k in keys:
    v = os.environ.get(k, '').strip()
    print(f'SET   {k}' if v else f'UNSET {k}')
"
```

Показать финальное резюме. Для ключей, которые так и не настроены, кратко напомнить, что они
открывают, и что пользователь может в любой момент запустить `/setup` ещё раз.

### Шаг 6: следующие шаги

Если это свежая установка (нет каталога `wiki/`):
```
Configuration done. Next:
  • Put your own papers in raw/papers/ (.tex or .pdf)
  • Optional: add intent notes to raw/notes/ and saved pages to raw/web/
  • /init and direct local /ingest will manage generated inputs under raw/discovered/ and raw/tmp/
  • Run: /init [your-research-topic]
```

Если `wiki/` уже существует:
```
Configuration updated. Restart Claude Code for Review LLM changes to take effect.
```

## Constraints

- **Никогда не перезаписывать существующие непустые значения** без подтверждения пользователя
- **Никогда не показывать полное значение ключа** в выводе — показывать только первые 8 символов + `...`
- **Писать только в `.env`** — никогда в `~/.env` или другие места
- **Никаких чтений и записей в wiki** — этот навык работает до того, как wiki может существовать
- **Корректное «skip»**: если пользователь говорит «пропустить всё» — показать сводку статуса и аккуратно выйти

## Error Handling

- **`.env` не найден**: сообщить пользователю, что `setup.sh` ещё не запускался. Предложить создать `.env` из `.env.example`:
  ```bash
  cp config/.env.example .env
  ```
  Затем продолжить настройку.

- **`config/setup-guide.md` не найден**: продолжать, опираясь напрямую на этот SKILL.md.

- **Регистрация DeepXiv падает** (сетевая ошибка, ошибка сервера): чётко показать сообщение об ошибке,
  предложить вставить токен вручную или пропустить.

- **Проблема с Python-окружением** (`tools/_env.py` не найден): отметить, что `.venv` может быть не активна,
  но всё равно прочитать `.env` напрямую через shell или Python I/O для проверки состояния.

## Dependencies

### Tools (via Bash)
- `python3 -c "import _env; ..."` — прочитать текущее состояние `.env`
- `python3 -c "import requests; ..."` — HTTP-вызов авторегистрации DeepXiv

### Files Read
- `config/setup-guide.md` — полный справочник по всем настраиваемым ключам
- `.env` — текущая конфигурация (чтение + запись)

### Files Written
- `.env` — обновляется заново настроенными ключами (через инструмент Edit)

### Нет MCP-серверов, нет wiki, нет вызовов внешних навыков
