use std::path::Path;

use crate::{domain::SettingsSnapshot, storage::OrderedFile};
use anyhow::Result;

#[derive(Clone)]
pub struct ConfigStore {
    file: OrderedFile,
}

impl ConfigStore {
    pub fn new(app_support_dir: &Path) -> Self {
        Self {
            file: OrderedFile::new(app_support_dir.join("config.json")),
        }
    }

    pub fn load(&self) -> SettingsSnapshot {
        std::fs::read_to_string(self.file.path())
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, settings: &SettingsSnapshot) -> Result<()> {
        self.file.save(serde_json::to_string_pretty(settings)?)
    }
}
