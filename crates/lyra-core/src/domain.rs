use serde::{Deserialize, Serialize};

/// OS mechanism an adapter uses to observe a player. One player can be seen
/// through more than one transport (e.g. Spotify via AppleScript and
/// MediaRemote); the transport is not the player.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Transport {
    AppleScript,
    MediaRemote,
    Smtc,
    Mpris,
}

/// The application producing playback. `id` is the most stable identifier the
/// transport exposes: bundle ID (macOS), AUMID (Windows) or MPRIS bus-name
/// suffix (Linux).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlayerApp {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackRef {
    pub player: PlayerApp,
    pub transport: Transport,
    /// Canonical track key used for the lyric cache and offsets. Prefer a
    /// native ID; otherwise a stable metadata-derived key.
    pub uri: String,
    /// Player-native identifier (e.g. `spotify:track:…`) when the transport
    /// exposes one.
    pub native_id: Option<String>,
    /// Local audio file backing the track, when the transport exposes it.
    /// Never sent to lyric providers or serialized to the webview.
    #[serde(skip)]
    pub file_path: Option<String>,
    /// Playing in a web browser. Browser media can be any video or page, so
    /// lyric lookups for it require the user's consent.
    pub from_browser: bool,
    /// Service inside the app, when known or recognisable (e.g. "YouTube"
    /// playing in a browser).
    pub platform: Option<String>,
    /// Whether this is music; Lyra follows only music unless overridden.
    pub kind: MediaKind,
    /// Page the media plays on, when the transport exposes it. Used only to
    /// recognise the platform; never serialized or sent anywhere.
    #[serde(skip)]
    pub page_url: Option<String>,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration_ms: u64,
    pub artwork_url: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum MediaKind {
    Music,
    NotMusic,
    /// No clear signal either way; resolved by a lyric lookup or the user.
    Unsure,
}

/// Why Lyra is not following a playing session.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum IgnoreReason {
    /// A podcast or other spoken-word episode.
    Podcast,
    /// A film, series or live-stream service.
    VideoService,
    /// Title, duration or channel look like a non-music video.
    NotMusicSignals,
    /// Nothing marks it as music and LRCLIB has no lyrics for it.
    NoLyricsFound,
    /// Lyra is checking LRCLIB to decide whether it is music.
    Checking,
    /// Nothing marks it as music, and the user has not said whether browser
    /// media may be looked up to check.
    ConsentRequired,
    /// Nothing marks it as music, and lookups for browser media are off.
    Unconfirmed,
    /// The user chose never to follow this app.
    AppRule,
    /// The user marked this media as not music.
    MarkedNotMusic,
    /// The user chose to follow a different player only.
    OtherPlayerSelected,
}

/// Media that is playing but not followed, so surfaces can explain why and
/// offer an override.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct IgnoredMedia {
    pub track_key: String,
    pub title: String,
    pub artist: String,
    pub player: PlayerApp,
    pub platform: Option<String>,
    pub reason: IgnoreReason,
}

/// Per-app following rule set by the user.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum FollowRule {
    /// Follow music, ignore other media (the default).
    #[default]
    Auto,
    Always,
    Never,
}

/// User-facing media-following settings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MediaPolicyView {
    /// Follow only this app, turning off automatic player selection.
    /// `None` selects automatically.
    pub pinned_app: Option<PlayerApp>,
    /// Ignore media that is not music (default on).
    pub only_music: bool,
    /// Rules by app ID; apps without an entry use `FollowRule::Auto`.
    pub app_rules: std::collections::BTreeMap<String, FollowRule>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum PlaybackState {
    Playing,
    Paused,
    Stopped,
}

/// How trustworthy `PlaybackSnapshot::position_ms` is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PositionQuality {
    /// Read from the player at observation time.
    Exact,
    /// Projected from a player-supplied position and timestamp.
    Extrapolated,
    /// The player does not report a usable position.
    Missing,
}

