import type { CSSProperties } from 'react';

/** Lyra's music-note icon (stroked, currentColor). */
export function MusicNoteIcon({
    className,
    style,
}: Readonly<{
    className?: string | undefined;
    style?: CSSProperties | undefined;
}>) {
    return (
        <svg className={className} style={style} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M9 18V5l12-2v13" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
        </svg>
    );
}
