use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{
    Manager, State, UriSchemeContext, UriSchemeResponder,
    http::{Method, Request, Response, StatusCode, header},
};
use uuid::Uuid;

const CHUNK: u64 = 1024 * 1024;
const MAX_IMAGE: u64 = 32 * 1024 * 1024;
const UNAVAILABLE: &str = "Fichier introuvable ou inaccessible. Vérifiez le chemin local.";
const UNSUPPORTED: &str = "Choisissez un fichier local du type attendu.";

pub const IMAGES: &[&str] = &[
    "png", "jpg", "jpeg", "webp", "gif", "avif", "bmp", "tiff", "tif", "heic", "svg",
];
pub const VIDEOS: &[&str] = &[
    "mp4", "m4v", "mov", "webm", "mkv", "avi", "wmv", "flv", "mpg", "mpeg",
];

fn media_type(path: &Path) -> Option<String> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    let family = if IMAGES.contains(&ext.as_str()) {
        "image"
    } else if VIDEOS.contains(&ext.as_str()) {
        "video"
    } else {
        return None;
    };
    let subtype = match ext.as_str() {
        "jpg" => "jpeg",
        "svg" => "svg+xml",
        "tif" => "tiff",
        "m4v" => "mp4",
        "mov" => "quicktime",
        "mkv" => "x-matroska",
        "avi" => "x-msvideo",
        "wmv" => "x-ms-wmv",
        "flv" => "x-flv",
        "mpg" => "mpeg",
        other => other,
    };
    Some(format!("{family}/{subtype}"))
}

#[derive(Default)]
pub struct MediaFiles(Mutex<HashMap<String, PathBuf>>);

impl MediaFiles {
    fn register(&self, path: &str, kind: &str) -> Result<String, &'static str> {
        let path = Path::new(path);
        // Reject UNC paths, device namespaces, NTFS streams and parent traversal.
        if !path.is_absolute()
            || path
                .components()
                .any(|c| c == std::path::Component::ParentDir)
        {
            return Err(UNSUPPORTED);
        }
        #[cfg(windows)]
        {
            use std::path::{Component, Prefix};
            if !matches!(path.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_)))
                || path.to_string_lossy()[2..].contains(':')
            {
                return Err(UNSUPPORTED);
            }
        }
        let mime = media_type(path).ok_or(UNSUPPORTED)?;
        if mime.split('/').next() != Some(kind) {
            return Err(UNSUPPORTED);
        }
        let path = path.canonicalize().map_err(|_| UNAVAILABLE)?;
        #[cfg(windows)]
        if !matches!(path.components().next(), Some(std::path::Component::Prefix(p)) if matches!(p.kind(), std::path::Prefix::VerbatimDisk(_) | std::path::Prefix::Disk(_)))
        {
            return Err(UNSUPPORTED);
        }
        if media_type(&path).as_ref() != Some(&mime) {
            return Err(UNSUPPORTED);
        }
        let meta = path.metadata().map_err(|_| UNAVAILABLE)?;
        if !meta.is_file() || meta.len() == 0 {
            return Err(UNAVAILABLE);
        }
        if kind == "image" && meta.len() > MAX_IMAGE {
            return Err("Image trop volumineuse pour l’aperçu (32 Mio maximum).");
        }
        let mut files = self.0.lock().map_err(|_| UNAVAILABLE)?;
        if let Some((id, _)) = files.iter().find(|(_, registered)| **registered == path) {
            return Ok(id.clone());
        }
        let id = Uuid::new_v4().to_string();
        files.insert(id.clone(), path);
        Ok(id)
    }
}

#[tauri::command]
pub async fn preview_media(
    app: tauri::AppHandle,
    path: String,
    kind: String,
) -> Result<String, &'static str> {
    tauri::async_runtime::spawn_blocking(move || app.state::<MediaFiles>().register(&path, &kind))
        .await
        .map_err(|_| UNAVAILABLE)?
}

pub fn serve(
    ctx: UriSchemeContext<'_, tauri::Wry>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let id = request.uri().path().strip_prefix('/').unwrap_or_default();
    let state: State<'_, MediaFiles> = ctx.app_handle().state();
    let path = state.0.lock().ok().and_then(|files| files.get(id).cloned());
    tauri::async_runtime::spawn_blocking(move || {
        let result = path.and_then(|path| read_media(&path, &request));
        responder.respond(result.unwrap_or_else(|| {
            Response::builder()
                .status(StatusCode::NOT_FOUND)
                .body(Vec::new())
                .unwrap()
        }));
    });
}

