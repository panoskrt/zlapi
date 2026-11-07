.PHONY: help setup dev verify contract e2e e2e-real data tiles docker

help:
	@printf '%s\n' \
		'Available targets:' \
		'  help       List available targets' \
		'  setup      Install frontend and backend dependencies' \
		'  dev        Start the local development services' \
		'  verify     Run formatting, builds, tests, and contract/data checks' \
		'  contract   Generate the OpenAPI contract and frontend client' \
		'  e2e        Run end-to-end tests with mocked upstreams' \
		'  e2e-real   Run end-to-end tests against the BFF and WireMock' \
		'  data       Regenerate reference data (requires network)' \
		'  tiles      Download and prepare the basemap (requires network)' \
		'  docker     Build the production Docker image'

setup:
	corepack enable
	cd frontend && corepack pnpm install
	dotnet restore backend/Zlapi.sln
	dotnet tool restore
	cd frontend && corepack pnpm exec playwright install

dev:
	@set -e; \
		ASPNETCORE_URLS=http://localhost:5080 dotnet watch --project backend/src/Zlapi.Bff/Zlapi.Bff.csproj run & backend_pid=$$!; \
		trap 'kill $$backend_pid 2>/dev/null || true' EXIT INT TERM; \
		cd frontend && corepack pnpm dev

verify:
	dotnet format backend/Zlapi.sln --verify-no-changes --no-restore
	dotnet build backend/Zlapi.sln --no-restore
	dotnet test backend/Zlapi.sln --no-build
	cd frontend && corepack pnpm lint
	cd frontend && corepack pnpm typecheck
	cd frontend && corepack pnpm test
	cd frontend && corepack pnpm format:check
	cd frontend && corepack pnpm exec openapi-typescript ../contracts/openapi.json -o src/api/schema.d.ts
	git diff --exit-code -- contracts/ frontend/src/api/

contract:
	dotnet build backend/src/Zlapi.Bff/Zlapi.Bff.csproj --no-restore
	cd frontend && corepack pnpm exec openapi-typescript ../contracts/openapi.json -o src/api/schema.d.ts

e2e:
	cd frontend && corepack pnpm e2e

e2e-real:
	docker compose up --detach --build
	@trap 'docker compose down --timeout 10' EXIT; \
		ready=0; \
		for attempt in $$(seq 1 60); do \
			if curl --fail --silent http://127.0.0.1:8080/health/ready >/dev/null; then ready=1; break; fi; \
			sleep 2; \
		done; \
		if [ "$$ready" -ne 1 ]; then docker compose logs bff; exit 1; fi; \
		cd frontend && PLAYWRIGHT_BASE_URL=http://127.0.0.1:8080 corepack pnpm e2e

data:
	@echo "TODO T-005"

tiles:
	@echo "TODO T-006"

docker:
	docker build --tag zlapi-web:local .
