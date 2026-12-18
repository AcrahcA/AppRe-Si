//! API REST de ReSí! en Rust (Axum + SQLx + PostgreSQL).
//! Reemplaza, módulo por módulo, a la API de C# en `backend/` manteniendo los mismos contratos.

pub mod config;
pub mod database;
pub mod docs;
pub mod dtos;
pub mod errors;
pub mod estado;
pub mod handlers;
pub mod middleware;
pub mod models;
pub mod repositories;
pub mod routes;
pub mod services;
pub mod utils;

pub use estado::EstadoApp;
pub use routes::crear_router;