// Chromium requests a single byte range at a time, including open-ended ranges.
fn byte_range(value: &str, len: u64) -> Option<(u64, u64)> {
    let (first, last) = value.strip_prefix("bytes=")?.split_once('-')?;
    let end = len.checked_sub(1)?;
    if first.is_empty() {
        let suffix = last.parse::<u64>().ok()?;
        return (suffix > 0).then_some((len.saturating_sub(suffix), end));
    }
    let start = first.parse::<u64>().ok()?;
    let end = if last.is_empty() {
        end
    } else {
        end.min(last.parse().ok()?)
    };
    (start <= end).then_some((start, end))
}

fn read_media(path: &Path, request: &Request<Vec<u8>>) -> Option<Response<Vec<u8>>> {
    if !matches!(*request.method(), Method::GET | Method::HEAD) || path.canonicalize().ok()? != path
    {
        return None;
    }
    let mime = media_type(path)?;
    let video = mime.starts_with("video/");
    let mut file = File::open(path).ok()?;
    let metadata = file.metadata().ok()?;
    let len = metadata.len();
    if !metadata.is_file() || len == 0 || (!video && len > MAX_IMAGE) {
        return None;
    }
    let mut response = Response::builder()
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(
            header::CONTENT_SECURITY_POLICY,
            "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        );
    if request.method() == Method::HEAD {
        return response
            .header(header::CONTENT_LENGTH, len)
            .body(Vec::new())
            .ok();
    }
    let range = request.headers().get(header::RANGE);
    let (start, mut end) = if let Some(value) = range {
        let Some(range) = value.to_str().ok().and_then(|s| byte_range(s, len)) else {
            return response
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{len}"))
                .body(Vec::new())
                .ok();
        };
        range
    } else {
        (0, len - 1)
    };
    if video {
        end = end.min(start.saturating_add(CHUNK - 1));
    }
    if range.is_some() || end < len - 1 {
        response = response
            .status(StatusCode::PARTIAL_CONTENT)
            .header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{len}"));
    }
    file.seek(SeekFrom::Start(start)).ok()?;
    let mut body = vec![0; (end - start + 1) as usize];
    file.read_exact(&mut body).ok()?;
    response
        .header(header::CONTENT_LENGTH, body.len())
        .body(body)
        .ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{env, fs};

    #[test]
    fn only_registers_expected_local_media() {
        let files = MediaFiles::default();
        for path in [
            "relative.jpg",
            r"\\server\share\a.jpg",
            r"\\.\C:\a.jpg",
            r"C:\db.sqlite:data.jpg",
            r"C:\folder\..\a.png",
            r"C:\a.txt",
        ] {
            assert_eq!(files.register(path, "image"), Err(UNSUPPORTED));
        }
        let path = env::temp_dir().join(format!("Plan Été #{} [2].JPG", Uuid::new_v4()));
        fs::write(&path, [1, 2, 3]).unwrap();
        let name = path.to_str().unwrap();
        assert_eq!(files.register(name, "video"), Err(UNSUPPORTED));
        let id = files.register(name, "image").unwrap();
        assert_eq!(files.register(name, "image").unwrap(), id);
        let canonical = files.0.lock().unwrap()[&id].clone();
        let request = Request::get("/").body(Vec::new()).unwrap();
        let response = read_media(&canonical, &request).unwrap();
        assert_eq!(response.headers()[header::CONTENT_TYPE], "image/jpeg");
        assert_eq!(response.body(), &[1, 2, 3]);
        fs::remove_file(path).unwrap();
        assert!(read_media(&canonical, &request).is_none());
    }

    #[test]
    fn seeks_and_limits_video_even_without_a_range() {
        let path = env::temp_dir().join(format!("Plan Vidéo {}.mp4", Uuid::new_v4()));
        let mut bytes = vec![0; CHUNK as usize];
        bytes.extend([7, 8, 9]);
        fs::write(&path, bytes).unwrap();
        let canonical = path.canonicalize().unwrap();
        let get = |range: Option<&str>| {
            let mut request = Request::get("/");
            if let Some(value) = range {
                request = request.header(header::RANGE, value);
            }
            read_media(&canonical, &request.body(Vec::new()).unwrap()).unwrap()
        };
        for range in [None, Some("bytes=0-")] {
            let response = get(range);
            assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
            assert_eq!(response.body().len(), CHUNK as usize);
            assert_eq!(
                response.headers()[header::CONTENT_RANGE],
                "bytes 0-1048575/1048579"
            );
        }
        assert_eq!(get(Some("bytes=1048576-1048577")).body(), &[7, 8]);
        assert_eq!(get(Some("bytes=-2")).body(), &[8, 9]);
        for invalid in ["bytes=1048579-", "bytes=-0", "bytes=3-1", "bytes=1-2,4-5"] {
            let response = get(Some(invalid));
            assert_eq!(response.status(), StatusCode::RANGE_NOT_SATISFIABLE);
            assert_eq!(response.headers()[header::CONTENT_RANGE], "bytes */1048579");
            assert!(response.body().is_empty());
        }
        fs::remove_file(path).unwrap();
    }
}
