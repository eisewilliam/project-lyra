use crate::domain::{
    CandidateFit, LyricCandidate, LyricDocument, LyricPreviewLine, LyricSearchQuery,
    LyricSourceKind, TrackRef,
};
use crate::lyrics::{parser, LyricSource};
use anyhow::Result;
use reqwest::{header, StatusCode};
use serde::Deserialize;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

const BASE_URL: &str = "https://lrclib.net/api";
pub(crate) const USER_AGENT: &str = concat!(
    "Lyra/",
    env!("CARGO_PKG_VERSION"),
    " (https://github.com/EiseWilliam/project-lyra)",
);

/// Hard duration tolerance for search-tier scoring (seconds). lrclib's own
/// `/api/get` enforces ±2s; we widen slightly for fuzzy search fallback so
/// a re-encode jitter doesn't drop an otherwise-correct match.
const SEARCH_DURATION_TOLERANCE_SEC: i64 = 5;

/// Minimum score a search candidate must reach to be accepted. Tuned so a
/// pure title+artist match without duration agreement is rejected.
const MIN_SEARCH_SCORE: i32 = 50;
/// Most matches offered when the user chooses lyrics.
const MAX_CANDIDATES: usize = 30;

/// Tries per request while LRCLIB rate limits (429), fails (5xx other than
/// 503) or the connection drops.
const REQUEST_ATTEMPTS: u32 = 3;
/// Tries per request while LRCLIB answers 503. It sheds load in short
/// bursts and asks for a one-second wait each time, so riding out a few
/// seconds of them saves the lookup from failing.
const OVERLOADED_ATTEMPTS: u32 = 5;
/// First retry delay; each further retry waits three times as long.
const RETRY_BACKOFF: Duration = Duration::from_millis(500);
/// Longest wait taken inside one lookup. While LRCLIB has asked for a longer
/// pause, nothing is sent and lookups fail at once; the refresh
/// coordinator's slower retries take over.
const MAX_RETRY_WAIT: Duration = Duration::from_secs(5);
/// Shortest wait taken for a `Retry-After`; `0` would retry at once.
const MIN_RETRY_AFTER: Duration = Duration::from_secs(1);
/// Longest pause taken for one `Retry-After`, whatever it asks.
const MAX_PAUSE: Duration = Duration::from_secs(60 * 60);
/// How long after a busy answer LRCLIB still counts as busy, so background
/// lookups hold off.
const BUSY_WINDOW: Duration = Duration::from_secs(60);

#[derive(Debug)]
pub struct LrclibHttpError {
    pub status: u16,
}
impl LrclibHttpError {
    /// LRCLIB is up but rate limiting or shedding load; worth retrying later.
    pub fn is_busy(&self) -> bool {
        is_busy_status(self.status)
    }
}

fn is_busy_status(status: u16) -> bool {
    matches!(status, 429 | 500 | 502 | 503 | 504)
}
impl std::fmt::Display for LrclibHttpError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "LRCLIB returned HTTP {}", self.status)
    }
}
impl std::error::Error for LrclibHttpError {}

pub struct LrclibClient {
    pub(super) http: reqwest::Client,
    pub(super) base_url: String,
    retry_backoff: Duration,
    /// LRCLIB's latest busy answer. Every lookup shares it, so a wait LRCLIB
    /// asks for holds for all of them, not only the request that got it.
    busy: Mutex<Option<BusyAnswer>>,
}

#[derive(Clone, Copy)]
struct BusyAnswer {
    at: Instant,
    status: u16,
    /// Nothing is sent to LRCLIB before this.
    until: Instant,
}

#[derive(Debug, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
struct LrclibRecord {
    #[serde(default)]
    id: Option<i64>,
    #[serde(default)]
    track_name: Option<String>,
    #[serde(default)]
    artist_name: Option<String>,
    #[serde(default)]
    album_name: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: bool,
    #[serde(default)]
    synced_lyrics: Option<String>,
    #[serde(default)]
    plain_lyrics: Option<String>,
}

