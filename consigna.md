# MIGRACIÓN COMPLETA DEL BACKEND DE C# A RUST

Quiero migrar completamente el backend actual de mi aplicación a Rust.

El backend actual está desarrollado en C# con ASP.NET Core y utiliza PostgreSQL.

El objetivo es reemplazar la implementación del backend por una arquitectura REST API desarrollada en Rust, manteniendo la compatibilidad con el frontend y las funcionalidades existentes.

## 1. ANÁLISIS DEL PROYECTO

Antes de modificar cualquier archivo:

- Analizá toda la estructura del backend actual.
- Identificá todos los controladores, servicios, modelos, DTO, repositorios y middlewares.
- Analizá las entidades y relaciones de PostgreSQL.
- Identificá todos los endpoints y métodos HTTP.
- Revisá autenticación, autorización y validaciones.
- Identificá las integraciones externas.
- Analizá las pruebas existentes.
- Identificá cómo se comunica el frontend con el backend.

Generá un inventario de funcionalidades y dependencias.

## 2. NUEVA TECNOLOGÍA

Utilizá:

- Rust como lenguaje principal.
- Axum para la API REST.
- Tokio para asincronía.
- SQLx para PostgreSQL.
- Serde para JSON.
- Utoipa para documentación OpenAPI.
- Tracing para registros.
- Validator para validaciones.

Seleccioná versiones compatibles y estables.

## 3. ARQUITECTURA

Organizá el backend utilizando separación por responsabilidades:

- config
- routes
- handlers
- services
- repositories
- models
- DTOs
- middleware
- errors
- database
- utils

Aplicá separación entre lógica de negocio, acceso a datos y presentación HTTP.

## 4. MIGRACIÓN FUNCIONAL

Migrá todas las funcionalidades del backend original.

Condiciones:

- No eliminar funcionalidades.
- No cambiar contratos de API sin justificación y aprobación.
- Mantener nombres, formatos y códigos HTTP de las respuestas cuando sea posible.
- Mantener las relaciones y restricciones de la base de datos.
- Mantener autenticación y autorización.
- Evitar duplicaciones de lógica.
- Implementar manejo centralizado de errores.
- Utilizar consultas parametrizadas.
- Proteger las variables de entorno y credenciales.

## 5. BASE DE DATOS

Conservar PostgreSQL.

- Revisar el esquema actual.
- Mantener los datos existentes.
- Crear migraciones SQL versionadas.
- No eliminar ni reinicializar tablas.
- Comprobar las relaciones y restricciones.
- Implementar un pool de conexiones.

## 6. PRUEBAS

Implementar:

- Pruebas unitarias.
- Pruebas de integración.
- Pruebas de endpoints.
- Pruebas de conexión a PostgreSQL.
- Pruebas de autenticación.
- Pruebas de compatibilidad con el frontend.

Ejecutar cargo fmt, cargo check, cargo clippy y cargo test.

## 7. MIGRACIÓN SEGURA

Realizar la migración por módulos.

Primero desarrollar una funcionalidad completa en Rust y compararla con su equivalente en C#.

No eliminar el backend original hasta verificar que todas las funcionalidades migradas funcionan correctamente.

No modificar ni destruir datos de producción.

## 8. DOCUMENTACIÓN

Generar documentación sobre:

- Arquitectura.
- Instalación de Rust.
- Dependencias.
- Variables de entorno.
- Configuración PostgreSQL.
- Ejecución del servidor.
- Endpoints.
- Pruebas.
- Compilación y despliegue.

## 9. FORMA DE TRABAJO

Primero entregá un informe de análisis y un plan de migración.

Esperá mi aprobación antes de modificar archivos.

Después realizá la migración por etapas, verificando cada módulo antes de continuar.

El resultado debe ser un backend funcional en Rust, no solamente una estructura de carpetas con archivos vacíos.

## 10. ETAPA 7: CIERRE

Es la última etapa de la migración. Antes de darla por terminada:

- Pruebas completas: `cargo fmt --check`, `cargo check`, `cargo clippy --all-targets -- -D warnings` y `cargo test` en verde. Además, la comparación con la API de C# de todas las etapas, sobre la misma base local, sin diferencias nuevas y sin filas de prueba sobrantes.
- Documentación final: el README del backend en Rust cubre arquitectura, instalación de Rust, dependencias, variables de entorno, configuración de PostgreSQL, ejecución, endpoints y pruebas. En esta etapa se agrega la sección de compilación y despliegue.
- Despliegue: un Dockerfile para el backend en Rust. No se cambia el servicio que hoy corre el backend en C#. Desplegar en producción y usar Supabase son decisiones del usuario.
- El backend en C# no se elimina en esta etapa. Se elimina sólo después de que el usuario apruebe el reemplazo, como indica la sección 7.