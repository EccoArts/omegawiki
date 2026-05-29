---
description: Запустить или настроить ежедневную ленту рекомендаций arXiv. Используется для разовых рекомендаций по свежим статьям, настройки/статуса/отключения расписания в GitHub Actions, email-дайджестов и явного auto-ingest с высокой уверенностью через /ingest.
argument-hint: "[setup|status|disable] [--mode inform|auto-ingest] [--hours 24] [--categories <cat...>] [--max-recommendations 10] [--max-auto-ingest 1] [--send-email true|false]"
---

# /daily-arxiv

> Запустить или настроить ежедневную ленту рекомендаций статей. Голый `/daily-arxiv` означает «прогнать сегодняшний цикл рекомендаций прямо сейчас»; GitHub Actions — это только планировщик «без пригляда» (cron — расписание по расписанию), который запускает тот же самый конвейер.

Подключать справочники только когда они нужны:

- `references/recommendation-and-ingest-policy.md` — доказательства, схема решения LLM, фильтр по уверенности и страховки для auto-ingest
- `references/automation-scaffold.md` — поведение setup/status в GitHub Actions, секреты, артефакты и режимы отказа

## Commands

- `/daily-arxiv`: прогнать разовый цикл рекомендаций прямо сейчас. Если `config/daily-arxiv.yml` отсутствует — вывести разумные значения по умолчанию из wiki и продолжить.
- `/daily-arxiv setup`: создать или починить `config/daily-arxiv.yml` из `config/daily-arxiv.yml.example`; убедиться, что `.github/workflows/daily-arxiv.yml` существует и что в блоке `env:` job-а `daily-arxiv:` выставлены и `SEMANTIC_SCHOLAR_API_KEY`, и `DEEPXIV_TOKEN` — **дописать отсутствующие строки автоматически**, а не просить пользователя править YAML руками (без этих переменных шаг подготовки выедает rate limit, симптомы такие же, как если бы секреты вообще не были выставлены); и пояснить, какие нужны секреты. Точную процедуру патча см. в *Setup Workflow* ниже.
- `/daily-arxiv status`: проверить конфиг, наличие workflow, расписание, режим, доступность секретов API и e-mail, а также свежие артефакты, если они есть.
- `/daily-arxiv disable`: проставить `schedule.enabled: false` в конфиге или объяснить пользователю, что поменять; ручной `/daily-arxiv` всё равно должен работать.

> При выполнении `setup` или `status` считать секреты репозитория для S2/DeepXiv обязательными (а не опциональными) для любого ежедневного конвейера и указать пользователю на [`docs/daily-arxiv-deployment.md`](../../../docs/daily-arxiv-deployment.md) — там полный чек-лист настройки и разбор симптомов с привязкой к решениям.

## Inputs

- `--mode inform|auto-ingest`: по умолчанию `inform`. Никогда не выводить `auto-ingest` из состояния репозитория.
- `--hours N`: подтянуть статьи за последние N часов; в конфиге/по умолчанию — 24.
- `--categories <cat...>`: переопределить настроенные категории arXiv.
- `--max-recommendations N`: максимум статей в дайджесте; в конфиге/по умолчанию — 10.
- `--max-auto-ingest N`: верхняя планка для auto-ingest с высокой уверенностью; в конфиге/по умолчанию — 1.
- `--send-email true|false`: предпочтение workflow/setup по доставке через SMTP.

## Setup Workflow

Запускается через `/daily-arxiv setup`. Идемпотентен — повторный запуск на здоровом репозитории ничего не делает.

1. **Конфиг**: если `config/daily-arxiv.yml` отсутствует — скопировать из `config/daily-arxiv.yml.example`. Если уже есть — не трогать (предпочтения пользователя устойчивы).

2. **Файл workflow**: убедиться, что `.github/workflows/daily-arxiv.yml` существует. Если файла нет — указать пользователю на `docs/daily-arxiv-deployment.md` и остановиться: пересоздание workflow с нуля выходит за рамки setup.

