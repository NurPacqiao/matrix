# Build stage
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY OhtaniApi.csproj ./
# ReadyToRun precompiles the code, so a free-tier instance that went to sleep wakes up faster.
# It needs a runtime identifier: --use-current-runtime takes the build machine's (linux-x64 on Render).
RUN dotnet restore --use-current-runtime -p:PublishReadyToRun=true
COPY . .
RUN dotnet publish -c Release -o /app --no-restore --use-current-runtime --self-contained false -p:PublishReadyToRun=true

# Runtime stage. Chiseled: no shell or package manager, a smaller image, and a non-root user.
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled
WORKDIR /app
COPY --from=build /app .
# Render routes traffic to this port. All secrets come from environment variables
# set in the Render dashboard (ConnectionStrings__DefaultConnection, Jwt__Key, ...).
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080
USER $APP_UID
ENTRYPOINT ["dotnet", "OhtaniApi.dll"]
