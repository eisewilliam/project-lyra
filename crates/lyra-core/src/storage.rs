use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};

use anyhow::Result;

/// A file whose saves run in the background but land in the order they were
/// requested. Clones share that order.
#[derive(Clone)]
pub struct OrderedFile {
    path: PathBuf,
    requested: Arc<AtomicU64>,
    written: Arc<Mutex<u64>>,
}

impl OrderedFile {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            requested: Arc::default(),
            written: Arc::default(),
        }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Take the next place in the order now; the returned write can run on
    /// any thread, and does nothing once a later one has landed.
    pub fn write(&self, contents: String) -> impl FnOnce() -> Result<()> + Send + 'static {
        let turn = self.requested.fetch_add(1, Ordering::Relaxed) + 1;
        let path = self.path.clone();
        let written = self.written.clone();
        move || {
            let mut written = written.lock().unwrap_or_else(|e| e.into_inner());
            if *written > turn {
                return Ok(());
            }
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            write_atomically(&path, &contents)?;
            *written = turn;
            Ok(())
        }
    }

    /// Save on the current async runtime, or right away outside one.
    pub fn save(&self, contents: String) -> Result<()> {
        let write = self.write(contents);
        if let Ok(handle) = tokio::runtime::Handle::try_current() {
            handle.spawn(async move {
                let _ = write();
            });
            return Ok(());
        }
        write()
    }
}

/// Write through a temporary file, so a crash never leaves half a file.
pub(crate) fn write_atomically(path: &Path, contents: &str) -> Result<()> {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    std::fs::write(&tmp, contents)?;
    std::fs::rename(&tmp, path).inspect_err(|_| {
        let _ = std::fs::remove_file(&tmp);
    })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_late_write_never_replaces_a_newer_one() {
        let dir = std::env::temp_dir().join(format!("lyra-storage-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let file = OrderedFile::new(dir.join("state.json"));
        let older = file.write("older".into());
        let newer = file.clone().write("newer".into());
        newer().unwrap();
        older().unwrap();
        assert_eq!(std::fs::read_to_string(file.path()).unwrap(), "newer");

        file.write("newest".into())().unwrap();
        assert_eq!(std::fs::read_to_string(file.path()).unwrap(), "newest");
        let _ = std::fs::remove_dir_all(dir);
    }
}
