---
description: Черновик LaTeX-статьи из PAPER_PLAN — написать каждый раздел из источников wiki + сгенерировать рисунки/таблицы + проверить BibTeX + de-AI шлифовка (вычистка фраз-маркеров, характерных для машинной генерации текста)
argument-hint: <paper-plan-path> [--review] [--sections <section-numbers>]
---

# /paper-draft

> Сделать полный черновик LaTeX-статьи из PAPER_PLAN.md, сформированного `/paper-plan`.
> Писать раздел за разделом: каждый раздел берёт материал из wiki — ideas/methods/experiments/papers/concepts, генерирует LaTeX + рисунки + таблицы. BibTeX подтягивается из DBLP/CrossRef (по правилам `citation-verification`).
> После написания применяется de-AI шлифовка (по `academic-writing`).
> Опционально — посекционная проверка через Review LLM (внешняя модель-ревьюер). На выходе — компилируемый каталог `paper/`.

## Inputs

- `plan`: путь к PAPER_PLAN.md (например, `wiki/outputs/paper-plan-sparse-lora-2026-04-08.md`)
- `--review` (необязательно): включить посекционную проверку Review LLM
- `--sections` (необязательно): написать только указанные разделы (например, `--sections 3,4` напишет только Method + Experiments); для инкрементальной работы

## Outputs

- Каталог `paper/` (внутри корня wiki-проекта):
  - `paper/main.tex` — основной файл (включает каждый раздел)
  - `paper/sections/introduction.tex`
  - `paper/sections/related_work.tex`
  - `paper/sections/method.tex`
  - `paper/sections/experiments.tex`
  - `paper/sections/conclusion.tex`
  - `paper/sections/appendix.tex` (если применимо)
  - `paper/figures/` — сгенерированные рисунки (PDF/PNG)
  - `paper/tables/` — отдельные файлы таблиц (опционально)
  - `paper/math_commands.tex` — общие определения математических символов
  - `paper/references.bib` — проверенные записи BibTeX
- `wiki/log.md` — дописанная запись в лог

## Wiki Interaction

### Reads
- `wiki/outputs/paper-plan-*.md` — PAPER_PLAN (план разделов, карта доказательств, план рисунков, план цитирования)
- `wiki/ideas/*.md` — Hypothesis, Novelty argument, Approach sketch, Motivation, Risks, Lessons learned
- `wiki/methods/*.md` — Mechanism, Procedure, Assumptions, Tradeoff profile (поддерживает написание Method)
- `wiki/experiments/*.md` — Results, Analysis, `key_result`, данные метрик
- `wiki/papers/*.md` — Method, Results, Related (как содержимое цитат и baseline-сравнения)
- `wiki/concepts/*.md` — Definition, Intuition, Variants, Comparison (поддерживает написание Method)
- `wiki/topics/*.md` — Overview, Timeline, SOTA tracker, Open problems (контекст для Introduction)
- `wiki/people/*.md` — имена авторов и организации (форматирование цитат)
- `wiki/graph/edges.jsonl` — граф связей (построить логическую цепочку аргументации)
- `wiki/graph/open_questions.md` — известные ограничения (для Limitations и Future Work)
- `.claude/skills/shared-references/academic-writing.md` — стандарты написания
- `.claude/skills/shared-references/citation-verification.md` — дисциплина цитирования

### Writes
- Каталог `paper/` (все файлы)
- `wiki/log.md` — дописанная запись операции

### Graph edges created
- Нет (paper-plan уже создал рёбра `derived_from`)

## Workflow

**Предусловие**: убедиться, что рабочий каталог — корень wiki-проекта (содержит `wiki/`, `raw/`, `tools/`).

### Шаг 1: Инициализировать каталог статьи

1. Прочитать PAPER_PLAN.md; извлечь площадку, название, список разделов
2. Если каталог `paper/` уже существует:
   - Сделать резервную копию как `paper.bak-{timestamp}/`
   - Запросить у пользователя подтверждение на перезапись
3. Создать структуру каталогов:
   ```
   paper/
   ├── main.tex
   ├── math_commands.tex
   ├── references.bib
   ├── sections/
   └── figures/
   ```
