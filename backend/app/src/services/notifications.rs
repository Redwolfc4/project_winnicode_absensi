//! Notifikasi lewat RabbitMQ.
//! - Antrean job: API publish ke queue durable `notifications.jobs`; worker consume dengan ack manual,
//!   menyimpan ke Mongo lalu publish ke exchange topic `notifications` dengan routing key `user.{id}`.
//! - Pub/sub: setiap stream SSE membuat queue exclusive yang di-bind ke routing key user itu
//!   (subscriber mendaftar dengan bind ini). Queue hilang otomatis saat stream ditutup.

use std::time::Duration;

use bson::{oid::ObjectId, DateTime};
use futures_util::StreamExt;
use lapin::{
    options::{
        BasicAckOptions, BasicConsumeOptions, BasicNackOptions, BasicPublishOptions, BasicQosOptions,
        ExchangeDeclareOptions, QueueBindOptions, QueueDeclareOptions,
    },
    types::FieldTable,
    BasicProperties, Channel, Connection, ConnectionProperties, Consumer, ExchangeKind,
};
use serde::{Deserialize, Serialize};

use crate::{domain::models::NotificationDoc, error::AppError, repositories::notifications::NotificationRepo};

pub const EXCHANGE: &str = "notifications";
pub const JOB_QUEUE: &str = "notifications.jobs";

/// Routing key per user; subscriber mem-bind queue-nya ke key ini.
pub fn routing_key(user_id: &ObjectId) -> String {
    format!("user.{user_id}")
}

/// Bentuk notifikasi yang dikirim ke klien (JSON), dipakai list maupun stream.
#[derive(Debug, Serialize, Deserialize, PartialEq)]
pub struct NotificationView {
    pub id: String,
    pub title: String,
    pub body: String,
    pub read: bool,
    pub created_at: String,
}

impl NotificationView {
    pub fn from_doc(doc: &NotificationDoc) -> Self {
        Self {
            id: doc.id.map(|id| id.to_hex()).unwrap_or_default(),
            title: doc.title.clone(),
            body: doc.body.clone(),
            read: doc.read,
            created_at: doc.created_at.to_chrono().to_rfc3339(),
        }
    }
}

/// Job yang masuk antrean.
#[derive(Debug, Serialize, Deserialize)]
pub struct NotifyJob {
    pub user_id: String,
    pub title: String,
    pub body: String,
}

pub async fn connect(url: &str) -> lapin::Result<Connection> {
    Connection::connect(url, ConnectionProperties::default()).await
}

/// Deklarasi topologi (idempotent); dipanggil di setiap channel yang membutuhkannya.
async fn declare_topology(ch: &Channel) -> lapin::Result<()> {
    let durable = ExchangeDeclareOptions { durable: true, ..Default::default() };
    ch.exchange_declare(EXCHANGE.into(), ExchangeKind::Topic, durable, FieldTable::default())
        .await?;
    let durable = QueueDeclareOptions { durable: true, ..Default::default() };
    ch.queue_declare(JOB_QUEUE.into(), durable, FieldTable::default()).await?;
    Ok(())
}

/// Dorong job ke antrean durable (pesan persisten).
pub async fn enqueue(conn: &Connection, job: &NotifyJob) -> Result<(), AppError> {
    let ch = conn.create_channel().await.map_err(AppError::internal)?;
    declare_topology(&ch).await.map_err(AppError::internal)?;
    let payload = serde_json::to_vec(job).map_err(AppError::internal)?;
    let props = BasicProperties::default().with_delivery_mode(2);
    ch.basic_publish("".into(), JOB_QUEUE.into(), BasicPublishOptions::default(), &payload, props)
        .await
        .map_err(AppError::internal)?;
    Ok(())
}

/// Membuat subscription untuk satu user. Channel dikembalikan agar pemanggil menutupnya saat selesai.
pub async fn subscribe(conn: &Connection, user_id: &ObjectId) -> Result<(Channel, Consumer), AppError> {
    let ch = conn.create_channel().await.map_err(AppError::internal)?;
    declare_topology(&ch).await.map_err(AppError::internal)?;
    let exclusive = QueueDeclareOptions { exclusive: true, auto_delete: true, ..Default::default() };
    let queue = ch
        .queue_declare("".into(), exclusive, FieldTable::default())
        .await
        .map_err(AppError::internal)?;
    let name = queue.name().clone();
    ch.queue_bind(name.clone(), EXCHANGE.into(), routing_key(user_id).into(), QueueBindOptions::default(), FieldTable::default())
        .await
        .map_err(AppError::internal)?;
    let no_ack = BasicConsumeOptions { no_ack: true, ..Default::default() };
    let consumer = ch
        .basic_consume(name, "".into(), no_ack, FieldTable::default())
        .await
        .map_err(AppError::internal)?;
    Ok((ch, consumer))
}

