# ЛР4 · Асинхронный сбор цитат

[Открыть Черемша.EXE](https://quotes-lab4-api.quotes-scraper.workers.dev/) · [Статус примера](https://quotes-lab4-api.quotes-scraper.workers.dev/jobs/aa3ebca0-f389-4e5a-b588-2c58dc748d19) · [Результат](https://quotes-lab4-api.quotes-scraper.workers.dev/jobs/aa3ebca0-f389-4e5a-b588-2c58dc748d19/result) · [Выбор платформы и диаграмма](docs/adr/0001-cloud-platform.md)

Ветка `feat/cloud-async-service`. Публичный API и React работают на одном адресе HTTPS. Ключи клиенту не нужны.

```text
React → Worker API → Cloudflare Queues → Worker consumer → D1
          ↕                                                 ↑
          └────────────── статусы и результаты ──────────────┘
```

Скрапер принимает HTTPS-адреса quotes.toscrape.com. Корень и /page/N/ дают одну страницу, /scroll собирает все страницы через тот же JSON-источник, которым пользуется сайт (до 15 страниц). Для публичного сервиса исходящий хост фиксирован, переходы по редиректам запрещены. Произвольные домены, параметры запроса и страницы вне списка отклоняются до очереди.

## Быстрый старт

Нужны Node.js 24+ с npm, GNU Make и Git. На Windows в PowerShell после перехода в каталог проекта выполните `. .\windows.ps1`. При отсутствии Make скрипт загрузит xPack с проверкой SHA-256 в .tools и добавит каталог в PATH текущей сессии.

```sh
make install
make lint
make test
make dev
```

Открыть http://127.0.0.1:8787 в браузере. В другом терминале из того же каталога выполнить `make smoke`. По умолчанию тесты обращаются к локальному Wrangler. Переменная BASE_URL из окружения имеет приоритет над .env. Для локального запуска при настроенном облачном .env укажите BASE_URL=http://127.0.0.1:8787. Локальные D1 и Queues эмулируются Wrangler, для доступа к источнику нужен интернет.

## Проверка публичного стенда в PowerShell

```powershell
cd E:\DeVOps\quotes-scraper
. .\windows.ps1
$env:BASE_URL = "https://quotes-lab4-api.quotes-scraper.workers.dev"
make smoke
make failure
make browser
```

В Bash используйте `export BASE_URL=https://quotes-lab4-api.quotes-scraper.workers.dev`. Можно скопировать .env.example в .env и указать адрес там. В make browser нужен установленный Chrome, для Edge задайте CHANNEL=msedge. Проверяются ширины 1280 и 375, ошибка, повтор и прекращение опроса.

| Запрос | Ответ |
|---|---|
| POST /jobs, Content-Type application/json, тело `{"url":"https://quotes.toscrape.com/scroll"}` | 202, `{"job_id":"…"}` |
| GET /jobs/{job_id} | 200, status и error, неизвестный ID даёт 404 |
| GET /jobs/{job_id}/result | 200, url и массив quotes с text, author, tags. До успеха 409 |

React опрашивает API каждые 2 секунды до done или failed. Быстрое задание может завершиться между опросами. Через 105 секунд клиент останавливается, зависшая задача старше 90 секунд переводится в failed при чтении. Сетевые ошибки показываются в форме. Повтор создаёт новый ID. Smoke проверяет 202, ID, конечный статус и структуру результата, при любой ошибке выходит с ненулевым кодом.

## Собственное развёртывание

1. Создать бесплатный аккаунт Cloudflare, подтвердить почту. Для первого входа выполнить `npx wrangler login` и подтвердить OAuth. Если аккаунт новый, открыть Workers & Pages и зарегистрировать свободный поддомен workers.dev, если CLI не создал его автоматически.
2. Выполнить `make deploy`. Скрипт создаёт или повторно использует БД quotes-lab4, очереди quotes-lab4-tasks и quotes-lab4-dead, применяет schema.sql и публикует quotes-lab4-api и quotes-lab4-consumer. Эти имена должны принадлежать только данной работе. UUID базы попадает в игнорируемые *.local.json. В репозитории используется локальный идентификатор.
Для своего домена укажите в .env переменную `CUSTOM_DOMAIN` без https:// перед запуском `make deploy`. Для этого стенда используется `devops.stefsite.space`. Адрес workers.dev остаётся доступен.

3. Подставить выведенный адрес в BASE_URL. Первичная активация TLS может занять несколько минут. Выполнить `make smoke`. Для логов использовать `make logs` либо `make logs SERVICE=quotes-lab4-api`. Остановить просмотр Ctrl+C.
4. `make clean` удаляет только dist. Локальная D1 в .wrangler и облачные ресурсы сохраняются. OAuth хранится вне проекта. Не добавлять .env, .dev.vars или токены в Git.

## Сценарий защиты

1. Открыть форму и вкладку Network. Оставить /scroll, нажать «Собрать цитаты». Показать 202, ID, GET статуса, GET результата и карточки с тегами. После done запросы прекращаются.
2. Показать диаграмму ADR, очередь и её consumer в панели Cloudflare. Выполнить make smoke. Скопировать ID из напечатанного адреса.
3. Ввести https://quotes.toscrape.com/page/999/ и показать failed с сообщением о пустой странице. Ввести https://quotes.toscrape.com/page/2/ и нажать «Повторить». Команда make failure отдельно проверяет ожидаемый отказ.
4. Для проверки восстановления на своём стенде после входа в Wrangler задать `$env:JOB_ID = "ID из успешного smoke"` и выполнить `make recovery`. Команда заново публикует оба Workers и сравнивает статус и весь JSON по старому ID до и после. На serverless это замена версий. Для явной остановки процессов можно локально завершить make dev через Ctrl+C и запустить снова, затем открыть прежний URL результата. Тест гонки двух доставок и повтор после done входят в make test.