impl LrclibClient {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .pool_max_idle_per_host(2)
            .pool_idle_timeout(std::time::Duration::from_secs(90))
            .gzip(true)
            // Short enough that a stalled request is retried while the song
            // is still near its start.
            .timeout(Duration::from_secs(12))
            .connect_timeout(Duration::from_secs(6))
            .user_agent(USER_AGENT)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            http,
            base_url: BASE_URL.to_owned(),
            retry_backoff: RETRY_BACKOFF,
            busy: Mutex::new(None),
        }
    }

    /// GET `url`, retrying while LRCLIB is busy or the connection fails.
    /// Returns the final status and body; a busy status that outlasts the
    /// retries is an error.
    async fn request(&self, url: &str) -> Result<(StatusCode, Vec<u8>)> {
        let mut attempt = 1;
        loop {
            self.wait_turn().await?;
            let mut attempts = REQUEST_ATTEMPTS;
            let mut busy = false;
            let failure: anyhow::Error = match self.http.get(url).send().await {
                Ok(resp) if is_busy_status(resp.status().as_u16()) => {
                    let status = resp.status().as_u16();
                    let retry_after = parse_retry_after(resp.headers());
                    if status == StatusCode::SERVICE_UNAVAILABLE.as_u16() {
                        attempts = OVERLOADED_ATTEMPTS;
                    }
                    // No URL: it names the track.
                    log::warn!(
                        "LRCLIB busy: HTTP {status}, Retry-After {retry_after:?}, try {attempt} of {attempts}"
                    );
                    busy = true;
                    self.note_busy(status, pause(self.retry_backoff, attempt, retry_after));
                    LrclibHttpError { status }.into()
                }
                Ok(resp) => {
                    let status = resp.status();
                    match resp.bytes().await {
                        Ok(body) => return Ok((status, body.to_vec())),
                        Err(error) => error.into(),
                    }
                }
                Err(error) if error.is_builder() || error.is_redirect() => return Err(error.into()),
                Err(error) => error.into(),
            };
            if attempt >= attempts {
                return Err(failure);
            }
            // After a busy answer, `wait_turn` takes the pause it set.
            if !busy {
                tokio::time::sleep(spread(backoff(self.retry_backoff, attempt))).await;
            }
            attempt += 1;
        }
    }

    /// Wait out the pause LRCLIB last asked for, plus up to 30% so lookups
    /// sharing it come back spread out. A pause longer than `MAX_RETRY_WAIT`
    /// is not waited: nothing is sent, and the lookup fails with the status
    /// that asked for it.
    pub(super) async fn wait_turn(&self) -> Result<()> {
        let busy = *self.lock_busy();
        let Some(busy) = busy else {
            return Ok(());
        };
        let wait = busy.until.saturating_duration_since(Instant::now());
        if wait > MAX_RETRY_WAIT {
            return Err(LrclibHttpError {
                status: busy.status,
            }
            .into());
        }
        if !wait.is_zero() {
            tokio::time::sleep(spread(wait)).await;
        }
        Ok(())
    }

    /// Record a busy answer: nothing is sent for `pause` from now, or until
    /// an earlier answer's pause ends if that is later.
    pub(super) fn record_publish_response(&self, response: &reqwest::Response) {
        let status = response.status().as_u16();
        if is_busy_status(status) {
            self.note_busy(
                status,
                pause(self.retry_backoff, 1, parse_retry_after(response.headers())),
            );
        }
    }

    fn note_busy(&self, status: u16, pause: Duration) {
        let now = Instant::now();
        let until = now + pause.min(MAX_PAUSE);
        let mut busy = self.lock_busy();
        let until = busy.map_or(until, |earlier| earlier.until.max(until));
        *busy = Some(BusyAnswer {
            at: now,
            status,
            until,
        });
    }

    fn lock_busy(&self) -> MutexGuard<'_, Option<BusyAnswer>> {
        self.busy.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// `/api/get` — exact-signature lookup. Server enforces ±2s duration
    /// window and exact normalized (case/punct-insensitive) track+artist
    /// (and album when supplied). Returns Ok(None) on 404.
    async fn get_signature(
        &self,
        track_name: &str,
        artist_name: &str,
        album_name: Option<&str>,
        duration_sec: Option<u64>,
    ) -> Result<Option<LrclibRecord>> {
        let mut url = format!(
            "{}/get?track_name={}&artist_name={}",
            self.base_url,
            urlencoding::encode(track_name),
            urlencoding::encode(artist_name),
        );
        if let Some(album) = album_name.filter(|a| !a.trim().is_empty()) {
            url.push_str("&album_name=");
            url.push_str(&urlencoding::encode(album));
        }
        if let Some(dur) = duration_sec {
            url.push_str(&format!("&duration={}", dur));
        }

        let (status, body) = self.request(&url).await?;
        match status {
            StatusCode::NOT_FOUND => Ok(None),
            s if s.is_success() => Ok(Some(serde_json::from_slice(&body)?)),
            s => Err(LrclibHttpError { status: s.as_u16() }.into()),
        }
    }

    /// `/api/get/{id}` — one record by its LRCLIB ID. Returns Ok(None) on 404.
    async fn get_by_id(&self, id: i64) -> Result<Option<LrclibRecord>> {
        let url = format!("{}/get/{id}", self.base_url);
        let (status, body) = self.request(&url).await?;
        match status {
            StatusCode::NOT_FOUND => Ok(None),
            s if s.is_success() => Ok(Some(serde_json::from_slice(&body)?)),
            s => Err(LrclibHttpError { status: s.as_u16() }.into()),
        }
    }

    /// `/api/search` — keyword search, returns up to 20 records. An empty
    /// artist searches by title alone.
    async fn search_records(
        &self,
        track_name: &str,
        artist_name: &str,
    ) -> Result<Vec<LrclibRecord>> {
        let mut url = format!(
            "{}/search?track_name={}",
            self.base_url,
            urlencoding::encode(track_name),
        );
        if !artist_name.trim().is_empty() {
            url.push_str("&artist_name=");
            url.push_str(&urlencoding::encode(artist_name));
        }

        let (status, body) = self.request(&url).await?;
        if !status.is_success() {
            return Err(LrclibHttpError {
                status: status.as_u16(),
            }
            .into());
        }
        Ok(serde_json::from_slice(&body)?)
    }
}

/// Wait requested by a `Retry-After` header given in seconds. An HTTP date
/// is not read; the request falls back to its own backoff.
fn parse_retry_after(headers: &header::HeaderMap) -> Option<Duration> {
    let seconds = headers
        .get(header::RETRY_AFTER)?
        .to_str()
        .ok()?
        .trim()
        .parse::<u64>()
        .ok()?;
    Some(Duration::from_secs(seconds))
}

/// Pause after a busy answer to try `attempt` (counted from 1): its
/// `Retry-After`, never under a second, or else the request's own backoff.
fn pause(first: Duration, attempt: u32, retry_after: Option<Duration>) -> Duration {
    retry_after.map_or_else(
        || backoff(first, attempt),
        |after| after.max(MIN_RETRY_AFTER),
    )
}

/// Backoff after try `attempt` (counted from 1): `first`, tripling per try,
/// within the lookup's limit.
fn backoff(first: Duration, attempt: u32) -> Duration {
    (first * 3u32.pow(attempt - 1)).min(MAX_RETRY_WAIT)
}

/// `wait` plus up to 30%, so clients told the same wait come back spread out.
fn spread(wait: Duration) -> Duration {
    wait + jitter(wait * 3 / 10)
}

/// A wait between zero and `max`, so clients retrying together drift apart.
fn jitter(max: Duration) -> Duration {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .subsec_nanos();
    let spread = max.as_millis() as u64 + 1;
    Duration::from_millis(u64::from(nanos) % spread)
}

impl Default for LrclibClient {
    fn default() -> Self {
        Self::new()
    }
}

impl LyricSource for LrclibClient {
    fn name(&self) -> &str {
        "lrclib"
    }

    fn is_busy(&self) -> bool {
        let busy = *self.lock_busy();
        let now = Instant::now();
        busy.is_some_and(|busy| busy.until > now || now.duration_since(busy.at) < BUSY_WINDOW)
    }

