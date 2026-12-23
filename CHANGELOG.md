# Changelog

All notable changes to Lyra are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

A version with a hyphen, such as `0.1.0-beta.1`, is a pre-release for testers:
it is downloaded from its release page, and installed copies of Lyra are never
offered it as an update.

## [Unreleased]

### Changed

- The website shows Lyra on a desktop you can play with: click a lyric line to
  jump to it, drag the Marquee, turn each surface on or off, and play the song
  with sound. The surfaces are drawn by the app's own code, so they look and
  move as they do in Lyra.
- The website shows how many stars Lyra has on GitHub.

### Fixed

- Updates no longer fail with "Couldn't check for updates" when GitHub limits
  requests from your network. They now download from the release page's own
  links.

## [0.3.0] - 2026-12-23

Lyra 0.3.0 adds tap-to-sync lyric editing, Marquee edge docking and quick
actions, Discord presence, choosing or importing custom lyrics, a compact
Marquee on Linux, smooth line handoffs in the Marquee and Karaoke, and macOS
glass and long-session memory fixes. It includes the changes listed under
the 0.3.0 betas and release candidate below.

### Changed

- Reduce Motion now only stops movement. The main window keeps its blurred
  artwork background and the Marquee keeps its glass, instead of showing a
  sharp, enlarged copy of the cover and an opaque panel.
- The Marquee's Transparency steps are evenly spaced on every platform, from
  Solid to Clear, instead of jumping above Standard. Standard looks as before;
  High and Clear let go of the cover's colour first, so they show more of
  what's behind while the lyrics keep their contrast. Battery saver follows
  the setting instead of keeping the Marquee nearly solid.
- The Marquee's progress ring starts at the top of square covers as well as
  round ones and sits evenly around the cover.
- The Marquee's level meter takes its colour from the lyrics instead of
  fading to blue.
- The Marquee's cover brightens on hover and presses in when it opens the
  player, and a spinning cover's shadow no longer turns with it.
- A long next line in the Marquee fades out at its edge instead of ending in
  an ellipsis, and the current line's scrolling edge fade is tighter.
- The one-line Marquee has a little more room at its sides.
- In the Marquee and Karaoke, the next line rises into place as the current
  line while the old one rises out, instead of the new line fading in on its
  own. A long line leaves from where it had scrolled to. With Reduce Motion or
  Battery saver on, the lines crossfade in place.

### Fixed

- With players that don't report where they are in a song, such as VLC or
  foobar2000 on Windows, lyrics no longer stay stuck on the first line. The
  main window shows them as plain lyrics instead.
- When Lyra can't tell whether something playing in your browser is music, it
  now asks once whether it may look up lyrics to find out, instead of only
  saying it isn't following it.
- Songs credited to several artists show synced lyrics more often: Lyra keeps
  looking under the main artist when it has only found lyrics without timing.
- Lyrics files and lyrics from LRCLIB that carry a timing correction (an
  `[offset:]` tag) now use it. If you adjusted the sync of such a song
  yourself, you may need to reset it.
- Settings, window positions and lyric sync adjustments changed in quick
  succession always keep the last change.
- On macOS, the Marquee, Karaoke and main window no longer grow in memory
  during long listening sessions or freeze after hours of playback.
- On macOS, Karaoke's current line has its shadow back, so it stays readable
  over light windows. The shadow sits evenly under every word on every
  platform, so words still to be sung read a little darker than before.
- Prevent a freeze when reopening a minimized Lyra window on macOS.
- Remove the faint square corners around the Marquee's rounded glass on macOS.
- On macOS 26 the Marquee darkens itself when its glass turns light over a
  bright window, so white lyrics stay readable there at every Transparency
  step, while it stays as clear as before over darker windows.
- Round cover art in a one-line Marquee is a true circle again, not a
  rounded square.
- At High and Clear Transparency on macOS, the Marquee's next line keeps the
  same look from the moment it appears, instead of darkening a moment later.
  The soft shade behind the lyrics is now a single shadow on every platform,
  and on macOS it also reaches the current line.
- On Windows and Linux, and with Battery saver on, the Marquee keeps enough
  dark tint behind its lyrics to stay readable over light windows at every
  Transparency step, and its edge stays visible there.
