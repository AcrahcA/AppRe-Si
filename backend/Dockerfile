FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY ReSi.Api/ReSi.Api.csproj ReSi.Api/
RUN dotnet restore ReSi.Api/ReSi.Api.csproj
COPY ReSi.Api/ ReSi.Api/
RUN dotnet publish ReSi.Api/ReSi.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
ENV UPLOADS_PATH=/app/uploads
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "ReSi.Api.dll"]