    async fn fetch(&self, track: &TrackRef) -> Result<Option<LyricDocument>> {
        let duration_sec = if track.duration_ms > 0 {
            Some((track.duration_ms + 500) / 1000)
        } else {
            None
        };
        // Some players report a blank album; treat it as none, so the
        // album-less tiers below don't repeat the same request.
        let album = track.album.as_deref().filter(|a| !a.trim().is_empty());
        let track_variants = extract_variant_tags(&track.title);
        let mut plain_fallback = None;

        // Tier 1: full signature (track + artist + album + duration).
        // lrclib enforces ±2s and exact normalized album match server-side —
        // the most precise way to disambiguate variants when album differs
        // (e.g. "X (Remix)" lives on a different album than the original).
        if let Some(record) = self
            .get_signature(&track.title, &track.artist, album, duration_sec)
            .await?
        {
            if let Some(doc) = into_document(&track.uri, record)? {
                if !doc.lines.is_empty() {
                    return Ok(Some(doc));
                }
                plain_fallback.get_or_insert(doc);
            }
        }

        // Tier 2: drop album. Catches mismatched edition labels
        // (single vs deluxe vs "From the X EP") that still share lyrics.
        if album.is_some() {
            if let Some(record) = self
                .get_signature(&track.title, &track.artist, None, duration_sec)
                .await?
            {
                if let Some(doc) = into_document(&track.uri, record)? {
                    if !doc.lines.is_empty() {
                        return Ok(Some(doc));
                    }
                    plain_fallback.get_or_insert(doc);
                }
            }
        }

        // Tier 3: feature-stripped title. Spotify often appends "(feat. X)"
        // while lrclib stores the base title. Variant markers (Remix/Live/
        // etc.) are NOT stripped — those identify a different recording.
        if let Some(stripped) = strip_feature_annotations(&track.title) {
            if stripped != track.title {
                if let Some(record) = self
                    .get_signature(&stripped, &track.artist, album, duration_sec)
                    .await?
                {
                    if let Some(doc) = into_document(&track.uri, record)? {
                        if !doc.lines.is_empty() {
                            return Ok(Some(doc));
                        }
                        plain_fallback.get_or_insert(doc);
                    }
                }
                if album.is_some() {
                    if let Some(record) = self
                        .get_signature(&stripped, &track.artist, None, duration_sec)
                        .await?
                    {
                        if let Some(doc) = into_document(&track.uri, record)? {
                            if !doc.lines.is_empty() {
                                return Ok(Some(doc));
                            }
                            plain_fallback.get_or_insert(doc);
                        }
                    }
                }
            }
        }

        // Tier 4: search fallback with variant- and duration-aware scoring.
        // The base-name search broadens recall; scoring re-tightens precision.
        let search_title =
            strip_feature_annotations(&track.title).unwrap_or_else(|| track.title.clone());
        let records = self.search_records(&search_title, &track.artist).await?;

        if let Some(best) = pick_best_record(records, track, &track_variants, duration_sec) {
            if let Some(doc) = into_document(&track.uri, best)? {
                if !doc.lines.is_empty() {
                    return Ok(Some(doc));
                }
                plain_fallback.get_or_insert(doc);
            }
        }

        // Tier 5: lead artist only. Players often report every credited
        // artist ("Ayra Starr, Danny Ocean") where lrclib files the track
        // under the lead artist, so the full string finds nothing. Scoring
        // still requires the candidate's artist to fit the full credit.
        if let Some(lead) = lead_artist(&track.artist) {
            let records = self.search_records(&search_title, lead).await?;
            if let Some(best) = pick_best_record(records, track, &track_variants, duration_sec) {
                if let Some(doc) = into_document(&track.uri, best)? {
                    if !doc.lines.is_empty() {
                        return Ok(Some(doc));
                    }
                    plain_fallback.get_or_insert(doc);
                }
            }
        }

        Ok(plain_fallback)
    }

    async fn candidates(
        &self,
        track: &TrackRef,
        query: &LyricSearchQuery,
    ) -> Result<Vec<LyricCandidate>> {
        // The track's own title and artist get the same extra searches as
        // an automatic lookup; a typed search is taken as written.
        let automatic = query.title == track.title && query.artist == track.artist;
        let mut searches = vec![(query.title.clone(), query.artist.clone())];
        if automatic {
            let base_title =
                strip_feature_annotations(&track.title).unwrap_or_else(|| track.title.clone());
            if base_title != track.title {
                searches.push((base_title.clone(), track.artist.clone()));
            }
            if let Some(lead) = lead_artist(&track.artist) {
                searches.push((base_title, lead.to_owned()));
            }
        }

        let mut records = Vec::new();
        let mut failure = None;
        for (title, artist) in searches {
            match self.search_records(&title, &artist).await {
                Ok(found) => records.extend(found),
                Err(error) => {
                    failure.get_or_insert(error);
                }
            }
        }
        if let Some(error) = failure.filter(|_| records.is_empty()) {
            return Err(error);
        }

        // Judge fit against what was searched, with the track's own length
        // and album.
        let target = TrackRef {
            title: query.title.clone(),
            artist: query.artist.clone(),
            ..track.clone()
        };
        Ok(rank_candidates(records, &target))
    }

    async fn fetch_by_id(&self, track_key: &str, id: i64) -> Result<Option<LyricDocument>> {
        match self.get_by_id(id).await? {
            Some(record) => into_document(track_key, record),
            None => Ok(None),
        }
    }
}

/// Every searched record with lyrics, labelled by how well it fits `track`
/// and ordered best first, synced before plain within each fit. Unlike
/// `pick_best_record`, nothing is rejected: the automatic choice being wrong
/// is why the user is looking.
fn rank_candidates(records: Vec<LrclibRecord>, track: &TrackRef) -> Vec<LyricCandidate> {
    let duration_sec = (track.duration_ms > 0).then(|| (track.duration_ms + 500) / 1000);
    let track_variants = extract_variant_tags(&track.title);
    let norm_title = normalize_for_compare(&track.title);
    let norm_artist = normalize_for_compare(&track.artist);
    let norm_album = track
        .album
        .as_deref()
        .map(normalize_for_compare)
        .unwrap_or_default();
    let score = |record: &LrclibRecord, variants: &VariantTags, duration: Option<u64>| {
        score_candidate(
            record,
            track,
            variants,
            duration,
            &norm_title,
            &norm_artist,
            &norm_album,
        )
    };

    let mut seen = std::collections::HashSet::new();
    let mut ranked: Vec<(CandidateFit, bool, i32, LyricCandidate)> = records
        .into_iter()
        .filter_map(|record| {
            let id = record.id?;
            if !seen.insert(id) {
                return None;
            }
            // Same choice of text as `into_document`, so fingerprints match.
            let synced = record
                .synced_lyrics
                .as_deref()
                .filter(|raw| !raw.trim().is_empty())
                .and_then(|raw| parser::parse_lrc("", raw, LyricSourceKind::Lrclib).ok())
                .filter(|doc| !doc.lines.is_empty());
            let (text, preview) = match &synced {
                Some(doc) => (
                    doc.raw_lrc.as_str(),
                    doc.lines
                        .iter()
                        .map(|line| LyricPreviewLine {
                            start_ms: Some(line.start_ms),
                            text: line.text.clone(),
                        })
                        .collect(),
                ),
                None => {
                    let plain = record
                        .plain_lyrics
                        .as_deref()
                        .filter(|plain| !plain.trim().is_empty())?;
                    (
                        plain,
                        plain
                            .lines()
                            .map(|line| LyricPreviewLine {
                                start_ms: None,
                                text: line.to_owned(),
                            })
                            .collect(),
                    )
                }
            };

            let cand_variants = extract_variant_tags(record.track_name.as_deref().unwrap_or(""));
            let duration_delta = duration_sec
                .zip(record.duration)
                .map(|(want, got)| (want as i64 - got.round() as i64).abs());
            let (fit, rank_score) = if !track_variants.compatible_with(&cand_variants) {
                (
                    CandidateFit::OtherVersion,
                    score(&record, &cand_variants, None).unwrap_or(0),
                )
            } else if duration_delta.is_some_and(|delta| delta > SEARCH_DURATION_TOLERANCE_SEC) {
                (
                    CandidateFit::OtherLength,
                    score(&record, &track_variants, None).unwrap_or(0),
                )
            } else {
                match score(&record, &track_variants, duration_sec) {
                    Some(points) if points >= MIN_SEARCH_SCORE => (CandidateFit::Good, points),
                    Some(points) => (CandidateFit::Weak, points),
                    None => (CandidateFit::Weak, 0),
                }
            };

            let candidate = LyricCandidate {
                id,
                fingerprint: super::fingerprint(text),
                title: record.track_name.clone().unwrap_or_default(),
                artist: record.artist_name.clone().unwrap_or_default(),
                album: record.album_name.clone().filter(|a| !a.trim().is_empty()),
                duration_ms: record
                    .duration
                    .filter(|d| *d > 0.0)
                    .map(|d| (d * 1000.0).round() as u64),
                synced: synced.is_some(),
                fit,
                preview,
                current: false,
            };
            Some((fit, candidate.synced, rank_score, candidate))
        })
        .collect();
    ranked.sort_by_key(|(fit, synced, score, _)| {
        (*fit, std::cmp::Reverse(*synced), std::cmp::Reverse(*score))
    });
    ranked
        .into_iter()
        .take(MAX_CANDIDATES)
        .map(|(.., candidate)| candidate)
        .collect()
}