/// Controls the observed player accepts. Surfaces must hide or disable
/// controls that are not supported instead of failing silently.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlaybackCaps {
    pub play_pause: bool,
    pub next: bool,
    pub previous: bool,
    pub seek: bool,
    /// Lyra can bring the player to the front.
    pub raise: bool,
}

impl PlaybackCaps {
    pub const ALL: Self = Self {
        play_pause: true,
        next: true,
        previous: true,
        seek: true,
        raise: true,
    };

    pub const NONE: Self = Self {
        play_pause: false,
        next: false,
        previous: false,
        seek: false,
        raise: false,
    };
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaybackSnapshot {
    pub track: Option<TrackRef>,
    pub state: PlaybackState,
    pub position_ms: Option<u64>,
    /// Wall-clock ms when this snapshot was observed.
    pub observed_at_ms: u64,
    /// Playback speed multiplier; 1.0 is normal speed.
    pub rate: f64,
    pub position_quality: PositionQuality,
    pub caps: PlaybackCaps,
    /// Playing media Lyra chose not to follow, when nothing is followed.
    pub ignored: Option<IgnoredMedia>,
}

/// A player Lyra has seen, with the user's settings for it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct KnownPlayerInfo {
    pub app: PlayerApp,
    pub transport: Transport,
    pub last_seen_ms: u64,
    /// Reporting a playback session right now.
    pub running: bool,
    pub rule: FollowRule,
    /// Lyra is set to follow only this player.
    pub pinned: bool,
}

/// Diagnostics view of one observed playback session.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlayerSessionInfo {
    /// Internal routing key; not for display.
    pub id: String,
    pub player: Option<PlayerApp>,
    pub transport: Transport,
    pub state: PlaybackState,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub platform: Option<String>,
    pub kind: Option<MediaKind>,
    /// Track key for per-track overrides.
    pub track_key: Option<String>,
    /// Set when Lyra is not following this session.
    pub ignored: Option<IgnoreReason>,
    /// The user's per-track override: `Some(true)` = music.
    pub marked_music: Option<bool>,
    pub app_rule: FollowRule,
    pub position_quality: PositionQuality,
    pub caps: PlaybackCaps,
    pub os_current: bool,
    pub active: bool,
}

#[cfg(test)]
impl TrackRef {
    /// Spotify-like track for unit tests; override fields with struct update
    /// syntax.
    pub(crate) fn fixture(uri: &str) -> Self {
        Self {
            player: PlayerApp {
                id: "com.spotify.client".into(),
                name: "Spotify".into(),
            },
            transport: Transport::AppleScript,
            uri: uri.into(),
            native_id: Some(uri.into()),
            file_path: None,
            from_browser: false,
            platform: None,
            kind: MediaKind::Music,
            page_url: None,
            title: "title".into(),
            artist: "artist".into(),
            album: None,
            duration_ms: 180_000,
            artwork_url: None,
        }
    }
}

