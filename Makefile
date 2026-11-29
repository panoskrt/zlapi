# Canonical commands (PLAN.md §6). Agents use only these targets.
# Targets not implemented yet print "TODO <task>" and exit 0.

.DEFAULT_GOAL := help
SHELL := /bin/bash

SLN := backend/Zlapi.sln
BFF := backend/src/Zlapi.Bff

.PHONY: help setup dev verify contract e2e e2e-real data tiles docker

help: ## List all targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

setup: ## Install toolchains and dependencies (network)
	dotnet restore $(SLN)
	@echo "TODO T-003: corepack enable, pnpm install, Playwright browsers"

dev: ## Run the BFF (WireMock upstreams) and the Vite dev server
	dotnet watch --project $(BFF) run --launch-profile http
	@echo "TODO T-003: vite dev server"

verify: ## Definition-of-done gate (offline)
	dotnet format $(SLN) --verify-no-changes --no-restore
	dotnet build $(SLN) --no-restore
	dotnet test --solution $(SLN) --no-build
	@echo "TODO T-003: pnpm lint, pnpm typecheck, pnpm test"
	@echo "TODO T-004: contract drift check; T-005: data schema validation"

contract: ## Regenerate contracts/openapi.json and frontend/src/api/schema.d.ts
	dotnet build $(BFF) -p:GenerateContract=true
	@echo "TODO T-003/C-101: regenerate frontend/src/api/schema.d.ts"

e2e: ## Playwright against Vite + MSW
	@echo "TODO T-003: Playwright (MSW mode)"

e2e-real: ## Playwright against docker compose (bff + wiremock)
	@echo "TODO T-004: docker compose up + Playwright"

data: ## Rebuild /data with Zlapi.DataGen (network, never in CI)
	@echo "TODO T-005: dotnet run --project backend/tools/Zlapi.DataGen"

tiles: ## Download and extract the Greece basemap (network)
	@./scripts/tiles.sh

docker: ## Build the production image
	@echo "TODO T-004: docker build"
