IMAGE := quotes-scraper
BUILD_FLAGS ?=
COMPOSE := docker compose
TF := $(COMPOSE) run --rm -T --no-deps terraform

# Git Bash не должен преобразовывать пути внутри контейнеров.
export MSYS_NO_PATHCONV := 1

.PHONY: build provision deploy run clean destroy ci fmt lock logs

build:
	docker buildx build --load $(BUILD_FLAGS) -t $(IMAGE) .

provision:
	$(COMPOSE) up --wait --wait-timeout 90 floci
	$(TF) init -input=false -lockfile=readonly
	$(TF) apply -input=false -auto-approve

deploy: build
	@set -eu; \
	bucket=$$($(TF) output -raw bucket_name); \
	queue=$$($(TF) output -raw queue_url); \
	S3_BUCKET_NAME="$$bucket" SQS_QUEUE_URL="$$queue" \
		$(COMPOSE) up --wait --wait-timeout 90 --no-build scraper

run:
	@set -eu; \
	mkdir -p out; \
	result=$$(mktemp out/result.XXXXXX); \
	trap 'rm -f "$$result"' EXIT; \
	$(COMPOSE) exec -T scraper python src/worker.py submit > "$$result"; \
	mv -f "$$result" out/result.json; \
	printf 'Result saved to %s\n' out/result.json

clean:
	rm -rf out

destroy:
	@set -eu; \
	if [ -f infra/terraform.tfstate ]; then \
		resources=$$($(TF) state list); \
		if [ -n "$$resources" ]; then \
			$(COMPOSE) stop scraper; \
			$(COMPOSE) up --wait --wait-timeout 90 floci; \
			$(TF) init -input=false -lockfile=readonly; \
			$(TF) destroy -input=false -auto-approve; \
		fi; \
	fi
	$(COMPOSE) down --volumes

ci:
	$(COMPOSE) run --rm -T --no-deps --entrypoint /bin/sh terraform -ec '\
		mkdir /tmp/ci; \
		cp /infra/*.tf /infra/.terraform.lock.hcl /tmp/ci/; \
		cd /tmp/ci; \
		terraform fmt -check -diff; \
		terraform init -input=false -lockfile=readonly; \
		terraform validate; \
		terraform plan -input=false -refresh=false'

fmt:
	$(TF) fmt

lock:
	$(TF) providers lock -platform=linux_amd64 -platform=linux_arm64

logs:
	$(COMPOSE) logs --tail=100 scraper
