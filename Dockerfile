FROM node:24-alpine AS frontend-build
WORKDIR /src/frontend
RUN corepack enable
COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY frontend/ ./
COPY contracts/ /src/contracts/
RUN pnpm build

FROM mcr.microsoft.com/dotnet/sdk:10.0-alpine AS backend-build
WORKDIR /src
COPY backend/ ./backend/
COPY contracts/ ./contracts/
COPY data/ ./data/
RUN dotnet restore backend/Zlapi.sln
RUN dotnet publish backend/src/Zlapi.Bff/Zlapi.Bff.csproj \
    --configuration Release \
    --no-restore \
    --output /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0-alpine AS runtime
WORKDIR /app
COPY --from=backend-build /app/publish/ ./
COPY --from=frontend-build /src/frontend/dist/ ./wwwroot/
COPY data/ ./data/
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
USER $APP_UID
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://127.0.0.1:8080/health || exit 1
ENTRYPOINT ["dotnet", "Zlapi.Bff.dll"]
