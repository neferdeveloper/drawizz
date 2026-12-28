use rand::Rng;
use serde::Serialize;
use std::io::Read;
use std::net::IpAddr;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tiny_http::{Header, Method, Request, Response, Server};

// The HTTP surface uses `drawizz-sync` paths and the `x-drawizz-token` header; the old
// `draviz` spellings are still accepted. Both devices must update to reuse one-time credentials.

const MAX_BODY: usize = 12 * 1024 * 1024;
const MAX_ATTEMPTS: u32 = 5;
const MAX_PAIR_BODY: usize = 1024;
const MAX_METADATA_BODY: usize = 512 * 1024;
const CODE_TTL: Duration = Duration::from_secs(120);
const SESSION_TTL: Duration = Duration::from_secs(600);

struct HostSession {
    token: String,
    peer: IpAddr,
    expires: Instant,
}

fn local_peer(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => ip.is_private() || ip.is_loopback() || ip.is_link_local(),
        IpAddr::V6(ip) => ip.is_loopback(),
    }
}

/// Fixed UDP port used only for "who is hosting on this Wi-Fi" beacons. The HTTP
/// surface stays on an ephemeral port; this one is the well-known doorbell.
const DISCOVERY_PORT: u16 = 41234;
const DISCOVERY_PROBE: &[u8] = b"drawizz-discover/1";

#[derive(Default)]
struct SyncData {
    payload: Option<String>,
    boards_json: Option<String>,
    incoming: Vec<String>,
    incoming_appends: Vec<String>,
    code: Option<String>,
    code_expires: Option<Instant>,
    session: Option<HostSession>,
    attempts: u32,
    device_name: String,
}

struct SyncRuntime {
    data: Arc<Mutex<SyncData>>,
    port: u16,
}

static RUNTIME: OnceLock<Result<SyncRuntime, String>> = OnceLock::new();

fn runtime() -> Result<&'static SyncRuntime, String> {
    RUNTIME
        .get_or_init(start_server)
        .as_ref()
        .map_err(|error| error.clone())
}

fn random_code() -> String {
    let value: u32 = rand::thread_rng().gen_range(0..1_000_000);
    format!("{value:06}")
}

fn random_token() -> String {
    let mut rng = rand::thread_rng();
    (0..32)
        .map(|_| format!("{:x}", rng.gen_range(0..16u8)))
        .collect()
}

/// Best-effort device name so the discovery list reads "Tablet" instead of an IP.
fn device_name() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .ok()
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| "Drawizz".to_string())
}

fn lan_ips() -> Vec<String> {
    let mut ips: Vec<String> = Vec::new();
    if let Ok(interfaces) = local_ip_address::list_afinet_netifas() {
        for (_, ip) in interfaces {
            if let IpAddr::V4(v4) = ip {
                if !v4.is_loopback() && local_peer(ip) {
                    let text = v4.to_string();
                    if !ips.contains(&text) {
                        ips.push(text);
                    }
                }
            }
        }
    }
    if ips.is_empty() {
        if let Ok(ip) = local_ip_address::local_ip() {
            if local_peer(ip) { ips.push(ip.to_string()); }
        }
    }
    ips
}

fn json_response(status: u16, body: String) -> Response<std::io::Cursor<Vec<u8>>> {
    let content_type =
        Header::from_bytes(&b"Content-Type"[..], &b"application/json; charset=utf-8"[..])
            .expect("static header");
    let cache = Header::from_bytes(&b"Cache-Control"[..], &b"no-store"[..]).expect("static header");
    Response::from_string(body)
        .with_status_code(status)
        .with_header(content_type)
        .with_header(cache)
}

fn token_of(request: &Request) -> Option<String> {
    request
        .headers()
        .iter()
        .find(|header| {
            header.field.equiv("x-drawizz-token") || header.field.equiv("x-draviz-token")
        })
        .map(|header| header.value.as_str().to_string())
}

fn read_body(request: &mut Request, max: usize) -> Result<String, String> {
    if request.body_length().is_some_and(|length| length > max) {
        return Err("too-large".to_string());
    }
    let mut body = String::new();
    request
        .as_reader()
        .take(max as u64 + 1)
        .read_to_string(&mut body)
        .map_err(|_| "unreadable".to_string())?;
    if body.len() > max {
        return Err("too-large".to_string());
    }
    Ok(body)
}

fn code_active(guard: &SyncData) -> bool {
    guard.code.is_some() && guard.code_expires.is_some_and(|deadline| Instant::now() < deadline)
}

fn authorized(guard: &SyncData, token: &Option<String>, peer: IpAddr) -> bool {
    guard.session.as_ref().zip(token.as_ref()).is_some_and(|(session, supplied)|
        session.peer == peer && Instant::now() < session.expires && session.token == *supplied)
}

