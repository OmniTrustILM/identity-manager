//! The macOS source: a property list, XML or binary.

use super::{PolicyValue, RawMap};
#[cfg(target_os = "macos")]
use crate::settings::Layer;
use plist::Value;
#[cfg(target_os = "macos")]
use std::path::Path;

#[cfg(target_os = "macos")]
const FILE: &str = "com.omnitrust.identity-manager.plist";
#[cfg(target_os = "macos")]
const FOLDER: &str = "/Library/Managed Preferences";

/// The device file, then the file of the user the process runs as. The name comes from the user
/// database by process uid, not from the environment, which the person controls.
#[cfg(target_os = "macos")]
pub fn read() -> Layer {
    let machine = super::read_file(&Path::new(FOLDER).join(FILE), parse_plist);
    let user = match nix::unistd::User::from_uid(nix::unistd::getuid()) {
        Ok(Some(user)) if usable_name(&user.name) => {
            super::read_file(&Path::new(FOLDER).join(user.name).join(FILE), parse_plist)
        }
        _ => Layer::default(),
    };
    super::merge(machine, user)
}

/// A name that is one folder element.
#[cfg(target_os = "macos")]
fn usable_name(name: &str) -> bool {
    !name.is_empty() && !name.contains(['/', '\\']) && name != ".."
}