3. **Прокидывание env в workflow (автопатч)**: в `.github/workflows/daily-arxiv.yml` найти блок `env:` job-а `daily-arxiv:`. Через Edit tool гарантировать, что обе строки присутствуют на одном уровне с `HAS_CLAUDE_CODE_AUTH`:

   ```yaml
   SEMANTIC_SCHOLAR_API_KEY: ${{ secrets.SEMANTIC_SCHOLAR_API_KEY }}
   DEEPXIV_TOKEN:            ${{ secrets.DEEPXIV_TOKEN }}
   ```

   - Если обе строки уже есть — ничего не делать.
   - Если отсутствует только одна — дописать недостающую.
   - Если блока `env:` вообще нет (старый workflow) — вставить его внутрь job-а с обеими строками и существующими флагами `HAS_CLAUDE_CODE_AUTH` / `HAS_REVIEW_LLM`. Никакие другие шаги не трогать.
   - После любого патча сказать пользователю, что было изменено, и напомнить закоммитить.

4. **Проверка секретов**: перечислить, какие из `ANTHROPIC_API_KEY` или `CLAUDE_CODE_OAUTH_TOKEN`, `SEMANTIC_SCHOLAR_API_KEY`, `DEEPXIV_TOKEN` и опциональных SMTP-секретов уже настроены у пользователя. Использовать `gh secret list`, когда доступно; иначе попросить пользователя выполнить эту команду самому. Подсветить любые отсутствующие, но обязательные секреты — вместе с точной командой `gh secret set`, которую нужно выполнить.

5. **Сводка**: отчитаться, что было создано, что пропатчено и что пользователю ещё нужно сделать (установить GitHub App, выставить недостающие секреты, проверить одним прогоном `gh workflow run daily-arxiv.yml`).

## Run Workflow

1. Разрешить интерпретатор Python и запустить детерминированную подготовку:

   ```bash
   python3 tools/daily_arxiv.py prepare --wiki-root wiki --out .daily-arxiv/run/recommendation-context.json --out-feed .daily-arxiv/run/feed.json
   ```

2. Прочитать `.daily-arxiv/run/recommendation-context.json`. Оценить кандидатов LLM-ом по предоставленным доказательствам из arXiv, wiki, Semantic Scholar и DeepXiv. Записать `.daily-arxiv/run/llm-decisions.json` с полями `decision`, `confidence`, `score`, `rationale`, `wiki_connections` и `signals_used`. В CI в режиме inform OpenAI-совместимая Review LLM может сделать это так:

   ```bash
   python3 tools/daily_arxiv.py recommend-llm --context .daily-arxiv/run/recommendation-context.json --out .daily-arxiv/run/llm-decisions.json
   ```

3. Если режим `auto-ingest` — использовать только runtime Claude Code: выбрать только `decision: ingest` + `confidence: high`, соблюдать `max_auto_ingest` и последовательно вызывать `/ingest <arxiv-url>`. Не писать файлы wiki или графа руками. Сторонние LLM работают только в режиме рекомендации и не должны делать auto-ingest.

4. Собрать дайджест:

   ```bash
   python3 tools/daily_arxiv.py finalize --context .daily-arxiv/run/recommendation-context.json --decisions .daily-arxiv/run/llm-decisions.json --out-md .daily-arxiv/run/digest.md --out-json .daily-arxiv/run/digest.json
   ```

5. Отчитаться: сильные рекомендации, потенциально интересные статьи, пропущенные дубликаты, ослабленные сигналы, итоги auto-ingest, подсказки по setup/status.

## Wiki Interaction

Читает `wiki/index.md`, `wiki/papers/`, `wiki/topics/`, `wiki/concepts/`, `wiki/methods/`, `wiki/ideas/` и `wiki/log.md`, чтобы построить профиль интересов и отсеять дубликаты кандидатов.

В прогонах `inform` пишет только во временные файлы под `.daily-arxiv/`. В режиме `auto-ingest` все долговременные изменения wiki/raw должны идти исключительно через `/ingest`.

## Relationships

- `/discover` отвечает на осознанные запросы «что почитать дальше» от якорей, тем или состояния wiki; никогда не делает ingest.
- `/daily-arxiv` следит за свежим потоком arXiv и может уведомлять ежедневно или вручную.
- `/ingest` — единственный путь, через который статья попадает в wiki. `/daily-arxiv` может вызвать его только в явном режиме `auto-ingest`.
