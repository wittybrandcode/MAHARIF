use base64::Engine as _;
use reqwest::{redirect, Client, StatusCode, Url};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

const GITHUB_RELEASES_LATEST_URL: &str =
    "https://api.github.com/repos/wittybrandcode/MAHARIF/releases/latest";
const GITHUB_RELEASES_LIST_URL: &str =
    "https://api.github.com/repos/wittybrandcode/MAHARIF/releases?per_page=15";
const UPDATE_PROGRESS_EVENT: &str = "maharif://update-progress";
const UPDATE_CANCELLED_CODE: &str = "UPDATE_CANCELLED";
const MIN_INSTALLER_BYTES: u64 = 100 * 1024;
const ALLOWED_GITHUB_HOSTS: &[&str] = &[
    "api.github.com",
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "github-releases.githubusercontent.com",
];

#[derive(Default)]
pub struct StagedUpdateState(Mutex<Option<PathBuf>>);

#[derive(Default)]
pub struct UpdateCancelState(Arc<AtomicBool>);

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckPayload {
    pub version: String,
    pub current_version: String,
    pub pub_date: Option<String>,
    pub notes: String,
    pub download_size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressPayload {
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<u8>,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    size: Option<u64>,
    #[serde(default)]
    digest: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubRelease {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Clone)]
struct ResolvedReleaseUpdate {
    version: String,
    pub_date: Option<String>,
    notes: String,
    asset_name: String,
    download_url: Url,
    expected_size: Option<u64>,
    expected_sha256: Option<String>,
    checksum_asset_url: Option<Url>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct SemverParts {
    major: u64,
    minor: u64,
    patch: u64,
    prerelease: String,
}

fn parse_semver(raw: &str) -> Option<SemverParts> {
    let cleaned = raw.trim().trim_start_matches(['v', 'V']);
    let (core, prerelease) = match cleaned.split_once('-') {
        Some((c, pre)) => (c, pre.split('+').next().unwrap_or(pre).to_string()),
        None => (cleaned.split('+').next().unwrap_or(cleaned), String::new()),
    };
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    let patch = parts.next()?.parse::<u64>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some(SemverParts {
        major,
        minor,
        patch,
        prerelease,
    })
}

fn compare_semver(a: &str, b: &str) -> Ordering {
    let (Some(pa), Some(pb)) = (parse_semver(a), parse_semver(b)) else {
        return a.cmp(b);
    };
    pa.major
        .cmp(&pb.major)
        .then(pa.minor.cmp(&pb.minor))
        .then(pa.patch.cmp(&pb.patch))
        .then_with(|| match (pa.prerelease.is_empty(), pb.prerelease.is_empty()) {
            (true, false) => Ordering::Greater,
            (false, true) => Ordering::Less,
            _ => pa.prerelease.cmp(&pb.prerelease),
        })
}

fn is_newer_version(candidate: &str, current: &str) -> bool {
    compare_semver(candidate, current) == Ordering::Greater
}

fn normalize_version_string(raw: &str) -> String {
    raw.trim().trim_start_matches(['v', 'V']).to_string()
}

fn sanitize_version_for_filename(version: &str) -> String {
    let mut sanitized: String = version
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-')
        .collect();
    while sanitized.contains("..") {
        sanitized = sanitized.replace("..", ".");
    }
    let trimmed = sanitized.trim_matches(['.', '-']).to_string();
    if trimmed.is_empty() {
        "latest".to_string()
    } else {
        trimmed
    }
}

fn is_allowed_github_url(url: &Url) -> bool {
    if url.scheme() != "https" {
        return false;
    }
    if let Some(port) = url.port() {
        if port != 443 {
            return false;
        }
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let lower = host.to_ascii_lowercase();
    ALLOWED_GITHUB_HOSTS.iter().any(|allowed| *allowed == lower)
}

fn build_github_client(app_version: &str) -> Result<Client, String> {
    let policy = redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 8 {
            return attempt.error("Too many redirects while downloading update");
        }
        if !is_allowed_github_url(attempt.url()) {
            return attempt.error("Blocked redirect outside trusted GitHub release hosts");
        }
        attempt.follow()
    });

    Client::builder()
        .user_agent(format!("MAHARIF-Desktop/{app_version}"))
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(30))
        .redirect(policy)
        .build()
        .map_err(|e| format!("Failed to initialize HTTPS update client: {e}"))
}

