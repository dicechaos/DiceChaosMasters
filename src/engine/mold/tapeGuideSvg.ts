import type { DiceProjectState, MoldLayoutSolution, Vec2 } from '../../types/dice';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmt(n: number): string {
  return n.toFixed(2);
}

function pointsToSvgPath(pts: Vec2[], cx: number, cy: number): string {
  if (pts.length === 0) return '';
  return (
    pts
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${fmt(cx + x)},${fmt(cy - y)}`)
      .join(' ') + ' Z'
  );
}

/**
 * Generates a true-scale 1:1 millimeter SVG Tape Placement Guide.
 * Print at 100% / Actual Size, verify the 50 mm scale bar with calipers,
 * lay clear packing tape sticky-side-up over the sheet, place each die onto
 * its labeled footprint, and align the 3D-printed frame directly onto the keys.
 */
export function generateTapePlacementGuideSvg(
  project: DiceProjectState,
  layout: MoldLayoutSolution,
): string {
  const isRound =
    layout.housingShape === 'round_cylinder' || layout.housingShape === 'single_die_cup';
  const spanW = isRound ? layout.outerDiameterMm : layout.outerWidthMm;
  const spanH = isRound ? layout.outerDiameterMm : layout.outerDepthMm;

  const marginX = 22;
  const headerH = 22;
  const footerH = 34;
  const pageW = Math.max(150, Math.ceil(spanW + marginX * 2));
  const pageH = Math.max(170, Math.ceil(spanH + headerH + footerH + 14));
  const cx = pageW * 0.5;
  const cy = headerH + spanH * 0.5 + 6;

  const lines: string[] = [];
  lines.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${pageW}mm" height="${pageH}mm" viewBox="0 0 ${pageW} ${pageH}">`,
  );
  lines.push(
    `  <title>${escapeXml(project.setName)} — 1:1 Tape Placement Guide</title>`,
  );
  lines.push(`  <defs>`);
  lines.push(`    <style>`);
  lines.push(`      text { font-family: Arial, Helvetica, sans-serif; fill: #0f172a; }`);
  lines.push(`      .title { font-size: 4.4px; font-weight: 700; }`);
  lines.push(`      .sub { font-size: 2.8px; fill: #475569; }`);
  lines.push(`      .die-label { font-size: 3.1px; font-weight: 700; text-anchor: middle; }`);
  lines.push(`      .face-label { font-size: 2.2px; fill: #334155; text-anchor: middle; }`);
  lines.push(`      .key-label { font-size: 2.2px; font-weight: 700; fill: #991b1b; text-anchor: middle; }`);
  lines.push(`      .ruler-label { font-size: 2.4px; font-weight: 700; fill: #0f172a; }`);
  lines.push(`    </style>`);
  lines.push(`  </defs>`);

  // Crisp white print background
  lines.push(`  <rect x="0" y="0" width="${pageW}" height="${pageH}" fill="#ffffff"/>`);

  // Header
  const dimText = isRound
    ? `Ø${layout.outerDiameterMm.toFixed(1)} × ${layout.totalHeightMm.toFixed(1)} mm`
    : `${layout.outerWidthMm.toFixed(1)} × ${layout.outerDepthMm.toFixed(1)} × ${layout.totalHeightMm.toFixed(1)} mm`;
  lines.push(
    `  <text x="${marginX}" y="9.5" class="title">${escapeXml(project.setName)} — 1:1 Mold Tape Placement Guide</text>`,
  );
  lines.push(
    `  <text x="${marginX}" y="14.2" class="sub">Frame: ${dimText} · Wall: ${layout.wallThicknessMm.toFixed(1)} mm · Tape-Down Face: ${escapeXml(project.moldFrame.tapeFaceMode.toUpperCase())} · Print at 100% / Actual Size</text>`,
  );

  // Subtle center crosshairs
  lines.push(
    `  <line x1="${fmt(cx - spanW * 0.5 - 6)}" y1="${fmt(cy)}" x2="${fmt(cx + spanW * 0.5 + 6)}" y2="${fmt(cy)}" stroke="#cbd5e1" stroke-width="0.2" stroke-dasharray="2 2"/>`,
  );
  lines.push(
    `  <line x1="${fmt(cx)}" y1="${fmt(cy - spanH * 0.5 - 6)}" x2="${fmt(cx)}" y2="${fmt(cy + spanH * 0.5 + 6)}" stroke="#cbd5e1" stroke-width="0.2" stroke-dasharray="2 2"/>`,
  );

  // Outer & Inner Housing Outlines + Shaded 360° Lock-Ring Zone
  if (isRound) {
    const outerR = layout.outerDiameterMm * 0.5;
    const innerR = layout.innerDiameterMm * 0.5;
    const ringInnerR = layout.lockRingInnerDiameterMm * 0.5;

    if (project.moldFrame.enableLockRing) {
      // Shaded annular ring between innerR and ringInnerR
      const midR = (innerR + ringInnerR) * 0.5;
      const strokeW = Math.max(0.2, innerR - ringInnerR);
      lines.push(
        `  <circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(midR)}" fill="none" stroke="#e2e8f0" stroke-width="${fmt(strokeW)}"/>`,
      );
      lines.push(
        `  <circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(ringInnerR)}" fill="none" stroke="#64748b" stroke-width="0.25" stroke-dasharray="1.8 1.2"/>`,
      );
    }

    lines.push(
      `  <circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(outerR)}" fill="none" stroke="#0f172a" stroke-width="0.45"/>`,
    );
    lines.push(
      `  <circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(innerR)}" fill="none" stroke="#334155" stroke-width="0.25" stroke-dasharray="2.5 1.5"/>`,
    );
  } else {
    const drawRoundedRect = (w: number, h: number, r: number, attrs: string) =>
      `  <rect x="${fmt(cx - w * 0.5)}" y="${fmt(cy - h * 0.5)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(r)}" ry="${fmt(r)}" ${attrs}/>`;

    const innerCornerR = Math.max(1, layout.cornerRadiusMm - layout.wallThicknessMm);
    if (project.moldFrame.enableLockRing) {
      const rw = project.moldFrame.lockRingWidthMm;
      lines.push(
        drawRoundedRect(
          layout.innerWidthMm,
          layout.innerDepthMm,
          innerCornerR,
          `fill="#e2e8f0" stroke="none"`,
        ),
      );
      lines.push(
        drawRoundedRect(
          Math.max(8, layout.innerWidthMm - 2 * rw),
          Math.max(8, layout.innerDepthMm - 2 * rw),
          Math.max(1, innerCornerR - rw),
          `fill="#ffffff" stroke="#64748b" stroke-width="0.25" stroke-dasharray="1.8 1.2"`,
        ),
      );
    }

    lines.push(
      drawRoundedRect(
        layout.outerWidthMm,
        layout.outerDepthMm,
        layout.cornerRadiusMm,
        `fill="none" stroke="#0f172a" stroke-width="0.45"`,
      ),
    );
    lines.push(
      drawRoundedRect(
        layout.innerWidthMm,
        layout.innerDepthMm,
        innerCornerR,
        `fill="none" stroke="#334155" stroke-width="0.25" stroke-dasharray="2.5 1.5"`,
      ),
    );
  }

  // Asymmetric Registration Key Silhouettes
  for (const key of layout.keyFootprints) {
    const d = pointsToSvgPath(key.polygon2D, cx, cy);
    lines.push(
      `  <path d="${d}" fill="#fecaca" fill-opacity="0.72" stroke="#b91c1c" stroke-width="0.35"/>`,
    );
    let kx = 0;
    let ky = 0;
    for (const [px, py] of key.polygon2D) {
      kx += px;
      ky += py;
    }
    if (key.polygon2D.length > 0) {
      kx /= key.polygon2D.length;
      ky /= key.polygon2D.length;
      lines.push(
        `  <text x="${fmt(cx + kx)}" y="${fmt(cy - ky + 0.8)}" class="key-label">${escapeXml(key.label.split('·')[0].trim())}</text>`,
      );
    }
  }

  // External Master-Key Alignment Index Marker (90° / Top)
  if (project.moldFrame.enableAlignmentIndex) {
    const topOuterY = cy - spanH * 0.5;
    lines.push(
      `  <polygon points="${fmt(cx)},${fmt(topOuterY - 0.6)} ${fmt(cx - 2.4)},${fmt(topOuterY - 4.0)} ${fmt(cx + 2.4)},${fmt(topOuterY - 4.0)}" fill="#b91c1c"/>`,
    );
    lines.push(
      `  <text x="${fmt(cx)}" y="${fmt(topOuterY - 5.2)}" class="key-label">INDEX (90°)</text>`,
    );
  }

  // Radial Resin-Escape Vent Indicators across Lock-Ring
  if (project.moldFrame.enableResinReliefVents && project.moldFrame.enableLockRing && isRound) {
    const rIn = layout.lockRingInnerDiameterMm * 0.5;
    const rOut = layout.innerDiameterMm * 0.5;
    for (const deg of [30, 152, 266, 356]) {
      const rad = (deg * Math.PI) / 180;
      const x1 = cx + rIn * Math.cos(rad);
      const y1 = cy - rIn * Math.sin(rad);
      const x2 = cx + rOut * Math.cos(rad);
      const y2 = cy - rOut * Math.sin(rad);
      lines.push(
        `  <line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="#0284c7" stroke-width="0.65" stroke-linecap="round"/>`,
      );
    }
  }

  // Exact 1:1 Die Hull Footprints
  for (const die of layout.placedDice) {
    const fill =
      die.status === 'collision'
        ? '#fee2e2'
        : die.status === 'tight'
          ? '#fef3c7'
          : '#eff6ff';
    const stroke =
      die.status === 'collision'
        ? '#dc2626'
        : die.status === 'tight'
          ? '#d97706'
          : '#1d4ed8';

    const d = pointsToSvgPath(die.worldHull2D, cx, cy);
    lines.push(`  <path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="0.4"/>`);
    const dx = cx + die.xMm;
    const dy = cy - die.yMm;
    lines.push(`  <circle cx="${fmt(dx)}" cy="${fmt(dy)}" r="0.6" fill="${stroke}"/>`);
    lines.push(
      `  <text x="${fmt(dx)}" y="${fmt(dy - 1.2)}" class="die-label">${escapeXml(die.shortTag)}</text>`,
    );
    lines.push(
      `  <text x="${fmt(dx)}" y="${fmt(dy + 2.8)}" class="face-label">Face ${escapeXml(die.restingFaceLabel)} ↓</text>`,
    );
  }

  // 50 mm Printer Calibration Scale Bar
  const rulerY = pageH - footerH + 8;
  const rulerX = marginX;
  lines.push(`  <g id="scale-bar-50mm">`);
  lines.push(
    `    <rect x="${fmt(rulerX)}" y="${fmt(rulerY)}" width="50.00" height="3.20" fill="none" stroke="#0f172a" stroke-width="0.35"/>`,
  );
  for (let i = 0; i < 5; i++) {
    if (i % 2 === 0) {
      lines.push(
        `    <rect x="${fmt(rulerX + i * 10)}" y="${fmt(rulerY)}" width="10.00" height="3.20" fill="#0f172a"/>`,
      );
    }
    lines.push(
      `    <text x="${fmt(rulerX + i * 10)}" y="${fmt(rulerY - 1.0)}" class="ruler-label">${i * 10}</text>`,
    );
  }
  lines.push(
    `    <text x="${fmt(rulerX + 50)}" y="${fmt(rulerY - 1.0)}" class="ruler-label">50 mm</text>`,
  );
  lines.push(
    `    <text x="${fmt(rulerX)}" y="${fmt(rulerY + 6.4)}" class="sub">CALIPER CHECK: Verify this bar measures exactly 50.00 mm before taping.</text>`,
  );
  lines.push(`  </g>`);

  // Silicone Pour Recipe Summary Footer
  const s = layout.silicone;
  const recipeY = pageH - 11.5;
  lines.push(
    `  <text x="${marginX}" y="${fmt(recipeY)}" class="ruler-label">Silicone Recipe (${project.moldFrame.siliconeDensityGPerMl.toFixed(2)} g/mL): Base ${s.baseMl.toFixed(0)} mL (${s.baseG.toFixed(0)} g) · Cap ${s.capMl.toFixed(0)} mL (${s.capG.toFixed(0)} g) · Total ${s.totalMl.toFixed(0)} mL (${s.totalG.toFixed(0)} g · 1:1 = ${s.partAG.toFixed(0)} g A + ${s.partBG.toFixed(0)} g B)</text>`,
  );
  lines.push(
    `  <text x="${marginX}" y="${fmt(recipeY + 4.4)}" class="sub">Base Pour Depth: ${layout.basePourHeightMm.toFixed(1)} mm · Cap Thickness: ${layout.capThicknessMm.toFixed(1)} mm · Min Wall Gap: ${layout.minClearanceMm.toFixed(1)} mm · Generated by Dice Chaos Masters (dicechaos.com)</text>`,
  );

  lines.push(`</svg>`);
  return lines.join('\n');
}
