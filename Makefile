# Canonical commands (PLAN.md §6). Agents use only these targets.
# Targets not implemented yet print "TODO <task>" and exit 0.

.DEFAULT_GOAL := help
SHELL := /bin/bash

.PHONY: help setup dev verify contract e2e e2e-real data tiles docker

help: ## List all targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

setup: ## Install toolchains and dependencies (network)
	@echo "TODO T-002/T-003: corepack enable, pnpm install, dotnet restore, dotnet tool restore, Playwright browsers"

dev: ## Run the BFF (WireMock upstreams) and the Vite dev server
	@echo "TODO T-002/T-003: dotnet watch + vite dev server"

verify: ## Definition-of-done gate (offline)
	@echo "TODO T-002/T-003/T-004: format, build, test, lint, typecheck, contract drift, data schemas"

contract: ## Regenerate contracts/openapi.json and frontend/src/api/schema.d.ts
	@echo "TODO T-002/C-101: build BFF, regenerate OpenAPI and the TS client"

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
