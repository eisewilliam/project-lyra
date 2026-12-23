import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { getRouteApi, Link, useHydrated } from '@tanstack/react-router';
import { AnimatePresence, motion, type Transition } from 'motion/react';
import { Pause, Play } from '@phosphor-icons/react';
import { DownloadButton } from '../components/DownloadButton.tsx';
import { Contours, type ContourColors } from '../components/Contours.tsx';
import { ExternalLink } from '../components/ExternalLink.tsx';
import { StarCount } from '../components/GitHubStars.tsx';
import { useGitHubStars } from '../components/github-stars.ts';
import { PlayerIcon, type PlayerName } from '../components/PlayerIcons.tsx';
import { StaffLines } from '../components/StaffLines.tsx';
import { usePrefersReducedMotion, useVisitorPlatform } from '../hydration.ts';
import { playersAndOthers, siteConfig, type Platform } from '../site-config.ts';
import { faqs } from './faqs.ts';
import { LyricLightField } from '../hero/LyricLightField.tsx';
import { PHRASE_LENGTH, STILL_TIME } from '../hero/phrases.ts';
import { useSongClock, type SongPosition } from '../demo/useSongClock.ts';
import { LyraWindow, type IgnoredMedia } from '../demo/surfaces.tsx';
import { paletteStyle, songById, type Song, type SongId } from '../demo/song.ts';
import { DemoDesk } from './DemoDesk.tsx';
import { surfaceIcons, type SurfaceId } from './surfaceIcons.ts';

const route = getRouteApi('/');

// QA hook: ?frame=<phrase>:<seconds> renders one still frame of the hero light.
function parseFrame(frame: string | undefined) {
  const match = /^(\d+):(\d+(?:\.\d+)?)$/.exec(frame ?? '');
  return match ? Number(match[1]) * PHRASE_LENGTH + Number(match[2]) : undefined;
}

function useInView(ref: RefObject<Element | null>, threshold = 0.3) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const target = ref.current;
    if (!target) return undefined;
    const observer = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? false), { threshold });
    observer.observe(target);
    return () => observer.disconnect();
  }, [ref, threshold]);
  return inView;
}

interface DemoPlayback {
  playing: boolean;
  wantsPlay: boolean;
  toggle: () => void;
  position: SongPosition;
}

// Demo playback runs only while its stage is on screen, and never on its own
// when the visitor prefers reduced motion.
function useDemoPlayback(ref: RefObject<Element | null>, song: Song, threshold = 0.3): DemoPlayback {
  const inView = useInView(ref, threshold);
  const reduced = usePrefersReducedMotion();
  // Until the visitor chooses, demos play unless they prefer reduced motion.
  const [choice, setChoice] = useState<boolean | null>(null);
  const wantsPlay = choice ?? !reduced;
  const playing = wantsPlay && inView;
  return { playing, wantsPlay, toggle: () => setChoice(!wantsPlay), position: useSongClock(song, playing) };
}

const ease = [0.2, 0.8, 0.2, 1] as const;