4. Скопировать шаблон площадки из `templates/`, если он существует:
   - `templates/{venue}.sty` или `templates/{venue}/`
   - Если шаблона нет: использовать обычный класс `article`; в `main.tex` отметить, что нужно заменить на официальный шаблон
5. Сгенерировать `math_commands.tex`:
   - Собрать нотацию из `wiki/methods/` (`## Mechanism`, `## Procedure`) и `wiki/concepts/` (`## Definition`, `## Intuition`)
   - Унифицировать определения символов (векторы, матрицы, множества, общие операторы)
6. Сгенерировать скелет `main.tex`:
   ```latex
   \documentclass{article} % заменить на шаблон площадки
   \input{math_commands}
   % пакеты
   \usepackage{booktabs,graphicx,amsmath,hyperref}

   \title{<title>}
   \author{} % оставить пустым для анонимной подачи

   \begin{document}
   \maketitle
   \begin{abstract}
   % генерируется на Шаге 3
   \end{abstract}
   \input{sections/introduction}
   \input{sections/related_work}
   \input{sections/method}
   \input{sections/experiments}
   \input{sections/conclusion}
   \bibliography{references}
   \bibliographystyle{plain} % заменить на стиль, требуемый площадкой
   % \input{sections/appendix} % раскомментировать при необходимости
   \end{document}
   ```

### Шаг 2: Сгенерировать рисунки и таблицы

Для каждой записи из Figure Plan в PAPER_PLAN:

1. **Тип «диаграмма»** (архитектурные схемы и т.п.):
   - Использовать TikZ или pgfplots для нативных LaTeX-рисунков
   - Если слишком сложно: сгенерировать Python-скрипт matplotlib → собрать в PDF
   - Сохранить в `paper/figures/{figure-name}.pdf`

2. **Тип «график»** (графики результатов экспериментов):
   - Извлечь данные из `wiki/experiments/{slug}.md`
   - Сгенерировать matplotlib-скрипт (по стандартам оформления рисунков в `academic-writing`):
     - Палитра, безопасная для людей с дальтонизмом
     - Размер шрифта ≥ 8 pt
     - Планки погрешностей / доверительные полосы
     - Понятная легенда
   - Запустить скрипт, чтобы получить PDF:
     ```bash
     python3 paper/figures/plot_{name}.py
     ```
   - Сохранить в `paper/figures/{figure-name}.pdf`

3. **Тип «таблица»**:
   - Использовать стиль booktabs (`toprule`, `midrule`, `bottomrule`)
   - Лучший результат — жирным, второй — подчёркиванием
   - Встроить прямо в `.tex`-файл раздела (маленькие таблицы) или сделать отдельным `paper/tables/{name}.tex` (большие таблицы)

### Шаг 3: Написать разделы

Для каждого раздела (в порядке плана из PAPER_PLAN); если задан `--sections`, писать только указанные:

**3a. Собрать материал**

Из определения раздела в PAPER_PLAN извлечь:
- идеи, которые этот раздел поддерживает
- список соответствующих страниц wiki
- запланированные рисунки/таблицы
- список цитат

Прочитать релевантные части всех связанных страниц wiki:
- Introduction → `wiki/ideas/{idea}.md` (Hypothesis, Motivation, Novelty argument) + `wiki/topics/{topic}.md#Overview`
- Related Work → `wiki/papers/*.md#Related` + `wiki/concepts/*.md#Comparison`
- Method → `wiki/methods/{method}.md` (`## Mechanism` + `## Procedure`) + `wiki/concepts/{concept}.md` (`## Definition` + `## Intuition`)
- Experiments → `wiki/experiments/*.md#Results` + `wiki/experiments/*.md#Analysis`
- Conclusion → `wiki/ideas/*.md#Lessons_learned` + `wiki/concepts/*.md#Open_problems` + `wiki/topics/*.md#Open_problems` + `wiki/graph/open_questions.md`

**3b. Написать LaTeX**

