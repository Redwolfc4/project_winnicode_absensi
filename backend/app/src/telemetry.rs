//! Inisialisasi tracing + OpenTelemetry.
//!
//! - Selalu menulis log ke stdout (tracing-subscriber fmt).
//! - Jika `OTEL_EXPORTER_OTLP_ENDPOINT` diisi (mis. http://otel-collector:4317),
//!   span juga dikirim ke collector via OTLP/gRPC.
//! - `OTEL_SERVICE_NAME` menentukan nama service (default `absensiku-api`).

use opentelemetry::{global, trace::TracerProvider as _, KeyValue};
use opentelemetry_otlp::SpanExporter;
use opentelemetry_sdk::{trace::SdkTracerProvider, Resource};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

use crate::config::AppEnv;

/// Menyimpan provider agar semua span yang masih buffered dikirim saat shutdown.
pub struct TelemetryGuard {
    provider: Option<SdkTracerProvider>,
}

impl Drop for TelemetryGuard {
    fn drop(&mut self) {
        if let Some(provider) = self.provider.take() {
            if let Err(err) = provider.shutdown() {
                eprintln!("OpenTelemetry shutdown error: {err}");
            }
        }
    }
}

pub fn init(app_env: AppEnv) -> TelemetryGuard {
    // RUST_LOG eksplisit selalu menang; fallback filter mengikuti lingkungan.
    let filter =
        EnvFilter::try_from_default_env().unwrap_or_else(|_| app_env.default_log_filter().into());
    let fmt_layer = tracing_subscriber::fmt::layer();

    let endpoint = std::env::var("OTEL_EXPORTER_OTLP_ENDPOINT")
        .ok()
        .filter(|v| !v.trim().is_empty());

    let Some(_) = endpoint else {
        tracing_subscriber::registry().with(filter).with(fmt_layer).init();
        return TelemetryGuard { provider: None };
    };

    let service = std::env::var("OTEL_SERVICE_NAME")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "absensiku-api".to_string());

    let exporter = SpanExporter::builder()
        .with_tonic()
        .build()
        .expect("gagal membuat OTLP span exporter");

    let resource = Resource::builder()
        .with_attributes([KeyValue::new("service.version", env!("CARGO_PKG_VERSION"))])
        .with_service_name(service.clone())
        .build();

    let provider = SdkTracerProvider::builder()
        .with_batch_exporter(exporter)
        .with_resource(resource)
        .build();

    let tracer = provider.tracer(service);
    global::set_tracer_provider(provider.clone());

    tracing_subscriber::registry()
        .with(filter)
        .with(fmt_layer)
        .with(tracing_opentelemetry::layer().with_tracer(tracer))
        .init();

    TelemetryGuard {
        provider: Some(provider),
    }
}
