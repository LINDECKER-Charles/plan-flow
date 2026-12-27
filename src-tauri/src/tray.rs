use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Window, WindowEvent};

const MAIN: &str = "main";

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let Some(icon) = app.default_window_icon() else {
        return Ok(());
    };
    let open = MenuItem::with_id(app, "open", "Ouvrir", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quitter", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    TrayIconBuilder::with_id(&app.config().identifier)
        .icon(icon.clone())
        .tooltip(app.config().product_name.as_deref().unwrap_or("Plan Flow"))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "quit" => request_quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)
        .map(drop)
}

pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn request_quit(app: &AppHandle) {
    show_main(app);
    if let Some(window) = app.get_webview_window(MAIN)
        && let Err(error) = window.emit("plan-flow-quit", ())
    {
        eprintln!("Impossible de demander la fermeture : {error}");
    }
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event
        && window.label() == MAIN
    {
        api.prevent_close();
        let app = window.app_handle();
        if app.tray_by_id(&app.config().identifier).is_some() && has_host() && window.hide().is_ok()
        {
            return;
        }
        request_quit(app);
    }
}

#[cfg(not(target_os = "linux"))]
fn has_host() -> bool {
    true
}

// Certains bureaux Linux acceptent la création de l’icône sans pouvoir l’afficher.
#[cfg(target_os = "linux")]
fn has_host() -> bool {
    let is_registered = async || -> zbus::Result<bool> {
        let session = zbus::Connection::session().await?;
        let bus = zbus::fdo::DBusProxy::new(&session).await?;
        let watcher = "org.kde.StatusNotifierWatcher".try_into()?;
        Ok(bus.name_has_owner(watcher).await?)
    };
    tauri::async_runtime::block_on(is_registered()).unwrap_or(false)
}