По `shared-references/academic-writing.md`:
- Писать по абзацному плану раздела
- Вставлять цитаты `\cite{key}` (ключи мапятся из плана цитирования)
- Вставлять ссылки `\ref{fig:name}` / `\ref{tab:name}` на рисунки/таблицы
- Использовать символы, определённые в `math_commands.tex`
- Каждый абзац начинать с тематической фразы (topic sentence)
- Раздел Experiments: структура «сначала идея» («Наша гипотеза — X. Чтобы проверить, мы...»)

**3c. de-AI шлифовка**

Применить de-AI шлифовку к каждому написанному разделу (по `academic-writing.md`):
1. Сканировать и заменять «AI-сигнатурную» лексику (`delve`, `leverage`, `utilize`, `comprehensive`, ...)
2. Убрать чрезмерные хеджи («скорее всего», «возможно», «в некотором смысле», ...)
3. Разнообразить начала предложений (избегать одинаковых конструкций подряд)
4. Убрать предложения-наполнители (не несут информации)
5. Убедиться, что преобладает активный залог
6. Проверить согласованность нотации

**3d. Опциональная проверка через Review LLM (`--review`)**

Если включён `--review`, для каждого раздела:

```
mcp__llm-review__chat:
  system: "You are a senior ML researcher reviewing one section of a paper draft.
           Focus on: clarity, logical flow, idea-experiment alignment, notation consistency.
           Point out any remaining AI-sounding language patterns.
           Suggest specific rewrites for unclear passages."
  message: |
    ## Section: {section name}
    {LaTeX content}

    ## Ideas this section should support
    {ideas from the plan's idea list}

    ## Review this section for:
    1. Does it clearly support its target ideas?
    2. Is the writing clear and precise?
    3. Any AI-generated language patterns remaining?
    4. Is the notation consistent with other sections?
    5. Missing content that reviewers will expect?
```

Доработать раздел по фидбеку Review LLM (точечные правки, не переписывать раздел целиком).

### Шаг 4: Собрать библиографию

По `shared-references/citation-verification.md`:

1. Собрать все цитаты `\cite{key}`, использованные в разделах
2. Для каждой цитаты подтянуть BibTeX из плана цитирования PAPER_PLAN:
   - Verified: записать прямо в `references.bib`
   - `[UNCONFIRMED]`: записать в низ `references.bib` с комментарием `% [UNCONFIRMED]`
3. Исключить неиспользуемые записи (не использовать `\nocite{*}`)
4. Проверить корректность формата BibTeX (у каждой записи есть title, author, year)
5. Вывести статистику библиографии:
   ```
   references.bib: {N} entries, {M} verified, {K} [UNCONFIRMED]
   ```

### Шаг 5: Кросс-проверка статьи целиком

После того как все разделы написаны:

```
mcp__llm-review__chat:
  system: "You are a senior ML researcher performing a final review of a complete paper draft.
           Focus on: cross-section coherence, idea-experiment thread (do the experiments back the central ideas?),
           narrative flow, notation consistency across sections, figure/table referencing.
           This is NOT a line-by-line review — focus on structural and argumentative issues."
  message: |
    ## Full Paper Draft
    {concatenated LaTeX of all sections}

    ## Evidence Map
    {from PAPER_PLAN}

    ## Review Focus
    1. Does the paper tell a coherent story from Introduction to Conclusion?
    2. Are all ideas from the plan adequately supported in the text?
    3. Is there notation inconsistency between sections?
    4. Are all figures/tables referenced and discussed?
    5. Any redundancy between sections?
    6. Overall readiness for submission (1-10)?
```

Внести финальные правки по фидбеку Review LLM.

### Шаг 6: Финализировать вывод

1. Убедиться, что все файлы записаны в каталог `paper/`
2. Проверить базовую целостность:
   - все файлы, на которые ссылается `\input{sections/X}`, существуют
   - все файлы, на которые ссылается `\includegraphics{figures/X}`, существуют
   - у всех ключей `\cite{key}` есть соответствующая запись в `references.bib`
   - у всех `\ref{label}` есть соответствующий `\label{label}`
3. Дописать в лог:
   ```bash
   python3 tools/research_wiki.py log wiki/ \
     "paper-draft | drafted {venue} paper '{title}' | {N} sections, {M} figures, {K} citations ({V} verified)"
   ```
