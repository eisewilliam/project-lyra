import type { CSSProperties, ReactNode } from 'react';
import { marqueeBaseHeight } from '@/constants/marquee-size';
import type { AppearanceSettings, UiState } from '@/types/tauri-contracts';
import { resolveFontFamily } from '@/utils/app-settings';

// Live previews at the top of Appearance, Marquee and Karaoke, so a
// setting's effect is visible without switching to another window. They read
// the same values the surfaces do and use the current track's artwork.

const SAMPLE = {
  previous: 'City lights are humming low',
  current: 'Every word lands right on time',
  next: 'And the next line waits in view',
};

/** Fraction of the current line already sung, for the static wipe. */
const SAMPLE_PROGRESS = 0.55;
const MARQUEE_PREVIEW_SCALE = 0.6;

/** Wash of the current track's artwork, strongest here and only faint
    under the settings. Purely visual; each control names its own effect. */
const WASH_DARKNESS = 0.45;

function WipedLine({ text, className }: Readonly<{ text: string; className: string }>) {
  return (
    <span className={className} style={{ '--word-progress': SAMPLE_PROGRESS } as CSSProperties}>
      {text}
    </span>
  );
}

function PreviewFrame({
  className,
  artworkSrc,
  darkness = WASH_DARKNESS,
  style,
  children,
}: Readonly<{
  className: string;
  artworkSrc: string;
  /** Opacity of the dimmer over the artwork. */
  darkness?: number;
  style?: CSSProperties;
  children: ReactNode;
}>) {
  return (
    <div className="settings-preview-block" aria-hidden="true">
      <div className="preview-label">Live preview</div>
      <div
        className={`settings-preview ${className}`}
        style={{ ...style, '--bg-darkness': String(darkness) } as CSSProperties}
      >
        <img className="preview-ambient" src={artworkSrc} alt="" />
        <div className="preview-dimmer" />
        {children}
      </div>
    </div>
  );
}

export function AppearancePreview({
  appearance,
  batterySaver = false,
  artworkSrc,
}: Readonly<{ appearance: AppearanceSettings; batterySaver?: boolean; artworkSrc: string }>) {
  const style = {
    '--lyric-color': appearance.text_color || '#ffffff',
    '--lyric-blur': String(appearance.lyric_blur ?? 1),
    '--blur-power': batterySaver ? '0.5' : '1',
    fontFamily: resolveFontFamily(appearance.font_family),
    fontSize: `${(appearance.font_size || 16) / 16}rem`,
  } as CSSProperties;

  return (
    <PreviewFrame
      className="preview-main"
      artworkSrc={artworkSrc}
      darkness={appearance.background_opacity}
      style={style}
    >
      <div className="preview-main-lines">
        <span className="preview-line is-passed">{SAMPLE.previous}</span>
        <WipedLine text={SAMPLE.current} className="preview-line is-active" />
        <span className="preview-line is-next">{SAMPLE.next}</span>
      </div>
    </PreviewFrame>
  );
}

export function MarqueePreview({
  ui,
  appearance,
  batterySaver = false,
  artworkSrc,
}: Readonly<{ ui: UiState; appearance: AppearanceSettings; batterySaver?: boolean; artworkSrc: string }>) {
  // At Medium: Size changes how big the Marquee is on screen, not its look.
  const width = ui.marquee_base_width ?? 600;
  const lines = ui.marquee_lines ?? 2;
  const height = marqueeBaseHeight(lines);
  const compact = lines <= 1;
  const showCover = ui.marquee_show_cover ?? true;
  const transparency = ui.marquee_transparency ?? 0.5;
  return (
    <PreviewFrame className="preview-marquee" artworkSrc={artworkSrc}>
      {/* Real marquee markup at its real size, scaled down: widths and heights
          stay comparable as the sliders move. */}
      <div
        className="preview-marquee-frame"
        style={{
          width: `${width}px`,
          height: `${height}px`,
          fontFamily: resolveFontFamily(appearance.font_family),
          '--font-scale': String(ui.marquee_font_scale),
          '--preview-scale': String(MARQUEE_PREVIEW_SCALE),
          // The marquee reads these from its own root; mirror them here.
          '--bg-darkness': String(appearance.background_opacity),
          '--lyric-color': appearance.text_color || '#ffffff',
          '--lyric-blur': String(appearance.lyric_blur ?? 1),
          '--blur-power': batterySaver ? '0.5' : '1',
          '--marquee-transparency': String(transparency),
        } as CSSProperties}
      >
        <div className={`floating-panel ${compact ? 'is-compact' : ''} ${transparency > 0.5 ? 'is-clear' : ''}`}>
          <div className="marquee-background">
            <img src={artworkSrc} alt="" className="marquee-bg-img" />
            <div className="marquee-bg-dimmer" />
          </div>
          <div className="panel-content">
            {showCover && (
              <div className="panel-art-container" style={{ position: 'relative', flexShrink: 0 }}>
                <div className={`panel-art ${ui.marquee_cover_circle ? 'is-circle' : ''} ${ui.marquee_cover_spin && !batterySaver ? 'is-spinning' : ''}`}>
                  <img src={artworkSrc} className="panel-cover" alt="" draggable={false} />
                </div>
              </div>
            )}
            <div className="panel-lyrics-stack">
              <div className="panel-lyric-active">
                <WipedLine text={SAMPLE.current} className="preview-marquee-wipe" />
              </div>
              <div className="panel-lyric-next">{SAMPLE.next}</div>
            </div>
            <div className="marquee-meter">
              <div className={`audio-bars ${batterySaver ? 'is-paused' : 'is-playing'}`}>
                {[9, 15, 11, 6].map((h, i) => {
                  const scale = h / 18;
                  return (
                    <span
                      key={i}
                      className="bar"
                      style={batterySaver ? undefined : {
                        transform: `scaleY(${scale.toFixed(4)})`,
                        borderRadius: `1.5px / ${(1.5 / scale).toFixed(2)}px`,
                        opacity: 0.85,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </PreviewFrame>
  );
}

export function KaraokePreview({
  ui,
  appearance,
  artworkSrc,
}: Readonly<{ ui: UiState; appearance: AppearanceSettings; artworkSrc: string }>) {
  const edgePadPx = Math.round(8 + ((ui.karaoke_offset_px ?? 24) / 120) * 18);
  const style = {
    '--lyric-color': appearance.text_color || '#ffffff',
    '--karaoke-bg': String(ui.karaoke_bg_opacity),
    '--preview-scale': String(ui.karaoke_font_scale),
    '--preview-width': `${ui.karaoke_width_pct}%`,
    fontFamily: resolveFontFamily(appearance.font_family),
    textAlign: ui.karaoke_alignment as CSSProperties['textAlign'],
    '--preview-align': { left: 'flex-start', right: 'flex-end' }[ui.karaoke_alignment] ?? 'center',
    justifyContent: ui.karaoke_position === 'top' ? 'flex-start' : 'flex-end',
    paddingBlock: `${edgePadPx}px`,
  } as CSSProperties;

  return (
    <PreviewFrame className="preview-karaoke" artworkSrc={artworkSrc} style={style}>
      <div className="preview-karaoke-band">
        <WipedLine
          text={SAMPLE.current}
          className={`preview-karaoke-current ${ui.karaoke_bold ? 'is-bold' : ''}`}
        />
        {ui.karaoke_lines >= 2 && <span className="preview-karaoke-next">{SAMPLE.next}</span>}
      </div>
    </PreviewFrame>
  );
}