- The Marquee turns solid when Windows transparency effects are off.
- The tap flash in Adjust sync and Sync lyrics fades out with Reduce Motion or
  Battery saver on, instead of leaving the tap card lit.
- Focus rings keep the shape of rounded and pill buttons in the main window.
- The previous and next buttons show a round hover and press highlight, like
  play/pause.

## [0.3.0-rc.1] - 2026-11-26

The final preview of 0.3.0 adds tap-to-sync lyric editing, Marquee edge docking
and quick actions, and a compact Marquee on Linux. It includes the changes
listed under both 0.3.0 betas.

### Added

- Attach the Marquee to any screen edge or corner (top, bottom, left, or right),
  morphing its corners and hugging the edge cleanly even past the menu bar,
  Dock, or taskbar.
- Time plain or pasted lyrics by tapping each line as it starts. Save them for this track on your device, then optionally share them with LRCLIB.

- Choose Lyrics shows the line each match would display at the current
  playback position. Open Preview to read the full lyrics before choosing.
- Settings → General has opt-in global shortcuts to show or hide Marquee and
  Karaoke, turn off click-through, and adjust lyric sync from another app.
- Three dots count down to the next vocal line after a long intro or
  instrumental break in the main window, Marquee, and Karaoke.
- Find a phrase in the current song with Find in Lyrics in the track menu
  or with Command-F (Ctrl-F on Windows and Linux). Select a result to jump
  to it when the lyrics are timed and the player supports seeking.
- Right-click the Marquee for quick actions (sync lyrics earlier or
  later, choose lyrics, copy the current line, lock position, or mark a track
  as not music), and scroll vertically on the Marquee to peek ahead or back
  through lyrics before returning to the live line.

### Changed

- Settings is easier to scan, with clearer labels, fewer inline explanations,
  and more contrast for the help that remains. Hover or focus Background
  darkness for details; Battery saver keeps its short note inline.
- In Settings, pane changes and tooltips fade in place, while section selection
  moves cleanly in the sidebar. Sliders track the thumb directly, and arrow
  keys move between segmented choices.
- The artwork and playback controls move smoothly when you open or close
  Adjust Sync. Closing a tool opened from Track Actions returns focus to
  that button. Playback buttons respond as soon as you press them.
- Marquee gives immediate feedback when you press its play button and
  releases it when you start dragging the panel.
- Dragging, attaching, and pulling away from screen edges on the Marquee now
  animate with smooth liquid surface-tension morphing and spring settling.
- Trackpad swipe skips and track artwork swaps in the Marquee now show
  smooth directional feedback and crossfades.
- Hovering a lyric line charges a subtle seek indicator before arming; scrubbing,
  keyboard seeks, sync taps, offset nudges, copying lines, Karaoke
  transitions, and panel dismissals respond with crisper feedback and motion.
- Opening or focusing the main window from the Marquee plays a coordinated
  launch pulse and directional unfold transition across macOS, Windows, and
  Linux.
- Unified plain-lyrics, timing offset ("Adjust Timing…"), and line-timing
  ("Sync lyrics…") labels, controls, and focus indicators across the Main
  Window, Marquee, Karaoke, and Settings.
- The Marquee and Karaoke overlays now display concise status labels instead
  of placeholder bars when lyrics are missing, untimed, blocked by permissions,
  or unavailable, and the Marquee's cover and meter controls support keyboard
  activation.
- Settings previews now reflect Battery saver, lyric blur, font family, and
  Karaoke edge distance live, and Settings displays failed save feedback
  directly in its footer.

### Fixed

- The Marquee uses its compact one- or two-line height on Linux.
- On macOS, opening, closing, or minimizing the main window no longer pauses the
  Marquee or lyric sync during the transition.
- Choose Lyrics marks one match as Showing when several share the same
  lyrics, so the others stay choosable, and every row lines up whether its
  preview is open or closed.
- Sync lyrics shows one main button at a time; Done stays quiet until the
  lyrics are shared.
- Settings buttons stay aligned while showing feedback, the Marquee preview
  fits in smaller windows, and switching panes opens them at the top.
- Marquee: the progress ring and keyboard focus ring follow the artwork's
  rounded corners, and long status messages wrap to two lines instead of
  being cut off.