fn select_windows_installer_asset(assets: &[GithubAsset]) -> Option<&GithubAsset> {
    let exe_assets: Vec<&GithubAsset> = assets
        .iter()
        .filter(|asset| asset.name.to_ascii_lowercase().ends_with(".exe"))
        .collect();
    if exe_assets.is_empty() {
        return None;
    }
    if let Some(preferred) = exe_assets.iter().find(|asset| {
        let lower = asset.name.to_ascii_lowercase();
        lower.contains("setup") && (lower.contains("x64") || lower.contains("maharif"))
    }) {
        return Some(*preferred);
    }
    if let Some(setup) = exe_assets
        .iter()
        .find(|asset| asset.name.to_ascii_lowercase().contains("setup"))
    {
        return Some(*setup);
    }
    exe_assets.into_iter().next()
}

fn extract_sha256_digest(raw: Option<&str>) -> Option<String> {
    let trimmed = raw?.trim();
    let hex_part = trimmed
        .strip_prefix("sha256:")
        .or_else(|| trimmed.strip_prefix("SHA256:"))
        .unwrap_or(trimmed);
    if hex_part.len() == 64 && hex_part.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(hex_part.to_ascii_lowercase())
    } else {
        None
    }
}

fn select_checksum_asset<'a>(
    assets: &'a [GithubAsset],
    installer_name: &str,
) -> Option<&'a GithubAsset> {
    let target_sha = format!("{}.sha256", installer_name.to_ascii_lowercase());
    assets.iter().find(|asset| {
        let lower = asset.name.to_ascii_lowercase();
        lower == target_sha || lower == "sha256sums.txt" || lower == "checksums.txt"
    })
}

fn extract_sha256_from_checksum_text(text: &str, installer_name: &str) -> Option<String> {
    let target_lower = installer_name.to_ascii_lowercase();
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let Some(first) = parts.next() else {
            continue;
        };
        let Some(valid_hex) = extract_sha256_digest(Some(first)) else {
            continue;
        };
        match parts.next() {
            None => return Some(valid_hex),
            Some(file_token) => {
                let normalized = file_token
                    .trim_start_matches('*')
                    .rsplit(['/', '\\'])
                    .next()
                    .unwrap_or(file_token)
                    .to_ascii_lowercase();
                if normalized == target_lower {
                    return Some(valid_hex);
                }
            }
        }
    }
    None
}

fn is_valid_pe_installer_header(header_bytes: &[u8]) -> bool {
    if header_bytes.len() < 2 || &header_bytes[0..2] != b"MZ" {
        return false;
    }
    if header_bytes.len() >= 64 {
        let pe_offset = u32::from_le_bytes([
            header_bytes[60],
            header_bytes[61],
            header_bytes[62],
            header_bytes[63],
        ]) as usize;
        if let Some(end) = pe_offset.checked_add(4) {
            if let Some(sig) = header_bytes.get(pe_offset..end) {
                return sig == b"PE\0\0";
            }
        }
    }
    true
}

