# Lyra implementation reference

Read the sections relevant to the files being changed; verify implementation facts
against current code. This content was moved from AGENTS.md without discarding it.

## Architecture

### Layer separation

```
React UI (4 surfaces, single SPA)
    ↕  Tauri commands / events
Rust bridge  (apps/desktop-tauri/src-tauri/src/)
    ↕  function calls
lyra-core  (crates/lyra-core/src/)
    ↕  OS / network
PlayerHub (registry + adapters: AppleScript / SMTC / MPRIS)  +  LrclibClient
```

**Rule**: All business logic lives in `lyra-core`. The Tauri bridge only delegates to it. UI surfaces render state, never compute it.

### The 4 Tauri windows

All windows are served from one Vite SPA. `main.tsx` routes by `window.location.pathname`:

| Window label | URL path | View | Purpose |
|---|---|---|---|
| `main` | `/` | `views/app` | Full lyrics pane + player controls |
| `marquee` | `/marquee` | `views/marquee` | Marquee: the dynamic panel, placed wherever the user likes |
| `karaoke` | `/karaoke` | `views/karaoke` | Fullscreen karaoke overlay |
| `settings` | `/settings` | `views/settings` | Settings UI |

`marquee` and `karaoke` are macOS NSPanels (always-on-top, non-activating). Below the menu bar and clear of any pinned Dock the Marquee sits at `kCGUtilityWindowLevel` (19), just below the Dock: above every app's windows, under the Dock, menu bar and menus, so an auto-hidden Dock or menu bar slides out over it. When attached to or dragged over a pinned Dock (`>= 16 pt` bottom/left/right work-area inset) it rises to `ABOVE_DOCK_LEVEL` (21); while it overlaps the menu bar (docked against the top edge, or being dragged there) `apply_marquee_frame` / `set_overlay_position` raises it to 26 (`ABOVE_MENU_BAR_LEVEL`), one above the status items (`NSStatusWindowLevel`, 25) and still under menus; `overlay_level` reads `MARQUEE_LEVEL` when visibility is reapplied. See `src-tauri/src/macos.rs` for the Objective-C bridge. On Windows and Linux, the same helper functions fall back to regular Tauri window positioning and visibility APIs (re-asserting `always_on_top` on Windows when docked over a taskbar).

`main` follows "Keep window on top" (`WindowSettings.always_on_top`) only at its normal size. `sync_main_window_on_top` in `lib.rs` drops it to the normal level while the window is maximized or full screen and restores it afterwards; it runs when settings change and on every `Resized` event for `main`. A maximized topmost window would cover every other app, and on Windows nothing can be brought in front of it until it is minimized.

On macOS the Marquee's backdrop is native glass applied with Tauri window effects (`set_marquee_glass` in `macos.rs`): Liquid Glass on macOS 26+, the HUD material on older versions. A CSS `backdrop-filter` can't replace it, because in a transparent webview it never blurs the desktop. For any attached edge (`DockEdges`), `GlassBleed` extends the native glass view past that edge (`20 pt` at rest, peeling smoothly down to `13 pt` at full drag tension) so the window frame clips attached corners square and peels them open in lockstep with CSS border radii. Battery saver and macOS Reduce Transparency remove the glass; Reduce Transparency also makes the CSS backdrop opaque. The host publishes the actual effect state through `data-native-glass` after applying effects and on `window_ready`. The glass is dark because the Marquee window's own appearance is set to dark Aqua; don't use Tauri's `set_theme` for this, because on macOS it sets the appearance of the whole app. Liquid Glass still brightens over light windows, so `tint_marquee_glass` gives it a fixed dark tint in the panel colour (`MARQUEE_GLASS_TINT_ALPHA`) and leaves it in the Regular style, which Apple's guidance reserves for text over backdrops it can't predict. Where the glass carries that tint the host publishes `data-glass-tint`, and the page drops its own light tint over it. `marquee_transparency` stays in CSS: below standard the panel's tint fills in, and past it `--panel-fade` thins the tint and dim, and the artwork wash by its square so the clear steps lose the cover's colour before its darkness, with `--panel-reach` fitted per backdrop so the five steps are about evenly spaced. Liquid Glass in dark appearance passes only about a fifth of a white window by itself, so over it the page adds nothing at the clearest step and the other steps split that range; those values were measured from screen captures of the real glass, not a browser. Over bright windows Liquid Glass switches itself to a light look and reports it to its content view through `NSAppearance`; `tint_marquee_glass` installs `GlassLookView` as that content view, which publishes `data-glass-light` to the page (also on `window_ready` via `sync_marquee_glass_state`), and the page keeps a dark tint while it is set. The glass tint can't do this: a light-looking glass stays light under any tint. `fit_marquee_glass` also clips the glass layer to the 20 pt corners, because Liquid Glass shades past its rounded shape out to its square bounds. Liquid Glass in a non-key window draws a frosted "inactive" veil, and the panel is almost never key, so `keep_glass_active` overrides AppKit's private `_hasActiveAppearance` hooks on the overlay panel class, as AppKit's menu windows do.

The Marquee's transparency (`marquee_transparency`, 0 solid to 1 clearest, 0.5 standard) arrives as `--marquee-transparency` on `.floating-panel`. Up to the standard look it only fills in the tint. Past it, the tint, artwork wash and dim thin out while contrast guards take over: brighter unsung words and next line, and a single `drop-shadow` haze behind the lyrics (`.is-clear`; WebKit composites one drop-shadow onto each line's layer but paints a chain in software, skipping a line that is rising in on its own layer). Reduce Transparency still forces the opaque backdrop.