- Karaoke stays readable over light desktops, its shadows no longer show as
  boxes, the vocal countdown sits level with the lyrics, and long titles end
  in an ellipsis.
- The Marquee and Karaoke say "Plain lyrics only" when a song has untimed
  lyrics, instead of the same "No synced lyrics" shown when there are none,
  with their own icon instead of the loading one.
- Lyric errors in the main window tint their message like the Marquee and
  Karaoke do.
- On macOS, clicking the player mark or the Marquee artwork brings Spotify
  and Music forward as they were, like every other player, instead of
  jumping to the playing track.
- Adjust Sync (formerly Adjust Timing) puts Earlier and Later in a column
  beside the current lyric line, which stays centered even in small windows.
  Both buttons work with the keyboard. The tool, its menus, and Settings use
  "sync" throughout.
- In Settings → Players, buttons on macOS match the pop-up menus, remembered
  players use full-width menus with Forget beside them, and the now-playing
  row's hover no longer runs to its edges.
- The Marquee resizes smoothly from either edge, keeps the opposite edge in
  place, and highlights the handle while you drag.
- On macOS 26, the Settings sidebar keeps its album-art tint when the window
  loses focus.
- Fixed Karaoke overlay sizing and edge offset scaling on HiDPI/Retina displays.
- Unsaved drafts in Sync lyrics now stay intact across track changes until saved,
  shared, or discarded, and Settings stays in sync when app-level preferences
  change elsewhere.

## [0.3.0-beta.2] - 2026-11-16

A pre-release for testing ahead of 0.3.0: choosing other lyrics or adding your
own, and cover art on Discord for Apple Music and other players. Includes the
changes listed under 0.3.0-beta.1.

### Added

- If Lyra shows the wrong lyrics for a song, choose others: Choose Lyrics… in
  the main window's track menu (···) lists other matches from LRCLIB, with
  their first lines, length and whether they are synced, and you can search
  again with a different title or artist. When Lyra finds no lyrics, the same
  search is under Search manually. Lyra keeps your choice for that song.
- Add your own lyrics from a file with Add Lyrics File… in the track menu. LRC
  files follow the song in every view; plain text files show in the main
  window. Your lyrics are kept when the lyrics cache is cleared.
- Use Automatic Lyrics in the track menu goes back to the lyrics Lyra finds by
  itself. Choosing or adding lyrics resets the song's timing adjustment, since
  it was set for the old lyrics.
- Discord presence shows cover art for players that share artwork only as an
  image, such as Apple Music, where the Lyra icon showed before. Lyra finds
  the cover by sending the song's artist and title to Apple's music
  catalogue, only while Discord presence is on. Media playing in a browser is
  looked up only after you have allowed lookups for it. A song the catalogue
  doesn't have keeps the Lyra icon.

### Fixed

- On macOS, songs streamed in Apple Music that aren't in your library show
  their cover in Lyra. Before, only library songs did, and the cover was
  left blank.

## [0.3.0-beta.1] - 2026-11-15

A pre-release for testing ahead of 0.3.0: Discord presence, the Liquid Glass
Settings sidebar on macOS 26, the Linux startup and window fixes, and lyrics
that stay in sync on music videos.

### Added

- Lyra can show the song you are listening to on your Discord profile, with
  the artist, cover art where the player shares it, and a progress bar. Turn
  it on in Settings → General → Discord; it is off until you do. It works with
  the Discord app on the same computer and clears when you pause. Spotify is
  left out unless you include it, because Discord already shows Spotify for
  linked accounts.
- The website has a page for each platform, at lyra.eiselabs.com/macos,
  /windows and /linux, with what Lyra needs, which installer to choose and how
  to install it.

### Changed

- The website's pages arrive ready to read: their text, titles and
  descriptions are in the page itself rather than added once the page has
  loaded, so search engines and link previews show each page properly.
- On macOS 26, the Settings sidebar floats on Liquid Glass, like System
  Settings. With Reduce Transparency on, or on older macOS, it looks as before.
- Changes to `main` require a pull request and passing checks for the parts of
  the project they affect. The project owner can merge without another review;
  other contributors need approval. Unchanged parts can skip their builds.