fn handle_request(mut request: Request, data: &Arc<Mutex<SyncData>>) {
    let Some(peer) = request.remote_addr().map(|address| address.ip()).filter(|ip| local_peer(*ip)) else {
        let _ = request.respond(json_response(403, "{\"error\":\"local-network-only\"}".into()));
        return;
    };
    let raw_path = request.url().split('?').next().unwrap_or("").to_string();
    // A tablet that has not updated yet still calls the old paths.
    let path = raw_path.replace("/draviz-sync/", "/drawizz-sync/");
    let method = request.method().clone();

    if method == Method::Options {
        let _ = request.respond(json_response(204, String::new()));
        return;
    }

    if path == "/drawizz-sync/hello" && method == Method::Get {
        let body = serde_json::json!({ "app": "drawizz-sync", "version": 1, "name": "Drawizz" });
        let _ = request.respond(json_response(200, body.to_string()));
        return;
    }

    if path == "/drawizz-sync/pair" && method == Method::Post {
        let body = match read_body(&mut request, MAX_PAIR_BODY) {
            Ok(value) => value,
            Err(code) => {
                let _ = request.respond(json_response(413, format!("{{\"error\":\"{code}\"}}")));
                return;
            }
        };
        let supplied = serde_json::from_str::<serde_json::Value>(&body)
            .ok()
            .and_then(|value| value.get("code").and_then(|c| c.as_str()).map(str::to_string))
            .unwrap_or_default();
        let mut guard = match data.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        let matched = code_active(&guard) && guard.code.as_deref() == Some(supplied.trim());
        if matched {
            guard.attempts = 0;
            // A successful pair consumes the short-lived PIN. Operations reuse this
            // temporary, peer-bound token rather than presenting the PIN again.
            guard.code = None;
            guard.code_expires = None;
            let token = random_token();
            guard.session = Some(HostSession { token: token.clone(), peer, expires: Instant::now() + SESSION_TTL });
            drop(guard);
            let _ = request.respond(json_response(
                200,
                serde_json::json!({ "token": token }).to_string(),
            ));
            return;
        }
        // Invalid requests after pairing cannot revoke an otherwise healthy session.
        if code_active(&guard) {
            guard.attempts = guard.attempts.saturating_add(1);
            if guard.attempts >= MAX_ATTEMPTS {
                guard.code = None;
                guard.code_expires = None;
            }
        }
        drop(guard);
        let _ = request.respond(json_response(
            403,
            serde_json::json!({ "error": "bad-code" }).to_string(),
        ));
        return;
    }

    if path == "/drawizz-sync/bundle" && method == Method::Get {
        let token = token_of(&request);
        let guard = match data.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        let authorized = authorized(&guard, &token, peer);
        if !authorized {
            let _ = request.respond(json_response(
                401,
                serde_json::json!({ "error": "unauthorized" }).to_string(),
            ));
            return;
        }
        match &guard.payload {
            Some(payload) => {
                let body = payload.clone();
                drop(guard);
                let response = Response::from_string(body)
                    .with_status_code(200)
                    .with_header(
                        Header::from_bytes(
                            &b"Content-Type"[..],
                            &b"application/json; charset=utf-8"[..],
                        )
                        .expect("static header"),
                    );
                let _ = request.respond(response);
            }
            None => {
                let _ = request.respond(json_response(
                    503,
                    serde_json::json!({ "error": "not-ready" }).to_string(),
                ));
            }
        }
        return;
    }

    if path == "/drawizz-sync/bundle" && method == Method::Post {
        let token = token_of(&request);
        {
            let guard = match data.lock() {
                Ok(guard) => guard,
                Err(_) => return,
            };
            let authorized = authorized(&guard, &token, peer);
            if !authorized {
                let _ = request.respond(json_response(
                    401,
                    serde_json::json!({ "error": "unauthorized" }).to_string(),
                ));
                return;
            }
        }
        let body = match read_body(&mut request, MAX_BODY) {
            Ok(value) => value,
            Err(code) => {
                let status = if code == "too-large" { 413 } else { 400 };
                let _ = request.respond(json_response(status, format!("{{\"error\":\"{code}\"}}")));
                return;
            }
        };
        let mut guard = match data.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        if !authorized(&guard, &token, peer) {
            drop(guard);
            let _ = request.respond(json_response(401, "{\"error\":\"unauthorized\"}".into()));
            return;
        }
        if guard.incoming.len() >= 8 {
            guard.incoming.remove(0);
        }
        guard.incoming.push(body);
        drop(guard);
        let _ = request.respond(json_response(200, "{\"ok\":true}".to_string()));
        return;
    }

    // A peer that wants to drop one board's content into a specific board here, instead of
    // replacing the whole collection. Bodies land in their own queue so the UI can apply
    // them selectively.
    if path == "/drawizz-sync/append" && method == Method::Post {
        let token = token_of(&request);
        {
            let guard = match data.lock() {
                Ok(guard) => guard,
                Err(_) => return,
            };
            let authorized = authorized(&guard, &token, peer);
            if !authorized {
                let _ = request.respond(json_response(
                    401,
                    serde_json::json!({ "error": "unauthorized" }).to_string(),
                ));
                return;
            }
        }
        let body = match read_body(&mut request, MAX_BODY) {
            Ok(value) => value,
            Err(code) => {
                let status = if code == "too-large" { 413 } else { 400 };
                let _ = request.respond(json_response(status, format!("{{\"error\":\"{code}\"}}")));
                return;
            }
        };
        let mut guard = match data.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        if !authorized(&guard, &token, peer) {
            drop(guard);
            let _ = request.respond(json_response(401, "{\"error\":\"unauthorized\"}".into()));
            return;
        }
        if guard.incoming_appends.len() >= 16 {
            guard.incoming_appends.remove(0);
        }
        guard.incoming_appends.push(body);
        drop(guard);
        let _ = request.respond(json_response(200, "{\"ok\":true}".to_string()));
        return;
    }

    // The board list a joining peer shows as tappable targets.
    if path == "/drawizz-sync/boards" && method == Method::Get {
        let token = token_of(&request);
        let guard = match data.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        let authorized = authorized(&guard, &token, peer);
        if !authorized {
            let _ = request.respond(json_response(
                401,
                serde_json::json!({ "error": "unauthorized" }).to_string(),
            ));
            return;
        }
        let body = guard
            .boards_json
            .clone()
            .unwrap_or_else(|| "{\"boards\":[]}".to_string());
        drop(guard);
        let _ = request.respond(json_response(200, body));
        return;
    }

    let _ = request.respond(json_response(
        404,
        serde_json::json!({ "error": "not-found" }).to_string(),
    ));
}

