import type { WorkflowDiagramKind } from '../../domain/workflowGuide/workflowGuideTypes';
import {
  IllustratorBridgeDiagram,
  QalamBrushDiagram,
} from './WorkflowStageDiagramExtra';

interface WorkflowStageDiagramProps {
  kind: WorkflowDiagramKind;
  locale: 'ar' | 'en';
}

const ACCENT = 'var(--color-accent-primary)';
const INK_BRIGHT = 'var(--color-ink-bright)';
const INK_MUTED = 'var(--color-ink-muted)';
const INK_SUBTLE = 'var(--color-ink-subtle)';
const WARN = 'var(--color-status-warn)';
const INFO = 'var(--color-status-info)';

function DiagramGridBackdrop() {
  return (
    <>
      <defs>
        <pattern id="wf-cad-grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path
            d="M 24 0 L 0 0 0 24"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.06"
            strokeWidth="1"
          />
        </pattern>
      </defs>
      <rect width="640" height="176" fill="url(#wf-cad-grid)" />
    </>
  );
}

/**
 * High-precision CAD schematic diagrams illustrating each stage of the Arabic
 * typeface engineering pipeline using MAHARIF's semantic design tokens.
 */
export function WorkflowStageDiagram({ kind, locale }: WorkflowStageDiagramProps) {
  const isAr = locale === 'ar';

  return (
    <div
      dir="ltr"
      data-testid={`workflow-diagram-${kind}`}
      className="w-full bg-surface-well border border-white/[0.08] rounded-none overflow-hidden"
    >
      <svg
        viewBox="0 0 640 176"
        role="img"
        aria-label={isAr ? 'مخطط هندسي توضيحي للمرحلة' : 'Stage engineering schematic'}
        className="w-full h-[144px] block text-ink-primary"
      >
        <DiagramGridBackdrop />

        {kind === 'draw_qalam' && <QalamBrushDiagram />}
        {kind === 'illustrator_bridge' && <IllustratorBridgeDiagram />}

        {kind === 'foundation_metrics' && (
          <g>
            {/* Metric guide lines */}
            <line x1="36" y1="30" x2="604" y2="30" stroke={INFO} strokeOpacity="0.5" strokeDasharray="4 4" />
            <line x1="36" y1="68" x2="604" y2="68" stroke={INK_MUTED} strokeOpacity="0.4" strokeDasharray="3 4" />
            <line x1="36" y1="120" x2="604" y2="120" stroke={ACCENT} strokeWidth="1.5" />
            <line x1="36" y1="152" x2="604" y2="152" stroke={WARN} strokeOpacity="0.55" strokeDasharray="4 4" />

            {/* Left metric labels */}
            <text x="42" y="24" fontSize="10" fontFamily="monospace" fill={INFO}>ASCENDER +820u</text>
            <text x="42" y="62" fontSize="10" fontFamily="monospace" fill={INK_MUTED}>BODY +560u</text>
            <text x="42" y="114" fontSize="10" fontFamily="monospace" fill={ACCENT}>BASELINE 0u</text>
            <text x="42" y="146" fontSize="10" fontFamily="monospace" fill={WARN}>DESCENDER -260u</text>

            {/* Architectural Arabic specimen outline */}
            <text
              x="345"
              y="119"
              textAnchor="middle"
              fontFamily='"Cairo", sans-serif'
              fontSize="74"
              fontWeight="700"
              fill="none"
              stroke={INK_BRIGHT}
              strokeWidth="1.5"
            >
              محارف
            </text>

            {/* Right Foundry Profile card schematic */}
            <rect x="466" y="34" width="136" height="106" fill="var(--color-surface-panel)" stroke="currentColor" strokeOpacity="0.18" />
            <text x="478" y="54" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>FOUNDRY PROFILE</text>
            <line x1="476" y1="62" x2="592" y2="62" stroke="currentColor" strokeOpacity="0.12" />
            <text x="478" y="79" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>UPM: 1000 / 2048</text>
            <text x="478" y="96" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>Vendor: MHRF</text>
            <text x="478" y="113" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>NameID: 0/8/9/13</text>
            <text x="478" y="130" fontSize="9.5" fontFamily="monospace" fill={INK_SUBTLE}>154+ Arabic Slots</text>
          </g>
        )}

        {kind === 'draw_live_spine' && (
          <g>
            {/* Outer expanded calligraphic stroke */}
            <path
              d="M 480 42 C 470 76, 444 128, 360 132 C 280 136, 224 106, 178 72 L 194 56 C 234 86, 286 112, 356 108 C 424 104, 448 68, 456 36 Z"
              fill={ACCENT}
              fillOpacity="0.14"
              stroke={INK_BRIGHT}
              strokeWidth="1.4"
            />
            {/* Live Spine centerline */}
            <path
              d="M 468 39 C 458 72, 434 118, 358 120 C 284 122, 230 96, 186 64"
              fill="none"
              stroke={ACCENT}
              strokeWidth="2"
              strokeDasharray="5 3"
            />
            {/* Spine width control handles */}
            <line x1="358" y1="106" x2="358" y2="134" stroke={WARN} strokeWidth="1.5" />
            <rect x="354" y="116" width="8" height="8" fill={ACCENT} stroke="var(--color-surface-canvas)" strokeWidth="1.5" />
            <rect x="464" y="35" width="8" height="8" fill={INK_BRIGHT} />
            <rect x="182" y="60" width="8" height="8" fill={INK_BRIGHT} />

            {/* Nib angle indicator */}
            <line x1="468" y1="39" x2="508" y2="39" stroke={INK_MUTED} strokeOpacity="0.5" strokeDasharray="2 3" />
            <line x1="468" y1="39" x2="496" y2="15" stroke={INFO} strokeWidth="1.5" />
            <text x="514" y="34" fontSize="10" fontFamily="monospace" fill={INFO}>NIB 42°</text>
            <text x="330" y="152" fontSize="10" fontFamily="monospace" fill={WARN}>WIDTH PROFILE</text>
            <text x="48" y="46" fontSize="10" fontFamily="monospace" fill={ACCENT}>LIVE SPINE (W)</text>
            <text x="48" y="66" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>Tarwis · Chisel · Taper</text>
            <text x="48" y="84" fontSize="9.5" fontFamily="monospace" fill={INK_SUBTLE}>Non-destructive centerline</text>
          </g>
        )}

        {kind === 'draw_bezier' && (
          <g>
            <line x1="36" y1="128" x2="604" y2="128" stroke={ACCENT} strokeOpacity="0.45" />
            {/* Cubic Bezier curve */}
            <path
              d="M 180 128 C 180 54, 286 38, 344 38 C 402 38, 460 72, 460 128 Z"
              fill="currentColor"
              fillOpacity="0.08"
              stroke={INK_BRIGHT}
              strokeWidth="1.6"
            />
            {/* Extrema handle lines */}
            <line x1="274" y1="38" x2="414" y2="38" stroke={ACCENT} strokeWidth="1.2" />
            <line x1="180" y1="128" x2="180" y2="66" stroke={INFO} strokeWidth="1.2" />
            <line x1="460" y1="128" x2="460" y2="74" stroke={INFO} strokeWidth="1.2" />

            {/* On-curve square nodes */}
            <rect x="340" y="34" width="8" height="8" fill={ACCENT} />
            <rect x="176" y="124" width="8" height="8" fill={INK_BRIGHT} />
            <rect x="456" y="124" width="8" height="8" fill={INK_BRIGHT} />
            {/* Off-curve diamond handles */}
            <polygon points="274,34 278,38 274,42 270,38" fill={ACCENT} />
            <polygon points="414,34 418,38 414,42 410,38" fill={ACCENT} />
            <polygon points="180,62 184,66 180,70 176,66" fill={INFO} />
            <polygon points="460,70 464,74 460,78 456,74" fill={INFO} />

            {/* Direction arrow */}
            <polygon points="395,49 406,54 396,59" fill={ACCENT} />
            <text x="304" y="24" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>EXTREMA NODE (SMOOTH)</text>
            <text x="48" y="44" fontSize="10" fontFamily="monospace" fill={INK_BRIGHT}>PEN (P) · NODES (N)</text>
            <text x="48" y="62" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>Grid 1u · Boolean · Knife (K)</text>
            <text x="486" y="148" fontSize="9.5" fontFamily="monospace" fill={INK_SUBTLE}>CW / CCW WINDING</text>
          </g>
        )}

        {kind === 'import_svg_pipeline' && (
          <g>
            {/* Source SVG files box */}
            <rect x="38" y="36" width="144" height="104" fill="var(--color-surface-panel)" stroke="currentColor" strokeOpacity="0.2" />
            <text x="50" y="56" fontSize="9.5" fontFamily="monospace" fill={INFO}>EXTERNAL SVGS</text>
            <text x="50" y="78" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>alef.svg</text>
            <text x="50" y="96" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>beh.init.svg</text>
            <text x="50" y="114" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>U+0633.svg</text>
            <text x="50" y="130" fontSize="9" fontFamily="monospace" fill={INK_SUBTLE}>Illustrator · Figma</text>

            {/* Flow arrow 1 */}
            <line x1="186" y1="88" x2="236" y2="88" stroke={ACCENT} strokeWidth="1.5" />
            <polygon points="234,83 244,88 234,93" fill={ACCENT} />

            {/* Normalization Engine box */}
            <rect x="248" y="36" width="152" height="104" fill="var(--color-surface-panel)" stroke={ACCENT} strokeOpacity="0.6" />
            <text x="260" y="56" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>AUTO-MAP &amp; SCALE</text>
            <text x="260" y="78" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>Unicode Slot Match</text>
            <text x="260" y="96" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>Baseline Y=0 Align</text>
            <text x="260" y="114" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>UPM Scaling</text>
            <text x="260" y="130" fontSize="9" fontFamily="monospace" fill={WARN}>Open-Path Check</text>

            {/* Flow arrow 2 */}
            <line x1="404" y1="88" x2="454" y2="88" stroke={ACCENT} strokeWidth="1.5" />
            <polygon points="452,83 462,88 452,93" fill={ACCENT} />

            {/* Clean Glyph Slot box */}
            <rect x="466" y="36" width="136" height="104" fill="var(--color-surface-panel)" stroke="currentColor" strokeOpacity="0.2" />
            <text x="478" y="56" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>GLYPH INVENTORY</text>
            <line x1="476" y1="114" x2="590" y2="114" stroke={ACCENT} strokeOpacity="0.55" />
            <text x="534" y="106" textAnchor="middle" fontFamily='"Cairo", sans-serif' fontSize="42" fontWeight="700" fill={INK_BRIGHT}>
              بـ
            </text>
            <text x="478" y="130" fontSize="9" fontFamily="monospace" fill={INK_MUTED}>beh.init · Ready</text>
          </g>
        )}

        {kind === 'import_font_binary' && (
          <g>
            <rect x="42" y="34" width="142" height="108" fill="var(--color-surface-panel)" stroke="currentColor" strokeOpacity="0.22" />
            <text x="54" y="56" fontSize="10" fontFamily="monospace" fill={INFO}>SFNT BINARY</text>
            <text x="54" y="78" fontSize="11" fontFamily="monospace" fill={INK_BRIGHT}>.OTF / .TTF</text>
            <text x="54" y="98" fontSize="11" fontFamily="monospace" fill={INK_BRIGHT}>.WOFF</text>
            <text x="54" y="124" fontSize="9" fontFamily="monospace" fill={INK_SUBTLE}>Lossless Parser</text>

            <line x1="188" y1="88" x2="238" y2="88" stroke={ACCENT} strokeWidth="1.5" />
            <polygon points="236,83 246,88 236,93" fill={ACCENT} />

            {/* Preserved tables grid */}
            <rect x="252" y="30" width="166" height="32" fill="var(--color-surface-panel)" stroke={ACCENT} strokeOpacity="0.55" />
            <text x="264" y="50" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>glyf / CFF Outlines</text>

            <rect x="252" y="72" width="166" height="32" fill="var(--color-surface-panel)" stroke={ACCENT} strokeOpacity="0.55" />
            <text x="264" y="92" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>GSUB init/medi/fina/rlig</text>

            <rect x="252" y="114" width="166" height="32" fill="var(--color-surface-panel)" stroke={ACCENT} strokeOpacity="0.55" />
            <text x="264" y="134" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>GPOS Anchors + Kerning</text>

            <line x1="422" y1="88" x2="462" y2="88" stroke={ACCENT} strokeWidth="1.5" />
            <polygon points="460,83 470,88 460,93" fill={ACCENT} />

            <rect x="474" y="34" width="128" height="108" fill="var(--color-surface-panel)" stroke="currentColor" strokeOpacity="0.22" />
            <text x="486" y="56" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>EDITABLE PROJECT</text>
            <text x="486" y="80" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>+ Fix Missing Slots</text>
            <text x="486" y="98" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>+ Merge Latin</text>
            <text x="486" y="116" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>+ Snapshot Backup</text>
          </g>
        )}

        {kind === 'arabic_joining_components' && (
          <g>
            {/* 4 Positional boxes RTL */}
            {[
              { x: 468, label: 'INIT (بداية)', glyph: 'بـ', accent: true },
              { x: 342, label: 'MEDI (وسط)', glyph: 'ـبـ', accent: true },
              { x: 216, label: 'FINA (نهاية)', glyph: 'ـب', accent: false },
              { x: 90, label: 'ISOL (منفصل)', glyph: 'ب', accent: false },
            ].map((cell) => (
              <g key={cell.label}>
                <rect
                  x={cell.x}
                  y="32"
                  width="106"
                  height="96"
                  fill="var(--color-surface-panel)"
                  stroke={cell.accent ? ACCENT : 'currentColor'}
                  strokeOpacity={cell.accent ? '0.6' : '0.18'}
                />
                <line x1={cell.x + 10} y1="98" x2={cell.x + 96} y2="98" stroke={ACCENT} strokeOpacity="0.3" />
                <text
                  x={cell.x + 53}
                  y="95"
                  textAnchor="middle"
                  fontFamily='"Cairo", sans-serif'
                  fontSize="38"
                  fontWeight="700"
                  fill={INK_BRIGHT}
                >
                  {cell.glyph}
                </text>
                <text x={cell.x + 53} y="148" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>
                  {cell.label}
                </text>
              </g>
            ))}
            {/* Connecting seam highlights */}
            <line x1="468" y1="92" x2="448" y2="92" stroke={ACCENT} strokeWidth="2.5" />
            <line x1="342" y1="92" x2="322" y2="92" stroke={ACCENT} strokeWidth="2.5" />
            <text x="320" y="20" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>
              SHARED DOT COMPONENTS · RTL JOINING · MANDATORY LAM-ALEF (rlig)
            </text>
          </g>
        )}

        {kind === 'gpos_anchors' && (
          <g>
            <line x1="40" y1="126" x2="600" y2="126" stroke={ACCENT} strokeOpacity="0.4" />
            {/* Base letter + top/bottom anchors */}
            <text x="172" y="122" textAnchor="middle" fontFamily='"Cairo", sans-serif' fontSize="72" fontWeight="700" fill={INK_BRIGHT}>
              ب
            </text>
            {/* Top anchor diamond */}
            <polygon points="172,50 178,56 172,62 166,56" fill={ACCENT} />
            <line x1="172" y1="30" x2="172" y2="50" stroke={ACCENT} strokeDasharray="2 2" />
            <text x="172" y="24" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>top (MarkToBase)</text>
            {/* Bottom anchor diamond */}
            <polygon points="172,140 178,146 172,152 166,146" fill={INFO} />
            <text x="172" y="166" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={INFO}>bottom</text>

            {/* MarkToMark Shadda stack */}
            <text x="336" y="122" textAnchor="middle" fontFamily='"Cairo", sans-serif' fontSize="72" fontWeight="700" fill={INK_BRIGHT}>
              سّ
            </text>
            <polygon points="336,44 342,50 336,56 330,50" fill={WARN} />
            <text x="336" y="24" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={WARN}>mkmk (Shadda + Mark)</text>

            {/* MarkToLigature Lam-Alef dual component anchors */}
            <text x="496" y="122" textAnchor="middle" fontFamily='"Cairo", sans-serif' fontSize="72" fontWeight="700" fill={INK_BRIGHT}>
              لا
            </text>
            <polygon points="512,48 518,54 512,60 506,54" fill={ACCENT} />
            <polygon points="480,48 486,54 480,60 474,54" fill={INFO} />
            <text x="496" y="24" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>MarkToLigature (0 · 1)</text>
          </g>
        )}

        {kind === 'metrics_kerning' && (
          <g>
            <line x1="40" y1="126" x2="600" y2="126" stroke={ACCENT} strokeOpacity="0.45" />
            {/* Sidebearing zones */}
            <rect x="448" y="34" width="32" height="106" fill={INFO} fillOpacity="0.14" stroke={INFO} strokeOpacity="0.4" />
            <rect x="338" y="34" width="28" height="106" fill={WARN} fillOpacity="0.16" stroke={WARN} strokeOpacity="0.45" />
            <rect x="242" y="34" width="32" height="106" fill={INFO} fillOpacity="0.14" stroke={INFO} strokeOpacity="0.4" />

            <text x="404" y="124" textAnchor="middle" fontFamily='"Cairo", sans-serif' fontSize="68" fontWeight="700" fill={INK_BRIGHT}>
              ر
            </text>
            <text x="306" y="124" textAnchor="middle" fontFamily='"Cairo", sans-serif' fontSize="68" fontWeight="700" fill={INK_BRIGHT}>
              ا
            </text>

            <text x="464" y="25" textAnchor="middle" fontSize="9" fontFamily="monospace" fill={INFO}>RSB</text>
            <text x="352" y="25" textAnchor="middle" fontSize="9" fontFamily="monospace" fill={WARN}>KERN -45u</text>
            <text x="258" y="25" textAnchor="middle" fontSize="9" fontFamily="monospace" fill={INFO}>LSB</text>

            {/* Left callout */}
            <rect x="42" y="42" width="166" height="90" fill="var(--color-surface-panel)" stroke="currentColor" strokeOpacity="0.18" />
            <text x="54" y="64" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>RTL CLASS KERNING</text>
            <text x="54" y="84" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>@reh_group + @alef</text>
            <text x="54" y="102" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>Linked Sidebearings</text>
            <text x="54" y="120" fontSize="9" fontFamily="monospace" fill={INK_SUBTLE}>GPOS kern Lookup</text>
          </g>
        )}

        {kind === 'variable_masters' && (
          <g>
            {/* Axis bar */}
            <line x1="76" y1="142" x2="564" y2="142" stroke={ACCENT} strokeWidth="2" />
            <rect x="72" y="137" width="10" height="10" fill={INK_BRIGHT} />
            <rect x="315" y="137" width="10" height="10" fill={ACCENT} />
            <rect x="558" y="137" width="10" height="10" fill={INK_BRIGHT} />

            {/* Light, Medium (interpolated), Bold */}
            <text x="120" y="106" textAnchor="middle" fontFamily='"Cairo", sans-serif' fontSize="64" fontWeight="300" fill={INK_MUTED}>
              محارف
            </text>
            <text x="320" y="106" textAnchor="middle" fontFamily='"Cairo", sans-serif' fontSize="64" fontWeight="500" fill={ACCENT}>
              محارف
            </text>
            <text x="520" y="106" textAnchor="middle" fontFamily='"Cairo", sans-serif' fontSize="64" fontWeight="800" fill={INK_BRIGHT}>
              محارف
            </text>

            <text x="76" y="164" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>wght 300</text>
            <text x="320" y="164" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>INTERPOLATED 550</text>
            <text x="564" y="164" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>wght 900</text>
            <text x="320" y="24" textAnchor="middle" fontSize="9.5" fontFamily="monospace" fill={INFO}>
              4 VARIABLE AXES · wght (300–900) · CNTR · wdth · KASH (fvar / STAT / gvar)
            </text>
          </g>
        )}

        {kind === 'harfbuzz_preview' && (
          <g>
            {/* Waterfall rows */}
            <text x="598" y="54" textAnchor="end" fontFamily='"Cairo", sans-serif' fontSize="34" fontWeight="700" fill={INK_BRIGHT}>
              بِسْمِ اللّٰهِ — تَجْرِبَةُ الْخَطِّ الْعَرَبِيِّ
            </text>
            <text x="598" y="92" textAnchor="end" fontFamily='"Cairo", sans-serif' fontSize="22" fontWeight="600" fill={INK_MUTED}>
              الربط السياقي والتراكيب والتشكيل والكشيدة — 1234567890
            </text>
            <text x="598" y="122" textAnchor="end" fontFamily='"Cairo", sans-serif' fontSize="14" fontWeight="400" fill={INK_SUBTLE}>
              مختبر الأحجام الصغيرة للواجهات والنصوص التحريرية الدقيقة (14px · HarfBuzz WASM)
            </text>

            {/* Active feature tags schematic */}
            <line x1="40" y1="138" x2="600" y2="138" stroke="currentColor" strokeOpacity="0.12" />
            <text x="44" y="158" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>
              HARFBUZZ WASM · calt · clig · rlig · liga · mark · mkmk · kern
            </text>
            <text x="596" y="158" textAnchor="end" fontSize="9.5" fontFamily="monospace" fill={INFO}>
              KASHIDA 1×/2×/3×
            </text>
          </g>
        )}

        {kind === 'commercial_export' && (
          <g>
            {/* Audit gate */}
            <rect x="38" y="36" width="146" height="104" fill="var(--color-surface-panel)" stroke={ACCENT} strokeOpacity="0.55" />
            <text x="50" y="56" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>01 QA AUDIT</text>
            <text x="50" y="78" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>Outlines Closed</text>
            <text x="50" y="96" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>Remove Overlaps</text>
            <text x="50" y="114" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>GSUB / GPOS Valid</text>

            <line x1="188" y1="88" x2="232" y2="88" stroke={ACCENT} strokeWidth="1.5" />
            <polygon points="230,83 240,88 230,93" fill={ACCENT} />

            {/* Foundry Stamp */}
            <rect x="244" y="36" width="154" height="104" fill="var(--color-surface-panel)" stroke="currentColor" strokeOpacity="0.22" />
            <text x="256" y="56" fontSize="9.5" fontFamily="monospace" fill={INFO}>02 FOUNDRY STAMP</text>
            <text x="256" y="78" fontSize="9.5" fontFamily="monospace" fill={INK_BRIGHT}>Non-Destructive</text>
            <text x="256" y="96" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>NameIDs 0/7/8/9/13</text>
            <text x="256" y="114" fontSize="9.5" fontFamily="monospace" fill={INK_MUTED}>OS/2 Vendor + fsType</text>

            <line x1="402" y1="88" x2="446" y2="88" stroke={ACCENT} strokeWidth="1.5" />
            <polygon points="444,83 454,88 444,93" fill={ACCENT} />

            {/* Deliverables */}
            <rect x="458" y="36" width="144" height="104" fill="var(--color-surface-panel)" stroke={ACCENT} strokeOpacity="0.7" />
            <text x="470" y="56" fontSize="9.5" fontFamily="monospace" fill={ACCENT}>03 RELEASE FILES</text>
            <text x="470" y="78" fontSize="10" fontFamily="monospace" fill={INK_BRIGHT}>.OTF · .TTF · VF</text>
            <text x="470" y="96" fontSize="10" fontFamily="monospace" fill={INK_BRIGHT}>.WOFF2 + CSS ZIP</text>
            <text x="470" y="114" fontSize="10" fontFamily="monospace" fill={INK_MUTED}>.mft · UFO v3</text>
          </g>
        )}
      </svg>
    </div>
  );
}
