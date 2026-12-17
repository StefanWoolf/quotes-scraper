output "bucket_name" {
  description = "Имя бакета, в который скрапер записывает результат."
  value       = aws_s3_bucket.results.bucket
}

output "queue_url" {
  description = "URL очереди заданий, доступный внутри сети Compose."
  value       = aws_sqs_queue.jobs.url
}
