VENV := .venv
PYTHON := $(VENV)/bin/python
ANSIBLE := $(VENV)/bin/ansible-playbook
PLAYBOOKS := infra/ansible/playbooks
export ANSIBLE_CONFIG := $(CURDIR)/infra/ansible/ansible.cfg
export ANSIBLE_COLLECTIONS_PATH := $(CURDIR)/$(VENV)/collections
export ANSIBLE_ROLES_PATH := $(CURDIR)/infra/ansible/roles
export LAB_VM ?= quotes-scraper-lab3
export URL ?= https://quotes.toscrape.com/scroll
export JOB_ID ?=

.PHONY: setup provision deploy run verify fault-test destroy ci

setup: $(VENV)/.collections
	"$(PYTHON)" scripts/lab.py setup

provision: setup
	"$(PYTHON)" scripts/lab.py provision
	"$(ANSIBLE)" -i .lab/hosts.yml "$(PLAYBOOKS)/site.yml"

deploy:
	"$(PYTHON)" scripts/lab.py deploy

run:
	"$(PYTHON)" scripts/lab.py run

verify:
	"$(PYTHON)" scripts/lab.py verify

fault-test:
	"$(PYTHON)" scripts/lab.py fault-test

destroy:
	python3 scripts/lab.py destroy

ci: $(VENV)/.collections
	"$(VENV)/bin/yamllint" infra deploy/compose.yaml .github/workflows/ci.yml
	ANSIBLE_INVENTORY=infra/ansible/inventories/hosts.example.yml \
		"$(VENV)/bin/ansible-lint" --offline "$(PLAYBOOKS)" infra/ansible/roles
	@set -eu; for playbook in "$(PLAYBOOKS)"/*.yml; do \
		"$(ANSIBLE)" --syntax-check -i infra/ansible/inventories/hosts.example.yml "$$playbook"; \
	done
	docker compose -f deploy/compose.yaml config --quiet

$(VENV)/.dependencies: infra/ansible/control-requirements.txt
	python3 -m venv "$(VENV)"
	"$(PYTHON)" -m pip install -r "$<"
	touch "$@"

$(VENV)/.collections: infra/ansible/requirements.yml $(VENV)/.dependencies
	"$(VENV)/bin/ansible-galaxy" collection install -r "$<" -p "$(ANSIBLE_COLLECTIONS_PATH)"
	touch "$@"