Live Marquee and Karaoke line changes run through `useLineHandoff` (`surfaces/use-line-handoff.ts`), not CSS entrances (`.has-handoff` turns the entrance off). It decides the kind during render: `conveyor` when the new current line is the next line that was showing, `enter` for any other change, and `fade` (100 ms, opacity only) under Reduce Motion or Battery saver. The old current line is redrawn as an overlay (a `GlidingLine` at progress 1, so it leaves fully scrolled and sung) and the old next line as a ghost, both absolutely positioned over the slots recorded at the previous commit. Slots are measured from the stack (`.panel-lyrics-stack`, `.karaoke-root`) through any positioned wrapper, and the one-line rise uses the line's height without padding. In a conveyor the ghost and the new current line are mapped text box onto text box, because a line too long for its box starts at its edge whatever the alignment. The hook animates them with WAAPI on the main window's reel curve and removes them when they finish. Incoming lines fill backwards only, so nothing holds them on their own layer once they land. Peek, peek return and hidden surfaces skip it.

Each Karaoke lyric line casts its own shadow from `.karaoke-shade`, a clear copy of its text under the words with the line's `text-shadow`, so the shadow moves with the glide and the handoff. A `drop-shadow` filter doesn't work there on macOS: WebKit paints a chain of them in software, skipping the line's layer, and composites a single one from the box of each sung word, because the word wipe is a text-clipped background. Lines in `.karaoke-current-stage` are padded by `--shade-room-x/y` (offset by negative margins) so their clip and glide mask leave room for the shadow; `GlidingLine` measures overflow against its content box, so the padding doesn't change how far a line scrolls.