- On Windows and Linux, opening Lyra while it is already running brings up
  the running copy instead of starting a second one with its own tray icon and
  lyrics.
- On Linux desktops that use Wayland, Lyra runs through XWayland, where the
  Marquee and Karaoke lyrics can be placed, dragged and kept above other
  windows. Starting Lyra with `GDK_BACKEND=wayland` turns this off; those
  surfaces then appear wherever the desktop puts them.
- On Linux, the Lyra and Settings windows use Lyra's own title bar and window
  buttons rather than the desktop's title bar on top of them.

### Fixed

- Settings menus on Windows and Linux are readable again: options that aren't
  highlighted no longer show light text on a white menu.
- Lyrics no longer drift out of sync on music videos that add scenes the song
  doesn't have, such as intros, dialogue or credits. When the only lyrics
  found were timed to a different version of the song, Lyra shows the words
  without timing instead of highlighting the wrong lines. A music video and
  its song keep separate lyrics and timing adjustments, even when the player
  uses the same track for both.
- Lyra waits a moment for a newly loaded track to report its length before
  choosing lyrics, so a video that is still loading isn't given the song's.
- Settings → Appearance → Theme works: Light and Dark now change Settings
  and its menus right away. Before, every choice followed the system.
- In Settings, the explanation under each setting is smaller and quieter
  than the setting's name, so the two no longer read as equals.
- On Windows, buttons in Settings use the same typeface as the rest of the
  window instead of Arial.
- Website changes can be previewed on their own branch before release.
- On Linux, Lyra no longer quits as it starts when click-through is turned on
  for the main window or the Marquee.
- On macOS 13 and later, Launch at login works reliably. Lyra now appears as
  "Lyra" under Open at Login in System Settings, rather than under the
  developer's name in Allow in the Background. If macOS is blocking it, Settings
  says so and offers a button to Login Items, instead of showing the switch on
  while Lyra doesn't open. Your existing choice carries over.
- "Lyric server busy" no longer stays up after the lyric server recovers.
  Playing a song again, or moving to a song Lyra checked in the background,
  looks its lyrics up afresh.
- Lyrics show more often while the lyric server is overloaded: Lyra waits out
  short spikes for a few seconds longer before reporting it busy.
- Lyra makes fewer requests for songs whose player reports a blank album.
- Lyra sends no lyric requests while the lyric server has asked it to wait,
  and stops checking browser media in the background while the server is busy.
- A song that started playing while Lyra was checking it in the background
  keeps retrying its lyrics if that check failed.

## [0.2.1] - 2026-10-23

Lyrics load more reliably, and songs wrongly remembered as having no lyrics
find them.

### Fixed

- Lyrics load reliably when the lyric server is briefly overloaded. Lyra
  retries quietly instead of showing "Couldn't reach lyric server", and if a
  lookup still fails it keeps trying in the background, so lyrics appear on
  their own once the server recovers.
- When the lyric server is busy, Lyra now says so instead of suggesting your
  connection is down.
- Songs credited to several artists, such as "Ayra Starr, Danny Ocean", now
  find their lyrics.
- Songs that had no lyrics are checked again sooner: after a day at first,
  waiting longer only if they keep coming up empty. Songs remembered as having
  no lyrics are all checked again once after updating.
- The "no lyrics" message has a Search again button.

### Changed

- The website now offers public downloads for macOS, Windows and Linux, with
  direct download buttons in place of the coming-soon notice.
- The player support matrix confirms YouTube Music and YouTube in Chrome on
  macOS and Windows, including seeking and YouTube skipping within playlists.

## [0.2.0] - 2026-10-23

The first public release of Lyra for macOS, Windows and Linux. Includes the
desktop features introduced in the internal betas below.

### Added

- Signed and notarized macOS downloads for Apple silicon and Intel Macs.

### Fixed

- Release download links keep their version number after publication.

### Changed

- The player support matrix now records tested compatibility with Spotify,
  YouTube Music and YouTube on macOS and Windows, plus Apple Music on macOS.
- The website is available at lyra.eiselabs.com, with working direct page
  links and social previews, while the glass animation runs in your browser.