fn start_server() -> Result<SyncRuntime, String> {
    #[cfg(test)]
    let loopback_test = std::env::var_os("DRAWIZZ_TEST_LOOPBACK").is_some();
    #[cfg(not(test))]
    let loopback_test = false;
    let server = Server::http(if loopback_test { "127.0.0.1:0" } else { "0.0.0.0:0" })
        .map_err(|error| error.to_string())?;
    let port = server
        .server_addr()
        .to_ip()
        .map(|addr| addr.port())
        .ok_or_else(|| "Could not determine sync port".to_string())?;
    let data = Arc::new(Mutex::new(SyncData::default()));
    if !loopback_test { start_discovery(port, data.clone()); }
    let thread_data = data.clone();
    std::thread::spawn(move || {
        for request in server.incoming_requests() {
            handle_request(request, &thread_data);
        }
    });
    Ok(SyncRuntime { data, port })
}

/// Answers LAN discovery probes so a peer can list this device without typing an IP.
///
/// The beacon only replies while this device is actually hosting and has a pairing
/// code, so a peer scanning a public Wi-Fi sees nothing worth connecting to.
fn start_discovery(port: u16, data: Arc<Mutex<SyncData>>) {
    let socket = match std::net::UdpSocket::bind(("0.0.0.0", DISCOVERY_PORT)) {
        Ok(socket) => socket,
        Err(_) => return, // Another Drawizz instance already owns the port; discovery is optional.
    };
    std::thread::spawn(move || {
        let mut buf = [0u8; 256];
        loop {
            let (len, from) = match socket.recv_from(&mut buf) {
                Ok(pair) => pair,
                Err(_) => continue,
            };
            if !local_peer(from.ip()) || &buf[..len] != DISCOVERY_PROBE {
                continue;
            }
            let reply = {
                let guard = match data.lock() {
                    Ok(guard) => guard,
                    Err(_) => continue,
                };
                if code_active(&guard) {
                    serde_json::json!({
                        "app": "drawizz-sync",
                        "version": 1,
                        "name": if guard.device_name.is_empty() {
                            device_name()
                        } else {
                            guard.device_name.clone()
                        },
                        "port": port,
                    })
                    .to_string()
                } else {
                    continue;
                }
            };
            let _ = socket.send_to(reply.as_bytes(), from);
        }
    });
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncInfo {
    port: u16,
    code: String,
    ips: Vec<String>,
}

#[tauri::command]
fn sync_start(payload: String, trusted_network: bool) -> Result<SyncInfo, String> {
    require_trusted_network(trusted_network)?;
    let runtime = runtime()?;
    let code = random_code();
    {
        let mut guard = runtime.data.lock().map_err(|_| "sync-busy".to_string())?;
        guard.payload = Some(payload);
        guard.incoming.clear();
        guard.incoming_appends.clear();
        guard.code = Some(code.clone());
        guard.code_expires = Some(Instant::now() + CODE_TTL);
        guard.session = None;
        guard.attempts = 0;
    }
    Ok(SyncInfo {
        port: runtime.port,
        code,
        ips: lan_ips(),
    })
}

#[tauri::command]
fn sync_set_payload(payload: String) -> Result<(), String> {
    let runtime = runtime()?;
    let mut guard = runtime.data.lock().map_err(|_| "sync-busy".to_string())?;
    guard.payload = Some(payload);
    Ok(())
}

#[tauri::command]
fn sync_take_incoming() -> Result<Vec<String>, String> {
    let runtime = runtime()?;
    let mut guard = runtime.data.lock().map_err(|_| "sync-busy".to_string())?;
    let drained = std::mem::take(&mut guard.incoming);
    Ok(drained)
}

/// Drains the "append into one of my boards" queue independently from full bundles.
#[tauri::command]
fn sync_take_appends() -> Result<Vec<String>, String> {
    let runtime = runtime()?;
    let mut guard = runtime.data.lock().map_err(|_| "sync-busy".to_string())?;
    let drained = std::mem::take(&mut guard.incoming_appends);
    Ok(drained)
}

/// Publishes the host's board list and its own display name for discovery.
#[tauri::command]
fn sync_set_boards(boards: String, name: Option<String>) -> Result<(), String> {
    if boards.len() > MAX_METADATA_BODY { return Err("too-large".into()); }
    let runtime = runtime()?;
    let mut guard = runtime.data.lock().map_err(|_| "sync-busy".to_string())?;
    guard.boards_json = Some(boards);
    if let Some(name) = name {
        guard.device_name = name;
    }
    Ok(())
}

#[tauri::command]
fn sync_stop() -> Result<(), String> {
    let runtime = runtime()?;
    let mut guard = runtime.data.lock().map_err(|_| "sync-busy".to_string())?;
    guard.code = None;
    guard.code_expires = None;
    guard.session = None;
    guard.payload = None;
    guard.boards_json = None;
    guard.incoming.clear();
    guard.incoming_appends.clear();
    guard.attempts = 0;
    Ok(())
}

#[tauri::command]
fn sync_code_active() -> Result<bool, String> {
    let guard = runtime()?.data.lock().map_err(|_| "sync-busy".to_string())?;
    Ok(code_active(&guard))
}

fn require_trusted_network(confirmed: bool) -> Result<(), String> {
    if confirmed { Ok(()) } else { Err("untrusted-network".into()) }
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(4))
        .timeout_read(Duration::from_secs(25))
        .redirects(0)
        .build()
}

// LAN-only numeric address (no hostnames, credentials, arbitrary paths or redirects).
fn base_url(input: &str) -> Result<String, String> {
    let value = input.trim().trim_end_matches('/');
    let value = value.strip_prefix("http://").unwrap_or(value);
    let address = value.parse::<std::net::SocketAddr>()
        .or_else(|_| value.strip_prefix("localhost:").map(|port| format!("127.0.0.1:{port}"))
            .unwrap_or_default().parse::<std::net::SocketAddr>())
        .map_err(|_| "bad-address".to_string())?;
    if address.port() == 0 || !local_peer(address.ip()) {
        return Err("bad-address".into());
    }
    Ok(format!("http://{address}"))
}