fn resolve_release_update(release: &GithubRelease) -> Result<Option<ResolvedReleaseUpdate>, String> {
    if release.draft {
        return Ok(None);
    }
    let version = normalize_version_string(&release.tag_name);
    if parse_semver(&version).is_none() {
        return Ok(None);
    }
    let Some(asset) = select_windows_installer_asset(&release.assets) else {
        return Ok(None);
    };
    let parsed_url = Url::parse(&asset.browser_download_url)
        .map_err(|e| format!("Invalid GitHub asset URL: {e}"))?;
    if !is_allowed_github_url(&parsed_url) {
        return Err("Refused update asset outside trusted GitHub release hosts.".to_string());
    }
    let checksum_asset_url = select_checksum_asset(&release.assets, &asset.name)
        .and_then(|cs| Url::parse(&cs.browser_download_url).ok())
        .filter(|url| is_allowed_github_url(url));
    Ok(Some(ResolvedReleaseUpdate {
        version,
        pub_date: release.published_at.clone(),
        notes: release.body.clone().unwrap_or_default(),
        asset_name: asset.name.clone(),
        download_url: parsed_url,
        expected_size: asset.size.filter(|&sz| sz > 0),
        expected_sha256: extract_sha256_digest(asset.digest.as_deref()),
        checksum_asset_url,
    }))
}

