import argparse
import json
import logging
import os
import re
import socket
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import Error as PlaywrightError
from redis import Redis
from redis.exceptions import RedisError, ResponseError

from scraper import scrape

STREAM = "jobs"
GROUP = "scrapers"
CLAIM_IDLE_MS = 10_000
JOB_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")
LOG = logging.getLogger(__name__)


def check_job(job_id, url):
    if not JOB_ID.fullmatch(job_id):
        raise ValueError("Недопустимый job_id")
    parsed = urlsplit(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Ожидается HTTP(S) URL")


def ensure_group(redis):
    try:
        redis.xgroup_create(STREAM, GROUP, id="0", mkstream=True)
    except ResponseError as error:
        if not str(error).startswith("BUSYGROUP"):
            raise


def write_result(path, quotes):
    temporary = path.with_name(f".{path.stem}.tmp")
    try:
        with temporary.open("w", encoding="utf-8") as output:
            json.dump(quotes, output, ensure_ascii=False, indent=2)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def process_job(redis, directory, message_id, job):
    job_id, url = job["job_id"], job["url"]
    check_job(job_id, url)
    path = directory / f"{job_id}.json"
    if path.exists():
        quotes = json.loads(path.read_text(encoding="utf-8"))
        LOG.info("Повторное задание %s, используем готовый результат", job_id)
    else:
        quotes = scrape(url)
        if not quotes:
            raise ValueError("Цитаты не найдены")
        write_result(path, quotes)
        LOG.info("Записано %s цитат в %s", len(quotes), path)

    if not isinstance(quotes, list) or not quotes:
        raise ValueError(f"Пустой или некорректный результат {path}")
    if redis.getdel(f"lab:fault:{job_id}"):
        LOG.warning("Тестовый сбой после записи %s, перед XACK", job_id)
        os._exit(77)
    redis.xack(STREAM, GROUP, message_id)
    LOG.info("Подтверждено задание %s (%s)", job_id, message_id)


def work(redis, directory):
    consumer = socket.gethostname()
    cursor = "0-0"
    LOG.info("Воркер %s ожидает задания из %s", consumer, STREAM)
    while True:
        try:
            cursor, jobs, _ = redis.xautoclaim(
                STREAM, GROUP, consumer, CLAIM_IDLE_MS, start_id=cursor, count=1
            )
            if not jobs:
                streams = redis.xreadgroup(
                    GROUP, consumer, {STREAM: ">"}, count=1, block=1000
                )
                if not streams:
                    continue
                _, jobs = streams[0]
            for message_id, job in jobs:
                try:
                    process_job(redis, directory, message_id, job)
                except (KeyError, ValueError, OSError, PlaywrightError):
                    LOG.exception("Задание %s осталось в pending", message_id)
        except RedisError:
            LOG.exception("Ошибка Redis")
            time.sleep(2)


def submit(redis, job_id, url, fault):
    check_job(job_id, url)
    with redis.pipeline() as transaction:
        if fault:
            transaction.set(f"lab:fault:{job_id}", "1", ex=300)
        transaction.xadd(STREAM, {"job_id": job_id, "url": url})
        print(transaction.execute()[-1])


def stream_id(value):
    milliseconds, sequence = value.split("-", 1)
    return int(milliseconds), int(sequence)


def status(redis, message_id):
    group = next(row for row in redis.xinfo_groups(STREAM) if row["name"] == GROUP)
    delivered = False
    pending = False
    if message_id:
        delivered = stream_id(group["last-delivered-id"]) >= stream_id(message_id)
        pending = bool(redis.xpending_range(STREAM, GROUP, message_id, message_id, 1))
    print(json.dumps({
        "pending": redis.xpending(STREAM, GROUP)["pending"],
        "delivered": delivered,
        "entry_pending": pending,
    }))


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("work")
    sender = commands.add_parser("submit")
    sender.add_argument("job_id")
    sender.add_argument("url")
    sender.add_argument("--fault", action="store_true")
    query = commands.add_parser("status")
    query.add_argument("--message-id")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    redis = Redis.from_url(os.environ["REDIS_URL"], decode_responses=True, socket_timeout=5)
    if args.command == "status":
        status(redis, args.message_id)
        return
    ensure_group(redis)
    if args.command == "work":
        work(redis, Path(os.environ["RESULTS_DIR"]))
    else:
        submit(redis, args.job_id, args.url, args.fault)


if __name__ == "__main__":
    main()
