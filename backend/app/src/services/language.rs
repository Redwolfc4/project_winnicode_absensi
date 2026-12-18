pub fn canonical_job(value: &str) -> &str {
    match value.trim().to_lowercase().as_str() {
        "magang" | "intern" | "internship" | "实习" | "实习生" => "Magang",
        "karyawan" | "employee" | "staff" | "pegawai" | "员工" | "职员" => "Karyawan",
        "sub admin" | "sub-admin" | "subadmin" | "子管理员" => "Sub Admin",
        "admin" | "administrator" | "管理员" => "Admin",
        _ => value.trim(),
    }
}

pub fn canonical_attendance_action(value: &str) -> &str {
    match value.trim().to_lowercase().as_str() {
        "masuk" | "check in" | "check-in" | "checkin" | "in" | "上班" => "Masuk",
        "keluar" | "check out" | "check-out" | "checkout" | "out" | "下班" => "Keluar",
        _ => value.trim(),
    }
}

pub fn canonical_attendance_status(value: &str) -> &str {
    match value.trim().to_lowercase().as_str() {
        "1" | "hadir" | "present" | "attend" | "出席" => "1",
        "2" | "telat" | "late" | "迟到" => "2",
        "3" | "tidak hadir" | "alpha" | "absent" | "缺席" => "3",
        "4" | "libur" | "leave" | "off" | "休假" | "休息" => "4",
        _ => value.trim(),
    }
}

pub fn attendance_status_code(value: &serde_json::Value) -> Option<i32> {
    let parsed = match value {
        serde_json::Value::Number(n) => n.as_i64().and_then(|v| i32::try_from(v).ok()),
        serde_json::Value::String(s) => canonical_attendance_status(s).parse::<i32>().ok(),
        _ => None,
    }?;
    (1..=4).contains(&parsed).then_some(parsed)
}

pub fn canonical_support_status(value: &str) -> &str {
    match value.trim().to_lowercase().as_str() {
        "diproses" | "processing" | "in progress" | "in-progress" | "处理中" => "Diproses",
        "selesai" | "done" | "completed" | "complete" | "finished" | "已完成" | "完成" => {
            "Selesai"
        }
        _ => value.trim(),
    }
}

pub fn canonical_task_status(value: &str) -> &str {
    match value.trim().to_lowercase().as_str() {
        "diterima" | "accepted" | "accept" | "已接受" | "接受" => "Diterima",
        "pending" | "待处理" | "待审核" => "Pending",
        "selesai" | "done" | "completed" | "已完成" | "完成" => "Selesai",
        "submitted" | "dikirim" | "提交" | "已提交" => "Submitted",
        _ => value.trim(),
    }
}
