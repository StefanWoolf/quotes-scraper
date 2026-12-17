# Quotes Scraper · Лабораторная работа 3

Скрапер на Playwright запускается на Ubuntu 24.04. Redis Streams принимает задания, воркер записывает JSON на диск VM, Nginx отдаёт готовые файлы по HTTP.

## Требования к управляющей машине

- POSIX-окружение с GNU Make, Python 3.11–3.13 (`venv` и `pip`), OpenSSH и Multipass.
- На Windows запускайте Make и Ansible из Ubuntu в WSL2. Установите Multipass в Windows и проверьте, что `multipass.exe` доступен из WSL. Храните рабочий каталог на Linux-томе WSL, где SSH-ключи можно ограничить правами `0600`.
- Если из WSL2 нет прямого маршрута к VM, `make provision` передаёт SSH-трафик через TCP-соединение Windows PowerShell с VM. OpenSSH в WSL продолжает сверять ключ сервера. Адрес JSON из `make run` можно открыть в браузере Windows.
- VM использует 2 vCPU, 4 ГБ RAM и 20 ГБ диска. Интернет нужен для скачивания образа Ubuntu, пакетов и контейнеров, а также для обращения к сайту цитат.
- Для локального `make ci` нужен Docker CLI с Compose. Рабочий Docker Engine Ansible устанавливает внутри VM из официального репозитория Docker для Ubuntu.

## Демонстрация

```bash
make setup
make provision
make provision
make deploy
make deploy
make run URL=https://quotes.toscrape.com/scroll
make verify
make fault-test
make destroy
make destroy
```

| Команда | Результат |
| --- | --- |
| `make setup` | Устанавливает зависимости Ansible в `.venv/`, генерирует отдельные SSH-ключи `ubuntu` и `admin` в `.lab/`. |
| `make provision` | Создаёт VM, ждёт cloud-init, получает её SSH host key через Multipass, генерирует inventory и применяет Ansible. При повторе ожидается `changed=0`, `failed=0`, `unreachable=0`. |
| `make deploy` | Передаёт исходники и конфигурацию в `/srv/quotes-scraper`, собирает и запускает стек. Повтор при тех же файлах оставляет сервисы без изменений. |
| `make run URL=…` | Генерирует `job_id`, добавляет одно задание в `jobs` и запоминает ID в `.lab/last-job.json`. Для демонстрации конкретного имени можно добавить `JOB_ID=abc`. |
| `make verify` | Проверяет JSON последнего задания на диске VM и через Nginx, отсутствие его временного файла и `XPENDING=0`. `make verify JOB_ID=abc` проверяет указанный результат. |
| `make fault-test` | Вызывает сбой после атомарной записи и перед `XACK`, проверяет pending-запись, перезапускает воркер и проверяет повторную доставку. Исходный файл сохраняет inode и контрольную сумму. |
| `make destroy` | Удаляет VM вместе с данными и локальную `.lab/`. Повторный запуск безопасен. |
| `make ci` | Устанавливает коллекции из `requirements.yml`, проверяет YAML, `ansible-lint`, синтаксис playbook-ов с `hosts.example.yml` и `docker compose config`. Эту команду запускает GitHub Actions. |

## Как устроено развёртывание

Cloud-init добавляет временный SSH-ключ для пользователя `ubuntu` и обеспечивает Python для Ansible. Ansible создаёт `admin` с отдельным ключом и `sudo`, открывает под ним новое соединение и проверяет повышение привилегий. Затем SSH-конфигурация разрешает вход только `admin` по ключу. Handler проверяет `sshd -t` и перечитывает конфигурацию при изменении. SSH сверяет ключ VM с `.lab/known_hosts`. Для доступа к Docker используется `sudo`.

Внутри VM Docker Compose запускает Redis с AOF в именованном томе, воркер и Nginx. Порт Redis доступен внутри сети Compose, снаружи опубликован HTTP-порт `8080`. Каталог `/srv/quotes-scraper/results` смонтирован в Nginx только для чтения. Команда `make run` печатает адрес конкретного JSON.

Воркер читает поток `jobs` через `XREADGROUP` в группе `scrapers` и забирает зависшие записи через `XAUTOCLAIM`. JSON записывается во временный файл в том же каталоге, затем атомарно переименовывается в `<job_id>.json`. После этого вызывается `XACK`. Повторная доставка с тем же `job_id` использует существующий результат. Тест аварии ограничен одним сгенерированным заданием.

Ключи, SSH host key и сгенерированный inventory хранятся в `.lab/`. Пример inventory для CI находится в `infra/ansible/inventories/hosts.example.yml`.

В pull request GitHub Actions также запускает команды демонстрации на отдельной VM. Проверка включает два запуска `provision` и `deploy`, обработку задания `abc`, аварийный сценарий и создание VM заново после `destroy`.