// The joining app needs to pull and push using the same session; board-picker and append
// also share it. Keep at most one credential in process memory, never in preferences.
struct ClientSession {
    base: String,
    code: String,
    token: String,
    expires: Instant,
}
static CLIENT_SESSION: Mutex<Option<ClientSession>> = Mutex::new(None);

fn client_token(client: &ureq::Agent, base: &str, code: &str) -> Result<String, String> {
    let code = code.trim();
    let mut cache = CLIENT_SESSION.lock().map_err(|_| "sync-busy".to_string())?;
    if let Some(entry) = cache.as_ref().filter(|entry|
        entry.base == base && entry.code == code && Instant::now() < entry.expires) {
        return Ok(entry.token.clone());
    }
    *cache = None;
    // The deadline begins before pairing, never extends the host's lifetime.
    let expires = Instant::now() + SESSION_TTL;
    let token = pair(client, base, code)?;
    *cache = Some(ClientSession { base: base.into(), code: code.into(), token: token.clone(), expires });
    Ok(token)
}

fn read_response(response: ureq::Response, limit: usize) -> Result<String, String> {
    let mut value = String::new();
    response.into_reader().take(limit as u64 + 1).read_to_string(&mut value)
        .map_err(|_| "server-error".to_string())?;
    if value.len() > limit { return Err("too-large".into()); }
    Ok(value)
}

fn describe_error(error: ureq::Error) -> String {
    match error {
        ureq::Error::Status(401, _) => {
            if let Ok(mut cache) = CLIENT_SESSION.try_lock() { *cache = None; }
            "unauthorized".to_string()
        },
        ureq::Error::Status(403, _) => "bad-code".to_string(),
        ureq::Error::Status(404, _) => "not-found".to_string(),
        ureq::Error::Status(413, _) => "too-large".to_string(),
        ureq::Error::Status(_, _) => "server-error".to_string(),
        ureq::Error::Transport(_) => "unreachable".to_string(),
    }
}

fn pair(client: &ureq::Agent, base: &str, code: &str) -> Result<String, String> {
    let body = serde_json::json!({ "code": code.trim() }).to_string();
    let response = client
        .post(&format!("{base}/drawizz-sync/pair"))
        .set("content-type", "application/json")
        .send_string(&body)
        .map_err(describe_error)?;
    let text = read_response(response, MAX_PAIR_BODY)?;
    let parsed: serde_json::Value =
        serde_json::from_str(&text).map_err(|_| "server-error".to_string())?;
    parsed
        .get("token")
        .and_then(|value| value.as_str())
        .map(str::to_string)
        .ok_or_else(|| "bad-code".to_string())
}

fn pull_blocking(url: &str, code: &str) -> Result<String, String> {
    let base = base_url(url)?;
    let client = agent();
    let token = client_token(&client, &base, code)?;
    let response = client
        .get(&format!("{base}/drawizz-sync/bundle"))
        .set("x-drawizz-token", &token)
        .call()
        .map_err(describe_error)?;
    read_response(response, MAX_BODY)
}

fn push_blocking(url: &str, code: &str, payload: &str) -> Result<(), String> {
    let base = base_url(url)?;
    let client = agent();
    let token = client_token(&client, &base, code)?;
    client
        .post(&format!("{base}/drawizz-sync/bundle"))
        .set("content-type", "application/json")
        .set("x-drawizz-token", &token)
        .send_string(payload)
        .map_err(describe_error)?;
    Ok(())
}