/// Worker jalan selamanya; bila koneksi putus, coba lagi setelah jeda.
pub async fn run_worker(repo: NotificationRepo, amqp_url: String) {
    loop {
        if let Err(err) = worker_loop(&repo, &amqp_url).await {
            tracing::warn!(error = %err, "worker notifikasi terputus, mencoba lagi");
        }
        tokio::time::sleep(Duration::from_secs(3)).await;
    }
}

async fn worker_loop(repo: &NotificationRepo, amqp_url: &str) -> lapin::Result<()> {
    let conn = connect(amqp_url).await?;
    let ch = conn.create_channel().await?;
    declare_topology(&ch).await?;
    ch.basic_qos(10, BasicQosOptions::default()).await?;
    let mut consumer = ch
        .basic_consume(JOB_QUEUE.into(), "notif-worker".into(), BasicConsumeOptions::default(), FieldTable::default())
        .await?;
    while let Some(delivery) = consumer.next().await {
        let delivery = delivery?;
        match handle_job(repo, &ch, &delivery.data).await {
            Ok(()) => {
                delivery.ack(BasicAckOptions::default()).await?;
            }
            // Job rusak tidak akan pernah berhasil: buang, jangan diulang terus.
            Err(JobError::Invalid(err)) => {
                tracing::warn!(error = %err, "job notifikasi tidak valid, dibuang");
                delivery.nack(BasicNackOptions { requeue: false, ..Default::default() }).await?;
            }
            // Gagal simpan (mis. Mongo down): kembalikan ke antrean dan beri jeda.
            Err(JobError::Retry(err)) => {
                tracing::warn!(error = %err, "gagal menyimpan notifikasi, dicoba ulang");
                tokio::time::sleep(Duration::from_secs(1)).await;
                delivery.nack(BasicNackOptions { requeue: true, ..Default::default() }).await?;
            }
        }
    }
    Ok(())
}

enum JobError {
    Invalid(String),
    Retry(String),
}

async fn handle_job(repo: &NotificationRepo, ch: &Channel, raw: &[u8]) -> Result<(), JobError> {
    let job: NotifyJob = serde_json::from_slice(raw).map_err(|e| JobError::Invalid(e.to_string()))?;
    let user_id = ObjectId::parse_str(&job.user_id).map_err(|e| JobError::Invalid(e.to_string()))?;
    let mut doc = NotificationDoc {
        id: None,
        user_id,
        title: job.title,
        body: job.body,
        read: false,
        created_at: DateTime::now(),
    };
    doc.id = Some(repo.insert(doc.clone()).await.map_err(|e| JobError::Retry(e.to_string()))?);
    let payload = serde_json::to_vec(&NotificationView::from_doc(&doc))
        .map_err(|e| JobError::Invalid(e.to_string()))?;
    // Notifikasi sudah tersimpan; gagal push live hanya dicatat (daftar tetap memuatnya).
    if let Err(err) = ch
        .basic_publish(EXCHANGE.into(), routing_key(&user_id).into(), BasicPublishOptions::default(), &payload, BasicProperties::default())
        .await
    {
        tracing::warn!(error = %err, "publish live notifikasi gagal");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routing_key_is_scoped_per_user() {
        let id = ObjectId::parse_str("65a1b2c3d4e5f60718293a4b").unwrap();
        assert_eq!(routing_key(&id), "user.65a1b2c3d4e5f60718293a4b");
    }

    #[test]
    fn job_round_trips_through_queue_format() {
        let job = NotifyJob {
            user_id: "65a1b2c3d4e5f60718293a4b".into(),
            title: "Judul".into(),
            body: "Isi".into(),
        };
        let back: NotifyJob = serde_json::from_slice(&serde_json::to_vec(&job).unwrap()).unwrap();
        assert_eq!(back.user_id, job.user_id);
        assert_eq!(back.title, "Judul");
    }
}
