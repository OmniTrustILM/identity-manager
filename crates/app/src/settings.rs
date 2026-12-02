use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};

use auto_launch::{AutoLaunch, AutoLaunchBuilder, WindowsEnableMode};
use im_core::identity::Fingerprint;
use im_core::ilm::IlmUrl;
use im_core::keys::{KeyType, Offer, Storage};
use im_core::session::{Connection, ConnectionSettings};
use im_core::settings::{
    self, Change, IlmView, Layer, LogLevel, RememberedCertificate, SettingsView, store,
};
use log::LevelFilter;
use tauri::{AppHandle, Manager, Runtime};

use crate::certificates::Ilm;
use crate::lock::Guard;

/// What the effective settings do to the system.
pub trait Effects: Send + Sync {
    fn set_autostart(&self, on: bool) -> Result<(), String>;
    fn set_log_level(&self, level: LevelFilter);
}

/// The effects on the running system: the login item and the log filter. The login item is absent when it
/// is not applied in this run or could not be built.
pub struct SystemEffects(Option<AutoLaunch>);

impl SystemEffects {
    pub fn new<R: Runtime>(app: &AppHandle<R>, autostart: bool) -> Self {
        if !autostart {
            return Self(None);
        }
        let launcher = launcher(app)
            .inspect_err(|error| log::warn!("start at login is unavailable: {error}"))
            .ok();
        Self(launcher)
    }
}

/// Builds the login item. Its name and path must not change, or login items made by earlier versions stop
/// working. On Windows it is for the current user only: the default mode writes for every user when the
/// process may.
fn launcher<R: Runtime>(app: &AppHandle<R>) -> Result<AutoLaunch, String> {
    let exe = std::env::current_exe().map_err(|error| error.to_string())?;
    #[cfg(target_os = "macos")]
    let exe = exe.canonicalize().map_err(|error| error.to_string())?;
    #[cfg(target_os = "linux")]
    let exe = app.env().appimage.map_or(exe, PathBuf::from);
    AutoLaunchBuilder::new()
        .set_app_name(&app.package_info().name)
        .set_app_path(&exe.to_string_lossy())
        .set_windows_enable_mode(WindowsEnableMode::CurrentUser)
        .build()
        .map_err(|error| error.to_string())
}

impl Effects for SystemEffects {
    fn set_autostart(&self, on: bool) -> Result<(), String> {
        let launcher = self.0.as_ref().ok_or("no login item is available")?;
        if launcher.is_enabled().map_err(|error| error.to_string())? == on {
            return Ok(());
        }
        let result = if on {
            launcher.enable()
        } else {
            launcher.disable()
        };
        result.map_err(|error| error.to_string())
    }

    fn set_log_level(&self, level: LevelFilter) {
        log::set_max_level(level);
    }
}

/// Whether the login item is touched: never in self-check mode or in debug builds, so CI runners and
/// development runs do not register one.
pub fn autostart_applies(self_check: bool, debug_build: bool) -> bool {
    !self_check && !debug_build
}

/// The settings of the person and of the organization, and what they change on the system.
pub struct Settings {
    person_file: PathBuf,
    policy: Box<dyn Fn() -> Layer + Send + Sync>,
    effects: Box<dyn Effects>,
    autostart: bool,
    saving: Mutex<()>,
}

impl Settings {
    pub fn new(
        person_file: PathBuf,
        policy: impl Fn() -> Layer + Send + Sync + 'static,
        effects: impl Effects + 'static,
        autostart: bool,
    ) -> Self {
        Settings {
            person_file,
            policy: Box::new(policy),
            effects: Box::new(effects),
            autostart,
            saving: Mutex::new(()),
        }
    }

    /// The organization's settings and the person's, as they are now.
    pub fn layers(&self) -> (Layer, Layer) {
        ((self.policy)(), store::load(&self.person_file))
    }

