//! The theme of the tray menu. It is a plain Win32 menu, which is dark only when the application asks uxtheme
//! for dark menus through exports that have an ordinal and no name.

use std::sync::OnceLock;

use tauri::Theme;
use windows::Win32::System::LibraryLoader::{
    GetModuleHandleW, GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW,
};
use windows::Win32::System::SystemInformation::OSVERSIONINFOW;
use windows::core::{PCSTR, s, w};

/// `SetPreferredAppMode`, ordinal 135.
type SetPreferredAppMode = unsafe extern "system" fn(i32) -> i32;
/// `FlushMenuThemes`, ordinal 136.
type FlushMenuThemes = unsafe extern "system" fn();
/// `RtlGetVersion` of ntdll, which reports the real build whatever the application's manifest says.
type RtlGetVersion = unsafe extern "system" fn(*mut OSVERSIONINFOW) -> i32;

/// Windows 10 1903, the first build whose ordinal 135 is `SetPreferredAppMode`; before it, it takes a `bool`.
const FIRST_BUILD: u32 = 18362;

const SET_PREFERRED_APP_MODE: usize = 135;
const FLUSH_MENU_THEMES: usize = 136;
const FORCE_DARK: i32 = 2;
const FORCE_LIGHT: i32 = 3;

struct Uxtheme {
    set_preferred_app_mode: SetPreferredAppMode,
    flush_menu_themes: FlushMenuThemes,
}

fn has_app_mode(build: u32) -> bool {
    build >= FIRST_BUILD
}

fn build_number() -> Option<u32> {
    // SAFETY: ntdll.dll is loaded in every process and `RtlGetVersion` has this signature; the structure carries
    // its own size.
    unsafe {
        let ntdll = GetModuleHandleW(w!("ntdll.dll")).ok()?;
        let get = GetProcAddress(ntdll, s!("RtlGetVersion"))?;
        let get = std::mem::transmute::<unsafe extern "system" fn() -> isize, RtlGetVersion>(get);
        let mut info = OSVERSIONINFOW {
            dwOSVersionInfoSize: std::mem::size_of::<OSVERSIONINFOW>() as u32,
            ..Default::default()
        };
        (get(&mut info) == 0).then_some(info.dwBuildNumber)
    }
}

/// The app mode that gives menus the system's theme.
fn app_mode(theme: Theme) -> i32 {
    match theme {
        Theme::Dark => FORCE_DARK,
        _ => FORCE_LIGHT,
    }
}

fn load() -> Option<Uxtheme> {
    if !has_app_mode(build_number()?) {
        return None;
    }
    // SAFETY: the name is a NUL-terminated wide string; the module stays loaded for the life of the process, and
    // ordinals 135 and 136 of uxtheme.dll have these signatures since Windows 10 1903.
    unsafe {
        let module = LoadLibraryExW(w!("uxtheme.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32).ok()?;
        let ordinal = |number: usize| PCSTR(std::ptr::without_provenance(number));
        let set = GetProcAddress(module, ordinal(SET_PREFERRED_APP_MODE))?;
        let flush = GetProcAddress(module, ordinal(FLUSH_MENU_THEMES))?;
        Some(Uxtheme {
            set_preferred_app_mode: std::mem::transmute::<
                unsafe extern "system" fn() -> isize,
                SetPreferredAppMode,
            >(set),
            flush_menu_themes: std::mem::transmute::<
                unsafe extern "system" fn() -> isize,
                FlushMenuThemes,
            >(flush),
        })
    }
}

fn uxtheme() -> Option<&'static Uxtheme> {
    static FOUND: OnceLock<Option<Uxtheme>> = OnceLock::new();
    FOUND
        .get_or_init(|| {
            let found = load();
            if found.is_none() {
                log::debug!(
                    "uxtheme has no menu theme functions; the tray menu keeps its default theme"
                );
            }
            found
        })
        .as_ref()
}

/// Gives the tray menu the system's theme; without the uxtheme functions the menu keeps its default.
pub fn follow(theme: Theme) {
    if let Some(uxtheme) = uxtheme() {
        // SAFETY: both functions were found in uxtheme.dll above and take no pointers.
        unsafe {
            (uxtheme.set_preferred_app_mode)(app_mode(theme));
            (uxtheme.flush_menu_themes)();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menus_are_dark_only_in_the_dark_theme() {
        assert_eq!(app_mode(Theme::Dark), FORCE_DARK);
        assert_eq!(app_mode(Theme::Light), FORCE_LIGHT);
    }

    #[test]
    fn the_app_mode_is_set_only_from_windows_10_1903() {
        assert!(!has_app_mode(17763));
        assert!(has_app_mode(FIRST_BUILD));
        assert!(has_app_mode(26100));
    }
}
