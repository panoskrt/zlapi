# syntax=docker/dockerfile:1.7
# Multi-stage build (PLAN.md §4, T-004): pnpm build → dotnet publish → aspnet runtime (non-root, port 8080).

# ── 1. Frontend ──────────────────────────────────────────────────────────────
FROM node:24-alpine AS web
WORKDIR /src
RUN corepack enable
COPY frontend/package.json frontend/pnpm-lock.yaml frontend/
RUN cd frontend && pnpm install --frozen-lockfile
COPY contracts/ contracts/
COPY frontend/ frontend/
RUN cd frontend && pnpm build

# ── 2. Backend ───────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/sdk:10.0-alpine AS api
WORKDIR /src
COPY global.json ./
COPY backend/ backend/
RUN dotnet publish backend/src/Zlapi.Bff/Zlapi.Bff.csproj -c Release -o /out /p:UseAppHost=false

# ── 3. Runtime ───────────────────────────────────────────────────────────────
FROM mcr.microsoft.com/dotnet/aspnet:10.0-alpine AS runtime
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