impl PlaybackSnapshot {
    /// No active track. Used when nothing is playing or no player is reachable.
    pub fn stopped(observed_at_ms: u64) -> Self {
        Self {
            track: None,
            state: PlaybackState::Stopped,
            position_ms: None,
            observed_at_ms,
            rate: 1.0,
            position_quality: PositionQuality::Missing,
            caps: PlaybackCaps::NONE,
            ignored: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricWord {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricLine {
    pub start_ms: u64,
    pub end_ms: Option<u64>,
    pub text: String,
    /// Per-word timing parsed from enhanced LRC (`<mm:ss.xx>` markers).
    /// `None` means the line had no inline word markers — sync engine will
    /// interpolate from line bounds + character count.
    #[serde(default)]
    pub words: Option<Vec<LyricWord>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum LyricSourceKind {
    Lrclib,
    ManualOverride,
    NegativeCache,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricDocument {
    pub track_key: String,
    pub source: LyricSourceKind,
    pub lines: Vec<LyricLine>,
    pub raw_lrc: String,
    /// Untimed provider text; never converted into synthetic timestamps.
    #[serde(default)]
    pub plain_lyrics: Option<String>,
    /// Length of the recording the timings were made for, when known. A
    /// music video that adds scenes is longer than the album audio its
    /// lyrics may be timed to; comparing this with the playing duration
    /// tells the two apart. `None` for user-supplied lyrics and lyrics cached
    /// before this was recorded.
    #[serde(default)]
    pub source_duration_ms: Option<u64>,
}

impl LyricDocument {
    /// Largest gap between the playing duration and `source_duration_ms` that
    /// still counts as the same recording. Wider than LRCLIB's ±2 s and
    /// Lyra's ±5 s search window (both in whole seconds), so anything a
    /// lookup accepts matches.
    pub const DURATION_TOLERANCE_MS: u64 = 6_000;

    /// The timings were made for a recording of a materially different length
    /// than the one playing. Unknown durations never count as a mismatch.
    pub fn timed_for_other_duration(&self, playing_duration_ms: u64) -> bool {
        match self.source_duration_ms {
            Some(source) if source > 0 && playing_duration_ms > 0 => {
                durations_differ(source, playing_duration_ms)
            }
            _ => false,
        }
    }

    /// The same words without timing: provider plain text when there is
    /// some, otherwise the timed lines' text.
    pub fn without_timing(&self) -> Self {
        let plain = self.plain_lyrics.clone().unwrap_or_else(|| {
            self.lines
                .iter()
                .map(|line| line.text.as_str())
                .collect::<Vec<_>>()
                .join("\n")
                .trim()
                .to_string()
        });
        Self {
            track_key: self.track_key.clone(),
            source: self.source.clone(),
            lines: vec![],
            raw_lrc: String::new(),
            plain_lyrics: (!plain.is_empty()).then_some(plain),
            source_duration_ms: self.source_duration_ms,
        }
    }
}

/// Two known durations belong to recordings of materially different length
/// (see `LyricDocument::DURATION_TOLERANCE_MS`).
pub fn durations_differ(a_ms: u64, b_ms: u64) -> bool {
    a_ms.abs_diff(b_ms) > LyricDocument::DURATION_TOLERANCE_MS
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VisibleLine {
    pub index: usize,
    pub text: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum NotFoundReason {
    /// Provider confirmed it has no lyrics for this track.
    Miss,
    /// Network/IO failure prevented the lookup. Retryable.
    NetworkError,
    /// Provider rate-limited the request. Retryable after backoff.
    RateLimit,
    /// Browser media; the user has not decided whether Lyra may look up
    /// lyrics for it. The main window asks.
    ConsentRequired,
    /// Browser media; the user turned lyric lookups for it off.
    LookupDisabled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum LyricsStatus {
    Loading,
    Ready,
    Unsynced,
    NotFound { reason: NotFoundReason },
    Error(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenderSnapshot {
    pub playback: PlaybackSnapshot,
    pub lyrics_status: LyricsStatus,
    pub active_line_index: Option<usize>,
    /// 0.0–1.0 progress within the active line (for karaoke).
    pub line_progress: Option<f32>,
    pub visible_lines: Vec<VisibleLine>,
    /// Word-level timing for the active line. Either parsed from enhanced LRC
    /// or interpolated from line bounds and character distribution.
    /// `None` when no active line or line has no end_ms.
    #[serde(default)]
    pub active_line_words: Option<Vec<LyricWord>>,
    #[serde(default)]
    pub vocal_cue: Option<VocalCue>,
    #[serde(default)]
    pub lyric_offset_ms: i64,
    /// Whether the current lyrics are the automatic match or the user's own
    /// choice.
    #[serde(default)]
    pub lyrics_origin: LyricsOrigin,
    /// Changes whenever the current track's lyrics are replaced, so views
    /// that hold the full lyric text know to fetch it again.
    #[serde(default)]
    pub lyrics_revision: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VocalCue {
    pub seconds: u8,
    pub next_line: String,
}

/// Where a track's lyrics came from.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum LyricsOrigin {
    /// The provider match Lyra picked.
    #[default]
    Automatic,
    /// Another provider match the user chose instead.
    Picked {
        id: Option<i64>,
    },
    Timed,
    /// A lyrics file the user added.
    Imported {
        name: Option<String>,
    },
}

impl LyricsOrigin {
    pub fn is_user_choice(&self) -> bool {
        !matches!(self, Self::Automatic)
    }
}

/// How well a provider match fits the playing track.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CandidateFit {
    /// Title, artist and length agree.
    Good,
    /// Same length and version, but the title or artist only loosely agree.
    Weak,
    /// More than a few seconds longer or shorter than the track.
    OtherLength,
    /// A remix, live, acoustic or other version the track is not (or the
    /// reverse).
    OtherVersion,
}

/// One provider match the user can choose for the playing track.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricCandidate {
    /// Provider record ID; choosing a match fetches it again by this ID.
    pub id: i64,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration_ms: Option<u64>,
    /// Timed lyrics; otherwise plain text.
    pub synced: bool,
    pub fit: CandidateFit,
    pub preview: Vec<LyricPreviewLine>,
    /// These are the lyrics showing now.
    pub current: bool,
    /// Hash of the lyric text, compared with the current document.
    #[serde(skip)]
    pub fingerprint: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricPreviewLine {
    pub start_ms: Option<u64>,
    pub text: String,
}

/// Title and artist to search the provider with.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct LyricSearchQuery {
    pub title: String,
    pub artist: String,
}

/// Provider matches for one track, best first.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricCandidates {
    pub track_key: String,
    /// What was searched, so the search fields can show it.
    pub query: LyricSearchQuery,
    pub candidates: Vec<LyricCandidate>,
}

/// Why choosing, adding or resetting a track's lyrics failed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LyricChoiceError {
    NoTrack,
    /// The track changed before the choice could apply.
    TrackChanged,
    /// Browser media; the user has not allowed lyric lookups for it.
    ConsentRequired,
    /// Browser media; the user turned lyric lookups for it off.
    LookupDisabled,
    NetworkError,
    RateLimit,
    /// The provider no longer has the chosen match.
    Gone,
    /// The file has no lyrics in it.
    Empty,
    TooLarge,
    /// The file is not text (or not a text encoding Lyra reads).
    NotText,
    /// The file could not be read.
    Unreadable,
    /// The choice could not be saved.
    SaveFailed,
}

impl std::fmt::Display for LyricChoiceError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::NoTrack => "Nothing is playing.",
            Self::TrackChanged => "The song changed before the lyrics could be used.",
            Self::ConsentRequired => "Allow lyric lookups for browser media first.",
            Self::LookupDisabled => "Lyric lookups for browser media are turned off.",
            Self::NetworkError => "Couldn't reach the lyric server.",
            Self::RateLimit => "The lyric server is busy. Try again in a moment.",
            Self::Gone => "Those lyrics are no longer available.",
            Self::Empty => "The file has no lyrics in it.",
            Self::TooLarge => "The file is too large to be a lyrics file.",
            Self::NotText => "The file isn't a text or LRC file.",
            Self::Unreadable => "The file couldn't be opened.",
            Self::SaveFailed => "The lyrics couldn't be saved.",
        })
    }
}

impl std::error::Error for LyricChoiceError {}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowSettings {
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub width: u32,
    pub height: u32,
    pub always_on_top: bool,
    pub click_through: bool,
    pub hide_when_idle: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppearanceSettings {
    pub font_family: String,
    pub font_size: u32,
    pub text_color: String,
    pub background_opacity: f32,
    pub context_lines_above: u32,
    pub context_lines_below: u32,
    /// Strength of the depth blur on lyric lines around the current one:
    /// 0 turns it off, 1 is the standard look.
    #[serde(default = "default_lyric_blur")]
    pub lyric_blur: f32,
}

fn default_lyric_blur() -> f32 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BehaviorSettings {
    pub karaoke_mode: bool,
    pub poll_interval_ms: u64,
    #[serde(default)]
    pub hide_when_paused: bool,
    /// Whether lyrics may be looked up for media playing in a web browser.
    /// Lookups send the title and artist to the lyric provider, and browser
    /// media can be any video or page.
    #[serde(default)]
    pub browser_lyrics: BrowserLyrics,
    /// Check the player less often and let surfaces drop GPU-heavy effects.
    #[serde(default)]
    pub battery_saver: bool,
    /// Show the followed track on the user's Discord profile. Off until the
    /// user turns it on: it tells other people what they are listening to.
    #[serde(default)]
    pub discord_presence: bool,
    /// Publish Spotify playback to Discord too. Discord already shows
    /// Spotify for linked accounts, so this is off by default.
    #[serde(default)]
    pub discord_presence_spotify: bool,
}

impl BehaviorSettings {
    /// Player poll interval with battery saver on. Lyric line changes stay on
    /// time because the host schedules them from the extrapolated position;
    /// only drift correction and track-change detection slow down.
    pub const BATTERY_SAVER_POLL_MS: u64 = 1_000;
    /// Fastest and slowest normal intervals. Settings no longer offer an
    /// interval picker, so a slow value saved by an older build is capped
    /// rather than left with no way to change it.
    const MIN_POLL_MS: u64 = 100;
    const MAX_POLL_MS: u64 = 500;

    /// How often the host polls players.
    pub fn effective_poll_interval_ms(&self) -> u64 {
        if self.battery_saver {
            Self::BATTERY_SAVER_POLL_MS
        } else {
            self.poll_interval_ms
                .clamp(Self::MIN_POLL_MS, Self::MAX_POLL_MS)
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum BrowserLyrics {
    /// Ask once, in the main window, the first time browser media plays.
    #[default]
    Ask,
    Allow,
    Deny,
}

/// Whether Lyra can show playback on Discord, and whether it is doing so.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiscordPresenceStatus {
    /// This build can publish to Discord.
    pub available: bool,
    /// The feature is on and the Discord app on this computer is connected.
    pub connected: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SettingsSnapshot {
    pub window: WindowSettings,
    pub appearance: AppearanceSettings,
    pub behavior: BehaviorSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload")]
pub enum UiIntent {
    SetClickThrough(bool),
    UpdateSettings(SettingsPatch),
    RefreshLyrics,
    ImportOverride {
        track_key: String,
        file_path: String,
    },
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct WindowSettingsPatch {
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub always_on_top: Option<bool>,
    pub click_through: Option<bool>,
    pub hide_when_idle: Option<bool>,
}

impl WindowSettingsPatch {
    pub fn merge_into(&self, target: &mut WindowSettings) {
        if let Some(x) = self.x {
            target.x = Some(x);
        }
        if let Some(y) = self.y {
            target.y = Some(y);
        }
        if let Some(width) = self.width {
            target.width = width;
        }
        if let Some(height) = self.height {
            target.height = height;
        }
        if let Some(always_on_top) = self.always_on_top {
            target.always_on_top = always_on_top;
        }
        if let Some(click_through) = self.click_through {
            target.click_through = click_through;
        }
        if let Some(hide_when_idle) = self.hide_when_idle {
            target.hide_when_idle = hide_when_idle;
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct AppearanceSettingsPatch {
    pub font_family: Option<String>,
    pub font_size: Option<u32>,
    pub text_color: Option<String>,
    pub background_opacity: Option<f32>,
    pub context_lines_above: Option<u32>,
    pub context_lines_below: Option<u32>,
    pub lyric_blur: Option<f32>,
}

impl AppearanceSettingsPatch {
    pub fn merge_into(&self, target: &mut AppearanceSettings) {
        if let Some(ref font_family) = self.font_family {
            target.font_family = font_family.clone();
        }
        if let Some(font_size) = self.font_size {
            target.font_size = font_size;
        }
        if let Some(ref text_color) = self.text_color {
            target.text_color = text_color.clone();
        }
        if let Some(background_opacity) = self.background_opacity {
            target.background_opacity = background_opacity;
        }
        if let Some(context_lines_above) = self.context_lines_above {
            target.context_lines_above = context_lines_above;
        }
        if let Some(context_lines_below) = self.context_lines_below {
            target.context_lines_below = context_lines_below;
        }
        if let Some(lyric_blur) = self.lyric_blur {
            target.lyric_blur = lyric_blur;
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct BehaviorSettingsPatch {
    pub karaoke_mode: Option<bool>,
    pub poll_interval_ms: Option<u64>,
    pub hide_when_paused: Option<bool>,
    pub browser_lyrics: Option<BrowserLyrics>,
    pub battery_saver: Option<bool>,
    pub discord_presence: Option<bool>,
    pub discord_presence_spotify: Option<bool>,
}

impl BehaviorSettingsPatch {
    pub fn merge_into(&self, target: &mut BehaviorSettings) {
        if let Some(karaoke_mode) = self.karaoke_mode {
            target.karaoke_mode = karaoke_mode;
        }
        if let Some(poll_interval_ms) = self.poll_interval_ms {
            target.poll_interval_ms = poll_interval_ms;
        }
        if let Some(hide_when_paused) = self.hide_when_paused {
            target.hide_when_paused = hide_when_paused;
        }
        if let Some(browser_lyrics) = self.browser_lyrics {
            target.browser_lyrics = browser_lyrics;
        }
        if let Some(battery_saver) = self.battery_saver {
            target.battery_saver = battery_saver;
        }
        if let Some(discord_presence) = self.discord_presence {
            target.discord_presence = discord_presence;
        }
        if let Some(discord_presence_spotify) = self.discord_presence_spotify {
            target.discord_presence_spotify = discord_presence_spotify;
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct SettingsPatch {
    pub window: Option<WindowSettingsPatch>,
    pub appearance: Option<AppearanceSettingsPatch>,
    pub behavior: Option<BehaviorSettingsPatch>,
}

impl Default for WindowSettings {
    fn default() -> Self {
        Self {
            x: None,
            y: None,
            width: 400,
            height: 200,
            // Conservative defaults for the main window: these now drive real
            // behaviour (previously inert), so default to "don't pin / don't
            // auto-hide" and let the user opt in via Settings.
            always_on_top: false,
            click_through: false,
            hide_when_idle: false,
        }
    }
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            font_family: "System".to_string(),
            font_size: 16,
            text_color: "#ffffff".to_string(),
            background_opacity: 0.6,
            context_lines_above: 1,
            context_lines_below: 1,
            lyric_blur: default_lyric_blur(),
        }
    }
}

impl Default for BehaviorSettings {
    fn default() -> Self {
        Self {
            karaoke_mode: false,
            poll_interval_ms: 300,
            hide_when_paused: false,
            browser_lyrics: BrowserLyrics::Ask,
            battery_saver: false,
            discord_presence: false,
            discord_presence_spotify: false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn doc(source_duration_ms: Option<u64>) -> LyricDocument {
        LyricDocument {
            track_key: "k".into(),
            source: LyricSourceKind::Lrclib,
            lines: ["One", "", "Two"]
                .iter()
                .enumerate()
                .map(|(i, text)| LyricLine {
                    start_ms: i as u64 * 1_000,
                    end_ms: None,
                    text: (*text).into(),
                    words: None,
                })
                .collect(),
            raw_lrc: "[00:00.00]One".into(),
            plain_lyrics: None,
            source_duration_ms,
        }
    }

    #[test]
    fn timings_for_another_length_are_told_apart() {
        let album = doc(Some(220_000));
        assert!(!album.timed_for_other_duration(220_000));
        assert!(!album.timed_for_other_duration(226_000));
        assert!(!album.timed_for_other_duration(214_000));
        assert!(album.timed_for_other_duration(226_001));
        assert!(album.timed_for_other_duration(571_000));
        assert!(!album.timed_for_other_duration(0), "unknown playing length");
        assert!(!doc(None).timed_for_other_duration(571_000));
    }

    #[test]
    fn untimed_copy_keeps_the_words() {
        let plain = doc(Some(220_000)).without_timing();
        assert!(plain.lines.is_empty());
        assert_eq!(plain.plain_lyrics.as_deref(), Some("One\n\nTwo"));
        assert_eq!(plain.source_duration_ms, Some(220_000));
        let mut provided = doc(None);
        provided.plain_lyrics = Some("Provider text".into());
        assert_eq!(
            provided.without_timing().plain_lyrics.as_deref(),
            Some("Provider text")
        );
    }

    #[test]
    fn poll_interval_follows_battery_saver_and_caps_legacy_values() {
        let mut behavior = BehaviorSettings::default();
        assert_eq!(behavior.effective_poll_interval_ms(), 300);
        behavior.poll_interval_ms = 2_000; // "Slow (2s)" from an older build
        assert_eq!(behavior.effective_poll_interval_ms(), 500);
        behavior.poll_interval_ms = 10;
        assert_eq!(behavior.effective_poll_interval_ms(), 100);
        behavior.battery_saver = true;
        assert_eq!(
            behavior.effective_poll_interval_ms(),
            BehaviorSettings::BATTERY_SAVER_POLL_MS
        );
    }

    #[test]
    fn appearance_saved_before_lyric_blur_keeps_standard_blur() {
        let json = r##"{"font_family":"System","font_size":16,"text_color":"#ffffff","background_opacity":0.6,"context_lines_above":1,"context_lines_below":1}"##;
        let appearance: AppearanceSettings = serde_json::from_str(json).unwrap();
        assert_eq!(appearance.lyric_blur, 1.0);
    }

    #[test]
    fn settings_saved_before_battery_saver_still_load() {
        let json = r#"{"karaoke_mode":false,"poll_interval_ms":250,"hide_when_paused":true}"#;
        let behavior: BehaviorSettings = serde_json::from_str(json).unwrap();
        assert!(!behavior.battery_saver);
        assert_eq!(behavior.effective_poll_interval_ms(), 250);
    }

    #[test]
    fn settings_saved_before_discord_presence_keep_it_off() {
        let json = r#"{"karaoke_mode":false,"poll_interval_ms":300,"battery_saver":true}"#;
        let behavior: BehaviorSettings = serde_json::from_str(json).unwrap();
        assert!(!behavior.discord_presence);
        assert!(!behavior.discord_presence_spotify);
    }

    #[test]
    fn settings_saved_before_browser_consent_still_load() {
        let json = r#"{"karaoke_mode":false,"poll_interval_ms":300,"hide_when_paused":true}"#;
        let behavior: BehaviorSettings = serde_json::from_str(json).unwrap();
        assert_eq!(behavior.browser_lyrics, BrowserLyrics::Ask);
        assert!(behavior.hide_when_paused);
    }

    #[test]
    fn partial_settings_patch_preserves_unmentioned_fields() {
        let mut settings = SettingsSnapshot::default();
        settings.window.x = Some(120);
        settings.window.y = Some(80);
        settings.behavior.browser_lyrics = BrowserLyrics::Allow;
        settings.behavior.hide_when_paused = true;

        let patch: SettingsPatch = serde_json::from_str(
            r#"{"behavior":{"battery_saver":true},"window":{"always_on_top":true}}"#,
        )
        .unwrap();
        if let Some(w) = patch.window {
            w.merge_into(&mut settings.window);
        }
        if let Some(a) = patch.appearance {
            a.merge_into(&mut settings.appearance);
        }
        if let Some(b) = patch.behavior {
            b.merge_into(&mut settings.behavior);
        }

        assert!(settings.behavior.battery_saver);
        assert_eq!(settings.behavior.browser_lyrics, BrowserLyrics::Allow);
        assert!(settings.behavior.hide_when_paused);
        assert!(settings.window.always_on_top);
        assert_eq!(settings.window.x, Some(120));
        assert_eq!(settings.window.y, Some(80));
    }
}