function Hero({ platform }: { platform: Platform | null }) {
  const search = route.useSearch();
  // The page is prerendered without a query string, so the QA hooks apply
  // once it is hydrated.
  const hydrated = useHydrated();
  const startFrame = hydrated ? parseFrame(search.frame) : undefined;
  const motionOff = hydrated && search.motion === 'off';
  const reduced = usePrefersReducedMotion();
  // Until the visitor chooses, the light plays unless they prefer reduced motion.
  const [choice, setChoice] = useState<boolean | null>(null);
  const lightOn = choice ?? (!reduced && startFrame === undefined && !motionOff);
  const [lightSupported, setLightSupported] = useState(true);
  const heroRef = useRef<HTMLElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  return <section className={'hero ' + (lightOn ? 'motion-on' : 'motion-off')} aria-labelledby="hero-title" ref={heroRef}>
    <LyricLightField playing={lightOn} heroRef={heroRef} copyRef={copyRef}
      startTime={startFrame ?? (reduced ? STILL_TIME : undefined)} onUnsupported={() => setLightSupported(false)} />
    <div className="hero-copy" ref={copyRef}>
      <h1 id="hero-title" tabIndex={-1}>
        <span className="hero-line">See your</span>
        <span className="hero-line outline-word">Music.</span>
      </h1>
      <p className="hero-lead">Lyra brings live, synced lyrics to wherever you go on your computer, so you can follow along without switching apps.</p>
      <div className="hero-actions">
        <DownloadButton platform={platform} />
        <Link className="text-link" to="/download">Other downloads</Link>
      </div>
    </div>
    {lightSupported && <button type="button" className="motion-control" onClick={() => setChoice(!lightOn)}
      aria-label={lightOn ? 'Pause background animation' : 'Play background animation'}>
      {lightOn ? <Pause weight="fill" aria-hidden="true" /> : <Play weight="fill" aria-hidden="true" />}
    </button>}
  </section>;
}

interface Surface {
  id: SurfaceId;
  name: string;
  text: string;
  detail: string;
}

const surfaces: Surface[] = [
  { id: 'window', name: 'Lyra window', text: 'The whole song: artwork, playback controls and the full lyric sheet, with the current line in focus. Click any line to jump there.', detail: 'The window gets its theme from the artwork of your music.' },
  { id: 'marquee', name: 'Marquee', text: 'A dynamic panel you can place anywhere on your screen. It displays the current and the next line in your song’s lyrics.', detail: 'You can resize to your preference, and set it to get out of the way when you hit pause.' },
  { id: 'overlay', name: 'Karaoke overlay', text: 'Follow the lyrics as they fill in, word by word.', detail: 'Add a background so the words stay readable over whatever’s on your screen.' },
];

function DemoToggle({ demo }: { demo: DemoPlayback }) {
  return <button type="button" className="demo-toggle" onClick={demo.toggle}>
    {demo.wantsPlay ? <Pause weight="fill" aria-hidden="true" /> : <Play weight="fill" aria-hidden="true" />}
    <span>{demo.wantsPlay ? 'Pause demo' : 'Play demo'}</span>
  </button>;
}

const spring: Transition = { type: 'spring', stiffness: 320, damping: 32 };

// The surfaces section: one playable desk, then what each surface is for.
function Surfaces() {
  const song = songById('greensleeves');
  return <section className="section surfaces" id="surfaces" aria-labelledby="surfaces-title" style={paletteStyle(song)}>
    <div className="section-head">
      <h2 id="surfaces-title">Choose from 3 options.</h2>
      <p className="lead">Lyra finds synced lyrics for your music. You decide how it is displayed.</p>
    </div>
    <DemoDesk song={song} />
    <ul className="surface-notes">
      {surfaces.map(item => {
        const SurfaceIcon = surfaceIcons[item.id];
        return <li key={item.id}>
          <h3><SurfaceIcon aria-hidden="true" />{item.name}</h3>
          <p>{item.text}</p>
          <p className="surface-detail">{item.detail}</p>
        </li>;
      })}
    </ul>
  </section>;
}

// Players section: the same Lyra window follows whichever player is chosen,
// and declines a video. Each player plays a different public-domain demo song.

interface Source {
  id: string;
  icon: PlayerName;
  name: string;
  where?: string;
  song: SongId;
  ignored?: IgnoredMedia;
  detail: string;
}

