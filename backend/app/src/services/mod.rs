pub mod attendance;
pub mod cache;
pub mod export;
pub mod auth;
pub mod language;
pub mod mail;
pub mod notifications;
pub mod rbac;
pub mod ratelimit;
pub mod storage;
pub mod support;
pub mod tasks;
pub mod users;

#[cfg(test)]
mod tests;

use std::sync::Arc;

use crate::{
    config::AppConfig,
    domain::repositories::{
        AttendanceRepository, ResetRepository, SessionRepository, SupportRepository,
        TaskRepository, UserRepository,
    },
};
use ratelimit::RateLimiter;

#[derive(Clone)]
pub struct AppServices {
    pub users: Arc<dyn UserRepository>,
    pub attendance: Arc<dyn AttendanceRepository>,
    pub tasks: Arc<dyn TaskRepository>,
    pub support: Arc<dyn SupportRepository>,
    pub resets: Arc<dyn ResetRepository>,
    pub sessions: Arc<dyn SessionRepository>,
    pub limiter: Arc<RateLimiter>,
    pub storage: Arc<storage::Storage>,
    pub config: AppConfig,
    pub http: reqwest::Client,
}