    /// Logs where each setting comes from and brings the system to the effective values.
    pub fn start(&self) {
        let (policy, person) = self.layers();
        for line in start_lines(&policy, &person) {
            log::info!("{line}");
        }
        self.apply_effects(&settings::view(&policy, &person));
    }

    /// The merged settings; the system follows them, so a policy change that arrived while the
    /// application runs takes effect here.
    pub fn view(&self) -> SettingsView {
        let (policy, person) = self.layers();
        let view = settings::view(&policy, &person);
        self.apply_effects(&view);
        view
    }

    /// The folder the settings file is in.
    pub fn folder(&self) -> &std::path::Path {
        self.person_file
            .parent()
            .unwrap_or(std::path::Path::new(""))
    }

    /// How often ILM is checked now; a change takes effect at the next read.
    pub fn check_interval(&self) -> std::time::Duration {
        let (policy, person) = self.layers();
        settings::check_interval(&policy, &person)
    }

    /// The days before expiry that certificates start to need attention, as the settings say now.
    pub fn warn_days(&self) -> settings::WarnDays {
        let (policy, person) = self.layers();
        settings::warn_days(&policy, &person)
    }

    /// The key storages policy lets this computer offer for a new key, and the one to preselect; read at each
    /// call, so a policy change that arrived while the application runs takes effect.
    pub fn allowed_offers(&self, offers: Vec<Offer>) -> (Vec<Offer>, Option<Storage>) {
        settings::allowed_offers(offers, &(self.policy)())
    }

    /// The key type policy preselects for a new key, read at each call.
    pub fn default_key_type(&self) -> Option<KeyType> {
        (self.policy)().default_key_type
    }

    pub fn change(&self, change: Change) -> Result<SettingsView, String> {
        let _saving = self.saving.lock().unwrap_or_else(PoisonError::into_inner);
        let (policy, mut person) = self.layers();
        settings::apply(change, &policy, &mut person).map_err(|locked| {
            log::warn!("refused a change to a setting that policy fixes");
            locked.to_string()
        })?;
        store::save(&self.person_file, &person).map_err(|error| {
            log::error!("the settings could not be saved: {error}");
            format!("The settings could not be saved: {error}")
        })?;
        let view = settings::view(&policy, &person);
        self.apply_effects(&view);
        Ok(view)
    }

    fn apply_effects(&self, view: &SettingsView) {
        self.effects.set_log_level(view.log_level.value.into());
        if !self.autostart {
            log::info!("start at login is not applied in this run");
            return;
        }
        if let Err(error) = self.effects.set_autostart(view.start_at_login.value) {
            log::warn!("start at login could not be applied: {error}");
        }
    }
}

fn level_name(level: LogLevel) -> String {
    LevelFilter::from(level).to_string().to_lowercase()
}

/// One line per setting with its effective value and the layer it comes from.
fn start_lines(policy: &Layer, person: &Layer) -> [String; 4] {
    let view = settings::view(policy, person);
    let [
        (login, login_source),
        (level, level_source),
        (ilm, ilm_source),
        (updates, updates_source),
    ] = settings::sources(policy, person);
    [
        format!(
            "{login} is {} from {login_source}",
            view.start_at_login.value
        ),
        format!(
            "{level} is {} from {level_source}",
            level_name(view.log_level.value)
        ),
        format!(
            "{ilm} is {} from {ilm_source}",
            view.ilm_url.value.as_deref().unwrap_or("not set")
        ),
        format!(
            "{updates} is {} from {updates_source}",
            view.automatic_updates.value
        ),
    ]
}

impl Settings {
    fn save_person(&self, person: &Layer) -> Result<(), String> {
        store::save(&self.person_file, person)
            .map_err(|error| format!("The settings could not be saved: {error}"))
    }
}