const sources: Source[] = [
  { id: 'spotify', icon: 'spotify', name: 'Spotify', song: 'shenandoah',
    detail: 'Lyra reads Spotify directly. The mark on the artwork opens the track in Spotify.' },
  { id: 'apple-music', icon: 'appleMusic', name: 'Apple Music', song: 'greensleeves',
    detail: 'Streaming and your own library, including music files you added yourself.' },
  { id: 'youtube-music', icon: 'youtubeMusic', name: 'YouTube Music', where: 'in a browser', song: 'dannyboy',
    detail: 'Music playing in a browser counts too. Lyra asks once before looking up its lyrics.' },
  { id: 'video', icon: 'youtube', name: 'A video', where: 'in a browser', song: 'dannyboy',
    ignored: { title: 'How sourdough bread is made', where: 'YouTube in a browser' },
    detail: 'Not music, so Lyra stays out of the way. If it gets one wrong, one click shows the lyrics anyway.' },
];

function Players() {
  const stageRef = useRef<HTMLElement>(null);
  const [source, setSource] = useState(sources[0]!);
  const song = songById(source.song);
  const demo = useDemoPlayback(stageRef, song);
  const label = source.ignored
    ? 'The Lyra window not following a video playing in a browser'
    : `The Lyra window showing ${song.title} playing in ${source.name}`;
  return <section className="section players" id="players" aria-labelledby="players-title"
    style={paletteStyle(song)}>
    <div className="section-head">
      <h2 id="players-title">Wherever you listen.</h2>
      <p className="lead">Lyra works with Spotify, Apple Music, YouTube Music, and most players that appear in your computer’s media controls. When you’re playing something that isn’t music, Lyra stays out of the way.</p>
    </div>
    <div className="players-body">
      <figure className={'players-stage scene' + (demo.playing ? ' is-playing' : '')} ref={stageRef}>
        <div className="scene-screen" role="img" aria-label={label}>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div key={source.id} className="scene-content scene-window"
              initial={{ opacity: 0, scale: 0.97, filter: 'blur(10px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, filter: 'blur(10px)', transition: { duration: 0.3 } }} transition={{ duration: 0.5, ease }}>
              <span className="scene-wallpaper" />
              <LyraWindow song={song} position={demo.position} playing={demo.playing} source={source.icon} ignored={source.ignored ?? null} />
            </motion.div>
          </AnimatePresence>
        </div>
      </figure>
      <div className="players-controls">
        <fieldset className="player-picker">
          <legend>Playing in</legend>
          {sources.map(option => <label key={option.id} className="player-option">
            <input type="radio" name="player-source" value={option.id} checked={option === source}
              onChange={() => setSource(option)} />
            {option === source && <motion.span className="player-option-indicator" layoutId="player-option" transition={spring} />}
            <PlayerIcon player={option.icon} />
            <span className="player-option-name">{option.name}{option.where && <span> {option.where}</span>}</span>
          </label>)}
        </fieldset>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={source.id} className="players-detail" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.22, ease }}>{source.detail}</motion.p>
        </AnimatePresence>
        <DemoToggle demo={demo} />
      </div>
    </div>
  </section>;
}

const steps: [title: string, text: string][] = [
  ['Install Lyra', 'Download and open Lyra. It runs from your menu bar or system tray.'],
  ['Press play', 'Play music on Spotify, Apple Music, YouTube Music, or another supported player. Lyra looks up synced lyrics for you.'],
  ['Follow along', 'Choose your preferred lyric view from the tray, then keep the words close while you code, design, work, or do your thing.'],
];

function Steps() {
  return <section className="section steps" aria-labelledby="steps-title">
    <div className="section-head">
      <h2 id="steps-title">Set it up once.</h2>
      <p className="lead">After that, Lyra follows your music on its own.</p>
    </div>
    <ol className="measures">
      {steps.map(([title, text], index) => <li key={title} className="measure">
        <motion.span className="measure-number" aria-hidden="true" initial={{ opacity: 0, y: 6 }} whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.8 }} transition={{ duration: 0.4, delay: 0.25 + index * 0.35, ease }}>{index + 1}</motion.span>
        <motion.span className="measure-staff" aria-hidden="true" initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }}
          viewport={{ once: true, amount: 0.8 }} transition={{ duration: 0.6, delay: index * 0.35, ease }} />
        <h3>{title}</h3>
        <p>{text}</p>
      </li>)}
    </ol>
  </section>;
}