The host fits the Marquee’s size (`marquee_size.rs`). Sizes are in points, and the saved size is a scale on one base design (`marquee_scale`: Small 0.85, Medium 1, Large 1.2, Extra large 1.4; `None` is "Match screen", which picks the scale from the display's usable width so the panel looks about the same size on a laptop and a large monitor). `marquee_base_width` is the width at Medium and `marquee_lines` picks the one- or two-line height. The width is capped at 45% of the display's usable width. Docked against the top of a notched MacBook display and across the notch (`dock.top`), the window grows by the notch height, is at least the notch's width plus 48 pt each side, and the content is padded below it. `fit_marquee` runs at startup, when a size setting changes, and when the Marquee moves to a display of another width or docks or undocks (outside active drags/resizes/springs); it keeps docked edges pinned flush and preserves the centre and nearer floating edge (`refit_placement`), then emits `marquee-frame` (also `get_marquee_frame`) with `notch_inset`, `docked`, and `dock: DockEdges`. The Marquee sets `--marquee-scale`, `--marquee-notch-inset`, and `data-dock-*` attributes from it, morphs per-corner radii via unified edge roundness variables, and `marquee.css` writes its lengths as multiples of `--u` so the layout scales as one. Saved states from before scales (`marquee_width`/`marquee_height`) are converted once on load.

The host also places the Marquee (`marquee_size.rs`). The user may put it anywhere, including attached flush against any edge or corner (top, bottom, left, right, or two orthogonal edges), even past a visible Dock/taskbar or under a MacBook notch; only the default avoids the notch on every OS. Everywhere floating it keeps to each display's `float_safe` area: the monitor's work area (`work_safe`, kept below `display_notch`), also clear of Karaoke lyrics (`SafeArea::clear_of`) while Karaoke is visible on that display; edge docking uses `work_safe` insets and is unaffected by Karaoke. Each edge triggers attachment halfway through a positive OS inset (menu bar, pinned Dock, taskbar) or at the physical edge (`<= 2 pt` live, `<= 0 pt` on release) when the inset is zero. During drag (`begin_marquee_drag`, `move_marquee_drag`, `end_marquee_drag`), `evaluate_liquid_drag` holds attached edges flush while ramping pull tension across `BREAKAWAY_PX` (`34 pt`), emits `marquee-drag-feedback` (`pull_x`, `pull_y`, `impulse`) for content peel and WAAPI recoil/bezel sheen, breaks through interior multi-monitor borders at `MULTI_MONITOR_BREAKAWAY_PX` (`44 pt`), and drives a 120 Hz critically damped `FrameSpring` (`apply_marquee_frame` on macOS avoids Tauri's clamped `set_position` pre-move, eliminating flicker). With no saved position (`marquee_pos` is `None`) `place_marquee` puts it centred 12 pt above the bottom of `float_safe` (`default_origin`) on the preferred monitor. On drag release `end_marquee_drag` settles (`settle_placement`) onto edge/guide lines within 32 pt, runs the settle spring (instant under Reduce Motion), and saves both `marquee_pos` and `marquee_dock`. Restoring a saved position honors `marquee_dock` (and top-edge `y == 0` for older states) without snapping to guides or rewriting `marquee_pos`. Earlier versions saved their top-centre starting place as though the user had chosen it; `forget_old_default_place` clears that once (`marquee_pos_checked`).

The Touch Bar (`touch_bar.rs`) is native AppKit, not a window. `NSApp.touchBar` holds previous/play-pause/next and the lyric item (current line in Appearance → Lyric color and Font, next line or lyric status dimmed after it; tapping it opens Lyra), plus the other-items proxy so WebKit's typing suggestions in Settings nest inside it. It is customizable (View → Customize Touch Bar…, or Customize… in Settings → Touch Bar through `customize_touch_bar`; saved by AppKit under `app.lyralyrics.touchbar`). The lyric item is a `LyricsView` (an NSStackView subclass) that VoiceOver reads as one button labelled with both lines and presses through `accessibilityPerformPress`, since VoiceOver can't trigger its tap gesture. Labels tighten their letters before truncating. Dragging along the lyric item seeks (an `NSPanGestureRecognizer`, enabled only when the player can seek and reports a duration; the tap waits for it to fail): the item spans the track from start to end, `LyraRuntime::seek_preview` copies the doc, offset and playback once when the drag begins, and each move renders `SeekPreview::render_at` without the runtime lock to show the line at the finger, inside a key drawn like the bar's buttons (`ScrubPalette` keeps the text at 4.5:1 over both its parts). Lifting sends `PlayerCommand::SeekMs` unless the track changed; the chosen line stays until the poll after the seek. Only the frontmost app's bar reaches the Touch Bar, so `UiState.touch_bar_control_strip` (Settings → Touch Bar, a Surfaces page listed only when `get_touch_bar_support` finds the Control Strip process; off by default) adds a Lyra button to the Control Strip that presents a second copy of the bar system-modally beside it; while it is up, the system puts a close box at its left and the Control Strip shows its own items again. Only one third-party button fits in the collapsed Control Strip, so Lyra's takes the place of Now Playing. That path uses undocumented calls (`+[NSTouchBarItem addSystemTrayItem:]`, `+[NSTouchBar presentSystemModalTouchBar:placement:systemTrayItemIdentifier:]`, DFRFoundation's `DFRElementSetControlStripPresenceForIdentifier`) resolved at run time, so a macOS that drops them reports the option unavailable. Community reports say the button needs a `.app` bundle, but on macOS 26.6 it also appears for `tauri dev`. The button is re-asserted on app activation, wake and screen unlock, and re-added when the Control Strip process restarts; it is removed on exit. Text changes per line, never per word.

Hover tracking retains its callback owner on the content view rather than leaking it for the process lifetime. It deliberately preserves Tauri/Tao's window delegate: `tauri-nspanel` 2.1.1's built-in hover event handler replaces that delegate and does not forward the move/resize events the host uses to refit the Marquee.

### Rust state in `AppState`

`lib.rs` manages one `AppState` registered with Tauri:

```rust
AppState {
    runtime: Mutex<LyraRuntime>,   // core playback, lyrics, settings, offsets
    lyrics: LyricsRefresh,        // core HTTP client + in-flight fetch claims
    players: Arc<PlayerHub>,       // core player adapters + session registry
    presence: DiscordPresence,     // core Discord Rich Presence handle + worker thread
    ui: UiStateStore,              // host window preferences
    surface_visibility: RuntimeSurfaceVisibility, // transient host visibility + page occlusion
    poll: PollTrigger,             // wakes the poll loop for an immediate adapter read
}
```

`LyraRuntime` lives in `crates/lyra-core/src/runtime.rs`. The host injects its application-support directory through `new_in`; core does not select an OS directory or depend on Tauri. `LyricsRefresh` owns cache eligibility, request deduplication, and result classification. Its runtime lock never spans the network await. Disk cache reads and settings/offset writes can still happen under the runtime lock; cache-result writes are scheduled separately.

### Playback delivery

The host poll driver calls `PlayerHub::poll()`, which queries every platform adapter and lets the session registry choose the followed session. macOS uses a GCD leeway timer; Windows and Linux use the generic loop (a condvar wait). Adapter calls run outside the runtime Mutex. Playback commands (`playback_*`) are async and call `PlayerHub::control()` on the blocking pool; they return an error when no session is followed or the session does not support the control. Playback changes then call `PollTrigger::request_poll`, so every surface reflects them without waiting for the next tick. Cadence follows the configured interval (clamped to 100–2000 ms), backs off for paused/stopped/missing-lyrics states, and skips adapter calls while all playback surfaces are hidden. A Lyra Touch Bar on screen counts as a visible surface for cadence (`touch_bar::is_visible`, decided by `bar_seen`): the app bar only while Lyra is the active app, since AppKit leaves its `visible` set after another app's bar replaces it, and the Control Strip bar by its key-value-observed `visible`; neither while the displays sleep, the screen is locked or another user's session is in front. It does not receive `playback-tick`: with no window visible the tick is not serialized at all. `touch_bar::sync` runs after each tick and touches AppKit only when the bar's content changes. Its text keeps 4.5:1 contrast on the black bar (`Palette`): a lyric color too dark for black is mixed with white, and the dimmed next line falls back to neutral white when that color can't be dimmed legibly. Earlier wakeups can target the next lyric transition without polling the adapter again. A connected Discord presence (`DiscordPresence::wants_playback`) also counts as a surface: with nothing else visible the players are polled every 5 s (`PRESENCE_POLL_MS`) instead of not at all, and `process_tick` calls `presence.publish` only on ticks that carried a fresh poll.

A surface counts as hidden when its persisted preference is off or its page reports `document.hidden` (minimized, fully covered, another Space, locked screen) through `set_surface_occluded`. A surface that auto-hide hid (Hide when paused, or nothing playing) is waiting for playback to bring it back, so it never reports itself occluded (`syncSurfaceVisible` in `playback-sync.ts`): it keeps receiving ticks, and the poll loop keeps calling the player at the paused/stopped cadence even when no window is on screen. A page reports hidden as it unloads and its replacement reports only changes, so `window_ready` clears the surface's occlusion. Hidden surfaces receive no ticks. Revealing one requests an immediate poll and pushes the current snapshot to that window. The paused/stopped coalescing signature includes duration and artwork, so metadata a player fills in late is still delivered.

Adapter polls share one queue, so every Spotify and Music poll script wraps its Apple events in `with timeout`; a timed-out poll reuses the last observation. Polls slower than 1.5 s are logged, as is every page visibility report (`set_surface_occluded`). The Marquee and karaoke windows set `backgroundThrottling` to `disabled`, so WebKit never suspends an overlay that is on screen over another app.

The AppleScript adapters (Spotify, Music.app) cache metadata per track. `player::metadata::MetaRefresh` re-reads it about 2 s after a track change and keeps retrying while the duration or artwork is missing: Spotify reports `duration = 0` for 1–2 s while a music video loads.

`usePlaybackSnapshot` requests an initial `get_render_snapshot`, then listens for `playback-tick` events. It does not poll every 300 ms. The host sends events to visible playback surfaces, coalesces unchanged paused/stopped state, and provides a 10-second heartbeat. `LyraRuntime::tick()` computes a fresh render from the latest observation, extrapolating playing position without mutating the adapter snapshot; it has no debounce.

### Lyrics pipeline

Tauri's `refresh_lyrics` and `force_refresh_lyrics` delegate to `lyrics::refresh::LyricsRefresh`:

1. Read current track and cache eligibility under the runtime lock.
2. Claim the URI to deduplicate simultaneous requests.
3. Fetch from the provider without holding the runtime lock.
4. Store the result under the runtime lock, then release the claim (also released on cancellation).

Each LRCLIB request is tried up to three times while the server answers 429/5xx or the connection fails, and up to five times while it answers 503 (overloaded). A busy answer's wait (its `Retry-After` in seconds, never under one second, or else the request's backoff) is shared by every lookup on the client: none sends before it ends, each adding up to 30% jitter. While a wait over 5 s stands, requests send nothing and fail at once with that answer's status, leaving the coordinator's slower retries to it. For a minute after any busy answer `LyricSource::is_busy` is true and background probes are skipped (the hub asks again after a minute). Busy responses are logged with status, `Retry-After` and try count, never the URL. A blank album counts as no album. A lookup that tries every title form with the full artist credit and misses also searches with the lead artist (`Ayra Starr` from `Ayra Starr, Danny Ocean`).

