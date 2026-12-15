//! Menentukan IP klien untuk limiter per IP.

use std::net::SocketAddr;

use axum::http::HeaderMap;

/// IP klien. Dengan `trust_proxy` (reverse proxy yang menimpa `X-Forwarded-For`), ambil entri pertama.
/// Selain itu pakai alamat koneksi langsung, agar klien tidak bisa memalsukan IP.
pub fn client_ip(headers: &HeaderMap, peer: SocketAddr, trust_proxy: bool) -> String {
    if trust_proxy {
        let forwarded = headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(',').next())
            .map(str::trim)
            .filter(|s| !s.is_empty());
        if let Some(ip) = forwarded {
            return ip.to_string();
        }
    }
    peer.ip().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn ignores_forwarded_header_unless_proxy_is_trusted() {
        let peer: SocketAddr = "10.0.0.5:4000".parse().unwrap();
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-forwarded-for",
            HeaderValue::from_static("198.51.100.9, 10.0.0.1"),
        );
        assert_eq!(client_ip(&headers, peer, false), "10.0.0.5");
        assert_eq!(client_ip(&headers, peer, true), "198.51.100.9");
        assert_eq!(client_ip(&HeaderMap::new(), peer, true), "10.0.0.5");
    }
}
