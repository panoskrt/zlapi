# Canonical commands (PLAN.md §6). Agents use only these targets.

.DEFAULT_GOAL := help
SHELL := /bin/bash

SLN := backend/Zlapi.sln
BFF := backend/src/Zlapi.Bff
DATAGEN := backend/tools/Zlapi.DataGen
FE := frontend
COMPOSE := docker compose -f docker-compose.yml
COMPOSE_MOCK := $(COMPOSE) -f docker-compose.mock.yml
PORT ?= 8080

.PHONY: help setup setup-ci dev up up-mock down logs verify verify-backend verify-frontend contract contract-drift e2e e2e-real data data-validate tiles docker

help: ## List all targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

setup: setup-ci ## Install toolchains and dependencies (network)
	cd $(FE) && pnpm exec playwright install chromium

setup-ci: ## Restore .NET and pnpm dependencies (network)
	corepack enable
	dotnet restore $(SLN)
	dotnet tool restore || true
	cd $(FE) && pnpm install --frozen-lockfile

dev: ## Run the BFF (WireMock upstreams via compose) and the Vite dev server
	$(COMPOSE_MOCK) up -d wiremock
	trap 'kill 0' EXIT; \
	  dotnet watch --project $(BFF) run --launch-profile http & \
	  (cd $(FE) && pnpm dev) & \
	  wait

verify: verify-backend verify-frontend contract-drift data-validate ## Definition-of-done gate (offline)

verify-backend: ## dotnet format, build (warnings = errors) and all backend tests
	dotnet format $(SLN) --verify-no-changes --no-restore
	dotnet build $(SLN) --no-restore
	dotnet test --solution $(SLN) --no-build

verify-frontend: ## pnpm lint, typecheck and unit tests
	cd $(FE) && pnpm lint && pnpm typecheck && pnpm test

contract: ## Regenerate contracts/openapi.json and frontend/src/api/schema.d.ts
	dotnet build $(BFF) -p:GenerateContract=true
	cd $(FE) && pnpm gen:api && pnpm exec prettier --write src/api/schema.d.ts

contract-drift: contract ## Fail if the generated contract or client differ from what is committed
	git diff --exit-code -- contracts/ $(FE)/src/api/

e2e: ## Playwright against Vite + MSW
	cd $(FE) && pnpm e2e

e2e-real: ## Playwright against docker compose (bff + wiremock)
	$(COMPOSE_MOCK) up -d --build --wait
	cd $(FE) && E2E_BASE_URL=http://localhost:$(PORT) pnpm e2e; status=$$?; cd .. && $(COMPOSE_MOCK) down; exit $$status

data: ## Rebuild /data with Zlapi.DataGen (network, never in CI)
	dotnet run --project $(DATAGEN) -- all

data-validate: ## Validate every /data file against data/schemas (offline)
	dotnet run --project $(DATAGEN) -- validate

tiles: ## Download and extract the Greece basemap (network)
	@./scripts/tiles.sh

docker: ## Build the production image
	docker build -t zlapi:local .

up: ## Run the app in Docker against the live upstreams → http://localhost:8080
	$(COMPOSE) up -d --build --wait
	@echo "zlAPI is running at http://localhost:$(PORT)  (make logs, make down)"

up-mock: ## Run the app in Docker offline, against recorded upstream responses
	$(COMPOSE_MOCK) up -d --build --wait
	@echo "zlAPI (offline mode) is running at http://localhost:$(PORT)  (make logs, make down)"

down: ## Stop the Docker stack
	$(COMPOSE_MOCK) down

logs: ## Follow the app container logs
	$(COMPOSE) logs -f bff