async fn fetch_latest_github_release(
    client: &Client,
    channel: &str,
) -> Result<Option<ResolvedReleaseUpdate>, String> {
    let allow_prerelease = channel.eq_ignore_ascii_case("beta");

    if !allow_prerelease {
        let resp = client
            .get(GITHUB_RELEASES_LATEST_URL)
            .header("Accept", "application/vnd.github+json")
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|e| format!("Could not connect to GitHub Releases: {e}"))?;

        if resp.status() == StatusCode::OK {
            let release: GithubRelease = resp
                .json()
                .await
                .map_err(|e| format!("Invalid GitHub release metadata: {e}"))?;
            return resolve_release_update(&release);
        }

        if resp.status() != StatusCode::NOT_FOUND {
            return Err(format!(
                "GitHub Releases returned HTTP {} while checking for updates.",
                resp.status().as_u16()
            ));
        }
    }

    let list_resp = client
        .get(GITHUB_RELEASES_LIST_URL)
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| format!("Could not connect to GitHub Releases: {e}"))?;

    if list_resp.status() == StatusCode::NOT_FOUND {
        return Ok(None);
    }
    if !list_resp.status().is_success() {
        return Err(format!(
            "GitHub Releases returned HTTP {} while listing releases.",
            list_resp.status().as_u16()
        ));
    }

    let releases: Vec<GithubRelease> = list_resp
        .json()
        .await
        .map_err(|e| format!("Invalid GitHub releases list payload: {e}"))?;

    let mut best: Option<ResolvedReleaseUpdate> = None;
    for release in &releases {
        if release.draft || (!allow_prerelease && release.prerelease) {
            continue;
        }
        let Some(candidate) = resolve_release_update(release)? else {
            continue;
        };
        let replace = match &best {
            None => true,
            Some(current_best) => is_newer_version(&candidate.version, &current_best.version),
        };
        if replace {
            best = Some(candidate);
        }
    }

    Ok(best)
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
    } else if lower.ends_with(".png") {
        ("PNG Image", vec!["png"])
    } else if lower.ends_with(".pdf") {
        ("PDF Specimen Document", vec!["pdf"])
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

#[tauri::command]
async fn maharif_check_update(
    app: AppHandle,
    channel: String,
) -> Result<Option<UpdateCheckPayload>, String> {
    let current_version = app.package_info().version.to_string();
    let client = build_github_client(&current_version)?;

    let Some(latest) = fetch_latest_github_release(&client, &channel).await? else {
        return Ok(None);
    };

    if !is_newer_version(&latest.version, &current_version) {
        return Ok(None);
    }

    Ok(Some(UpdateCheckPayload {
        version: latest.version,
        current_version,
        pub_date: latest.pub_date,
        notes: latest.notes,
        download_size_bytes: latest.expected_size,
    }))
}

#[tauri::command]
fn maharif_cancel_update_download(
    cancel_state: State<'_, UpdateCancelState>,
    staged: State<'_, StagedUpdateState>,
) -> Result<(), String> {
    cancel_state.0.store(true, AtomicOrdering::SeqCst);
    if let Ok(mut guard) = staged.0.lock() {
        if let Some(path) = guard.take() {
            let _ = std::fs::remove_file(path);
        }
    }
    Ok(())
}

#[tauri::command]
async fn maharif_install_update(
    app: AppHandle,
    channel: String,
    staged: State<'_, StagedUpdateState>,
    cancel_state: State<'_, UpdateCancelState>,
) -> Result<(), String> {
    cancel_state.0.store(false, AtomicOrdering::SeqCst);
    let current_version = app.package_info().version.to_string();
    let client = build_github_client(&current_version)?;

    let Some(latest) = fetch_latest_github_release(&client, &channel).await? else {
        return Err("No published Windows installer release was found on GitHub.".to_string());
    };

    if cancel_state.0.load(AtomicOrdering::SeqCst) {
        return Err(UPDATE_CANCELLED_CODE.to_string());
    }

    if !is_newer_version(&latest.version, &current_version) {
        return Err("MAHARIF is already on the latest available version.".to_string());
    }

    let mut expected_sha256 = latest.expected_sha256.clone();
    if expected_sha256.is_none() {
        if let Some(ref cs_url) = latest.checksum_asset_url {
            if let Ok(cs_resp) = client
                .get(cs_url.clone())
                .timeout(Duration::from_secs(15))
                .send()
                .await
            {
                if cs_resp.status().is_success() {
                    if let Ok(text) = cs_resp.text().await {
                        expected_sha256 =
                            extract_sha256_from_checksum_text(&text, &latest.asset_name);
                    }
                }
            }
        }
    }

    if cancel_state.0.load(AtomicOrdering::SeqCst) {
        return Err(UPDATE_CANCELLED_CODE.to_string());
    }

    let mut response = client
        .get(latest.download_url.clone())
        .timeout(Duration::from_secs(300))
        .send()
        .await
        .map_err(|e| format!("Failed to download installer from GitHub: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "GitHub returned HTTP {} while downloading installer.",
            response.status().as_u16()
        ));
    }

    let total_bytes = response.content_length().or(latest.expected_size);
    let update_dir = std::env::temp_dir().join("MAHARIF-Update");
    std::fs::create_dir_all(&update_dir)
        .map_err(|e| format!("Failed to prepare temporary update directory: {e}"))?;

    let safe_ver = sanitize_version_for_filename(&latest.version);
    let setup_path = update_dir.join(format!("MAHARIF-{safe_ver}-x64-setup.exe"));
    let _ = std::fs::remove_file(&setup_path);

    let mut file = std::fs::File::create(&setup_path)
        .map_err(|e| format!("Failed to create temporary installer file: {e}"))?;

    let mut hasher = Sha256::new();
    let mut downloaded_bytes: u64 = 0;
    let mut header_bytes: Vec<u8> = Vec::with_capacity(4096);
    let mut last_emitted_pct: Option<u8> = None;
    let mut last_emitted_bytes: u64 = 0;

    let download_result: Result<(), String> = async {
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|e| format!("Interrupted while downloading update: {e}"))?
        {
            if cancel_state.0.load(AtomicOrdering::SeqCst) {
                return Err(UPDATE_CANCELLED_CODE.to_string());
            }
            if header_bytes.len() < 4096 {
                let take = (4096 - header_bytes.len()).min(chunk.len());
                header_bytes.extend_from_slice(&chunk[..take]);
            }
            file.write_all(&chunk)
                .map_err(|e| format!("Failed writing downloaded installer to disk: {e}"))?;
            hasher.update(&chunk);
            downloaded_bytes = downloaded_bytes.saturating_add(chunk.len() as u64);

            let percent = total_bytes
                .filter(|&len| len > 0)
                .map(|len| ((downloaded_bytes.saturating_mul(100)) / len).min(99) as u8);

            let should_emit = match percent {
                Some(pct) => last_emitted_pct != Some(pct),
                None => downloaded_bytes.saturating_sub(last_emitted_bytes) >= 131_072,
            };

            if should_emit {
                last_emitted_pct = percent;
                last_emitted_bytes = downloaded_bytes;
                let _ = app.emit(
                    UPDATE_PROGRESS_EVENT,
                    UpdateProgressPayload {
                        downloaded_bytes,
                        total_bytes,
                        percent,
                    },
                );
            }
        }
        file.flush()
            .map_err(|e| format!("Failed to flush downloaded installer: {e}"))?;
        Ok(())
    }
    .await;

    drop(file);

    if let Err(err) = download_result {
        let _ = std::fs::remove_file(&setup_path);
        return Err(err);
    }

    if cancel_state.0.load(AtomicOrdering::SeqCst) {
        let _ = std::fs::remove_file(&setup_path);
        return Err(UPDATE_CANCELLED_CODE.to_string());
    }

    if downloaded_bytes < MIN_INSTALLER_BYTES || !is_valid_pe_installer_header(&header_bytes) {
        let _ = std::fs::remove_file(&setup_path);
        return Err(
            "Downloaded file is not a valid Windows executable installer. Please try again."
                .to_string(),
        );
    }

    if let Some(expected_len) = total_bytes {
        if downloaded_bytes != expected_len {
            let _ = std::fs::remove_file(&setup_path);
            return Err("Downloaded installer appears incomplete. Please retry the update.".to_string());
        }
    }

    if let Some(expected_hash) = expected_sha256 {
        let digest_bytes = hasher.finalize();
        let computed_hex: String = digest_bytes.iter().map(|b| format!("{b:02x}")).collect();
        if !computed_hex.eq_ignore_ascii_case(&expected_hash) {
            let _ = std::fs::remove_file(&setup_path);
            return Err(
                "Installer integrity verification (SHA-256) failed. Update aborted for safety."
                    .to_string(),
            );
        }
    }

    {
        let mut guard = staged
            .0
            .lock()
            .map_err(|_| "Internal updater lock error.".to_string())?;
        *guard = Some(setup_path);
    }

    let _ = app.emit(
        UPDATE_PROGRESS_EVENT,
        UpdateProgressPayload {
            downloaded_bytes,
            total_bytes: Some(downloaded_bytes),
            percent: Some(100),
        },
    );

    Ok(())
}