Confirmed misses (`Ok(None)`) persist a `.nomatch` sentinel recording how many lookups in a row missed; it is trusted for 1, 3, 7 and then 14 days, and an expired sentinel stays on disk so a repeat miss waits longer. Bumping `NEGATIVE_CACHE_VERSION` makes every earlier miss look up again. Provider errors are recorded only in memory as `NotFound { reason }`: `RateLimit` when LRCLIB answered busy (429/5xx), otherwise `NetworkError`; they do not poison the negative cache. A failed lookup of the playing track is retried automatically after 5 s, 15 s, 45 s and 2 min while it stays current and the failure stands; the claim is released between tries, and a newer lookup (such as a manual retry) supersedes the waiting one. A probe that fails on a track which started playing during it takes over those retries, since the track's own lookup found the probe in flight and left it the work. Manual retry bypasses the negative-cache eligibility check and clears transient failure state; the main pane offers it for failures and for remembered misses. Existing cached documents still win.

Lyric documents record `source_duration_ms`, the length of the recording their timings were made for (the LRCLIB record's `duration`, which LRCLIB requires on publish; else the length looked up with; `None` for overrides and older cache files). Confirmed misses record the length they were looked up with. `LyraRuntime` uses these to keep versions of one track apart:
- **Waiting for a length.** A track that reports no duration, when it first appears or after it stops reporting one (Spotify does this for a moment while it switches a track to its music video), shows `Loading` and is not looked up for up to `DURATION_GRACE` (4 s). `LyricsRefresh` waits in core meanwhile, so the frontend's single refresh request still lands. Players that never report a length then behave as before.
- **Per-length keys.** Keys without a duration in them (`spotify:track:…`, `smtc::…`, `mpris::…`, Apple Music IDs) move to `<key>::<seconds>` in `set_playback_snapshot` when the result cached under the plain key was made for a length more than `LyricDocument::DURATION_TOLERANCE_MS` (6 s) away. The refined key is the track's `uri` everywhere after that: cache, misses, overrides, offsets, refresh claims and the frontend. `meta::` keys already carry their duration.
- **Mismatched timing.** Timed lyrics whose source length differs from the playing length by more than the tolerance are presented as plain text (`Unsynced`), except lyrics the user chose, which keep their timing. A per-length key with a confirmed miss shows the plain key's words, without timing.

The main window’s lyric maker stamps the existing playback baseline while a playing track reports a position. Core validates the line order, writes a per-track LRC override with origin `timed` and applies the usual revision and offset reset. Only an explicit sharing action starts LRCLIB’s challenge and publish requests. The bounded SHA-256 search runs on the blocking pool. Before sending, core rechecks the track, saved lyrics and recording metadata.

User lyrics replace automatic ones through `lyrics/choice.rs` (methods on `LyricsRefresh`) and the commands `list_lyric_candidates`, `choose_lyric_candidate`, `import_lyrics_file` and `reset_lyrics_choice`:

- `candidates` asks `LyricSource::candidates` for every LRCLIB search record with lyrics, ranked by `CandidateFit` then synced first, each with a short preview. No query (or a blank title) means the track's own title and artist, which also runs the feature-stripped and lead-artist searches; the candidate already showing is marked by text fingerprint. Browser media without lookup consent returns `ConsentRequired` or `LookupDisabled`.
- `choose(track_key, id)` returns `TrackChanged` unless the track is still current, fetches `/api/get/{id}` through `LyricSource::fetch_by_id`, and saves it with origin `Picked`.
- `import(track_key, bytes, name)` parses with `lyrics/import.rs` (LRC or plain text, UTF-8 or UTF-16 with a BOM, 512 KB at most) and saves it with origin `Imported`. It needs no lookup consent. The host opens the picker through `tauri-plugin-dialog` from Rust, reads the file off the async runtime and shows an alert for a file it can't use.
- Saving takes the `saving` mutex, writes the override outside the runtime lock, then calls `LyraRuntime::apply_user_lyrics`, which clears transient failure state, resets the track offset to 0 and shows the document if the track is still playing.
- `reset_choice` removes the override, then `reload_lyrics` shows the cached document or leaves the track to be looked up again.

`store_lyrics` caches a late automatic result but never replaces a track's user lyrics. `RenderSnapshot.lyrics_origin` (`{"kind": "automatic" | "picked" | "imported" | "timed", ...}`) describes the current lyrics, and `lyrics_revision` increments whenever the current document is prepared again (a new track, new lyrics or a new playing length); the main window keys its lyric fetch and automatic refresh on URI plus revision. Errors serialize as `LyricChoiceError` snake_case strings.

Render states are `Loading`, `Ready`, `Unsynced`, structured `NotFound` with a reason, or `Error`. No track and confirmed misses use `Miss`; pending uncached tracks use `Loading`. Timed documents use `Ready`; plain text uses `Unsynced` and is exposed only to the main pane through `get_plain_lyrics`. Transient failures are forgotten whenever the playing track changes, so a track played again (or one a background probe failed on) shows `Loading` and is looked up again. The frontend requests a refresh once per `Loading` episode per track URI and re-arms when the status settles; manual retry is explicit.

### Persistence stores

| Store | Managed by | Path |
|---|---|---|
| `UiState` | `UiStateStore` in `ui_state.rs` | `~/Library/Application Support/lyra/` |
| Lyrics cache | `LyricCache` in `lyra-core` | `~/Library/Application Support/lyra/lyrics_cache/` |
| Settings (lyra-core) | `ConfigStore` in `lyra-core` | `~/Library/Application Support/lyra/config.json` |
| Lyric offsets (per track) | `OffsetStore` in `lyra-core` | `~/Library/Application Support/lyra/lyric_offsets.json` |
| Media following rules | `MediaPolicyStore` in `lyra-core` (owned by `PlayerHub`) | `~/Library/Application Support/lyra/media_policy.json` |
| Players seen before | `KnownPlayers` in `lyra-core` (owned by `PlayerHub`) | `~/Library/Application Support/lyra/known_players.json` |

The host’s single `app_support_dir()` helper chooses `dirs_next::data_dir()/lyra` and passes that directory to core and UI stores. The paths above show macOS; Windows and Linux use their platform data directory. Keep the directory lowercase so case-sensitive volumes do not split stores.

Cache filenames are percent-encoded track URIs:
- Fetched: `lyrics_cache/spotify%3Atrack%3Aabc123.lrc`
- User override (wins over cache, survives clearing it): `lyrics_overrides/spotify%3Atrack%3Aabc123.lrc` or `.txt`, with `.json` holding its `LyricsOrigin` (missing means imported)
- Plain text: `lyrics_cache/spotify%3Atrack%3Aabc123.txt`
- Negative (no lyrics found): `lyrics_cache/spotify%3Atrack%3Aabc123.nomatch` (`v4 <misses> <duration_ms>`)
- Source length of cached lyrics: `lyrics_cache/spotify%3Atrack%3Aabc123.meta.json` (`{"source_duration_ms": …}`)
- Per-length key (music video sharing the song's ID): `lyrics_cache/spotify%3Atrack%3Aabc123%3A%3A571.lrc`

### Key lyra-core modules

| File | Role |
|---|---|
| `domain.rs` | All shared types: `TrackRef`, `RenderSnapshot`, `LyricsStatus`, `LyricDocument`, `VisibleLine`, `LyricsOrigin`, `LyricCandidate` |
| `runtime.rs` | Playback observations, lyric state/cache coordination, settings, offsets, and next-transition calculation |
| `lyrics/refresh.rs` | Async provider fetching, in-flight claims, cache eligibility and failure classification |
| `lyrics/choice.rs` | User lyric choice on `LyricsRefresh`: list candidates, choose by ID, import a file, reset |
| `lyrics/import.rs` | `parse_user_lyrics`: decodes and parses a user's LRC or plain-text file |
| `sync.rs` | `compute_render()` — deterministic line selection and visible window computation |
| `player/mod.rs` | `PlayerAdapter` trait, `SessionObservation`, `PlayerCommand`, `ControlError` |
| `player/hub.rs` | `PlayerHub`: polls adapters, publishes artwork bytes, routes commands to the followed session |
| `player/registry.rs` | Pure session selection (recency + 1.5 s hysteresis, sticky pause, OS hint) and metadata settling |
| `player/artwork.rs` | Bounded in-memory artwork store served by the host's `lyra-art` URI scheme |
| `player/metadata.rs` | Metadata cache keys (`meta::artist::title::seconds`), browser detection, app display names, video-title cleanup, ad detection |
| `player/classify.rs` | Music / not music / unsure scoring; service recognition from page URLs, web-app IDs and YouTube conventions; image size parsing |
| `player/known.rs` | Players seen across runs (app identity, transport, last seen; no track data), bounded and lazily persisted |
| `player/policy.rs` | `MediaPolicy` (only-music switch, per-app rules, per-track overrides), `decide()` precedence, `media_policy.json` store |
| `player/applescript.rs` | Shared in-process AppleScript execution (macOS); every compile/execute/release serializes on one lock |
| `player/spotify_macos.rs` | Spotify via AppleScript; running check is **outside** the `tell` block to avoid launching Spotify |
| `player/apple_music_macos.rs` | Music.app via AppleScript: Apple Music streams and local files (persistent ID, file path, raw artwork) |
| `player/mediaremote_macos.rs` | macOS Now Playing (browsers, other apps) through the vendored mediaremote-adapter running in `/usr/bin/perl` |
| `player/smtc_windows.rs` | Windows SMTC: every media session, per-session control flags and playback controls |
| `player/mpris_linux.rs` | Linux MPRIS: every player on the user's D-Bus session bus |
| `player/hub.rs` (artwork) | Before choosing a transport per app, a session with no artwork borrows the artwork another transport reports for the same app and title (Music.app streams have none over AppleScript; Now Playing does) |
| `presence/mod.rs` | `DiscordPresence`: change detection in `publish`, worker thread with reconnect, idle check and rate limit |
| `presence/activity.rs` | Pure `PlaybackSnapshot` → Discord Listening activity mapping, text limits, Spotify exclusion |
| `presence/cover.rs` | `CoverArt`: cover URL for tracks whose player gives none Discord can fetch. iTunes Search lookup on its own thread, strict title and lead-artist matching, in-memory cache of covers and confirmed misses |
| `presence/ipc.rs` | Discord local RPC: socket/pipe discovery, framing, handshake, `SET_ACTIVITY`; every read has a deadline |
| `lyrics/lrclib.rs` | LRCLIB HTTP client; prefers synced lyrics, falls back to plain lyrics; returns `Ok(None)` only for confirmed misses; ranks candidates and fetches a record by ID |
| `lyrics/cache.rs` | Flat-file cache + negative cache + user overrides (`.lrc`/`.txt` plus `.json` origin) |
| `lyrics/parser.rs` | LRC parser; `parse_lrc(track_key, raw, source)` |

### Linux MPRIS integration

Linux uses MPRIS over the D-Bus session bus, not distro-specific process or package checks. The adapter lists every session bus name that starts with `org.mpris.MediaPlayer2.` (except `playerctld`, which mirrors another player), reads `org.mpris.MediaPlayer2.Player` properties with one `GetAll` plus `Metadata`, and caches each player's `Identity` as its display name.

Important Linux behavior:
- Missing D-Bus session, no players, stopped playback, ads, loading gaps, or incomplete metadata mean no session, which becomes a stopped `PlaybackSnapshot`, not a UI error.
- Linux tracks use `Transport::Mpris`; sessions are keyed `mpris:<bus name>`.
- Spotify cache keys prefer identifiers from `mpris:trackid` or `xesam:url`, falling back to the legacy `mpris::<artist>::<title>` key; other players use `meta::` metadata keys.
- Controls follow `CanControl`, `CanPlay`/`CanPause`, `CanGoNext`, `CanGoPrevious` and `CanSeek`. Seeking uses `SetPosition` with the current `mpris:trackid` object path and a microsecond offset, or a relative `Seek` when the player has no usable track ID.
- `file://` artwork is read (≤10 MiB) and served through `lyra-art`; KDE's `plasma-browser-integration` duplicates of a browser's own session are dropped.
- Keep all Linux playback logic in `crates/lyra-core/src/player/mpris_linux.rs`. Tauri commands and startup code reach it only through `PlayerHub`.

### Frontend patterns

`LyricsStatus` serializes as `"Loading" | "Ready" | "Unsynced"`, `{"NotFound": {"reason": "Miss" | "NetworkError" | "RateLimit"}}`, or `{"Error": "..."}`. Use the shared frontend status helpers for structured variants; plain string comparisons still work for `Loading`, `Ready`, and `Unsynced`.

`RenderSnapshot.playback.caps` lists the controls the followed player accepts; disable the rest and do not apply optimistic seeks when `caps.seek` is false. `PlaybackSnapshot.rate` is the playback speed; core extrapolation already applies it.

`RenderSnapshot` contains both `active_line_index` (used by the `app` view via `get_all_lyrics`) and `visible_lines` (used by `marquee` and `karaoke`). The `app` view fetches the full lyric array separately via `get_all_lyrics` and highlights by index; the other views use the pre-windowed `visible_lines` directly.

UI-layer state (window lock, position, font scale) flows through `ui-settings-changed` Tauri events. Playback state arrives through the initial `get_render_snapshot` call and `playback-tick` events.

Per-frame work stays on surfaces that need it. Word wipes use Web Animations on registered `--word-progress`, resynchronized from the shared playback baseline after snapshots. Their playback rate follows the baseline's linear correction, returning to normal at the blend boundary. Older webviews use the existing `requestAnimationFrame` fallback. Hidden surfaces cancel both paths. Animations started per line or word are dropped with `releaseAnimation`, not a bare `cancel()`: WebKit keeps a cancelled animation, its element and its styles alive while it still has a timeline. Word-timed long lines in the Marquee and karaoke glide directly from the interpolated clock without React updates per frame; replacing a line clears its transform and edge fades. Progress bars and rings step on a 100–250 ms timer quantized to 0.1% and skip unchanged style writes. The Marquee meter scales fixed-height bars instead of changing layout height. Per-frame and periodic updates (Marquee meter bars, cover progress ring, live `GlidingLine` masks, main progress thumb and scrub preview) write standard CSS properties directly rather than mutating inherited CSS custom properties, which grow WebKit's `MatchedDeclarationsCache`. A track with `duration_ms == 0` renders an inert progress rail with a `–:––` total.

Battery saver (`BehaviorSettings::battery_saver`) is core policy: `effective_poll_interval_ms()` returns 1 s while it is on, and otherwise the saved interval capped to 100–500 ms. Settings no longer offers an interval picker, so a slow value saved by an older build is capped. `useSurfaceSettings` mirrors the setting to `<html data-low-power>`. Each surface's CSS then drops backdrop blur, edge animations and compositing hints, halves the lyric depth blur, and the Marquee rests its decorative meter. The host also removes the Marquee's native glass.

The lyric depth blur is user-controlled: `AppearanceSettings::lyric_blur` (0 off, 0.5 subtle, 1 standard, 1.5 strong) becomes `--lyric-blur`. Every lyric blur radius is `base × --lyric-blur × --blur-power`, and `data-lyric-blur="off"` removes the filter. Battery saver sets `--blur-power` to 0.5; Reduce Motion leaves blur alone because blur is not motion.

Settings rows name their controls. `Row` publishes its label (and optional `hint`) ids through `RowContext`, and every control (`Toggle`, `SnapSlider`, `CustomSelect`, `Segmented`) spreads `useRowAria()`, so new rows get accessible names without extra props.

Marquee interaction (`views/marquee/hooks/use-interaction.ts`):
- `marquee_locked` is a position lock only, off by default. `marquee_click_through` (`set_marquee_click_through`) makes the panel ignore the mouse. `marquee_hide_when_idle` (on by default) hides the Marquee while no player has a track; it is the Marquee's own setting, and the main window's `WindowSettings::hide_when_idle` does not apply to it.
- On macOS, hover and edge proximity come only from a native `NSTrackingArea` (ActiveAlways; enter/exit/move) that emits `marquee-hover` and `marquee-edge`, on edge changes only. A non-activating panel's WebKit page can get an enter without the matching leave, so DOM hover is not used there. While hovered, the page re-checks `marquee_pointer_inside` every 400 ms so effects never linger. DOM pointer events drive hover and edges on the other platforms.
- A press that moves more than 4 px drives the host's liquid drag (`begin_marquee_drag` → rAF-coalesced `move_marquee_drag` → `end_marquee_drag`, only when unlocked); the host evaluates per-edge attachment/breakaway (`marquee-drag-feedback`), morphs the native glass bleed, and springs to the settled placement on release. Otherwise it is a click: the cover raises the player and the meter (on hover the `TransportGlyph`) toggles playback. Opening the main window (`open_main_window`) takes a double-click (within 450 ms and 6 px) anywhere else, so a stray click on the lyrics does nothing.
- The edge handles appear near any free side edge (suppressed on attached left/right edges) and stay highlighted while held. Resize requests coalesce to the latest pointer position. The host fits the window with the opposite edge anchored (and bottom edge pinned when bottom-docked), and the lyric view measures its new overflow on release. The host saves the width at Medium size (`marquee_base_width`) together with the new position and `marquee_dock`. A horizontal trackpad swipe skips tracks.
- Hover transitions are 250 ms or shorter in both directions.

`surfaces/transport-glyph.tsx` is the shared play/pause mark: two bars that fold into a triangle by interpolating `clip-path`. It is used by the Marquee control, the main play button and the shortcut confirmation.

Main window feedback:
- `useTrackSkip` dims the lyrics as soon as a skip is requested; native menu skips announce themselves with `transport-skip`.
- Track changes crossfade the cover and the ambient wash through `useCrossfadeSrc`, which decodes the incoming image before fading it over the outgoing one.
- The paused cover scales to 0.92.
- The lyric reel supports free scrolling (`isBrowsing`, `returnToCurrent`, 4 s idle return).
- The progress bar shows a scrub preview with the time and the lyric line at that point.
- Lyric lines have a native context menu (`useLineMenu`, with `copy_text` through the clipboard plugin), and the track ··· button opens a native menu (`TrackMenu`). Both go through `utils/native-menu.ts` (`showMenu`). On macOS the host builds the NSMenu (`native_menu.rs`, `show_native_menu`) with SF Symbols on macOS 26+, like the app menu, and second lines on 14.4+, and returns the chosen id for the web view to act on. It starts the menu from the main dispatch queue: Tauri's `Menu.popup` runs AppKit's menu tracking inside a tao event-loop callback, and tao holds every event until that callback returns, so `playback-tick` stops and the current line freezes while the menu is open. Don't use `Menu.popup` on macOS. Other platforms use Tauri's menu.
- Keyboard shortcuts show a brief on-screen confirmation.

First run and permission (macOS): `UiState::onboarded` (a fresh install starts with false; saved states without the field count as true) gates `player::set_automation_enabled`. Until the user continues past `FirstRunCard`, the AppleScript readers stay idle, so macOS's Automation prompt follows Lyra's explanation. The readers record `errAEEventNotPermitted` (-1743) per player. `get_automation_denied` feeds the empty state's "Open Privacy Settings" guidance (`open_automation_settings`).

The menu-bar menu mirrors the followed track (title – artist, Play/Pause, Next Track) through `TrayMenuRefs::sync_now_playing`, which only writes when something visible changed.

Settings pages show live previews (`views/settings/components/previews.tsx`) built from the same values the surfaces read. Appearance's preview scrolls with its settings; the Marquee and karaoke previews are pinned above the scrolling body (`PinnedPreview` in `components/body.tsx`). The Marquee preview reuses the real marquee markup, scaled. Settings layout, tokens and control specs follow `docs/design/settings/DESIGN.md`, with explicit revisions: no sidebar wordmark; static active sidebar selection (`.nav-item.active` fill + 3 px accent bar, avoiding sliding pill indicators per `DESIGN.md`); 14 px row labels and 76 px header height; `#8b8a95` `--text-quiet` in dark mode; `"Pass clicks through"` for click-through toggles; `Battery saver` shows an inline `hint` while `Background darkness` keeps hover/focus help (`tooltip`) so Appearance stays scroll-free at `860 × 640`; each group is one quiet fill-only surface (no border or shadow) under a 13 px semibold heading, with a faint inset rule between rows inside a panel (none after the last row, under headings or around panels); and soft custom stroke icons in place of Phosphor Regular. Settings synchronizes external changes via `app-settings-changed`, updates fields with partial `SettingsPatch`, and reports failed writes in `.pane-footer`. Add a horizontal line only when it does a job, such as those row rules or the scroll-edge hairline under the fixed title. The Players page refreshes itself every 3 s while open.

Settings window material (macOS): the whole window sits on the Sidebar `NSVisualEffectView` (`lib.rs` setup) under a near-opaque page. On macOS 26 the sidebar also floats on Liquid Glass, inset from the window edges like System Settings: `use-sidebar-glass.ts` lays the sidebar out inset and clear (`data-sidebar-glass` on the shell), measures its box and sends it to `set_settings_sidebar_glass`, a sync command that places one `NSGlassEffectView` behind the webview and above the material (`macos.rs`). While the glass shows, the window also gets an empty unified `NSToolbar`: macOS 26 rounds toolbar windows more (so the glass's 18px corners sit concentric at the 8px inset) and centres the window buttons in a 52pt bar inside the glass. Clicks in that bar still reach the webview. Theme (`ui_state.theme`: `auto`, `light`, `dark`) is applied app-wide with Tauri's `set_theme` (`commands::apply_theme`, at setup and on `set_theme`); Settings styles itself only from `prefers-color-scheme`, so it, its materials and pop-up menus follow, while the Marquee keeps its own dark window appearance and the other surfaces are dark by design. The page cuts the same rounded rect out of its backdrop with a `clip-path` (`--sidebar-glass-hole`). The command answers false before macOS 26 and with Reduce Transparency, and the page falls back to the plain sidebar; the hook re-asks when Reduce Transparency is turned off.

Native chrome: macOS has an app menu (`src-tauri/src/menu.rs`): About Lyra (icon, version, copyright), Check for Updates… (release builds with an updater key; opens General), Settings… (⌘,), Playback key equivalents (⌘←/⌘→) and a Help menu linking releases and issues. On macOS 26 Lyra's own items get SF Symbols to match AppKit's standard items. The main window handles Space and ←/→ in-page (`use-main-keyboard-shortcuts.ts`). Production builds suppress the WebView context menu outside editable fields (`utils/native-feel.ts`). The browser IPC mock is loaded only in dev outside Tauri.

Updates (`src-tauri/src/updater.rs`): release builds with a real `plugins.updater.pubkey` check `latest.json` 20 s after launch and every 6 h, download in the background, and set `UpdateStatus::Ready`. That adds "Restart to Install Lyra x.y" to the tray (`TrayMenuRefs::show_update_ready`) and emits `update-status` for Settings → General → Updates (`views/settings/components/updates-group.tsx`). `install_update` installs and restarts. Debug builds report `unavailable` and never check. Release builds pass `--config src-tauri/tauri.release.conf.json` to create signed update bundles; see `docs/RELEASING.md`.

Frontend OS styling is selected through `body[data-os]`. Linux must be detected as `linux` instead of falling through to macOS styles; shared playback UI should stay platform-neutral and consume `RenderSnapshot`.