fn into_document(uri: &str, record: LrclibRecord) -> Result<Option<LyricDocument>> {
    // LRCLIB requires a duration on every record it publishes: the length of
    // the recording its timings were made for.
    let source_duration_ms = record
        .duration
        .filter(|secs| secs.is_finite() && *secs > 0.0)
        .map(|secs| (secs * 1000.0).round() as u64);
    if let Some(synced) = record
        .synced_lyrics
        .as_deref()
        .filter(|s| !s.trim().is_empty())
    {
        if let Ok(mut doc) = parser::parse_lrc(uri, synced, LyricSourceKind::Lrclib) {
            if !doc.lines.is_empty() {
                doc.source_duration_ms = source_duration_ms;
                return Ok(Some(doc));
            }
        }
    }
    let Some(plain) = record.plain_lyrics.filter(|s| !s.trim().is_empty()) else {
        if record
            .synced_lyrics
            .as_deref()
            .is_some_and(|s| !s.trim().is_empty())
        {
            anyhow::bail!("LRCLIB returned invalid synchronized lyrics");
        }
        return Ok(None);
    };
    Ok(Some(LyricDocument {
        track_key: uri.to_owned(),
        source: LyricSourceKind::Lrclib,
        lines: vec![],
        raw_lrc: String::new(),
        plain_lyrics: Some(plain),
        source_duration_ms,
    }))
}

fn pick_best_record(
    records: Vec<LrclibRecord>,
    track: &TrackRef,
    track_variants: &VariantTags,
    duration_sec: Option<u64>,
) -> Option<LrclibRecord> {
    let track_norm_title = normalize_for_compare(&track.title);
    let track_norm_artist = normalize_for_compare(&track.artist);
    let track_norm_album = track
        .album
        .as_deref()
        .map(normalize_for_compare)
        .unwrap_or_default();

    let mut scored: Vec<(i32, LrclibRecord)> = records
        .into_iter()
        .filter(|r| {
            r.synced_lyrics
                .as_deref()
                .is_some_and(|s| !s.trim().is_empty())
                || r.plain_lyrics
                    .as_deref()
                    .is_some_and(|s| !s.trim().is_empty())
        })
        .filter_map(|r| {
            let score = score_candidate(
                &r,
                track,
                track_variants,
                duration_sec,
                &track_norm_title,
                &track_norm_artist,
                &track_norm_album,
            )?;
            Some((score, r))
        })
        .collect();

    scored.retain(|(score, _)| *score >= MIN_SEARCH_SCORE);
    scored.sort_by_key(|(score, record)| {
        std::cmp::Reverse((
            record
                .synced_lyrics
                .as_deref()
                .and_then(|raw| parser::parse_lrc("", raw, LyricSourceKind::Lrclib).ok())
                .is_some_and(|doc| !doc.lines.is_empty()),
            *score,
        ))
    });
    scored
        .into_iter()
        .next()
        .filter(|(score, _)| *score >= MIN_SEARCH_SCORE)
        .map(|(_, r)| r)
}

/// Score a search candidate. None = reject (incompatible variant or duration
/// out of tolerance). Higher score wins.
fn score_candidate(
    candidate: &LrclibRecord,
    _track: &TrackRef,
    track_variants: &VariantTags,
    duration_sec: Option<u64>,
    track_norm_title: &str,
    track_norm_artist: &str,
    track_norm_album: &str,
) -> Option<i32> {
    let cand_title = candidate.track_name.as_deref().unwrap_or("");
    let cand_artist = candidate.artist_name.as_deref().unwrap_or("");
    let cand_album = candidate.album_name.as_deref().unwrap_or("");

    let cand_variants = extract_variant_tags(cand_title);

    // Hard reject: lyric-altering variant mismatch. A "Remix" must match a
    // "Remix", a base track must match a base track. Cosmetic variants
    // (remaster) are ignored here.
    if !track_variants.compatible_with(&cand_variants) {
        return None;
    }

    // Hard reject: duration delta beyond tolerance, when we know both.
    let duration_delta = match (duration_sec, candidate.duration) {
        (Some(want), Some(got)) => Some((want as i64 - got.round() as i64).abs()),
        _ => None,
    };
    if let Some(delta) = duration_delta {
        if delta > SEARCH_DURATION_TOLERANCE_SEC {
            return None;
        }
    }

    let cand_norm_title = normalize_for_compare(cand_title);
    let cand_norm_artist = normalize_for_compare(cand_artist);
    let cand_norm_album = normalize_for_compare(cand_album);

    // Artist must align — search may return loosely related artists.
    if !cand_norm_artist.contains(track_norm_artist)
        && !track_norm_artist.contains(&cand_norm_artist)
    {
        return None;
    }

    let mut score: i32 = 0;

    // Title match.
    if cand_norm_title == track_norm_title {
        score += 60;
    } else if cand_norm_title.contains(track_norm_title)
        || track_norm_title.contains(&cand_norm_title)
    {
        score += 35;
    } else {
        // Compare with feature/variant noise removed on both sides.
        let track_base = base_title(track_norm_title);
        let cand_base = base_title(&cand_norm_title);
        if track_base == cand_base {
            score += 25;
        } else {
            score += 5;
        }
    }

    // Artist match strength.
    if cand_norm_artist == track_norm_artist {
        score += 25;
    } else {
        score += 10;
    }

    // Album match — strong signal for variant disambiguation.
    if !track_norm_album.is_empty() && !cand_norm_album.is_empty() {
        if cand_norm_album == track_norm_album {
            score += 20;
        } else if cand_norm_album.contains(track_norm_album)
            || track_norm_album.contains(&cand_norm_album)
        {
            score += 10;
        }
    }

    // Duration agreement.
    match duration_delta {
        Some(0) => score += 25,
        Some(1) => score += 20,
        Some(2) => score += 15,
        Some(3) => score += 8,
        Some(4) => score += 3,
        Some(_) => {}
        None => {}
    }

    // Variant exact-match bonus when track has variants — guards against a
    // base "Song" being picked when "Song (Remix)" exists with same artist.
    if !track_variants.lyric_altering.is_empty()
        && track_variants.lyric_altering == cand_variants.lyric_altering
    {
        score += 15;
    }

    Some(score)
}

