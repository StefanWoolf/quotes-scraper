import argparse
import json
import logging
import os
import sys
import time

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from playwright.sync_api import Error as PlaywrightError

from scraper import scrape

LOG = logging.getLogger(__name__)
ACTION = "scrape_quotes"
RESULT_WAIT_SECONDS = 120


def result_key(message_id):
    return f"quotes/{message_id}.json"


def process_message(sqs, s3, queue_url, bucket, message):
    job = json.loads(message["Body"])
    if job != {"action": ACTION}:
        raise ValueError("Ожидалось задание scrape_quotes")

    quotes = scrape()
    if not quotes:
        raise ValueError("Цитаты не найдены")

    key = result_key(message["MessageId"])
    s3.put_object(
        Bucket=bucket,
        Key=key,
        Body=json.dumps(quotes, ensure_ascii=False, indent=2).encode("utf-8"),
        ContentType="application/json",
    )
    LOG.info("Сохранено %s цитат в s3://%s/%s", len(quotes), bucket, key)
    sqs.delete_message(QueueUrl=queue_url, ReceiptHandle=message["ReceiptHandle"])
    LOG.info("Сообщение %s удалено из SQS", message["MessageId"])


def work(sqs, s3, queue_url, bucket):
    LOG.info("Ожидание заданий из %s", queue_url)
    while True:
        try:
            response = sqs.receive_message(
                QueueUrl=queue_url, MaxNumberOfMessages=1, WaitTimeSeconds=10
            )
        except (BotoCoreError, ClientError):
            LOG.exception("Ошибка чтения SQS")
            time.sleep(2)
            continue

        for message in response.get("Messages", []):
            try:
                process_message(sqs, s3, queue_url, bucket, message)
            except (BotoCoreError, ClientError, PlaywrightError, ValueError):
                LOG.exception("Ошибка обработки сообщения %s", message["MessageId"])


def submit(sqs, s3, queue_url, bucket):
    response = sqs.send_message(
        QueueUrl=queue_url, MessageBody=json.dumps({"action": ACTION})
    )
    message_id = response["MessageId"]
    key = result_key(message_id)
    LOG.info("Отправлено одно задание %s", message_id)

    deadline = time.monotonic() + RESULT_WAIT_SECONDS
    while time.monotonic() < deadline:
        try:
            response = s3.get_object(Bucket=bucket, Key=key)
        except s3.exceptions.NoSuchKey:
            time.sleep(1)
            continue

        with response["Body"] as body:
            payload = body.read()
        quotes = json.loads(payload)
        if not isinstance(quotes, list) or not quotes:
            raise ValueError(f"Пустой или некорректный результат в s3://{bucket}/{key}")
        LOG.info("Из S3 прочитано %s цитат: s3://%s/%s", len(quotes), bucket, key)
        sys.stdout.buffer.write(payload + b"\n")
        return

    raise TimeoutError(f"Результат {message_id} не появился в S3 за {RESULT_WAIT_SECONDS} с")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=("work", "submit"))
    command = parser.parse_args().command
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    endpoint = os.environ["AWS_ENDPOINT_URL"]
    queue_url = os.environ["SQS_QUEUE_URL"]
    bucket = os.environ["S3_BUCKET_NAME"]
    sqs = boto3.client("sqs", endpoint_url=endpoint)
    s3 = boto3.client(
        "s3", endpoint_url=endpoint, config=Config(s3={"addressing_style": "path"})
    )
    if command == "work":
        work(sqs, s3, queue_url, bucket)
    else:
        submit(sqs, s3, queue_url, bucket)


if __name__ == "__main__":
    main()
