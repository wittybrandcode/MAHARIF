use base64::Engine as _;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_updater::UpdaterExt;

const STABLE_UPDATE_ENDPOINT: &str =
    "https://github.com/wittybrandcode/MAHARIF/releases/latest/download/latest.json";
const BETA_UPDATE_ENDPOINT: &str =
    "https://github.com/wittybrandcode/MAHARIF/releases/download/beta/latest-beta.json";
const UPDATE_PROGRESS_EVENT: &str = "maharif://update-progress";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckPayload {
    pub version: String,
    pub current_version: String,
    pub pub_date: Option<String>,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressPayload {
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<u8>,
}

fn extension_filter_for(filename: &str) -> (&'static str, Vec<&'static str>) {
    let lower = filename.to_ascii_lowercase();
    if lower.ends_with(".otf") {
        ("OpenType Font", vec!["otf"])
    } else if lower.ends_with(".ttf") {
        ("TrueType Font", vec!["ttf"])
    } else if lower.ends_with(".woff2") {
        ("WOFF2 Web Font", vec!["woff2"])
    } else if lower.ends_with(".woff") {
        ("WOFF Web Font", vec!["woff"])
    } else if lower.ends_with(".mft") {
        ("MAHARIF Font Project", vec!["mft"])
    } else if lower.ends_with(".zip") {
        ("ZIP Archive", vec!["zip"])
    } else if lower.ends_with(".svg") {
        ("SVG Vector", vec!["svg"])
    } else if lower.ends_with(".json") {
        ("JSON File", vec!["json"])
    } else if lower.ends_with(".md") {
        ("Markdown Report", vec!["md"])
    } else {
        ("All Files", vec!["*"])
    }
}

#[tauri::command]
async fn maharif_save_file(
    app: AppHandle,
    filename: String,
    _mime_type: String,
    base64_data: String,
) -> Result<Option<String>, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data.as_bytes())
        .map_err(|e| format!("Failed to decode export payload: {e}"))?;

    let (filter_label, extensions) = extension_filter_for(&filename);
    let mut dialog = app.dialog().file().set_file_name(&filename);
    if extensions != vec!["*"] {
        dialog = dialog.add_filter(filter_label, &extensions);
    }

    let selected_path = dialog.blocking_save_file();
    let Some(file_path) = selected_path else {
        return Ok(None);
    };

    let path_buf: PathBuf = file_path
        .into_path()
        .map_err(|e| format!("Invalid destination path: {e}"))?;

    std::fs::write(&path_buf, &bytes)
        .map_err(|e| format!("Failed to write file to disk: {e}"))?;

    Ok(Some(path_buf.to_string_lossy().to_string()))
}

#[tauri::command]
fn maharif_reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .args(["/select,", &path])
            .spawn()
            .map_err(|e| format!("Failed to open Windows Explorer: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Ok(())
    }
}

fn resolve_update_endpoint(channel: &str) -> Result<tauri::Url, String> {
    let raw = if channel.eq_ignore_ascii_case("beta") {
        BETA_UPDATE_ENDPOINT
    } else {
        STABLE_UPDATE_ENDPOINT
    };
    tauri::Url::parse(raw).map_err(|e| format!("Invalid updater endpoint URL: {e}"))
}

#[tauri::command]
async fn maharif_check_update(
    app: AppHandle,
    channel: String,
) -> Result<Option<UpdateCheckPayload>, String> {
    let endpoint = resolve_update_endpoint(&channel)?;
    let updater = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|e| format!("Failed to configure updater endpoint: {e}"))?
        .build()
        .map_err(|e| format!("Failed to build updater: {e}"))?;

    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("Update check failed: {e}"))?
    else {
        return Ok(None);
    };

    Ok(Some(UpdateCheckPayload {
        version: update.version.clone(),
        current_version: update.current_version.clone(),
        pub_date: update.date.map(|d| d.to_string()),
        notes: update.body.clone().unwrap_or_default(),
    }))
}

#[tauri::command]
async fn maharif_install_update(app: AppHandle, channel: String) -> Result<(), String> {
    let endpoint = resolve_update_endpoint(&channel)?;
    let updater = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|e| format!("Failed to configure updater endpoint: {e}"))?
        .build()
        .map_err(|e| format!("Failed to build updater: {e}"))?;

    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("Update check failed: {e}"))?
    else {
        return Err("No pending update was found.".into());
    };

    let downloaded = Arc::new(AtomicU64::new(0));
    let last_emitted_pct = Arc::new(AtomicU64::new(u64::MAX));
    let last_emitted_bytes = Arc::new(AtomicU64::new(0));

    let app_for_chunk = app.clone();
    let downloaded_for_chunk = Arc::clone(&downloaded);
    let last_pct_for_chunk = Arc::clone(&last_emitted_pct);
    let last_bytes_for_chunk = Arc::clone(&last_emitted_bytes);

    let app_for_finish = app.clone();
    let downloaded_for_finish = Arc::clone(&downloaded);

    update
        .download_and_install(
            move |chunk_len, content_len| {
                let prev = downloaded_for_chunk.fetch_add(chunk_len as u64, Ordering::Relaxed);
                let total_downloaded = prev.saturating_add(chunk_len as u64);
                let percent = content_len
                    .filter(|&len| len > 0)
                    .map(|len| ((total_downloaded.saturating_mul(100)) / len).min(99) as u8);

                let should_emit = match percent {
                    Some(pct) => {
                        last_pct_for_chunk.swap(pct as u64, Ordering::Relaxed) != pct as u64
                    }
                    None => {
                        let last = last_bytes_for_chunk.load(Ordering::Relaxed);
                        if total_downloaded.saturating_sub(last) >= 131_072 {
                            last_bytes_for_chunk.store(total_downloaded, Ordering::Relaxed);
                            true
                        } else {
                            false
                        }
                    }
                };

                if should_emit {
                    let _ = app_for_chunk.emit(
                        UPDATE_PROGRESS_EVENT,
                        UpdateProgressPayload {
                            downloaded_bytes: total_downloaded,
                            total_bytes: content_len,
                            percent,
                        },
                    );
                }
            },
            move || {
                let final_bytes = downloaded_for_finish.load(Ordering::Relaxed);
                let _ = app_for_finish.emit(
                    UPDATE_PROGRESS_EVENT,
                    UpdateProgressPayload {
                        downloaded_bytes: final_bytes,
                        total_bytes: if final_bytes > 0 { Some(final_bytes) } else { None },
                        percent: Some(100),
                    },
                );
            },
        )
        .await
        .map_err(|e| format!("Failed to download and install update: {e}"))?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_window_state::Builder::default().build());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .invoke_handler(tauri::generate_handler![
            maharif_save_file,
            maharif_reveal_in_explorer,
            maharif_check_update,
            maharif_install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running MAHARIF desktop application");
}