// ─── Title normalization ────────────────────────────────────────────────────

pub(crate) fn normalize_for_compare(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_space = true;
    for c in s.chars().flat_map(char::to_lowercase) {
        if c.is_alphanumeric() {
            out.push(c);
            prev_space = false;
        } else if c.is_whitespace() && !prev_space {
            out.push(' ');
            prev_space = true;
        }
        // punctuation dropped
    }
    out.trim().to_string()
}

/// Strip the trailing parenthetical/dash variant suffix to produce a "base"
/// title for fuzzy comparison only. Used during scoring, NOT during lookup
/// — we never want to look up a remix as if it were the base track.
pub(crate) fn base_title(normalized: &str) -> String {
    let lower = normalized;
    let cut_markers = [
        " remix",
        " live",
        " acoustic",
        " sped up",
        " slowed",
        " reverb",
        " demo",
        " radio edit",
        " extended",
        " remaster",
        " remastered",
        " piano",
        " orchestral",
        " karaoke",
        " instrumental",
        " cover",
        " version",
    ];
    let mut shortest = lower.to_string();
    for marker in cut_markers {
        if let Some(idx) = lower.find(marker) {
            let candidate = lower[..idx].trim().to_string();
            if !candidate.is_empty() && candidate.len() < shortest.len() {
                shortest = candidate;
            }
        }
    }
    shortest
}

/// Remove " (feat. X)", " [ft. Y]", " feat. Z" suffixes. Returns Some(new)
/// when a strip happened, None otherwise.
pub(crate) fn strip_feature_annotations(title: &str) -> Option<String> {
    let trimmed = title.trim();
    let without_inline = strip_inline_feature_suffix(trimmed);
    let without_group = strip_trailing_feature_group(without_inline).trim();
    if without_group.is_empty() || without_group == trimmed {
        None
    } else {
        Some(without_group.to_string())
    }
}

fn strip_inline_feature_suffix(title: &str) -> &str {
    let lower = title.to_ascii_lowercase();
    for marker in [" feat. ", " ft. ", " featuring ", " feat ", " ft "] {
        if let Some(index) = lower.find(marker) {
            return title[..index].trim_end();
        }
    }
    title
}

fn strip_trailing_feature_group(title: &str) -> &str {
    let trimmed = title.trim_end();
    let Some((open, close)) = trailing_group_bounds(trimmed) else {
        return trimmed;
    };

    let group = &trimmed[open + 1..close];
    let group_lower = group.trim().to_ascii_lowercase();
    if !is_feature_annotation(&group_lower) {
        return trimmed;
    }
    trimmed[..open].trim_end()
}

fn trailing_group_bounds(title: &str) -> Option<(usize, usize)> {
    let close = title.len().checked_sub(1)?;
    let closing = title.as_bytes()[close];
    let opening = match closing {
        b')' => b'(',
        b']' => b'[',
        _ => return None,
    };
    let open = title[..close].rfind(char::from(opening))?;
    Some((open, close))
}

fn is_feature_annotation(group: &str) -> bool {
    ["feat.", "feat ", "ft.", "ft ", "featuring", "with "]
        .iter()
        .any(|marker| group.starts_with(marker))
}

/// The first credited artist when `artist` lists several, e.g. "Ayra Starr"
/// from "Ayra Starr, Danny Ocean". None for a single artist.
pub(crate) fn lead_artist(artist: &str) -> Option<&str> {
    let lower = artist.to_ascii_lowercase();
    let cut = [
        ", ",
        " & ",
        "; ",
        " / ",
        " x ",
        " feat. ",
        " feat ",
        " ft. ",
        " featuring ",
    ]
    .iter()
    .filter_map(|separator| lower.find(separator))
    .min()?;
    let lead = artist[..cut].trim();
    (!lead.is_empty()).then_some(lead)
}

// ─── Variant detection ──────────────────────────────────────────────────────

#[derive(Debug, Default, Clone, PartialEq, Eq)]
struct VariantTags {
    /// Variants that change the lyrics or recording in a way that demands a
    /// matching lyric record (Remix, Live, Acoustic, Sped Up, Cover, etc.).
    lyric_altering: Vec<VariantTag>,
    /// Variants that don't change lyrics (Remaster, Mono, Stereo).
    cosmetic: Vec<VariantTag>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum VariantTag {
    Remix,
    Live,
    Acoustic,
    SpedUp,
    Slowed,
    Reverb,
    Demo,
    RadioEdit,
    Extended,
    Piano,
    Orchestral,
    Karaoke,
    Instrumental,
    Cover,
    Remaster,
}

impl VariantTag {
    fn is_lyric_altering(self) -> bool {
        !matches!(self, VariantTag::Remaster)
    }
}

impl VariantTags {
    fn from_iter(tags: impl IntoIterator<Item = VariantTag>) -> Self {
        let mut out = VariantTags::default();
        for t in tags {
            if t.is_lyric_altering() {
                if !out.lyric_altering.contains(&t) {
                    out.lyric_altering.push(t);
                }
            } else if !out.cosmetic.contains(&t) {
                out.cosmetic.push(t);
            }
        }
        out.lyric_altering.sort();
        out.cosmetic.sort();
        out
    }