/// Reads booleans, integers and strings of the top-level dictionary; other values are kept as `Other`.
/// Keys that macOS adds when it installs a profile (`PayloadUUID`, `_manualProfile`) are skipped.
pub fn parse_plist(bytes: &[u8], source: &str) -> RawMap {
    let dict = match Value::from_reader(std::io::Cursor::new(bytes)) {
        Ok(Value::Dictionary(dict)) => dict,
        Ok(_) => {
            log::warn!("policy {source} is not a dictionary; ignored");
            return RawMap::new();
        }
        Err(_) => {
            log::warn!("policy {source} is not a valid property list; ignored");
            return RawMap::new();
        }
    };
    dict.into_iter()
        .filter(|(name, _)| !name.starts_with("Payload") && !name.starts_with('_'))
        .map(|(name, value)| {
            let value = match value {
                Value::Boolean(on) => PolicyValue::Bool(on),
                Value::Integer(number) => number
                    .as_signed()
                    .map_or(PolicyValue::Other, PolicyValue::Int),
                Value::String(text) => PolicyValue::Text(text),
                _ => PolicyValue::Other,
            };
            (name, value)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const XML: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>StartAtLogin</key><false/>
<key>LogLevel</key><string>debug</string>
<key>Count</key><integer>7</integer>
<key>Ratio</key><real>1.5</real>
</dict></plist>"#;

    fn expected() -> RawMap {
        RawMap::from([
            ("StartAtLogin".into(), PolicyValue::Bool(false)),
            ("LogLevel".into(), PolicyValue::Text("debug".into())),
            ("Count".into(), PolicyValue::Int(7)),
            ("Ratio".into(), PolicyValue::Other),
        ])
    }

    #[test]
    fn xml_plist_yields_booleans_integers_and_strings() {
        assert_eq!(parse_plist(XML.as_bytes(), "test"), expected());
    }

    #[test]
    fn binary_plist_yields_the_same_values() {
        let value = Value::from_reader_xml(XML.as_bytes()).unwrap();
        let mut bytes = Vec::new();
        value.to_writer_binary(&mut bytes).unwrap();
        assert_eq!(parse_plist(&bytes, "test"), expected());
    }

    #[test]
    fn malformed_or_non_dictionary_plist_is_empty() {
        assert!(parse_plist(b"not a plist", "test").is_empty());
        let array = br#"<?xml version="1.0"?><plist version="1.0"><array/></plist>"#;
        assert!(parse_plist(array, "test").is_empty());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn only_plain_names_are_usable_as_a_folder() {
        assert!(usable_name("alice"));
        for name in ["", "..", "a/b", "a\\b"] {
            assert!(!usable_name(name), "{name:?}");
        }
    }

    #[test]
    fn keys_added_by_a_profile_install_are_skipped() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>_manualProfile</key><true/>
<key>PayloadUUID</key><string>257F57EC-2F51-452A-ABFE-1648B83206B1</string>
<key>LogLevel</key><string>debug</string>
</dict></plist>"#;
        let raw = parse_plist(xml.as_bytes(), "test");
        assert_eq!(raw.keys().collect::<Vec<_>>(), ["LogLevel"]);
    }

    #[test]
    fn a_huge_plist_integer_is_other() {
        let xml = br#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>StartAtLogin</key><integer>18446744073709551615</integer></dict></plist>"#;
        let raw = parse_plist(xml, "test");
        assert_eq!(raw["StartAtLogin"], PolicyValue::Other);
    }

    #[test]
    fn address_and_provider_strings_reach_the_layer() {
        let xml = br#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>IlmUrl</key><string>ilm.example.com</string>
<key>SignInProvider</key><string>Corporate</string>
<key>SignInMethod</key><string>certificate</string></dict></plist>"#;
        let layer = crate::policy::to_layer(&parse_plist(xml, "test"), "test");
        assert_eq!(
            layer.ilm_url,
            crate::ilm::IlmUrl::parse("ilm.example.com").ok()
        );
        assert_eq!(layer.sign_in_provider.as_deref(), Some("Corporate"));
        assert_eq!(
            layer.sign_in_method,
            Some(crate::settings::SignInMethod::Certificate)
        );
    }

    #[test]
    fn check_interval_integers_reach_the_layer() {
        let plist = |minutes: i64| {
            format!(
                r#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>CheckInterval</key><integer>{minutes}</integer></dict></plist>"#
            )
        };
        for (minutes, expected) in [(30, Some(30)), (1440, Some(1440)), (1, None)] {
            let layer =
                crate::policy::to_layer(&parse_plist(plist(minutes).as_bytes(), "test"), "test");
            assert_eq!(layer.check_every.map(|m| m.get()), expected, "{minutes}");
        }
    }

    #[test]
    fn expiry_warning_days_integers_reach_the_layer() {
        let plist = |days: i64| {
            format!(
                r#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>ExpiryWarningDays</key><integer>{days}</integer></dict></plist>"#
            )
        };
        for (days, expected) in [
            (1, Some(1)),
            (45, Some(45)),
            (365, Some(365)),
            (0, None),
            (366, None),
        ] {
            let layer =
                crate::policy::to_layer(&parse_plist(plist(days).as_bytes(), "test"), "test");
            assert_eq!(layer.warn_days.map(|d| d.get()), expected, "{days}");
        }
    }

    #[test]
    fn automatic_updates_reaches_the_layer() {
        let xml = br#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>AutomaticUpdates</key><false/></dict></plist>"#;
        let layer = crate::policy::to_layer(&parse_plist(xml, "test"), "test");
        assert_eq!(layer.automatic_updates, Some(false));
    }

    #[test]
    fn a_plist_integer_is_not_a_bool_for_the_layer() {
        let xml = br#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>StartAtLogin</key><integer>1</integer></dict></plist>"#;
        let layer = crate::policy::to_layer(&parse_plist(xml, "test"), "test");
        assert_eq!(layer.start_at_login, None);
    }

    #[test]
    fn key_storage_strings_reach_the_layer() {
        use crate::keys::Storage;
        let xml = br#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>KeyStorages</key><string>keychain,software</string>
<key>DefaultKeyStorage</key><string>keychain</string>
<key>DefaultKeyType</key><string>ecP384</string></dict></plist>"#;
        let layer = crate::policy::to_layer(&parse_plist(xml, "test"), "test");
        assert_eq!(
            layer.key_storages,
            Some(vec![Storage::Keychain, Storage::Software])
        );
        assert_eq!(layer.default_key_storage, Some(Storage::Keychain));
        assert_eq!(layer.default_key_type, Some(crate::keys::KeyType::EcP384));
    }

    #[test]
    fn the_enrolment_values_reach_the_layer() {
        let xml = br#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>CompletePrepared</key><true/>
<key>RequestProfiles</key><string>Web, Mail,</string>
<key>SignInCertificateProfile</key><string> Sign-in </string></dict></plist>"#;
        let layer = crate::policy::to_layer(&parse_plist(xml, "test"), "test");
        assert_eq!(layer.complete_prepared, Some(true));
        assert_eq!(
            layer.request_profiles,
            Some(vec!["Web".to_string(), "Mail".to_string()])
        );
        assert_eq!(
            layer.sign_in_certificate_profile.as_deref(),
            Some("Sign-in")
        );
        let xml = br#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>CompletePrepared</key><string>yes</string>
<key>RequestProfiles</key><integer>1</integer></dict></plist>"#;
        let layer = crate::policy::to_layer(&parse_plist(xml, "test"), "test");
        assert_eq!(layer.complete_prepared, None);
        assert_eq!(layer.request_profiles, None);
    }

    #[test]
    fn the_automatic_renewal_string_reaches_the_layer() {
        let xml = br#"<?xml version="1.0"?><plist version="1.0"><dict>
<key>AutomaticRenewal</key><string>sameKey</string></dict></plist>"#;
        let layer = crate::policy::to_layer(&parse_plist(xml, "test"), "test");
        assert_eq!(
            layer.automatic_renewal,
            Some(crate::settings::AutomaticRenewal::SameKey)
        );
    }
}
