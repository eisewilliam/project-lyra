/** OS mechanism used to observe a player; not the player itself. */
export type Transport = 'AppleScript' | 'MediaRemote' | 'Smtc' | 'Mpris';

export type PlayerApp = {
  id: string;
  name: string;
};

export type PlaybackState = 'Playing' | 'Paused' | 'Stopped';

/** Whether media is music; Lyra follows only music unless overridden. */
export type MediaKind = 'Music' | 'NotMusic' | 'Unsure';

/** Why Lyra is not following a playing session. */
export type IgnoreReason =
  | 'Podcast'
  | 'VideoService'
  | 'NotMusicSignals'
  | 'NoLyricsFound'
  | 'Checking'
  | 'ConsentRequired'
  | 'Unconfirmed'
  | 'AppRule'
  | 'MarkedNotMusic'
  | 'OtherPlayerSelected';

/** Playing media Lyra chose not to follow, reported while idle. */
export type IgnoredMedia = {
  track_key: string;
  title: string;
  artist: string;
  player: PlayerApp;
  platform: string | null;
  reason: IgnoreReason;
};

export type FollowRule = 'Auto' | 'Always' | 'Never';

export type MediaPolicyView = {
  /** Follow only this player; null selects automatically. */
  pinned_app: PlayerApp | null;
  only_music: boolean;
  app_rules: Record<string, FollowRule>;
};

export type TrackRef = {
  player: PlayerApp;
  transport: Transport;
  /** Canonical track key for lyric cache and offsets. */
  uri: string;
  native_id: string | null;
  /** Playing in a web browser; lyric lookups need the user's consent. */
  from_browser: boolean;
  /** Service inside the app when recognisable, e.g. "YouTube" in a browser. */
  platform: string | null;
  kind: MediaKind;
  title: string;
  artist: string;
  album: string | null;
  duration_ms: number;
  artwork_url: string | null;
};

export type PositionQuality = 'Exact' | 'Extrapolated' | 'Missing';

/** Controls the followed player accepts; unsupported controls stay disabled. */
export type PlaybackCaps = {
  play_pause: boolean;
  next: boolean;
  previous: boolean;
  seek: boolean;
  /** Lyra can bring the player to the front, showing the track. */
  raise: boolean;
};

export type PlaybackSnapshot = {
  track: TrackRef | null;
  state: PlaybackState;
  position_ms: number | null;
  observed_at_ms: number;
  rate: number;
  position_quality: PositionQuality;
  caps: PlaybackCaps;
  ignored: IgnoredMedia | null;
};

/** A player Lyra has seen, with the user's settings for it. */
export type KnownPlayerInfo = {
  app: PlayerApp;
  transport: Transport;
  last_seen_ms: number;
  /** Reporting a playback session right now. */
  running: boolean;
  rule: FollowRule;
  /** Lyra is set to follow only this player. */
  pinned: boolean;
};

/** Diagnostics view of one observed playback session. */
export type PlayerSessionInfo = {
  id: string;
  player: PlayerApp | null;
  transport: Transport;
  state: PlaybackState;
  title: string | null;
  artist: string | null;
  platform: string | null;
  kind: MediaKind | null;
  track_key: string | null;
  ignored: IgnoreReason | null;
  /** The user's per-track override; true = music. */
  marked_music: boolean | null;
  app_rule: FollowRule;
  position_quality: PositionQuality;
  caps: PlaybackCaps;
  os_current: boolean;
  active: boolean;
};

export type LyricWord = {
  start_ms: number;
  end_ms: number;
  text: string;
};

export type VisibleLine = {
  index: number;
  text: string;
  is_active: boolean;
};

export type NotFoundReason =
  | 'Miss'
  | 'NetworkError'
  | 'RateLimit'
  /** Browser media; the user has not decided about lyric lookups yet. */
  | 'ConsentRequired'
  /** Browser media; the user turned lyric lookups off. */
  | 'LookupDisabled';

export type LyricsStatus =
  | 'Loading'
  | 'Ready'
  | 'Unsynced'
  | { NotFound: { reason: NotFoundReason } }
  | { Error: string };

export type RenderSnapshot = {
  playback: PlaybackSnapshot;
  lyrics_status: LyricsStatus;
  active_line_index: number | null;
  line_progress: number | null;
  visible_lines: VisibleLine[];
  active_line_words: LyricWord[] | null;
  vocal_cue: VocalCue | null;
  lyric_offset_ms: number;
  /** Whether the lyrics are the automatic match or the user's own choice. */
  lyrics_origin: LyricsOrigin;
  /** Changes whenever the track's lyrics are replaced; reload them then. */
  lyrics_revision: number;
};