#[tauri::command]
async fn maharif_apply_staged_update_and_relaunch(
    app: AppHandle,
    staged: State<'_, StagedUpdateState>,
) -> Result<(), String> {
    let staged_path = {
        let mut guard = staged
            .0
            .lock()
            .map_err(|_| "Internal updater lock error.".to_string())?;
        guard.take()
    };

    #[cfg(target_os = "windows")]
    if let Some(setup_path) = staged_path {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let current_exe = std::env::current_exe()
            .map_err(|e| format!("Could not resolve current MAHARIF executable path: {e}"))?;
        let current_pid = std::process::id();

        let handoff_script = r#"
$pidVal = [int]$env:MAHARIF_UPD_PID
$setup  = $env:MAHARIF_UPD_SETUP
$exe    = $env:MAHARIF_UPD_EXE
for ($i = 0; $i -lt 60; $i++) {
  if (-not (Get-Process -Id $pidVal -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 250
}
if (Test-Path -LiteralPath $setup) {
  Start-Process -FilePath $setup -ArgumentList '/S' -Wait
  Start-Sleep -Milliseconds 700
  if (Test-Path -LiteralPath $exe) {
    Start-Process -FilePath $exe
  } else {
    $fallback = Join-Path $env:LOCALAPPDATA 'MAHARIF\maharif-studio.exe'
    if (Test-Path -LiteralPath $fallback) {
      Start-Process -FilePath $fallback
    }
  }
  Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue
}
"#;

        std::process::Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                handoff_script,
            ])
            .env("MAHARIF_UPD_PID", current_pid.to_string())
            .env("MAHARIF_UPD_SETUP", &setup_path)
            .env("MAHARIF_UPD_EXE", &current_exe)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to launch silent self-update handoff: {e}"))?;

        let app_to_exit = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(180));
            app_to_exit.exit(0);
        });
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    let _ = staged_path;

    app.restart();
}

