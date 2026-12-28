SERVICE ?= quotes-lab4-consumer
NODE := node --env-file-if-exists=.env

.PHONY: install build dev lint test deploy smoke failure browser recovery logs clean

install:
	npm ci

build:
	node scripts/build.js

dev: build
	npx wrangler d1 execute quotes-lab4 --local -c api.json --file schema.sql
	npx wrangler dev -c api.json -c consumer.json --port 8787 --local

lint:
	npx eslint src scripts web tests
	npx prettier --check src scripts web tests

test:
	node --test

deploy recovery: build
deploy recovery smoke browser:
	$(NODE) scripts/$@.js

failure:
	$(NODE) scripts/smoke.js --failure

logs:
	npx wrangler tail $(SERVICE)

clean:
	node -e "require('node:fs').rmSync('dist',{recursive:true,force:true})"