- The website's opening animation sets musical symbols in glass on a staff
  that runs across the whole page. The symbols work as lenses onto lines from
  public-domain songs drifting behind them, with a soft glow of their own.
  The glass has crisp edges and clear faces, notes spring out of the staff,
  rainbow edges appear briefly as a glimmer runs along the glass, and each
  figure melts back into the staff before the next one is written.
  On a first visit the staff's lines sweep in one after another, rippling
  like ribbons, then pull taut before the first symbol is written, while the
  headline rises in sharp. On a phone, tap the staff to pluck it.
- The website credits its maker by GitHub profile.
- The staff lines on the download page and at the end of the home page draw
  in as they come into view, then sway gently with a glint running along them.
- Links to the website show a preview image, title and description when
  shared on social networks and in chat apps, and links to the downloads page
  have their own.

## [0.2.0-beta.2] - 2026-10-20

An internal pre-release with the replacement updater signing key. Includes the
desktop changes listed under 0.2.0-beta.1; that build was not published.

### Fixed

- Update downloads use the corrected release signing key.

## [0.2.0-beta.1] - 2026-10-20

An internal pre-release for testing desktop changes ahead of 0.2.0.

### Added

- Release builds now check for signed updates.
- Internal macOS beta downloads are available before Apple signing is
  configured. They are marked unsigned and may need approval in Privacy &
  Security before opening.
- On a MacBook Pro with a Touch Bar, Lyra's Touch Bar shows previous,
  play/pause and next, then the line being sung with the next line after it,
  in your lyric font and color. Tap the lyrics to open Lyra. Choose which
  buttons it shows with View → Customize Touch Bar… or Settings → Touch Bar.
- Drag along the lyrics on the Touch Bar to move through the song. The lyrics
  stretch from the start of the song to the end and show the line wherever
  your finger is; lift your finger to jump there.
- To see lyrics on the Touch Bar while you use other apps, turn on Settings →
  Touch Bar → Show Lyra in the Control Strip, then tap the Lyra
  button. Tap × to put the other app's controls back. The Lyra button takes
  the place of the Control Strip's Now Playing button.
- The Marquee hides while nothing is playing and comes back when music
  starts. A paused song still shows. To keep it on screen, turn off
  Settings → Marquee → Hide when nothing is playing.

### Changed

- Settings has a new look: each group of settings sits on one quiet panel
  under a clear heading, the sidebar icons are softer, and sliders are slimmer
  with their value beside them. Marquee and Karaoke keep their live preview in
  view while you scroll their settings.
- Theme has moved from General to Appearance, and its Auto choice is now
  called System. Lyric blur is now four buttons: Off, Subtle, Standard and
  Strong.
- The main window's track menu (···) is now a standard system menu, so it
  looks and works like menus in other apps and is no longer cut off by the
  edge of a small window. On macOS 26 its items and the lyric line menu's
  have icons, as in Apple's own menus.
- The Marquee's size now looks about the same on every display: a new Size
  setting (Small to Extra large) scales the whole panel together, and Match
  screen, the default, picks the size for whichever display it is on. It never
  takes up more than 45% of a screen's width. Your current size carries over.
- The Marquee's Height setting is replaced by Lines: the current line only, or
  the current and next line. Width is now relative to the chosen size.
- The Marquee now starts at the bottom center of the screen, just above the
  Dock or taskbar, instead of at the top. When you let go of it, it stays
  clear of the menu bar, the notch, the Dock and the taskbar, and lines up
  with an edge or the middle of the screen when it's close to one. To keep it
  at the top of the screen, push it against the top edge and it docks there.
  If it is still in the top-center spot earlier versions started it in, it
  moves to the new place once.
- While Karaoke is on, the Marquee moves out of the way of its lyrics, and
  goes back when you turn Karaoke off.
- On macOS, the Dock, the menu bar and menus now appear in front of the
  Marquee instead of behind it. Docked at the top, the Marquee still covers
  the menu bar, but menus open in front of it.
- Placed under the notch on a MacBook, the Marquee keeps its lyrics below the
  notch instead of behind it.
- On a new install the Marquee's position isn't locked, so you can drag it
  straight away. Settings → Marquee → Lock position keeps it in place.

### Fixed

- With Hide when paused turned on, Lyra comes back when you press play again,
  even if all of its windows were hidden.