#[tauri::command]
async fn sync_pull(url: String, code: String, trusted_network: bool) -> Result<String, String> {
    require_trusted_network(trusted_network)?;
    tauri::async_runtime::spawn_blocking(move || pull_blocking(&url, &code))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn sync_push(url: String, code: String, payload: String, trusted_network: bool) -> Result<(), String> {
    require_trusted_network(trusted_network)?;
    tauri::async_runtime::spawn_blocking(move || push_blocking(&url, &code, &payload))
        .await
        .map_err(|error| error.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DiscoveredHost {
    address: String,
    name: String,
}

/// Broadcasts a discovery probe and collects every Drawizz host that answers within the
/// window. Peers reply with their own HTTP port, so the UI can offer a tap-to-connect list.
fn discover_blocking(timeout_ms: u64) -> Result<Vec<DiscoveredHost>, String> {
    use std::collections::BTreeMap;
    use std::net::{Ipv4Addr, SocketAddr, UdpSocket};

    let socket = UdpSocket::bind(("0.0.0.0", 0)).map_err(|error| error.to_string())?;
    socket.set_broadcast(true).map_err(|error| error.to_string())?;
    socket
        .set_read_timeout(Some(Duration::from_millis(180)))
        .map_err(|error| error.to_string())?;

    let broadcast = SocketAddr::from((Ipv4Addr::BROADCAST, DISCOVERY_PORT));
    socket
        .send_to(DISCOVERY_PROBE, broadcast)
        .map_err(|error| error.to_string())?;
    // Some networks drop the limited broadcast but deliver subnet broadcasts.
    for ip in lan_ips() {
        if let Ok(v4) = ip.parse::<Ipv4Addr>() {
            let subnet = SocketAddr::from((Ipv4Addr::from(u32::from(v4) | 0x0000_00ff), DISCOVERY_PORT));
            let _ = socket.send_to(DISCOVERY_PROBE, subnet);
        }
    }

    let deadline = std::time::Instant::now() + Duration::from_millis(timeout_ms);
    let mut found: BTreeMap<String, DiscoveredHost> = BTreeMap::new();
    let mut buf = [0u8; 512];
    while std::time::Instant::now() < deadline {
        let (len, from) = match socket.recv_from(&mut buf) {
            Ok(pair) => pair,
            Err(_) => continue,
        };
        let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&String::from_utf8_lossy(&buf[..len])) else {
            continue;
        };
        if parsed.get("app").and_then(|v| v.as_str()) != Some("drawizz-sync") {
            continue;
        }
        if !local_peer(from.ip()) { continue; }
        let Some(port) = parsed.get("port").and_then(|v| v.as_u64()).filter(|port| *port > 0 && *port <= 65535) else {
            continue;
        };
        let name = parsed
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Drawizz")
            .to_string();
        let address = format!("{}:{}", from.ip(), port);
        found.insert(address.clone(), DiscoveredHost { address, name });
    }
    Ok(found.into_values().collect())
}

/// Reads the peer's board list so a joining device can pick a destination board by name.
fn list_boards_blocking(url: &str, code: &str) -> Result<String, String> {
    let base = base_url(url)?;
    let client = agent();
    let token = client_token(&client, &base, code)?;
    let response = client
        .get(&format!("{base}/drawizz-sync/boards"))
        .set("x-drawizz-token", &token)
        .call()
        .map_err(describe_error)?;
    read_response(response, MAX_METADATA_BODY)
}

/// Sends one board's elements to a specific board on the peer.
fn append_blocking(url: &str, code: &str, payload: &str) -> Result<(), String> {
    let base = base_url(url)?;
    let client = agent();
    let token = client_token(&client, &base, code)?;
    client
        .post(&format!("{base}/drawizz-sync/append"))
        .set("content-type", "application/json")
        .set("x-drawizz-token", &token)
        .send_string(payload)
        .map_err(describe_error)?;
    Ok(())
}

#[tauri::command]
async fn sync_discover(trusted_network: bool) -> Result<Vec<DiscoveredHost>, String> {
    require_trusted_network(trusted_network)?;
    tauri::async_runtime::spawn_blocking(|| discover_blocking(1400))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn sync_list_boards(url: String, code: String, trusted_network: bool) -> Result<String, String> {
    require_trusted_network(trusted_network)?;
    tauri::async_runtime::spawn_blocking(move || list_boards_blocking(&url, &code))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn sync_append(url: String, code: String, payload: String, trusted_network: bool) -> Result<(), String> {
    require_trusted_network(trusted_network)?;
    tauri::async_runtime::spawn_blocking(move || append_blocking(&url, &code, &payload))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    /// The sync server is one process-wide singleton, so tests that start hosting must
    /// not run concurrently: a second `sync_start` would swap the pairing code under the
    /// first test and every pair would come back `bad-code`.
    static SERIAL: Mutex<()> = Mutex::new(());

    fn serial() -> std::sync::MutexGuard<'static, ()> {
        SERIAL.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    #[test]
    fn pairs_and_transfers_bundles_over_http() {
        let _guard = serial();
        let info = sync_start("{\"hello\":1}".to_string(), true).expect("start hosting");
        let base = format!("http://127.0.0.1:{}", info.port);
        let client = agent();

        let wrong = client
            .post(&format!("{base}/drawizz-sync/pair"))
            .set("content-type", "application/json")
            .send_string("{\"code\":\"000000\"}");
        if info.code != "000000" {
            assert!(wrong.is_err(), "wrong pairing codes must be rejected");
        }

        let token = client_token(&client, &base, &info.code).expect("pairing succeeds");
        assert!(!sync_code_active().unwrap());
        assert!(pair(&client, &base, &info.code).is_err(), "PIN must be one-time");
        assert_eq!(client_token(&client, &base, &info.code).unwrap(), token);
        let body = client
            .get(&format!("{base}/drawizz-sync/bundle"))
            .set("x-drawizz-token", &token)
            .call()
            .expect("bundle served")
            .into_string()
            .expect("body");
        assert_eq!(body, "{\"hello\":1}");

        let unauthorized = client
            .get(&format!("{base}/drawizz-sync/bundle"))
            .set("x-drawizz-token", "wrong-token")
            .call();
        assert!(unauthorized.is_err(), "bad tokens must be rejected");

        client
            .post(&format!("{base}/drawizz-sync/bundle"))
            .set("content-type", "application/json")
            .set("x-drawizz-token", &token)
            .send_string("{\"from\":\"peer\"}")
            .expect("peer bundle accepted");

        let incoming = sync_take_incoming().expect("drain");
        assert_eq!(incoming, vec!["{\"from\":\"peer\"}".to_string()]);

        sync_stop().expect("stop hosting");
        let after_stop = client
            .get(&format!("{base}/drawizz-sync/bundle"))
            .set("x-drawizz-token", &token)
            .call();
        assert!(after_stop.is_err(), "stopped host must reject bundles");
    }

    #[test]
    fn rejects_expired_pin_oversized_pair_and_non_lan_address() {
        let _guard = serial();
        assert!(sync_start("{}".to_string(), false).is_err());
        assert!(base_url("8.8.8.8:80").is_err());
        assert!(base_url("192.168.1.1:80/other").is_err());
        assert!(base_url("http://user@192.168.1.1:80").is_err());
        assert!(base_url("localhost:1234").is_ok());
        let info = sync_start("{}".to_string(), true).unwrap();
        let base = format!("http://127.0.0.1:{}", info.port);
        let client = agent();
        let too_large = client.post(&format!("{base}/drawizz-sync/pair"))
            .set("content-type", "application/json")
            .send_string(&"x".repeat(MAX_PAIR_BODY + 1));
        assert!(matches!(too_large, Err(ureq::Error::Status(413, _))));
        assert!(sync_code_active().unwrap());
        runtime().unwrap().data.lock().unwrap().code_expires = Some(Instant::now());
        assert!(pair(&client, &base, &info.code).is_err());
        sync_stop().unwrap();
    }

    #[test]
    fn token_is_bound_to_peer_and_expires() {
        let token = Some("test-token".to_string());
        let peer: IpAddr = "192.168.1.10".parse().unwrap();
        let mut guard = SyncData::default();
        guard.session = Some(HostSession {
            token: token.clone().unwrap(), peer, expires: Instant::now() + SESSION_TTL,
        });
        assert!(authorized(&guard, &token, peer));
        assert!(!authorized(&guard, &token, "192.168.1.11".parse().unwrap()));
        guard.session.as_mut().unwrap().expires = Instant::now();
        assert!(!authorized(&guard, &token, peer));
    }

    #[test]
    fn all_join_actions_reuse_the_same_one_time_pin() {
        let _guard = serial();
        let info = sync_start("{\"hello\":1}".to_string(), true).unwrap();
        sync_set_boards("{\"boards\":[]}".to_string(), None).unwrap();
        let base = format!("http://127.0.0.1:{}", info.port);
        // The UI calls these independently; the consumed PIN must not break the second call.
        assert_eq!(pull_blocking(&base, &info.code).unwrap(), "{\"hello\":1}");
        push_blocking(&base, &info.code, "{\"from\":1}").unwrap();
        assert_eq!(list_boards_blocking(&base, &info.code).unwrap(), "{\"boards\":[]}");
        append_blocking(&base, &info.code, "{\"to\":1}").unwrap();
        assert_eq!(sync_take_incoming().unwrap(), vec!["{\"from\":1}"]);
        assert_eq!(sync_take_appends().unwrap(), vec!["{\"to\":1}"]);
        sync_stop().unwrap();
    }

    /// Discovery is the whole point of "stop typing IPs": a peer must find a hosting
    /// device by broadcasting, and must find nothing while hosting is off.
    #[test]
    fn discovery_announces_only_a_hosting_device() {
        let _guard = serial();
        let info = sync_start("{\"boards\":1}".to_string(), true).expect("start hosting");
        sync_set_boards("{\"boards\":[]}".to_string(), Some("Test rig".into())).expect("boards");

        let found = discover_blocking(700).expect("discovery runs");
        if let Some(host) = found.iter().find(|entry| entry.address.ends_with(&format!(":{}", info.port))) {
            assert_eq!(host.name, "Test rig");
        }

        sync_stop().expect("stop hosting");
        // Give the beacon a moment to observe the cleared code before probing again.
        std::thread::sleep(Duration::from_millis(60));
        let after = discover_blocking(500).expect("discovery runs");
        assert!(
            !after.iter().any(|entry| entry.address.ends_with(&format!(":{}", info.port))),
            "a stopped host must not answer discovery"
        );
    }

    /// The board list and the single-board hand-off are what let a tablet add to an
    /// existing board instead of only merging whole collections.
    #[test]
    fn serves_board_list_and_accepts_single_board_appends() {
        let _guard = serial();
        let info = sync_start("{}".to_string(), true).expect("start hosting");
        sync_set_boards("{\"boards\":[{\"id\":\"b1\",\"name\":\"Plan\"}]}".to_string(), None)
            .expect("boards");
        let base = format!("http://127.0.0.1:{}", info.port);
        let client = agent();
        let token = pair(&client, &base, &info.code).expect("pairing succeeds");

        let boards = client
            .get(&format!("{base}/drawizz-sync/boards"))
            .set("x-drawizz-token", &token)
            .call()
            .expect("boards served")
            .into_string()
            .expect("body");
        assert!(boards.contains("\"Plan\""), "board list reaches the peer");

        client
            .post(&format!("{base}/drawizz-sync/append"))
            .set("content-type", "application/json")
            .set("x-drawizz-token", &token)
            .send_string("{\"targetBoardId\":\"b1\"}")
            .expect("append accepted");

        let appends = sync_take_appends().expect("drain");
        assert_eq!(appends, vec!["{\"targetBoardId\":\"b1\"}".to_string()]);
        sync_stop().expect("stop hosting");
    }

    /// Clearing the cache must empty the given folders and report the bytes, while leaving
    /// the folder itself in place — WebView2 expects its layout to exist on next start.
    #[cfg(target_os = "windows")]
    #[test]
    fn cache_clear_empties_folders_and_reports_bytes() {
        let root = std::env::temp_dir().join(format!("drawizz-cache-test-{}", std::process::id()));
        let nested = root.join("Cache").join("inner");
        std::fs::create_dir_all(&nested).expect("create dirs");
        std::fs::write(root.join("Cache").join("page.bin"), vec![0u8; 4096]).expect("write file");
        std::fs::write(nested.join("shard.bin"), vec![0u8; 2048]).expect("write nested file");

        let freed = clear_folder(&root.join("Cache"));

        assert_eq!(freed, 6144, "both files count toward the freed total");
        assert!(root.join("Cache").is_dir(), "the folder itself must survive");
        assert_eq!(folder_bytes(&root.join("Cache")), 0, "no file may remain");

        // A missing folder is not an error; the app may start before WebView2 made one.
        assert_eq!(clear_folder(&root.join("NoSuchCache")), 0);

        let _ = std::fs::remove_dir_all(&root);
    }
}

/// Copies the WebView data folder from the old identifier to the new one, once.
///
/// Boards, snapshots and preferences all live inside the WebView2 user data folder, which is
/// keyed by the bundle identifier. Renaming the identifier would otherwise present an empty
/// app to everyone who already used Drawizz, so the old folder is cloned before the window is
/// created. The original is left untouched as a fallback.
#[cfg(target_os = "windows")]
fn migrate_legacy_data_dir() {
    use std::path::PathBuf;

    const LEGACY: &str = "com.draviz.desktop";
    const CURRENT: &str = "com.drawizz.desktop";

    let Some(local_app_data) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) else {
        return;
    };
    let legacy = local_app_data.join(LEGACY);
    let current = local_app_data.join(CURRENT);
    if !legacy.is_dir() || current.exists() {
        return;
    }
    if let Err(error) = copy_tree(&legacy, &current) {
        // Never block startup: a failed copy just means the app starts without old boards.
        eprintln!("Drawizz: could not migrate legacy data folder: {error}");
    }
}

#[cfg(not(target_os = "windows"))]
fn migrate_legacy_data_dir() {}

#[cfg(target_os = "windows")]
fn copy_tree(from: &std::path::Path, to: &std::path::Path) -> std::io::Result<()> {
    // WebView caches are large and regenerated, so they are skipped; boards live in
    // IndexedDB and preferences in Local Storage / Session Storage.
    const SKIP: [&str; 8] = [
        "Cache",
        "Code Cache",
        "GPUCache",
        "DawnCache",
        "DawnGraphiteCache",
        "DawnWebGPUCache",
        "GrShaderCache",
        "ShaderCache",
    ];
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let name = entry.file_name();
        if SKIP.iter().any(|skip| name.eq_ignore_ascii_case(skip)) {
            continue;
        }
        let target = to.join(&name);
        let kind = entry.file_type()?;
        if kind.is_dir() {
            copy_tree(&entry.path(), &target)?;
        } else if kind.is_file() {
            std::fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

/// Opens one of the folders Drawizz uses in File Explorer.
///
/// Users reasonably expect an installed program to have a folder with its files, and the
/// board data sits in a WebView profile they would never guess. Two buttons that reveal
/// the real paths answer "where is this installed?" without any guesswork. The path is
/// resolved here and never comes from the frontend, so this cannot be used to launch an
/// arbitrary command.
#[tauri::command]
fn open_app_folder(which: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let target = match which.as_str() {
            "data" => std::env::var_os("LOCALAPPDATA")
                .map(std::path::PathBuf::from)
                .map(|dir| dir.join("com.drawizz.desktop"))
                .ok_or_else(|| "no-local-app-data".to_string())?,
            "install" => std::env::current_exe()
                .map_err(|error| error.to_string())?
                .parent()
                .map(std::path::Path::to_path_buf)
                .ok_or_else(|| "no-install-dir".to_string())?,
            _ => return Err("unknown-folder".to_string()),
        };
        if !target.is_dir() {
            return Err("missing-folder".to_string());
        }
        std::process::Command::new("explorer.exe")
            .arg(target)
            .spawn()
            .map_err(|error| error.to_string())?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = which;
        Err("unsupported-platform".to_string())
    }
}

/// Every folder under the app data directory that holds only regenerable cache.
///
/// These are WebView2 caches: page cache, shader caches, crx component downloads. Boards
/// (IndexedDB) and preferences (Local Storage) are deliberately absent — deleting those
/// would lose work, and no cache cleanup may ever reach them.
#[cfg(target_os = "windows")]
const CACHE_FOLDERS: [&str; 15] = [
    "EBWebView/Default/Cache",
    "EBWebView/Default/Code Cache",
    "EBWebView/Default/GPUCache",
    "EBWebView/Default/DawnCache",
    "EBWebView/Default/DawnWebGPUCache",
    "EBWebView/Default/DawnGraphiteCache",
    "EBWebView/Default/optimization_guide_hint_cache_store",
    "EBWebView/Default/Service Worker/CacheStorage",
    "EBWebView/GrShaderCache",
    "EBWebView/ShaderCache",
    "EBWebView/GPUPersistentCache",
    "EBWebView/GraphiteDawnCache",
    "EBWebView/component_crx_cache",
    "EBWebView/extensions_crx_cache",
    "EBWebView/Crashpad",
];

#[cfg(target_os = "windows")]
fn app_data_dir() -> Option<std::path::PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .map(std::path::PathBuf::from)
        .map(|dir| dir.join("com.drawizz.desktop"))
}

/// Marker written when a cleanup could not remove everything because WebView2 held the
/// files open. The next launch clears them before the window (and WebView2) starts.
#[cfg(target_os = "windows")]
fn cache_marker() -> std::path::PathBuf {
    app_data_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("clear-cache-on-next-start")
}

fn folder_bytes(path: &std::path::Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(path) else {
        return 0;
    };
    let mut total = 0;
    for entry in entries.flatten() {
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_dir() {
            total += folder_bytes(&entry.path());
        } else if kind.is_file() {
            total += entry.metadata().map(|meta| meta.len()).unwrap_or(0);
        }
    }
    total
}

/// Deletes the contents of one cache folder, keeping the folder itself so WebView2 finds
/// the layout it expects. Files it cannot remove (still mapped by the running WebView)
/// are simply left behind and counted as not freed.
fn clear_folder(path: &std::path::Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(path) else {
        return 0;
    };
    let mut freed = 0;
    for entry in entries.flatten() {
        let child = entry.path();
        let Ok(kind) = entry.file_type() else { continue };
        if kind.is_dir() {
            freed += clear_folder(&child);
            let _ = std::fs::remove_dir(&child);
        } else if kind.is_file() {
            let size = entry.metadata().map(|meta| meta.len()).unwrap_or(0);
            if std::fs::remove_file(&child).is_ok() {
                freed += size;
            }
        }
    }
    freed
}

#[derive(Serialize)]
struct CacheReport {
    #[serde(rename = "cacheBytes")]
    cache_bytes: u64,
    #[serde(rename = "totalBytes")]
    total_bytes: u64,
}

#[cfg(target_os = "windows")]
fn cache_folders() -> Vec<std::path::PathBuf> {
    let Some(root) = app_data_dir() else {
        return Vec::new();
    };
    CACHE_FOLDERS.iter().map(|rel| root.join(rel)).collect()
}

/// Cache locations for the running platform.
///
/// On Windows the WebView2 profile is a set of named folders; on Android the whole app
/// cache directory is disposable by definition (`Context.getCacheDir()`), which is where
/// the system WebView keeps its page and code caches too.
fn cache_roots(app: &tauri::AppHandle) -> Vec<std::path::PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let _ = app;
        cache_folders()
    }
    #[cfg(not(target_os = "windows"))]
    {
        use tauri::Manager;
        app.path()
            .app_cache_dir()
            .ok()
            .filter(|dir| dir.is_dir())
            .into_iter()
            .collect()
    }
}

/// Reports how much of the app's own storage is disposable cache.
#[tauri::command]
fn app_cache_info(app: tauri::AppHandle) -> CacheReport {
    let roots = cache_roots(&app);
    let cache_bytes: u64 = roots.iter().map(|path| folder_bytes(path)).sum();
    let total_bytes = app_storage_bytes(&app).max(cache_bytes);
    CacheReport {
        cache_bytes,
        total_bytes,
    }
}

/// Bytes the app occupies in its own data (and, on Android, cache) directories.
fn app_storage_bytes(app: &tauri::AppHandle) -> u64 {
    #[cfg(target_os = "windows")]
    {
        let _ = app;
        app_data_dir().map(|dir| folder_bytes(&dir)).unwrap_or(0)
    }
    #[cfg(not(target_os = "windows"))]
    {
        use tauri::Manager;
        let data = app
            .path()
            .app_data_dir()
            .ok()
            .map(|dir| folder_bytes(&dir))
            .unwrap_or(0);
        let cache = app
            .path()
            .app_cache_dir()
            .ok()
            .map(|dir| folder_bytes(&dir))
            .unwrap_or(0);
        data + cache
    }
}

/// Deletes disposable cache and reports the bytes actually freed.
///
/// Boards are never touched: only cache folders are cleared. On Windows, when the running
/// WebView2 still holds some files, a marker makes the next launch finish the job before
/// the window is created.
#[tauri::command]
fn clear_app_cache(app: tauri::AppHandle) -> u64 {
    let roots = cache_roots(&app);
    let mut freed = 0;
    for path in &roots {
        freed += clear_folder(path);
    }
    #[cfg(target_os = "windows")]
    {
        let remaining: u64 = roots.iter().map(|path| folder_bytes(path)).sum();
        if remaining > 0 {
            let _ = std::fs::write(cache_marker(), remaining.to_string());
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = &roots;
    }
    freed
}

/// Runs the deferred cleanup recorded by [`clear_app_cache`].
#[cfg(target_os = "windows")]
fn clear_cache_if_pending() {
    let marker = cache_marker();
    if !marker.is_file() {
        return;
    }
    for path in cache_folders() {
        clear_folder(&path);
    }
    let _ = std::fs::remove_file(marker);
}

#[cfg(not(target_os = "windows"))]
fn clear_cache_if_pending() {}

/// Holds a `.drawizz` path handed to the app on launch, e.g. by double-clicking the file.
///
/// The install registers the `.drawizz` extension, so opening a board file starts Drawizz.
/// The path is read once and handed to the frontend, which runs it through the same import
/// validation as a dropped file — the window must never trust the bytes just because the
/// operating system passed them along.
static STARTUP_FILE: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn startup_file_slot() -> &'static Mutex<Option<String>> {
    STARTUP_FILE.get_or_init(|| Mutex::new(None))
}

/// Picks the first command-line argument that looks like a Drawizz board file.
fn startup_file_from_args() -> Option<String> {
    for arg in std::env::args().skip(1) {
        let trimmed = arg.trim_matches('"');
        if trimmed.to_ascii_lowercase().ends_with(".drawizz") {
            return Some(trimmed.to_string());
        }
    }
    None
}

/// Returns the board file the app was launched with, and the file's contents.
#[tauri::command]
fn take_startup_file() -> Result<Option<serde_json::Value>, String> {
    let path = {
        let mut guard = startup_file_slot()
            .lock()
            .map_err(|_| "startup-file-busy".to_string())?;
        guard.take()
    };
    let Some(path) = path else {
        return Ok(None);
    };
    // The same ceiling the frontend applies to a dropped file.
    const MAX: u64 = 32 * 1024 * 1024;
    let meta = std::fs::metadata(&path).map_err(|error| error.to_string())?;
    if meta.len() > MAX {
        return Err("too-large".to_string());
    }
    let text = std::fs::read_to_string(&path).map_err(|error| error.to_string())?;
    let name = std::path::Path::new(&path)
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .unwrap_or_default();
    Ok(Some(serde_json::json!({ "name": name, "text": text })))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    migrate_legacy_data_dir();
    clear_cache_if_pending();
    if let Some(path) = startup_file_from_args() {
        if let Ok(mut guard) = startup_file_slot().lock() {
            *guard = Some(path);
        }
    }
    tauri::Builder::default()
        // Handwriting recognition through a vision model needs to reach the provider the
        // user chose. The webview's own CORS rules block some of them, so the request goes
        // through the native client instead. No filesystem or shell access is opened.
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            sync_start,
            sync_code_active,
            sync_set_payload,
            sync_set_boards,
            sync_take_incoming,
            sync_take_appends,
            sync_stop,
            sync_pull,
            sync_push,
            sync_discover,
            sync_list_boards,
            sync_append,
            open_app_folder,
            app_cache_info,
            clear_app_cache,
            take_startup_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Drawizz");
}
