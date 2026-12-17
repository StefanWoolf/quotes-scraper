variable "aws_endpoint_url" {
  description = "URL локального эмулятора AWS."
  type        = string
}

variable "aws_region" {
  description = "Регион для S3 и SQS."
  type        = string
  default     = "us-east-1"
}

variable "bucket_name" {
  description = "Имя бакета для JSON с цитатами."
  type        = string
  default     = "quotes-scraper-results"
}

variable "queue_name" {
  description = "Имя очереди заданий скрапера."
  type        = string
  default     = "quotes-scraper-jobs"
}