- On macOS, lyrics keep moving while a menu is open. Right-clicking a lyric
  line used to stop them until the menu closed.
- On Windows, Lyra could start with its window hidden and, once opened, stay
  on the loading screen without ever showing the playing song or its lyrics.
- With Keep window on top turned on, a maximized or full-screen Lyra window
  no longer hides every other window until it is minimized. It stays on top
  only at its normal size.

## [0.1.0-beta.1] - 2026-10-12

The first pre-release, for internal testing ahead of 0.1.0.

### Added

- Synced lyrics for whatever is playing, from LRCLIB, with word-by-word
  highlighting where the lyrics are timed per word. Songs with only untimed
  lyrics show them as plain text. Lyrics are cached, and Refresh lyrics fetches
  them again.
- Lyra follows the music player you are using rather than one service:
  - macOS: Spotify and Music, plus browsers and other Now Playing apps.
  - Windows: Spotify, Apple Music, browsers and other apps that report what's
    playing to Windows.
  - Linux: Spotify, browsers and other MPRIS players.
- Videos, podcasts and other media that isn't music are recognised and left
  alone. Settings → Players chooses which player to follow and whether to look
  up lyrics for media playing in a browser. Mark as not music stops Lyra
  following a track it mistook for music.
- Three places to read lyrics, each with its own settings:
  - The main window: cover art, playback controls, a progress bar that
    previews the lyric at any point, and lyrics you can click to jump to.
  - The Marquee: a dynamic panel docked at the top of the screen, on native
    glass on macOS, with a Transparency setting and cover art options.
  - The karaoke overlay: large lyrics at the top or bottom of the screen that
    clicks pass through, with position, width, alignment, line count and
    background settings.
- Sync lyrics: tap as a line is sung to line the lyrics up with the singer, or
  nudge them earlier or later. The timing is remembered for each song.
- A track menu in the main window with Sync lyrics, Refresh lyrics, Mark as not
  music and Settings.
- A menu-bar menu showing the playing track, with playback controls, Show
  Marquee, Show Karaoke Lyrics and Lock Marquee Position.
- Settings for theme, lyric font, size and colour, background darkness, lyric
  blur, battery saver, hiding Lyra while playback is paused, launching at
  login, and the display Lyra appears on.
- Keyboard: Space plays and pauses, ← and → seek, and on macOS ⌘← and ⌘→ skip
  tracks.
- A macOS app menu with About Lyra, Check for Updates…, Settings… (⌘,),
  Playback and Help.
- Automatic updates: release builds check in the background, download and
  verify signed updates, and install them when you choose Restart to Install.
- Installers for macOS (one universal build for Apple silicon and Intel, signed
  and notarized), Windows (setup `.exe` and `.msi`), and Linux (AppImage,
  `.deb` and `.rpm`).

### Known issues

- Windows installers are not code-signed yet, so Windows shows a SmartScreen
  warning on first launch.
- Most player and OS combinations are implemented but not yet verified; see
  [docs/PLAYER_SUPPORT.md](docs/PLAYER_SUPPORT.md).
- As a pre-release, this build is not offered as an update; install each beta
  from its release page.

[Unreleased]: https://github.com/eisewilliam/project-lyra/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/eisewilliam/project-lyra/releases/tag/v0.3.0
[0.3.0-rc.1]: https://github.com/eisewilliam/project-lyra/releases/tag/v0.3.0-rc.1
[0.3.0-beta.2]: https://github.com/eisewilliam/project-lyra/releases/tag/v0.3.0-beta.2
[0.3.0-beta.1]: https://github.com/eisewilliam/project-lyra/releases/tag/v0.3.0-beta.1
[0.2.1]: https://github.com/eisewilliam/project-lyra/releases/tag/v0.2.1
[0.2.0]: https://github.com/eisewilliam/project-lyra/releases/tag/v0.2.0
[0.2.0-beta.2]: https://github.com/eisewilliam/project-lyra/releases/tag/v0.2.0-beta.2
[0.2.0-beta.1]: https://github.com/eisewilliam/project-lyra/releases/tag/v0.2.0-beta.1
[0.1.0-beta.1]: https://github.com/eisewilliam/project-lyra/releases/tag/v0.1.0-beta.1