#[tauri::command]
fn maharif_close_main_window(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        if window.destroy().is_ok() {
            return Ok(());
        }
    }
    app.exit(0);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default()
        .manage(StagedUpdateState::default())
        .manage(UpdateCancelState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_process::init())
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
            maharif_cancel_update_download,
            maharif_install_update,
            maharif_apply_staged_update_and_relaunch,
            maharif_close_main_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running MAHARIF desktop application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparisons_handle_v_prefix_and_prereleases() {
        assert!(is_newer_version("v1.0.1", "1.0.0"));
        assert!(is_newer_version("1.1.0", "1.0.9"));
        assert!(is_newer_version("1.0.1", "1.0.1-beta.1"));
        assert!(!is_newer_version("1.0.1", "1.0.1"));
        assert!(!is_newer_version("1.0.0", "1.0.1"));
    }

    #[test]
    fn github_url_allowlist_blocks_http_and_foreign_hosts() {
        let ok1 = Url::parse("https://github.com/wittybrandcode/MAHARIF/releases/download/v1.0.1/MAHARIF_1.0.1_x64-setup.exe").unwrap();
        let ok2 = Url::parse("https://objects.githubusercontent.com/github-production-release-asset/foo.exe").unwrap();
        let ok3 = Url::parse("https://release-assets.githubusercontent.com/foo.exe").unwrap();
        let bad_scheme = Url::parse("http://github.com/wittybrandcode/MAHARIF/releases/download/v1.0.1/app.exe").unwrap();
        let bad_host = Url::parse("https://evil.example.com/app.exe").unwrap();
        assert!(is_allowed_github_url(&ok1));
        assert!(is_allowed_github_url(&ok2));
        assert!(is_allowed_github_url(&ok3));
        assert!(!is_allowed_github_url(&bad_scheme));
        assert!(!is_allowed_github_url(&bad_host));
    }

    #[test]
    fn filename_version_sanitizer_strips_path_traversal_chars() {
        assert_eq!(sanitize_version_for_filename("../1.0.1\\bad"), "1.0.1bad");
        assert_eq!(sanitize_version_for_filename("1.0.1-beta.2"), "1.0.1-beta.2");
    }

    #[test]
    fn sha256_parsers_handle_github_digests_and_checksum_files() {
        let hex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        assert_eq!(extract_sha256_digest(Some(&format!("sha256:{hex}"))).as_deref(), Some(hex));
        assert_eq!(extract_sha256_digest(Some(hex)).as_deref(), Some(hex));
        assert_eq!(extract_sha256_digest(Some("sha256:short")), None);

        let sums = format!(
            "# checksums\n{hex}  MAHARIF_1.4.0_x64-setup.exe\n"
        );
        assert_eq!(
            extract_sha256_from_checksum_text(&sums, "MAHARIF_1.4.0_x64-setup.exe").as_deref(),
            Some(hex)
        );
        assert_eq!(
            extract_sha256_from_checksum_text(&sums, "other.exe"),
            None
        );
    }

    #[test]
    fn pe_installer_header_validator_checks_mz_and_pe_magic() {
        assert!(!is_valid_pe_installer_header(b"<html>not an exe</html>"));
        let mut fake_pe = vec![0u8; 128];
        fake_pe[0] = b'M';
        fake_pe[1] = b'Z';
        fake_pe[60..64].copy_from_slice(&80u32.to_le_bytes());
        fake_pe[80..84].copy_from_slice(b"PE\0\0");
        assert!(is_valid_pe_installer_header(&fake_pe));

        fake_pe[80..84].copy_from_slice(b"NOPE");
        assert!(!is_valid_pe_installer_header(&fake_pe));
    }
}
