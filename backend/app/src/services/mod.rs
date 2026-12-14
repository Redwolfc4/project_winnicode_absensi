pub mod attendance;
pub mod auth;
pub mod language;
pub mod support;
pub mod tasks;
pub mod users;

#[cfg(test)]
mod tests;

use std::sync::Arc;

use crate::{
    config::AppConfig,
    domain::repositories::{
        AttendanceRepository, SupportRepository, TaskRepository, UserRepository,
    },
};

#[derive(Clone)]
pub struct AppServices {
    pub users: Arc<dyn UserRepository>,
    pub attendance: Arc<dyn AttendanceRepository>,
    pub tasks: Arc<dyn TaskRepository>,
    pub support: Arc<dyn SupportRepository>,
    pub config: AppConfig,
    pub http: reqwest::Client,
}
