//! Loopback listener for OAuth authorization-code redirects.
//!
//! Desktop OAuth (PKCE) needs somewhere for the browser to hand the code back.
//! Registering a custom URL scheme means the flow only works in a bundled,
//! installed app; a loopback listener on an ephemeral port works everywhere,
//! including `tauri dev`, and is what the OAuth-for-native-apps guidance (RFC
//! 8252) recommends. The listener accepts exactly one request, replies with a
//! "you can close this tab" page, and emits the code to the frontend.

use std::io::{BufRead, BufReader, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// The frontend listens for this once, per flow.
pub const OAUTH_CALLBACK_EVENT: &str = "oauth://callback";

/// How long the listener waits for the user to finish in the browser before
/// giving up and freeing the port.
const CALLBACK_TIMEOUT: Duration = Duration::from_secs(300);

#[derive(Clone, Serialize)]
pub struct OauthCallback {
    /// The authorization code, when the provider returned one.
    code: Option<String>,
    /// A provider-reported error, or our own timeout.
    error: Option<String>,
}

const SUCCESS_PAGE: &str = "<!doctype html><meta charset=\"utf-8\"><title>Connected</title>\
<body style=\"font:16px -apple-system,system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;color:#1c1c1c\">\
<div style=\"text-align:center\"><h1 style=\"font-size:20px;font-weight:600\">Connected to Yolo</h1>\
<p style=\"color:#6b7280\">You can close this tab and return to the app.</p></div>";

/// Pull `code` / `error` out of the request target of `GET /callback?... HTTP/1.1`.
fn parse_query(request_line: &str) -> (Option<String>, Option<String>) {
    let target = request_line.split_whitespace().nth(1).unwrap_or("");
    let query = target.split_once('?').map(|(_, q)| q).unwrap_or("");
    let mut code = None;
    let mut error = None;
    for pair in query.split('&') {
        let Some((key, value)) = pair.split_once('=') else {
            continue;
        };
        let value = percent_decode(value);
        match key {
            "code" => code = Some(value),
            "error" | "error_description" if error.is_none() => error = Some(value),
            _ => {}
        }
    }
    (code, error)
}

/// Minimal percent-decoding — query values here are opaque tokens, so this only
/// needs `%XX` and `+`, not a full URL parser.
fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                match u8::from_str_radix(hex, 16) {
                    Ok(byte) => {
                        out.push(byte);
                        i += 3;
                    }
                    Err(_) => {
                        out.push(bytes[i]);
                        i += 1;
                    }
                }
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            byte => {
                out.push(byte);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn respond(mut stream: TcpStream) {
    let body = SUCCESS_PAGE.as_bytes();
    let header = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

/// Bind a loopback listener and return its port, then wait for the redirect in
/// the background and emit [`OAUTH_CALLBACK_EVENT`].
///
/// Returning the port before the wait is what lets the caller build the
/// `callback_url` it sends the user to.
#[tauri::command]
pub fn start_oauth_callback(app: AppHandle) -> Result<u16, String> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .map_err(|error| format!("Could not open a local callback port: {error}"))?;
    let port = listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port();
    listener
        .set_nonblocking(true)
        .map_err(|error| error.to_string())?;

    thread::spawn(move || {
        let deadline = Instant::now() + CALLBACK_TIMEOUT;
        loop {
            match listener.accept() {
                Ok((stream, _)) => {
                    let mut reader = BufReader::new(&stream);
                    let mut request_line = String::new();
                    let _ = reader.read_line(&mut request_line);
                    let (code, error) = parse_query(&request_line);
                    // Browsers probe for a favicon on the same port; ignore any
                    // request that carries neither half of the answer.
                    if code.is_none() && error.is_none() {
                        respond(stream);
                        continue;
                    }
                    respond(stream);
                    let _ = app.emit(OAUTH_CALLBACK_EVENT, OauthCallback { code, error });
                    return;
                }
                Err(ref error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    if Instant::now() >= deadline {
                        let _ = app.emit(
                            OAUTH_CALLBACK_EVENT,
                            OauthCallback {
                                code: None,
                                error: Some("The sign-in window timed out".into()),
                            },
                        );
                        return;
                    }
                    thread::sleep(Duration::from_millis(150));
                }
                Err(error) => {
                    let _ = app.emit(
                        OAUTH_CALLBACK_EVENT,
                        OauthCallback {
                            code: None,
                            error: Some(error.to_string()),
                        },
                    );
                    return;
                }
            }
        }
    });

    Ok(port)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_code_out_of_the_request_line() {
        let (code, error) = parse_query("GET /callback?code=abc%2D123&state=x HTTP/1.1");
        assert_eq!(code.as_deref(), Some("abc-123"));
        assert!(error.is_none());
    }

    #[test]
    fn reports_a_provider_error() {
        let (code, error) = parse_query("GET /callback?error=access_denied HTTP/1.1");
        assert!(code.is_none());
        assert_eq!(error.as_deref(), Some("access_denied"));
    }

    #[test]
    fn ignores_a_bare_request() {
        let (code, error) = parse_query("GET /favicon.ico HTTP/1.1");
        assert!(code.is_none() && error.is_none());
    }
}