    /// A candidate is compatible if its lyric-altering tags match exactly.
    fn compatible_with(&self, other: &VariantTags) -> bool {
        self.lyric_altering == other.lyric_altering
    }
}

fn extract_variant_tags(title: &str) -> VariantTags {
    let lower = title.to_ascii_lowercase();
    let mut found: Vec<VariantTag> = Vec::new();
    for (needle, tag) in VARIANT_KEYWORDS {
        if title_contains_variant_keyword(&lower, needle) {
            found.push(*tag);
        }
    }
    VariantTags::from_iter(found)
}

/// Match a variant keyword as a "decorator" — inside parens/brackets, after
/// " - ", or as a clearly demarcated trailing token. Avoids false positives
/// like a song literally named "Live Forever".
fn title_contains_variant_keyword(lower_title: &str, needle: &str) -> bool {
    // Inside a paren/bracket group.
    for open in ['(', '['] {
        let close = if open == '(' { ')' } else { ']' };
        let mut search: &str = lower_title;
        while let Some(o) = search.find(open) {
            let rest = &search[o + 1..];
            if let Some(c) = rest.find(close) {
                let group = &rest[..c];
                if group_matches_variant(group, needle) {
                    return true;
                }
                search = &rest[c + 1..];
            } else {
                break;
            }
        }
    }
    // After a " - " dash separator (common Spotify convention,
    // e.g. "Anti-Hero - Sped Up Version").
    if let Some(idx) = lower_title.rfind(" - ") {
        let tail = &lower_title[idx + 3..];
        if group_matches_variant(tail, needle) {
            return true;
        }
    }
    false
}

fn group_matches_variant(group: &str, needle: &str) -> bool {
    let g = group.trim();
    // Whole-word containment: needle surrounded by start, end, or non-alnum.
    let Some(idx) = g.find(needle) else {
        return false;
    };
    let before_ok = idx == 0 || !g.as_bytes()[idx - 1].is_ascii_alphanumeric();
    let after_idx = idx + needle.len();
    let after_ok = after_idx == g.len() || !g.as_bytes()[after_idx].is_ascii_alphanumeric();
    before_ok && after_ok
}

const VARIANT_KEYWORDS: &[(&str, VariantTag)] = &[
    ("remix", VariantTag::Remix),
    ("live", VariantTag::Live),
    ("acoustic", VariantTag::Acoustic),
    ("sped up", VariantTag::SpedUp),
    ("sped-up", VariantTag::SpedUp),
    ("nightcore", VariantTag::SpedUp),
    ("slowed", VariantTag::Slowed),
    ("reverb", VariantTag::Reverb),
    ("demo", VariantTag::Demo),
    ("radio edit", VariantTag::RadioEdit),
    ("radio version", VariantTag::RadioEdit),
    ("extended", VariantTag::Extended),
    ("piano", VariantTag::Piano),
    ("orchestral", VariantTag::Orchestral),
    ("karaoke", VariantTag::Karaoke),
    ("instrumental", VariantTag::Instrumental),
    ("cover", VariantTag::Cover),
    ("remaster", VariantTag::Remaster),
    ("remastered", VariantTag::Remaster),
];

#[cfg(test)]
mod tests {
    use super::*;

    fn track() -> TrackRef {
        TrackRef {
            title: "Song".into(),
            artist: "Artist".into(),
            ..TrackRef::fixture("test")
        }
    }