export type VocalCue = { seconds: number; next_line: string };

/** Where a track's lyrics came from. */
export type LyricsOrigin =
  | { kind: 'automatic' }
  | { kind: 'timed' }
  /** Another LRCLIB match the user chose. */
  | { kind: 'picked'; id: number | null }
  /** A lyrics file the user added. */
  | { kind: 'imported'; name: string | null };

/** How well a match fits the playing track. */
export type CandidateFit = 'good' | 'weak' | 'other_length' | 'other_version';

/** One LRCLIB match the user can choose instead. */
export type LyricCandidate = {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  duration_ms: number | null;
  synced: boolean;
  fit: CandidateFit;
  preview: { start_ms: number | null; text: string }[];
  /** These are the lyrics showing now. */
  current: boolean;
};

export type LyricSearchQuery = {
  title: string;
  artist: string;
};

export type LyricCandidates = {
  track_key: string;
  /** What was searched, for the search fields. */
  query: LyricSearchQuery;
  candidates: LyricCandidate[];
};

/** Why choosing, adding or resetting lyrics failed. */
export type LyricChoiceError =
  | 'no_track'
  | 'track_changed'
  | 'consent_required'
  | 'lookup_disabled'
  | 'network_error'
  | 'rate_limit'
  | 'gone'
  | 'empty'
  | 'too_large'
  | 'not_text'
  | 'unreadable'
  | 'save_failed';

export type LyricLineSlim = {
  start_ms: number;
  text: string;
};

export type UiState = {
  global_shortcuts_enabled: boolean;
  marquee_visible: boolean;
  floating_visible: boolean;
  karaoke_visible: boolean;
  /** Position lock: no dragging; hover and clicks still work. */
  marquee_locked: boolean;
  /** The marquee ignores the mouse; clicks reach the app behind it. */
  marquee_click_through: boolean;
  /** Where the user left the marquee (physical px); null keeps its default
      place. The host owns it: it settles and saves it after a drag. */
  marquee_pos: [number, number] | null;
  /** Screen edges the marquee is attached to. */
  marquee_dock: MarqueeDock;
  /** Hide while no player has a track; a paused track still shows. */
  marquee_hide_when_idle: boolean;
  /** Size as a multiple of the base design; null matches the display. */
  marquee_scale: number | null;
  /** Width at Medium size, in points; other sizes scale it. */
  marquee_base_width: number;
  /** 2 shows the current and next line, 1 only the current one. */
  marquee_lines: number;
  marquee_font_scale: number;
  karaoke_font_scale: number;
  floating_font_scale: number;
  marquee_show_cover: boolean;
  marquee_cover_circle: boolean;
  marquee_cover_spin: boolean;
  /** 0 solid … 1 clearest; 0.5 is the standard look. */
  marquee_transparency: number;
  marquee_show_on_fullscreen: boolean;
  karaoke_show_on_fullscreen: boolean;
  floating_show_on_fullscreen: boolean;
  theme: string;
  karaoke_position: string;
  karaoke_alignment: string;
  karaoke_width_pct: number;
  karaoke_offset_px: number;
  karaoke_lines: number;
  karaoke_bg_opacity: number;
  karaoke_bold: boolean;
  autostart_enabled: boolean;
  preferred_monitor: string | null;
  /** A Lyra button in the Touch Bar's Control Strip shows lyrics over any app. */
  touch_bar_control_strip: boolean;
  /** The first-run explanation has been acknowledged. */
  onboarded: boolean;
};

export type GlobalShortcutStatus = {
  available: boolean;
  enabled: boolean;
  bindings: { key: string; label: string; registered: boolean }[];
};

export type WindowSettings = {
  x: number | null;
  y: number | null;
  width: number;
  height: number;
  always_on_top: boolean;
  click_through: boolean;
  hide_when_idle: boolean;
};

export type AppearanceSettings = {
  font_family: string;
  font_size: number;
  text_color: string;
  background_opacity: number;
  context_lines_above: number;
  context_lines_below: number;
  /** Depth blur strength around the current line: 0 = off, 1 = standard. */
  lyric_blur: number;
};

/** Whether lyrics may be looked up for media playing in a web browser. */
export type BrowserLyrics = 'Ask' | 'Allow' | 'Deny';