4. Вывести в терминал:
   ```markdown
   # Paper Write Complete

   ## Files
   - paper/main.tex (основной файл)
   - paper/sections/ ({N} файлов разделов)
   - paper/figures/ ({M} файлов рисунков)
   - paper/references.bib ({K} записей, {V_count} [UNCONFIRMED])
   - paper/math_commands.tex

   ## Status
   - Sections written: {list}
   - De-AI polish: applied
   - Review LLM review: {yes/no, если yes — общая оценка}
   - [UNCONFIRMED] citations: {count} (закрыть до /paper-compile)

   ## Next Steps
   - Запустить `/paper-compile paper/` для компиляции и проверки
   - Закрыть [UNCONFIRMED] цитаты вручную
   - Запустить `/refine paper/main.tex --focus writing` для дальнейшей шлифовки
   ```

## Constraints

- **Каждый раздел черпает из wiki**: не сочинять контент из воздуха; за каждым техническим утверждением должна стоять страница wiki
- **BibTeX по `citation-verification.md`**: тянуть из DBLP/CrossRef/S2; не генерировать «из памяти LLM»
- **de-AI шлифовка обязательна**: каждый раздел проходит шлифовку после написания, пропустить нельзя
- **Рисунки по `academic-writing.md`**: безопасная палитра для дальтоников, размер шрифта ≥ 8 pt, предпочтительно векторный формат
- **Анонимная подача**: не писать имена авторов, организации, благодарности (по требованиям анонимности площадки)
- **`\nocite{*}` запрещён**: цитировать только реально использованные записи
- **Согласованность нотации**: все разделы используют единые символы из `math_commands.tex`
- **Резервная копия `paper/` перед перезаписью**: не перетирать напрямую, сначала бэкап
- **Конвертация `[[slug]]` → `\cite`**: ссылки `[[slug]]` в PAPER_PLAN превращаются в `\cite{key}` в LaTeX
- **Таблицы — стиль booktabs**: без вертикальных линий и полной сетки

## Error Handling

- **PAPER_PLAN не найден**: ошибка; предложить сначала запустить `/paper-plan`
- **Формат PAPER_PLAN неполный**: перечислить отсутствующие разделы; предложить перезапуск `/paper-plan`
- **Страница wiki не найдена** (idea/experiment/method/paper, упомянутая в плане, не существует): предупредить и пропустить ссылку; пометить как отсутствующую
- **Генерация рисунка упала** (matplotlib-ошибка): вывести заглушку `% TODO: generate figure {name}`; продолжить с остальными разделами
- **Все запросы BibTeX упали**: использовать заглушки `[UNCONFIRMED]`; сообщить в терминале число записей, требующих ручной обработки
- **Review LLM недоступен** (режим `--review`): пропустить ревью разделов и кросс-ревью; пометить «не проверено»
- **Шаблон площадки не найден**: использовать обычный класс `article`; отметить в `main.tex`
- **Раздел слишком длинный** (превышает бюджет страниц в плане): предупредить; предложить вынести в приложение или сжать

## Dependencies

### Tools (через Bash)
- `python3 tools/research_wiki.py log wiki/ "<message>"` — дописать в лог
- `python3 tools/fetch_s2.py search "<title>"` — резервный путь для BibTeX (поиск через S2)
- `python3` — выполнение matplotlib-скриптов для рисунков

### MCP Servers
- `mcp__llm-review__chat` — посекционное ревью (опционально, `--review`) + кросс-ревью полного текста (Шаг 5)

### Claude Code Native
- `Read` — чтение страниц wiki и PAPER_PLAN
- `Glob` — поиск страниц wiki
- `Write` — запись файлов в каталог `paper/`
- `Bash` — запуск скриптов рисунков, создание каталогов
- `WebFetch` — подтягивание BibTeX из DBLP / CrossRef

### Shared References
- `.claude/skills/shared-references/academic-writing.md` — стандарты письма + правила de-AI шлифовки + дизайн рисунков
- `.claude/skills/shared-references/citation-verification.md` — процедура подтягивания BibTeX + протокол `[UNCONFIRMED]`

### Called by
- `/research` Stage 5 (стадия написания статьи)
- Ручной вызов пользователем
