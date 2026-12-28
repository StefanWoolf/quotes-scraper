.PHONY: install build dev lint test deploy smoke logs clean browser failure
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
	node --test tests/jobs.test.js
deploy: build
	node --env-file-if-exists=.env scripts/deploy.js
smoke:
	node --env-file-if-exists=.env scripts/smoke.js
failure:
	node --env-file-if-exists=.env scripts/smoke.js --failure
browser:
	node --env-file-if-exists=.env scripts/browser.js
SERVICE ?= quotes-lab4-consumer
logs:
	npx wrangler tail $(SERVICE)
clean:
	node -e "require('node:fs').rmSync('dist',{recursive:true,force:true})"
.PHONY: recovery
recovery: build
	node --env-file-if-exists=.env scripts/recovery.js