export type BehaviorSettings = {
  karaoke_mode: boolean;
  poll_interval_ms: number;
  hide_when_paused: boolean;
  browser_lyrics: BrowserLyrics;
  battery_saver: boolean;
  /** Show the followed track on the user's Discord profile. */
  discord_presence: boolean;
  /** Publish Spotify playback to Discord too. */
  discord_presence_spotify: boolean;
};

/** Payload of `get_discord_presence_status` and the
    `discord-presence-status` event. */
export type DiscordPresenceStatus = {
  /** This build can publish to Discord. */
  available: boolean;
  /** The feature is on and the Discord app on this computer is connected. */
  connected: boolean;
};

export type AppSettings = {
  window: WindowSettings;
  appearance: AppearanceSettings;
  behavior: BehaviorSettings;
};

export type SettingsPatch = Partial<{
  window: Partial<WindowSettings>;
  appearance: Partial<AppearanceSettings>;
  behavior: Partial<BehaviorSettings>;
}>;

export type UiStatePatch = Partial<UiState>;

export type MarqueeSettingsPatch = Partial<{
  show_cover: boolean;
  cover_circle: boolean;
  cover_spin: boolean;
  transparency: number;
  /** One of `MARQUEE_SCALE_STEPS`. */
  scale: number;
  /** `true` returns the size to matching the display. */
  match_screen: boolean;
  base_width: number;
  lines: number;
  hide_when_idle: boolean;
}>;

/** Screen edges the Marquee is attached to. */
export type MarqueeDock = {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
};

/** Discrete liquid attach/detach momentum impulse from the host. */
export type DockImpulse =
  | 'attach_top'
  | 'attach_bottom'
  | 'attach_left'
  | 'attach_right'
  | 'detach_top'
  | 'detach_bottom'
  | 'detach_left'
  | 'detach_right';

/** Transition hint emitted when revealing or focusing the main window. */
export type MainWindowReveal = {
  from_x: number;
  from_y: number;
  was_hidden: boolean;
  from_marquee: boolean;
};

/** Live surface-tension feedback emitted during a Marquee drag. */
export type MarqueeDragFeedback = {
  pull_x: number;
  pull_y: number;
  impulse: DockImpulse | null;
};

/** The Marquee's size on its current display, as fitted by the host
    (`marquee_size.rs`). Lengths are in points. */
export type MarqueeFrame = {
  scale: number;
  /** `scale` was matched to the display rather than chosen. */
  auto_scale: boolean;
  width: number;
  height: number;
  /** Extra height at the top that sits behind a MacBook notch. */
  notch_inset: number;
  /** Docked against any screen edge or corner. */
  docked: boolean;
  /** Exact screen edges attached. */
  dock: MarqueeDock;
  /** The widest the Marquee may be dragged on this display. */
  max_width: number;
};

/** Where the settings sidebar's Liquid Glass goes, in CSS px from the
    window's top left corner (`set_settings_sidebar_glass`). */
export type SidebarGlass = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
};

export type KaraokeSettingsPatch = Partial<{
  position: string;
  alignment: string;
  width_pct: number;
  offset_px: number;
  lines: number;
  bg_opacity: number;
  bold: boolean;
}>;

export type MonitorInfo = {
  name: string | null;
  width: number;
  height: number;
  x: number;
  y: number;
  scale_factor: number;
  is_primary: boolean;
};

/** Mirrors `updater::UpdateStatus` in the Tauri host. */
export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'up_to_date'; checked_at_ms: number }
  | { state: 'downloading'; version: string }
  | { state: 'ready'; version: string }
  | { state: 'failed'; checked_at_ms: number }
  | { state: 'unavailable' };

/** Payload of `get_touch_bar_support`. */
export type TouchBarSupport = {
  /** This Mac has a Touch Bar. */
  present: boolean;
  /** Lyra can add its Control Strip button on this version of macOS. */
  control_strip: boolean;
};

/** Payload of `get_update_status` and the `update-status` event. */
export type UpdateInfo = {
  current_version: string;
  status: UpdateStatus;
};

/** What the OS will do about launching Lyra at the next login.
    `requires_approval`: registered, but macOS blocks it until the user allows
    it in System Settings › Login Items. `unavailable`: a development build
    outside Lyra.app, which leaves the installed app's login item alone. */
export type AutostartStatus = 'enabled' | 'disabled' | 'requires_approval' | 'unavailable';
