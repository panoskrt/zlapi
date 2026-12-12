# syntax=docker/dockerfile:1.7
# Multi-stage build (PLAN.md §4, T-004): pnpm build → dotnet publish → aspnet runtime (non-root, port 8080).
#   docker build -t zlapi:local .
#   docker run --rm -p 8080:8080 zlapi:local        → http://localhost:8080

ARG NODE_VERSION=24
ARG PNPM_VERSION=12.18.0
ARG DOTNET_VERSION=10.0

# ── 1. Frontend ──────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-alpine AS web
ARG PNPM_VERSION
WORKDIR /src
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    cd frontend && pnpm install --frozen-lockfile
# The type-check in `pnpm build` also covers tests that import contract examples and data/scoring.json.
COPY contracts/ contracts/
COPY data/scoring.json data/scoring.json
COPY frontend/ frontend/
# Link to the atrapos app on the Plan panel; unset → default URL, empty → hidden.
ARG VITE_ATRAPOS_URL
RUN cd frontend && pnpm build

# ── 2. Backend ───────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/sdk:${DOTNET_VERSION}-alpine AS api
WORKDIR /src
COPY global.json ./
COPY backend/Directory.Build.props backend/Directory.Packages.props backend/nuget.config backend/.editorconfig backend/
COPY backend/src/ backend/src/
RUN --mount=type=cache,id=nuget,target=/root/.nuget/packages \
    dotnet publish backend/src/Zlapi.Bff/Zlapi.Bff.csproj -c Release -o /out /p:UseAppHost=false

# ── 3. Runtime ───────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/aspnet:${DOTNET_VERSION}-alpine AS runtime
LABEL org.opencontainers.image.title="zlapi" \
      org.opencontainers.image.description="zlAPI Web: hiking go/no-go PWA + ASP.NET Core BFF for the Greek mountains (advisory only)"
# ICU for Greek-aware text normalization, tzdata for Europe/Athens.
RUN apk add --no-cache icu-libs tzdata
ENV DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false \
    ASPNETCORE_HTTP_PORTS=8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    ReferenceData__Path=/app/data
WORKDIR /app
COPY --from=api /out ./
# Only the base settings ship; secrets come from environment variables (D-06).
RUN rm -f appsettings.Development.json appsettings.Testing.json
COPY --from=web /src/frontend/dist ./wwwroot
COPY data/ ./data/
USER $APP_UID
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health/ready > /dev/null || exit 1
ENTRYPOINT ["dotnet", "Zlapi.Bff.dll"]