impl ConnectionSettings for Settings {
    fn connection(&self) -> Connection {
        let (policy, person) = self.layers();
        let locked = policy.ilm_url.is_some();
        let address = policy.ilm_url.or(person.ilm_url);
        let certificate = person
            .sign_in_certificate
            .filter(|remembered| Some(&remembered.ilm) == address.as_ref())
            .map(|remembered| remembered.fingerprint);
        let (ilm_sign_in, revoked) = person
            .ilm_view
            .filter(|view| Some(&view.ilm) == address.as_ref())
            .map_or((None, Vec::new()), |view| (view.sign_in, view.revoked));
        Connection {
            locked,
            address,
            provider: policy.sign_in_provider,
            method: policy.sign_in_method,
            certificate,
            ilm_sign_in,
            revoked,
        }
    }

    fn save_address(&self, address: &IlmUrl) -> Result<(), String> {
        self.change(Change::IlmUrl(address.clone())).map(|_| ())
    }

    fn save_certificate(&self, ilm: &IlmUrl, fingerprint: &Fingerprint) -> Result<(), String> {
        let _saving = self.saving.lock().unwrap_or_else(PoisonError::into_inner);
        let (_, mut person) = self.layers();
        person.sign_in_certificate = Some(RememberedCertificate {
            ilm: ilm.clone(),
            fingerprint: *fingerprint,
        });
        self.save_person(&person)
    }

    fn save_ilm_view(
        &self,
        ilm: &IlmUrl,
        sign_in: Option<&Fingerprint>,
        revoked: &[Fingerprint],
    ) -> Result<(), String> {
        let _saving = self.saving.lock().unwrap_or_else(PoisonError::into_inner);
        let (_, mut person) = self.layers();
        let view = IlmView {
            ilm: ilm.clone(),
            sign_in: sign_in.copied(),
            revoked: revoked.to_vec(),
        };
        if person.ilm_view.as_ref() == Some(&view) {
            return Ok(());
        }
        person.ilm_view = Some(view);
        self.save_person(&person)
    }

    fn forget_certificate(&self, failed: Option<&Fingerprint>) -> Result<(), String> {
        let _saving = self.saving.lock().unwrap_or_else(PoisonError::into_inner);
        let (_, mut person) = self.layers();
        let forget = person
            .sign_in_certificate
            .as_ref()
            .is_some_and(|remembered| {
                failed.is_none_or(|failed| remembered.fingerprint == *failed)
            });
        if !forget {
            return Ok(());
        }
        person.sign_in_certificate = None;
        self.save_person(&person)
    }
}

#[tauri::command]
pub async fn settings<R: Runtime>(app: AppHandle<R>) -> SettingsView {
    let settings = app.state::<Arc<Settings>>().inner().clone();
    let guard = app.state::<Arc<Guard>>().inner().clone();
    let was_locked = guard.is_locked();
    let view = guard.adopt(|| settings.view()).await;
    if was_locked && !guard.is_locked() {
        crate::session::check_after_unlock(&app);
    }
    view
}

