const ACCENT = 'var(--color-accent-primary)';
const INK_BRIGHT = 'var(--color-ink-bright)';
const INK_MUTED = 'var(--color-ink-muted)';
const INK_SUBTLE = 'var(--color-ink-subtle)';
const WARN = 'var(--color-status-warn)';
const INFO = 'var(--color-status-info)';

export function IllustratorBridgeDiagram() {
  return (
    <g>
      {/* MAHARIF Export Box */}
      <rect x="38" y="34" width="150" height="108" fill="var(--color-surface-panel)" stroke={ACCENT} strokeOpacity="0.6" />
      <text x="50" y="54" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>01 BRIDGE KIT</text>
      <text x="50" y="76" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>JSX Artboards (1:1)</text>
      <text x="50" y="94" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>18 Roots / Custom</text>
      <text x="50" y="112" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>Guides + Anchors</text>
      <text x="50" y="130" fontSize="9" fontFamily="monospace" fill={INK_SUBTLE}>1pt = 1 font unit</text>

      {/* Arrow 1 */}
      <line x1="192" y1="88" x2="234" y2="88" stroke={ACCENT} strokeWidth="1.5" />
      <polygon points="232,83 242,88 232,93" fill={ACCENT} />

      {/* Illustrator Drawing Box */}
      <rect x="246" y="34" width="148" height="108" fill="var(--color-surface-panel)" stroke="currentColor" strokeOpacity="0.22" />
      <text x="258" y="54" fontSize="9.5" fontFamily="monospace" fill={INFO}>02 ILLUSTRATOR</text>
      <line x1="258" y1="112" x2="382" y2="112" stroke={ACCENT} strokeOpacity="0.45" />
      <text
        x="320"
        y="106"
        textAnchor="middle"
        fontFamily='"Cairo", sans-serif'
        fontSize="44"
        fontWeight="700"
        fill="none"
        stroke={INK_BRIGHT}
        strokeWidth="1.4"
      >
        حـ
      </text>
      <text x="258" y="130" fontSize="9" fontFamily="monospace" fill={INK_MUTED}>Draw on Artboards</text>

      {/* Arrow 2 */}
      <line x1="398" y1="88" x2="440" y2="88" stroke={ACCENT} strokeWidth="1.5" />
      <polygon points="438,83 448,88 438,93" fill={ACCENT} />

      {/* Sync Workbench Box */}
      <rect x="452" y="34" width="150" height="108" fill="var(--color-surface-panel)" stroke={ACCENT} strokeOpacity="0.65" />
      <text x="464" y="54" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>03 RECEIVE &amp; SYNC</text>
      <text x="464" y="76" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>Auto-Fix Outlines</text>
      <text x="464" y="94" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>Sync Width &amp; Anchors</text>
      <text x="464" y="112" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>+ Arabic Siblings</text>
      <text x="464" y="130" fontSize="9" fontFamily="monospace" fill={WARN}>Diff Preview Safe</text>
    </g>
  );
}

export function QalamBrushDiagram() {
  return (
    <g>
      <line x1="36" y1="128" x2="604" y2="128" stroke={ACCENT} strokeOpacity="0.35" />
      {/* Calligraphic Qalam sweep */}
      <path
        d="M 464 46 C 446 98, 396 132, 326 128 C 266 124, 224 94, 198 68 L 218 52 C 242 76, 278 102, 328 104 C 384 106, 424 78, 438 38 Z"
        fill={ACCENT}
        fillOpacity="0.2"
        stroke={INK_BRIGHT}
        strokeWidth="1.5"
      />
      {/* Reed Pen nib angle overlay */}
      <line x1="436" y1="36" x2="472" y2="54" stroke={INFO} strokeWidth="3" />
      <line x1="436" y1="54" x2="496" y2="54" stroke={INK_MUTED} strokeOpacity="0.5" strokeDasharray="3 3" />
      <text x="504" y="50" fontSize="9.5" fontFamily="monospace" fill={INFO}>REED NIB 40°</text>
      <text x="48" y="46" fontSize="10" fontFamily="monospace" fill={ACCENT}>QALAM BRUSH (Q)</text>
      <text x="48" y="66" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>Project-Wide Qalam Sync</text>
      <text x="48" y="84" fontSize="9.5" fontFamily="monospace" fill={INK_SUBTLE}>Shift+U Union · M Caliper</text>
    </g>
  );
}
