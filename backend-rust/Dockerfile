# API de Re Sí! en Rust: imagen para Render (o cualquier Docker).
#
# El contexto de construcción es la RAÍZ del repo (no esta carpeta), porque la imagen también lleva el sitio
# web compilado de backend/ReSi.Api/wwwroot:
#
#   docker build -f backend-rust/Dockerfile -t resi-api-rust .
#   docker run --rm -p 5090:5090 --env-file backend-rust/.env -e POSTGRES_HOST=host.docker.internal resi-api-rust
#
# Las variables de entorno son las de backend-rust/.env.example. En Render se define PORT sola.

# ---------- compilación ----------
FROM rust:1-bookworm AS build
WORKDIR /src

# Primero sólo las dependencias (con un código vacío): mientras no cambien Cargo.toml ni Cargo.lock, esta
# capa queda en el caché y las compilaciones siguientes sólo compilan el código propio.
COPY backend-rust/Cargo.toml backend-rust/Cargo.lock ./
RUN mkdir src && echo "fn main() {}" > src/main.rs \
    && cargo build --release --locked \
    && rm -rf src

# Después el código propio y las migraciones (se incluyen en el ejecutable al compilar). El `touch` es necesario:
# Cargo se guía por la fecha de los archivos y, si no, daría por compilado el código vacío de arriba.
COPY backend-rust/migrations ./migrations
COPY backend-rust/src ./src
RUN touch src/main.rs && cargo build --release --locked

# ---------- imagen final ----------
FROM debian:bookworm-slim
# ca-certificates: las llamadas HTTPS a Expo (push), a Roboflow (visión) y a PostgreSQL con SSL (Supabase).
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home --home-dir /app app

WORKDIR /app
COPY --from=build /src/target/release/resi-api /app/resi-api
# El sitio web (inicio, panel y app instalable) que sirve la API, como en la imagen de C#.
COPY backend/ReSi.Api/wwwroot /app/wwwroot

# Las fotos que suben los alumnos. En Render gratis el disco se borra en cada despliegue (igual que con C#).
RUN mkdir -p /app/uploads && chown -R app:app /app/uploads
ENV WWWROOT_PATH=/app/wwwroot \
    UPLOADS_PATH=/app/uploads
USER app
# Escucha en PORT (Render) o en API_PORT; sin ninguna de las dos, en el 5080.
EXPOSE 5080
ENTRYPOINT ["/app/resi-api"]