#[tauri::command]
pub async fn set_setting<R: Runtime>(
    app: AppHandle<R>,
    change: Change,
) -> Result<SettingsView, String> {
    // A new address has to sign out of the old ILM first, which only `connect` does.
    if matches!(change, Change::IlmUrl(_)) {
        return Err("The ILM address is changed through Connect.".to_owned());
    }
    let guard = app.state::<Arc<Guard>>().inner().clone();
    guard.ensure_unlocked()?;
    let settings = app.state::<Arc<Settings>>().inner().clone();
    let warn_days = matches!(change, Change::WarnDays(_));
    settings.change(change)?;
    if warn_days && let Some(ilm) = app.try_state::<Arc<Ilm<R>>>() {
        ilm.warn_days_changed();
    }
    Ok(guard.adopt(|| settings.view()).await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Default)]
    struct Recorder {
        autostart: Mutex<Vec<bool>>,
        levels: Mutex<Vec<LevelFilter>>,
    }

    struct Stand(Arc<Recorder>);

    impl Effects for Stand {
        fn set_autostart(&self, on: bool) -> Result<(), String> {
            self.0.autostart.lock().unwrap().push(on);
            Ok(())
        }
        fn set_log_level(&self, level: LevelFilter) {
            self.0.levels.lock().unwrap().push(level);
        }
    }

    struct Failing;

    impl Effects for Failing {
        fn set_autostart(&self, _: bool) -> Result<(), String> {
            Err("refused".into())
        }
        fn set_log_level(&self, _: LevelFilter) {}
    }

    fn fixture(policy: Layer, autostart: bool) -> (tempfile::TempDir, Settings, Arc<Recorder>) {
        let folder = tempfile::tempdir().unwrap();
        let recorder = Arc::new(Recorder::default());
        let settings = Settings::new(
            folder.path().join("settings.json"),
            move || policy.clone(),
            Stand(recorder.clone()),
            autostart,
        );
        (folder, settings, recorder)
    }

    fn no_policy() -> Layer {
        Layer::default()
    }

    #[test]
    fn a_certificate_remembered_for_another_address_is_not_offered() {
        let mine = IlmUrl::parse("mine.example.com").unwrap();
        let other = IlmUrl::parse("other.example.com").unwrap();
        let fingerprint = Fingerprint::of(b"certificate");
        let (_folder, settings, _) = fixture(
            Layer {
                ilm_url: Some(other.clone()),
                ..Layer::default()
            },
            true,
        );
        settings.save_certificate(&mine, &fingerprint).unwrap();

        assert_eq!(settings.connection().certificate, None);

        settings.save_certificate(&other, &fingerprint).unwrap();

        assert_eq!(settings.connection().certificate, Some(fingerprint));
    }

    #[test]
    fn what_ilm_said_for_another_address_is_not_used_and_a_new_address_replaces_it() {
        let mine = IlmUrl::parse("mine.example.com").unwrap();
        let other = IlmUrl::parse("other.example.com").unwrap();
        let (sign_in, revoked) = (Fingerprint::of(b"sign-in"), Fingerprint::of(b"revoked"));
        let (_folder, settings, _) = fixture(
            Layer {
                ilm_url: Some(other.clone()),
                ..Layer::default()
            },
            true,
        );
        settings
            .save_ilm_view(&mine, Some(&sign_in), &[revoked])
            .unwrap();

        let connection = settings.connection();
        assert_eq!((connection.ilm_sign_in, connection.revoked), (None, vec![]));

        settings.save_ilm_view(&other, None, &[revoked]).unwrap();

        let connection = settings.connection();
        assert_eq!(connection.ilm_sign_in, None);
        assert_eq!(connection.revoked, [revoked]);
        assert_eq!(settings.layers().1.ilm_view.unwrap().ilm, other);
    }

    #[test]
    fn forgetting_clears_a_certificate_of_any_address_and_only_the_failed_one() {
        let mine = IlmUrl::parse("mine.example.com").unwrap();
        let (kept, other) = (Fingerprint::of(b"kept"), Fingerprint::of(b"other"));
        let (_folder, settings, _) = fixture(
            Layer {
                ilm_url: Some(IlmUrl::parse("other.example.com").unwrap()),
                ..Layer::default()
            },
            true,
        );
        let remembered = || settings.layers().1.sign_in_certificate;
        settings.save_certificate(&mine, &kept).unwrap();

        settings.forget_certificate(Some(&other)).unwrap();
        assert!(remembered().is_some());

        settings.forget_certificate(Some(&kept)).unwrap();
        assert_eq!(remembered(), None);

        settings.save_certificate(&mine, &kept).unwrap();
        settings.forget_certificate(None).unwrap();
        assert_eq!(remembered(), None);
    }

    #[test]
    fn the_view_merges_the_persons_file_with_the_policy() {
        let (folder, settings, _) = fixture(
            Layer {
                log_level: Some(LogLevel::Error),
                ..Layer::default()
            },
            true,
        );
        std::fs::write(
            folder.path().join("settings.json"),
            r#"{"startAtLogin": false, "logLevel": "debug"}"#,
        )
        .unwrap();

        let view = settings.view();

        assert!(!view.start_at_login.value && !view.start_at_login.locked);
        assert_eq!(view.log_level.value, LogLevel::Error);
        assert!(view.log_level.locked);
    }

    #[test]
    fn policy_is_read_on_every_call() {
        let folder = tempfile::tempdir().unwrap();
        let on = Arc::new(Mutex::new(false));
        let reader = on.clone();
        let settings = Settings::new(
            folder.path().join("settings.json"),
            move || Layer {
                start_at_login: reader.lock().unwrap().then_some(false),
                ..Layer::default()
            },
            Stand(Arc::default()),
            true,
        );
        assert!(!settings.view().start_at_login.locked);
        *on.lock().unwrap() = true;
        assert!(settings.view().start_at_login.locked);
    }

    #[test]
    fn a_policy_that_arrives_while_running_reaches_the_effects_not_the_file() {
        let folder = tempfile::tempdir().unwrap();
        let policy = Arc::new(Mutex::new(Layer::default()));
        let reader = policy.clone();
        let recorder = Arc::new(Recorder::default());
        let settings = Settings::new(
            folder.path().join("settings.json"),
            move || reader.lock().unwrap().clone(),
            Stand(recorder.clone()),
            true,
        );
        settings.view();
        *policy.lock().unwrap() = Layer {
            start_at_login: Some(false),
            log_level: Some(LogLevel::Error),
            ..Layer::default()
        };

        settings.view();

        assert_eq!(*recorder.autostart.lock().unwrap(), [true, false]);
        assert_eq!(
            *recorder.levels.lock().unwrap(),
            [LevelFilter::Info, LevelFilter::Error]
        );
        assert!(!folder.path().join("settings.json").exists());
    }

    #[test]
    fn a_change_is_saved_and_applied() {
        let (folder, settings, recorder) = fixture(no_policy(), true);

        let view = settings
            .change(Change::LogLevel(LogLevel::Debug))
            .expect("the change is accepted");

        assert_eq!(view.log_level.value, LogLevel::Debug);
        let saved = store::load(&folder.path().join("settings.json"));
        assert_eq!(saved.log_level, Some(LogLevel::Debug));
        assert_eq!(*recorder.levels.lock().unwrap(), [LevelFilter::Debug]);
        assert_eq!(*recorder.autostart.lock().unwrap(), [true]);
    }

    #[test]
    fn an_address_change_is_saved() {
        let (folder, settings, _) = fixture(no_policy(), true);

        let view = settings
            .change(Change::IlmUrl(IlmUrl::parse("ilm.example.com").unwrap()))
            .expect("the change is accepted");

        assert_eq!(
            view.ilm_url.value.as_deref(),
            Some("https://ilm.example.com")
        );
        let saved = store::load(&folder.path().join("settings.json"));
        assert_eq!(saved.ilm_url, IlmUrl::parse("ilm.example.com").ok());
    }

    #[test]
    fn a_locked_change_is_refused_and_nothing_is_saved() {
        let (folder, settings, recorder) = fixture(
            Layer {
                start_at_login: Some(false),
                ..Layer::default()
            },
            true,
        );

        let error = settings
            .change(Change::StartAtLogin(true))
            .expect_err("policy fixes the setting");

        assert_eq!(error, "Start at login is managed by your organization.");
        assert!(!folder.path().join("settings.json").exists());
        assert!(recorder.autostart.lock().unwrap().is_empty());
    }

    #[test]
    fn a_save_failure_is_returned_and_nothing_is_applied() {
        let folder = tempfile::tempdir().unwrap();
        let blocker = folder.path().join("blocker");
        std::fs::write(&blocker, "").unwrap();
        let recorder = Arc::new(Recorder::default());
        let settings = Settings::new(
            blocker.join("settings.json"),
            Layer::default,
            Stand(recorder.clone()),
            true,
        );

        let error = settings
            .change(Change::StartAtLogin(false))
            .expect_err("the folder cannot be created");

        assert!(error.starts_with("The settings could not be saved"));
        assert!(recorder.levels.lock().unwrap().is_empty());
    }

    #[test]
    fn a_failing_autostart_does_not_fail_the_change() {
        let folder = tempfile::tempdir().unwrap();
        let settings = Settings::new(
            folder.path().join("settings.json"),
            Layer::default,
            Failing,
            true,
        );
        assert!(settings.change(Change::StartAtLogin(false)).is_ok());
    }

    #[test]
    fn start_applies_the_effective_values_once() {
        let (_folder, settings, recorder) = fixture(no_policy(), true);

        settings.start();

        assert_eq!(*recorder.autostart.lock().unwrap(), [true]);
        assert_eq!(*recorder.levels.lock().unwrap(), [LevelFilter::Info]);
    }

    #[test]
    fn autostart_is_skipped_but_the_log_level_applies() {
        let (_folder, settings, recorder) = fixture(no_policy(), false);

        settings.start();
        settings.change(Change::LogLevel(LogLevel::Warn)).unwrap();

        assert!(recorder.autostart.lock().unwrap().is_empty());
        assert_eq!(
            *recorder.levels.lock().unwrap(),
            [LevelFilter::Info, LevelFilter::Warn]
        );
    }

    #[test]
    fn the_connection_follows_policy_then_the_person() {
        use im_core::session::{Connection, ConnectionSettings};
        let policy = Layer {
            sign_in_provider: Some("Corporate".into()),
            ..Layer::default()
        };
        let (_folder, settings, _) = fixture(policy, true);
        assert_eq!(
            settings.connection(),
            Connection {
                address: None,
                locked: false,
                provider: Some("Corporate".into()),
                ..Connection::default()
            }
        );

        let address = IlmUrl::parse("ilm.example.com").unwrap();
        settings.save_address(&address).unwrap();
        assert_eq!(settings.connection().address, Some(address));

        let (_folder, locked, _) = fixture(
            Layer {
                ilm_url: IlmUrl::parse("policy.example.com").ok(),
                ..Layer::default()
            },
            true,
        );
        let connection = locked.connection();
        assert!(connection.locked);
        assert_eq!(connection.address, IlmUrl::parse("policy.example.com").ok());
        assert!(
            locked
                .save_address(&IlmUrl::parse("ilm.example.com").unwrap())
                .is_err()
        );
    }

    #[test]
    fn the_default_key_type_is_the_one_policy_sets() {
        let (_folder, settings, _) = fixture(Layer::default(), true);
        assert_eq!(settings.default_key_type(), None);
        let policy = Layer {
            default_key_type: Some(KeyType::EcP384),
            ..Layer::default()
        };
        let (_folder, settings, _) = fixture(policy, true);
        assert_eq!(settings.default_key_type(), Some(KeyType::EcP384));
    }

    #[test]
    fn autostart_applies_only_outside_self_check_and_debug_builds() {
        assert!(autostart_applies(false, false));
        assert!(!autostart_applies(true, false));
        assert!(!autostart_applies(false, true));
        assert!(!autostart_applies(true, true));
    }

    #[test]
    fn the_start_lines_name_each_value_and_layer() {
        let policy = Layer {
            log_level: Some(LogLevel::Warn),
            ..Layer::default()
        };
        let person = Layer {
            start_at_login: Some(false),
            ilm_url: IlmUrl::parse("ilm.example.com").ok(),
            ..Layer::default()
        };

        assert_eq!(
            start_lines(&policy, &person),
            [
                "StartAtLogin is false from person".to_string(),
                "LogLevel is warn from policy".to_string(),
                "IlmUrl is https://ilm.example.com from person".to_string(),
                "AutomaticUpdates is true from default".to_string()
            ]
        );
        assert_eq!(
            start_lines(&Layer::default(), &Layer::default())[0],
            "StartAtLogin is true from default"
        );
    }
}