const credits: [role: string, value: ReactNode][] = [
  ['Lyrics', 'LRCLIB, a community-maintained lyrics database'],
  ['Playback', `Read from the players on your computer: ${playersAndOthers}. Lyra doesn’t use any streaming service’s web API.`],
  ['Storage', 'Lyrics are cached on your computer. Your own .lrc file can replace any song’s lyrics.'],
  ['Account', 'None'],
  ['Telemetry', 'None, and no analytics'],
  ['License', 'MIT, free to use, read and change'],
  ['Made by', <><ExternalLink className="text-link" href={siteConfig.maker.profile}>@{siteConfig.maker.handle}</ExternalLink> on GitHub, as an independent project</>],
];

// The sleeve's cover art: a hill drawn in contour lines, violet low down,
// Lyra's mint on the slopes and the demo song's pink at the summit.
const coverColors: ContourColors = { low: '#4f2db8', mid: '#b3dad1', high: '#e0479e', peak: '#ffc2e4' };

function LinerNotes() {
  const stars = useGitHubStars();
  return <section className="section liner" id="privacy" aria-labelledby="liner-title">
    <div className="liner-sleeve">
      <div className="liner-page liner-cover">
        <Contours className="liner-aura" colors={coverColors} />
        <h2 id="liner-title">Liner notes</h2>
        <p className="lead">What Lyra uses, what it keeps on your computer, and who made it.</p>
        <div className="liner-actions">
          <ExternalLink className="button button-secondary button-medium" href={siteConfig.repository}>Star on GitHub{' '}<StarCount stars={stars} /></ExternalLink>
          <ExternalLink className="text-link" href={siteConfig.repository}>Read the source</ExternalLink>
        </div>
      </div>
      <motion.dl className="liner-page credits" initial="tucked" whileInView="out" viewport={{ once: true, amount: 0.15 }}
        variants={{ tucked: { x: '-18%', opacity: 0 }, out: { x: '0%', opacity: 1, transition: { duration: 0.8, ease, staggerChildren: 0.06, delayChildren: 0.25 } } }}>
        {credits.map(([role, value]) => <motion.div key={role} variants={{ tucked: { opacity: 0, x: -14 }, out: { opacity: 1, x: 0, transition: { duration: 0.4, ease } } }}>
          <dt>{role}</dt><dd>{value}</dd>
        </motion.div>)}
      </motion.dl>
    </div>
  </section>;
}

function Faq() {
  return <section className="section faq" id="faq" aria-labelledby="faq-title">
    <div className="section-head">
      <h2 id="faq-title">Before you<br />press play.</h2>
    </div>
    <div className="faq-list">
      {faqs.map(([question, answer]) => <details key={question} name="faq">
        <summary>{question}</summary>
        <p>{answer}</p>
      </details>)}
    </div>
  </section>;
}

function Closing({ platform }: { platform: Platform | null }) {
  return <section className="section closing" aria-labelledby="closing-title">
    <div className="closing-staff-band" aria-hidden="true">
      <StaffLines id="closing-staff" className="closing-staff"
        lyrics={[[1, 'we keep a light between us', '18%'], [3, 'keep the song in sight', '60%']]} />
    </div>
    <h2 id="closing-title">Make room<br />for your <span className="outline-word">Music.</span></h2>
    <p className="lead">Free and open source, for macOS, Windows and Linux.</p>
    <div className="closing-actions">
      <DownloadButton platform={platform} />
      <Link className="text-link" to="/download">Other downloads</Link>
    </div>
    <p className="player-note">Works with {playersAndOthers}.</p>
  </section>;
}

export function LandingPage() {
  const platform = useVisitorPlatform();
  return <main id="main-content">
    <Hero platform={platform} />
    <Surfaces />
    <Players />
    <Steps />
    <LinerNotes />
    <Faq />
    <Closing platform={platform} />
  </main>;
}