    fn server(responses: Vec<(u16, &'static str)>) -> LrclibClient {
        server_with_headers(responses.into_iter().map(|(s, b)| (s, b, "")).collect())
    }

    /// Answers each request in turn; `headers` are extra header lines, each
    /// ending in CRLF. Requests past the last answer find no server.
    fn server_with_headers(responses: Vec<(u16, &'static str, &'static str)>) -> LrclibClient {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base_url = format!("http://{}", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for (status, body, headers) in responses {
                let (mut stream, _) = listener.accept().unwrap();
                let mut request = [0; 8192];
                let _bytes_read = stream.read(&mut request).unwrap();
                write!(stream, "HTTP/1.1 {status} Test\r\n{headers}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
            }
        });
        LrclibClient {
            http: reqwest::Client::new(),
            base_url,
            retry_backoff: Duration::from_millis(1),
            busy: Mutex::new(None),
        }
    }

    fn record(
        id: i64,
        title: &str,
        artist: &str,
        duration: f64,
        synced: Option<&str>,
        plain: Option<&str>,
    ) -> LrclibRecord {
        LrclibRecord {
            id: Some(id),
            track_name: Some(title.into()),
            artist_name: Some(artist.into()),
            album_name: None,
            duration: Some(duration),
            instrumental: false,
            synced_lyrics: synced.map(Into::into),
            plain_lyrics: plain.map(Into::into),
        }
    }

    #[test]
    fn candidates_keep_every_match_with_lyrics_ranked_by_fit() {
        let track = TrackRef {
            duration_ms: 180_000,
            ..track()
        };
        let records = vec![
            record(
                1,
                "Song (Remix)",
                "Artist",
                180.0,
                Some("[00:01.00]Remix"),
                None,
            ),
            record(2, "Song", "Artist", 240.0, Some("[00:01.00]Long"), None),
            record(
                3,
                "Song",
                "Artist",
                180.0,
                None,
                Some("Plain one\n\nPlain two"),
            ),
            record(
                4,
                "Song",
                "Artist",
                181.0,
                Some("[00:01.00]A\n[00:02.00]\n[00:03.00]B\n[00:04.00]C\n[00:05.00]D"),
                None,
            ),
            record(
                5,
                "Something Else",
                "Other",
                180.0,
                Some("[00:01.00]Loose"),
                None,
            ),
            record(
                4,
                "Song",
                "Artist",
                181.0,
                Some("[00:01.00]Duplicate"),
                None,
            ),
            record(6, "Song", "Artist", 180.0, None, None),
            LrclibRecord {
                id: None,
                ..record(0, "Song", "Artist", 180.0, Some("[00:01.00]No id"), None)
            },
        ];
        let ranked = rank_candidates(records, &track);
        let order: Vec<_> = ranked.iter().map(|c| (c.id, c.fit)).collect();
        assert_eq!(
            order,
            [
                (4, CandidateFit::Good),
                (3, CandidateFit::Good),
                (5, CandidateFit::Weak),
                (2, CandidateFit::OtherLength),
                (1, CandidateFit::OtherVersion),
            ]
        );
        let preview: Vec<_> = ranked[0]
            .preview
            .iter()
            .map(|line| (line.start_ms, line.text.as_str()))
            .collect();
        assert_eq!(
            preview,
            [
                (Some(1000), "A"),
                (Some(2000), ""),
                (Some(3000), "B"),
                (Some(4000), "C"),
                (Some(5000), "D")
            ]
        );
        assert!(ranked[0].synced);
        assert_eq!(ranked[0].duration_ms, Some(181_000));
        let plain: Vec<_> = ranked[1]
            .preview
            .iter()
            .map(|line| (line.start_ms, line.text.as_str()))
            .collect();
        assert_eq!(
            plain,
            [(None, "Plain one"), (None, ""), (None, "Plain two")]
        );
        assert!(!ranked[1].synced);
    }

    #[test]
    fn candidate_fingerprint_matches_the_document_it_becomes() {
        let synced = record(
            9,
            "Song",
            "Artist",
            180.0,
            Some("[00:01.00]Timed"),
            Some("Untimed"),
        );
        let candidate = rank_candidates(vec![synced.clone()], &track()).remove(0);
        let doc = into_document("k", synced).unwrap().unwrap();
        assert_eq!(
            Some(candidate.fingerprint),
            super::super::document_fingerprint(&doc)
        );

        let broken = record(
            10,
            "Song",
            "Artist",
            180.0,
            Some("not lrc"),
            Some("Untimed"),
        );
        let candidate = rank_candidates(vec![broken.clone()], &track()).remove(0);
        assert!(!candidate.synced);
        let doc = into_document("k", broken).unwrap().unwrap();
        assert_eq!(
            Some(candidate.fingerprint),
            super::super::document_fingerprint(&doc)
        );
    }

    #[tokio::test]
    async fn candidate_search_merges_title_and_lead_artist_searches() {
        let track = TrackRef {
            title: "Song (feat. Guest)".into(),
            artist: "Artist, Guest".into(),
            duration_ms: 180_000,
            ..TrackRef::fixture("test")
        };
        let client = server(vec![
            (200, "[]"),
            (
                200,
                r#"[{"id":1,"trackName":"Song","artistName":"Artist, Guest","duration":180,"syncedLyrics":"[00:01.00]One"}]"#,
            ),
            (
                200,
                r#"[{"id":1,"trackName":"Song","artistName":"Artist, Guest","duration":180,"syncedLyrics":"[00:01.00]One"},{"id":2,"trackName":"Song","artistName":"Artist","duration":180,"plainLyrics":"Two"}]"#,
            ),
        ]);
        let query = LyricSearchQuery {
            title: track.title.clone(),
            artist: track.artist.clone(),
        };
        let found = client.candidates(&track, &query).await.unwrap();
        let ids: Vec<_> = found.iter().map(|c| c.id).collect();
        assert_eq!(ids, [1, 2]);
    }

    #[tokio::test]
    async fn candidate_search_fails_only_when_every_search_fails() {
        let client = server(vec![(400, "{}")]);
        let query = LyricSearchQuery {
            title: "Typed".into(),
            artist: String::new(),
        };
        assert!(client.candidates(&track(), &query).await.is_err());
    }

    #[tokio::test]
    async fn chosen_match_is_fetched_by_id() {
        let client = server(vec![
            (
                200,
                r#"{"id":7,"trackName":"Song","artistName":"Artist","syncedLyrics":"[00:01.00]Chosen"}"#,
            ),
            (404, "{}"),
        ]);
        let doc = client
            .fetch_by_id("spotify:track:x", 7)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(doc.track_key, "spotify:track:x");
        assert_eq!(doc.lines[0].text, "Chosen");
        assert!(client
            .fetch_by_id("spotify:track:x", 8)
            .await
            .unwrap()
            .is_none());
    }

    #[tokio::test]
    async fn only_confirmed_empty_lookup_is_a_miss() {
        let client = server(vec![(404, "{}"), (200, "[]")]);
        assert!(client.fetch(&track()).await.unwrap().is_none());
    }

    #[tokio::test]
    async fn search_failures_are_retryable_errors_not_misses() {
        // A rate limit gets three tries and overload five; the answer after
        // them would have succeeded, but is never asked for.
        for (status, tries) in [(429, REQUEST_ATTEMPTS), (503, OVERLOADED_ATTEMPTS)] {
            let mut responses = vec![(404, "{}")];
            responses.extend(std::iter::repeat_n((status, "{}"), tries as usize));
            responses.push((200, "[]"));
            let client = server(responses);
            let error = client.fetch(&track()).await.unwrap_err();
            assert!(error.downcast_ref::<LrclibHttpError>().unwrap().is_busy());
        }
        let client = server(vec![(404, "{}"), (200, "broken json")]);
        assert!(client.fetch(&track()).await.is_err());
    }

    #[tokio::test]
    async fn overload_spike_is_ridden_out_within_the_lookup() {
        let overloaded = (503, r#"{"name":"ServerOverloaded"}"#);
        let client = server(vec![
            overloaded,
            overloaded,
            overloaded,
            overloaded,
            (200, r#"{"syncedLyrics":"[00:01.00]Timed"}"#),
        ]);
        let doc = client.fetch(&track()).await.unwrap().unwrap();
        assert_eq!(doc.lines[0].text, "Timed");
    }

    #[tokio::test]
    async fn blank_album_is_not_looked_up_twice() {
        // One signature lookup and one search; repeating the album-less
        // lookup would use up the answers and fail.
        let client = server(vec![(404, "{}"), (200, "[]")]);
        let track = TrackRef {
            album: Some("  ".into()),
            ..track()
        };
        assert!(client.fetch(&track).await.unwrap().is_none());
    }

    #[test]
    fn retry_after_is_honoured_with_a_floor_and_spread() {
        let first = Duration::from_millis(500);
        // `Retry-After: 0` still pauses a second; a longer one is kept.
        assert_eq!(pause(first, 1, Some(Duration::ZERO)), MIN_RETRY_AFTER);
        assert_eq!(
            pause(first, 1, Some(Duration::from_secs(60))),
            Duration::from_secs(60)
        );
        // Without one the backoff grows, within the lookup's limit.
        assert_eq!(pause(first, 1, None), first);
        assert_eq!(pause(first, 3, None), Duration::from_millis(4_500));
        assert_eq!(pause(first, 4, None), MAX_RETRY_WAIT);
        for _ in 0..20 {
            let two = spread(Duration::from_secs(2));
            assert!((Duration::from_secs(2)..=Duration::from_millis(2_600)).contains(&two));
        }
    }

    #[tokio::test]
    async fn long_retry_after_pauses_every_lookup() {
        // One answer only: any request after it would find no server and
        // fail with a connection error, not LRCLIB's status.
        let client = server_with_headers(vec![(429, "{}", "Retry-After: 60\r\n")]);
        assert!(!client.is_busy());
        for _ in 0..2 {
            let error = client.fetch(&track()).await.unwrap_err();
            assert_eq!(error.downcast_ref::<LrclibHttpError>().unwrap().status, 429);
        }
        assert!(client.is_busy());
    }

    #[tokio::test]
    async fn short_pause_is_waited_out_by_other_lookups() {
        let client = server(vec![(404, "{}"), (200, "[]")]);
        client.note_busy(503, Duration::from_millis(200));
        let started = Instant::now();
        assert!(client.fetch(&track()).await.unwrap().is_none());
        assert!(started.elapsed() >= Duration::from_millis(200));
        // Still counts as busy for background lookups after the pause.
        assert!(client.is_busy());
    }

    #[test]
    fn retry_after_reads_seconds_but_not_dates() {
        let mut headers = header::HeaderMap::new();
        assert_eq!(parse_retry_after(&headers), None);
        headers.insert(header::RETRY_AFTER, "1".parse().unwrap());
        assert_eq!(parse_retry_after(&headers), Some(Duration::from_secs(1)));
        // A date falls back to the request's own backoff.
        headers.insert(
            header::RETRY_AFTER,
            "Wed, 21 Oct 2026 07:28:00 GMT".parse().unwrap(),
        );
        assert_eq!(parse_retry_after(&headers), None);
    }

    #[tokio::test]
    async fn multi_artist_credit_falls_back_to_the_lead_artist() {
        let client = server(vec![
            (404, "{}"),
            (200, "[]"),
            (
                200,
                r#"[{"trackName":"Song","artistName":"Artist","duration":180,"syncedLyrics":"[00:01.00]Timed"}]"#,
            ),
        ]);
        let track = TrackRef {
            artist: "Artist, Guest".into(),
            ..track()
        };
        let doc = client.fetch(&track).await.unwrap().unwrap();
        assert_eq!(doc.lines[0].text, "Timed");
    }

    #[tokio::test]
    async fn lead_artist_timed_lyrics_win_over_untimed_ones_for_the_full_credit() {
        const UNTIMED: &str = r#"[{"trackName":"Song","artistName":"Artist, Guest","duration":180,"plainLyrics":"Untimed"}]"#;
        let track = TrackRef {
            artist: "Artist, Guest".into(),
            ..track()
        };
        let client = server(vec![
            (404, "{}"),
            (200, UNTIMED),
            (
                200,
                r#"[{"trackName":"Song","artistName":"Artist","duration":180,"syncedLyrics":"[00:01.00]Timed"}]"#,
            ),
        ]);
        let doc = client.fetch(&track).await.unwrap().unwrap();
        assert_eq!(doc.lines[0].text, "Timed");

        let client = server(vec![(404, "{}"), (200, UNTIMED), (200, "[]")]);
        let doc = client.fetch(&track).await.unwrap().unwrap();
        assert_eq!(doc.plain_lyrics.as_deref(), Some("Untimed"));
    }

    #[test]
    fn lead_artist_splits_only_multi_artist_credits() {
        assert_eq!(lead_artist("Ayra Starr, Danny Ocean"), Some("Ayra Starr"));
        assert_eq!(
            lead_artist("Fontaines D.C. & ROSALÍA"),
            Some("Fontaines D.C.")
        );
        assert_eq!(lead_artist("Drake feat. Rihanna"), Some("Drake"));
        assert_eq!(lead_artist("Lana Del Rey"), None);
        assert_eq!(lead_artist("Lil Nas X"), None);
    }

    #[tokio::test]
    async fn disconnected_search_is_an_error() {
        let client = server(vec![(404, "{}")]);
        assert!(client.fetch(&track()).await.is_err());
    }

    #[tokio::test]
    async fn document_records_the_duration_its_timings_were_made_for() {
        let client = server(vec![(
            200,
            r#"{"trackName":"Song","artistName":"Artist","duration":219.6,"syncedLyrics":"[00:01.00]Timed"}"#,
        )]);
        let doc = client.fetch(&track()).await.unwrap().unwrap();
        assert_eq!(doc.source_duration_ms, Some(219_600));

        let client = server(vec![
            (200, r#"{"duration":181,"plainLyrics":"Untimed"}"#),
            (200, "[]"),
        ]);
        let doc = client.fetch(&track()).await.unwrap().unwrap();
        assert_eq!(doc.source_duration_ms, Some(181_000));
    }

    #[tokio::test]
    async fn plain_signature_is_retained_when_no_synced_match_exists() {
        let client = server(vec![
            (200, r#"{"plainLyrics":"First line\nSecond line"}"#),
            (200, "[]"),
        ]);
        let doc = client.fetch(&track()).await.unwrap().unwrap();
        assert_eq!(doc.plain_lyrics.as_deref(), Some("First line\nSecond line"));
        assert!(doc.lines.is_empty());
    }

    #[tokio::test]
    async fn synced_search_wins_over_plain_signature_and_plain_search() {
        let client = server(vec![
            (200, r#"{"plainLyrics":"Untimed"}"#),
            (
                200,
                r#"[{"trackName":"Song","artistName":"Artist","duration":180,"plainLyrics":"Untimed"},{"trackName":"Song","artistName":"Artist","duration":180,"syncedLyrics":"[00:01.00]Timed"}]"#,
            ),
        ]);
        let doc = client.fetch(&track()).await.unwrap().unwrap();
        assert_eq!(doc.lines[0].text, "Timed");
        assert!(doc.plain_lyrics.is_none());
    }

    #[test]
    fn malformed_synced_text_is_not_a_miss() {
        let record = serde_json::from_str(r#"{"syncedLyrics":"broken timing"}"#).unwrap();
        assert!(into_document("test", record).is_err());
    }

    #[test]
    fn strips_parenthesized_feature_suffix() {
        assert_eq!(
            strip_feature_annotations("Paris, Texas (feat. SYML)"),
            Some("Paris, Texas".to_string())
        );
    }

    #[test]
    fn strips_inline_feature_suffix() {
        assert_eq!(
            strip_feature_annotations("Paris, Texas feat. SYML"),
            Some("Paris, Texas".to_string())
        );
    }

    #[test]
    fn keeps_non_feature_parenthetical_titles() {
        assert_eq!(strip_feature_annotations("Video Games (Remastered)"), None);
    }

    #[test]
    fn does_not_strip_remix_as_feature() {
        // Critical: a remix is not a feature suffix. The looked-up title must
        // stay "Song (Remix)" so lrclib resolves the remix's lyric record.
        assert_eq!(strip_feature_annotations("Song (Remix)"), None);
    }

    #[test]
    fn detects_remix_variant() {
        let tags = extract_variant_tags("Levitating (DaBaby Remix)");
        assert!(tags.lyric_altering.contains(&VariantTag::Remix));
    }

    #[test]
    fn detects_dash_separated_variant() {
        let tags = extract_variant_tags("Anti-Hero - Sped Up Version");
        assert!(tags.lyric_altering.contains(&VariantTag::SpedUp));
    }

    #[test]
    fn detects_live_variant_in_brackets() {
        let tags = extract_variant_tags("Wonderwall [Live at Wembley]");
        assert!(tags.lyric_altering.contains(&VariantTag::Live));
    }

    #[test]
    fn does_not_falsely_detect_live_in_song_title() {
        // "Live Forever" — "live" appears as part of the bare title, not as a
        // decorator. Must NOT be tagged as a Live variant.
        let tags = extract_variant_tags("Live Forever");
        assert!(tags.lyric_altering.is_empty());
    }

    #[test]
    fn remaster_is_cosmetic_not_lyric_altering() {
        let tags = extract_variant_tags("Video Games (Remastered)");
        assert!(tags.lyric_altering.is_empty());
        assert!(tags.cosmetic.contains(&VariantTag::Remaster));
    }

    #[test]
    fn base_and_remix_are_incompatible() {
        let base = extract_variant_tags("Levitating");
        let remix = extract_variant_tags("Levitating (DaBaby Remix)");
        assert!(!base.compatible_with(&remix));
        assert!(!remix.compatible_with(&base));
    }

    #[test]
    fn remix_and_remix_are_compatible() {
        let a = extract_variant_tags("Levitating (DaBaby Remix)");
        let b = extract_variant_tags("Levitating - Remix");
        assert!(a.compatible_with(&b));
    }

    #[test]
    fn base_and_remaster_are_compatible() {
        // Remaster doesn't change lyrics — picking a remaster record for a
        // non-remaster track (or vice versa) is fine.
        let base = extract_variant_tags("Video Games");
        let remaster = extract_variant_tags("Video Games (Remastered)");
        assert!(base.compatible_with(&remaster));
    }

    #[test]
    fn normalize_strips_punctuation_and_case() {
        assert_eq!(
            normalize_for_compare("Paris, Texas!"),
            "paris texas".to_string()
        );
        assert_eq!(
            normalize_for_compare("ROSALÍA"),
            normalize_for_compare("Rosalía")
        );
    }
}
