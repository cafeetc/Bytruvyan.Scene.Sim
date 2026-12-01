import { SALOON_POSTER_DATA_URL, SALOON_VIDEO_DATA_URL } from '../saloonMedia';
import type { RigBridge } from './initCoreEngine';

export interface PosePinTarget {
  x: number;
  y: number;
}

export interface RigSnapshot {
  version: number;
  rig: string;
  pose: {
    angles: Record<string, number>;
    bodyAngle: number;
    pin: {
      id: string;
      target: PosePinTarget;
    };
    elbows: { R: boolean; L: boolean };
    hinges?: Record<string, boolean>;
    legBounds: Record<string, [number, number]>;
    thumbOffsets: { R: number; L: number };
    fk?: Record<string, number>;
    ik?: Record<string, number>;
    memory: unknown;
  };
  profile: unknown;
}

export interface ContactPoint {
  id: string;
  x: number;
  y: number;
}

export type FrameRole = 'true' | 'false' | 'neutral';

export interface FrameEntry {
  role: FrameRole;
  state: RigSnapshot;
  contacts?: ContactPoint[];
  held?: boolean;
}

export interface TakeSample {
  frame: number;
  state: RigSnapshot;
  contacts: ContactPoint[];
  observedMs: number;
  held: boolean;
}

export interface TakeEvent {
  type: 'down' | 'move' | 'up';
  frame: number;
  ms: number;
  x: number;
  y: number;
  joint?: string | null;
}

export interface TakeEntry {
  name: string;
  fps: number;
  start: number;
  started: number;
  samples: TakeSample[];
  events: TakeEvent[];
}

export interface StageConfig {
  start: number;
  end: number;
  bar: number;
  floor: number;
  towel: [number, number, number, number];
  title: string;
  notes: string;
}

export interface SaloonProject {
  schema: string;
  revision: string;
  fps: number;
  loop: boolean;
  interpolate?: boolean;
  frames: FrameEntry[];
  takes: TakeEntry[];
  stage: StageConfig & { saloon: boolean; grayscale?: boolean | 'false-gray' | 'full-gray' | 'color' };
  source: string;
}

export interface SaloonCheckResult {
  name: string;
  pass: boolean;
  error?: string;
}

declare global {
  interface Window {
    SaloonPerformance?: {
      readonly project: SaloonProject;
      checks: () => SaloonCheckResult[];
      load: (v: unknown) => void;
      record: () => void;
      stopRecord: () => void;
      applyTake: () => void;
      showFrame: (i: number) => void;
      play: () => void;
      stopPlay: () => void;
      step: (dir: number) => void;
      capture: (role?: FrameRole) => void;
      revision: string;
    };
    PerpetualFK?: {
      contacts: () => ContactPoint[];
      clean: () => unknown;
      read: () => unknown;
      stance: (dx: number, dy: number) => boolean;
    };
  }
}

let initialized = false;

export function initSaloonPerformance(bridge: RigBridge): void {
  if (initialized) return;
  initialized = true;

  const { aa, sa, ua, La, p, pelvisWorld, MechanicalCompass } = bridge;

  const $el = <T extends Element = HTMLElement>(id: string): T => {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing element #${id}`);
    return el as unknown as T;
  };
  const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

  const revision = 'PerpetualContactTravel-e28643152551';
  const schema = 'bytruvyan.performance/1';
  const maxFrames = 240;
  const stage = $el<SVGSVGElement>('stage');
  const stageWrap = $el<HTMLElement>('stage-wrap');
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const clampP = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
  const diff = (a: number, b: number) => ((b - a + 540) % 360) - 180;
  const fresh = (): RigSnapshot => copy(aa());

  let frames: FrameEntry[] = [];
  let takes: TakeEntry[] = [];
  let cursor = 0;
  const historyP: Array<{ frames: FrameEntry[]; takes: TakeEntry[]; cursor: number; interpolate: boolean }> = [];
  let redoP: Array<{ frames: FrameEntry[]; takes: TakeEntry[]; cursor: number; interpolate: boolean }> = [];
  let recording: TakeEntry | null = null;
  let recordArmed = false;
  let playing = false;
  let startTime = 0;
  let startFrame = 0;
  let raf = 0;
  let preview: FrameEntry[] | null = null;
  let onion = false;
  let marks = false;
  let saloon = false;
  type GrayscaleFilterMode = 'false-gray' | 'full-gray' | 'color';
  let grayscaleMode: GrayscaleFilterMode = 'false-gray';
  let customMediaUrl: string | null = null;
  let customMediaKind: 'default' | 'image' | 'video' = 'default';
  let customVideoDuration: number | null = null;
  let lastPaint = -1;
  let frameClickState: { index: number; count: number; lastTime: number; timer: number } | null = null;
  const CLICK_WINDOW_MS = 260;

  type Rgb = [number, number, number];
  interface StagePalette {
    bg: Rgb;
    surface: Rgb;
    line: Rgb;
    border: Rgb;
    active: Rgb;
    accent: Rgb;
    fg: Rgb;
    muted: Rgb;
    keyTrue: Rgb;
    keyFalse: Rgb;
    keyNeutral: Rgb;
    rec: Rgb;
    error: Rgb;
  }

  const BLANK_PALETTE: StagePalette = {
    bg: [22, 0, 30],
    surface: [50, 24, 60],
    line: [83, 54, 93],
    border: [117, 85, 128],
    active: [101, 65, 112],
    accent: [152, 115, 177],
    fg: [245, 235, 247],
    muted: [214, 193, 222],
    keyTrue: [167, 125, 204],
    keyFalse: [131, 167, 116],
    keyNeutral: [148, 142, 152],
    rec: [140, 52, 72],
    error: [255, 185, 178],
  };

  let detectedMediaPalette: StagePalette = BLANK_PALETTE;

  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  const lumOf = ([r, g, b]: Rgb) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const grayOf = (c: Rgb): Rgb => {
    const g = lumOf(c) * 255;
    return [g, g, g];
  };
  const scaleToLum = (c: Rgb, targetLum: number): Rgb => {
    const l = Math.max(0.02, lumOf(c));
    const f = targetLum / l;
    if (f <= 1) return [c[0] * f, c[1] * f, c[2] * f];
    const t = Math.min(1, (targetLum - l) / Math.max(0.01, 1 - l));
    return mixRgb(c, [255, 255, 255], t);
  };
  const rgbHex = (c: Rgb) =>
    `#${c.map((v) => clampByte(v).toString(16).padStart(2, '0')).join('')}`;

  function buildPaletteFromSwatches(dark: Rgb, mid: Rgb, accent: Rgb, light: Rgb): StagePalette {
    const bg = scaleToLum(mixRgb(dark, [14, 14, 14], 0.35), 0.1);
    const surface = scaleToLum(mixRgb(mid, accent, 0.2), 0.19);
    const line = scaleToLum(mixRgb(mid, accent, 0.35), 0.3);
    const border = scaleToLum(mixRgb(mid, accent, 0.5), 0.42);
    const active = scaleToLum(mixRgb(accent, mid, 0.25), 0.34);
    const accentC = scaleToLum(accent, 0.56);
    const fg = scaleToLum(mixRgb(light, [255, 255, 255], 0.65), 0.93);
    const muted = scaleToLum(mixRgb(light, accent, 0.22), 0.75);
    return {
      bg,
      surface,
      line,
      border,
      active,
      accent: accentC,
      fg,
      muted,
      keyTrue: scaleToLum(mixRgb(accent, light, 0.35), 0.66),
      keyFalse: scaleToLum(mixRgb(mid, [110, 175, 120], 0.45), 0.58),
      keyNeutral: scaleToLum(mid, 0.48),
      rec: mixRgb([145, 48, 58], bg, 0.18),
      error: [255, 185, 178],
    };
  }

  const paletteCanvas = document.createElement('canvas');
  paletteCanvas.width = 32;
  paletteCanvas.height = 32;
  const paletteCtx = paletteCanvas.getContext('2d', { willReadFrequently: true });

  function extractMediaPalette(source: HTMLImageElement | HTMLVideoElement): StagePalette | null {
    if (!paletteCtx) return null;
    try {
      paletteCtx.clearRect(0, 0, 32, 32);
      paletteCtx.drawImage(source, 0, 0, 32, 32);
      const { data } = paletteCtx.getImageData(0, 0, 32, 32);
      let mr = 0, mg = 0, mb = 0, mc = 0;
      let dr = 0, dg = 0, db = 0, dc = 0;
      let lr = 0, lg = 0, lb = 0, lc = 0;
      let ar = 0, ag = 0, ab = 0, aw = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 16) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        const sat = mx > 0 ? (mx - mn) / mx : 0;
        mr += r; mg += g; mb += b; mc++;
        if (lum < 0.38) {
          dr += r; dg += g; db += b; dc++;
        } else if (lum > 0.62) {
          lr += r; lg += g; lb += b; lc++;
        }
        const weight = (0.15 + sat * 3.0) * (1 - Math.abs(lum - 0.5) * 0.7);
        ar += r * weight; ag += g * weight; ab += b * weight; aw += weight;
      }
      if (!mc) return null;
      const mean: Rgb = [mr / mc, mg / mc, mb / mc];
      const dark: Rgb = dc ? [dr / dc, dg / dc, db / dc] : scaleToLum(mean, 0.18);
      const light: Rgb = lc ? [lr / lc, lg / lc, lb / lc] : scaleToLum(mean, 0.85);
      const accent: Rgb = aw ? [ar / aw, ag / aw, ab / aw] : mean;
      return buildPaletteFromSwatches(dark, mean, accent, light);
    } catch {
      return null;
    }
  }

  function applyMenuPalette() {
    const base = saloon ? detectedMediaPalette : BLANK_PALETTE;
    const isGray = grayscaleMode !== 'color';
    const isFalseGray = grayscaleMode === 'false-gray';
    const tone = (c: Rgb) => rgbHex(isGray ? grayOf(c) : c);
    const panelBg = mixRgb([250, 248, 243], base.accent, 0.07);
    const panelSurface = mixRgb([238, 234, 229], base.surface, 0.09);
    const panelFg = scaleToLum(mixRgb([22, 22, 24], base.bg, 0.7), 0.08);
    const panelMuted = scaleToLum(mixRgb([92, 92, 96], base.active, 0.35), 0.34);
    const panelBorder = mixRgb([184, 178, 184], base.border, 0.42);
    const s = document.body.style;
    s.setProperty('--menu-bg', tone(base.bg));
    s.setProperty('--menu-surface', tone(base.surface));
    s.setProperty('--menu-line', tone(base.line));
    s.setProperty('--menu-border', tone(base.border));
    s.setProperty('--menu-active', tone(base.active));
    s.setProperty('--menu-accent', isFalseGray ? '#6f6477' : tone(base.accent));
    s.setProperty('--menu-accent-border', isFalseGray ? '#7c7285' : tone(mixRgb(base.border, base.fg, 0.35)));
    s.setProperty('--menu-fg', tone(base.fg));
    s.setProperty('--menu-muted', tone(base.muted));
    s.setProperty('--key-true', isFalseGray ? '#6f6477' : tone(base.keyTrue));
    s.setProperty('--key-false', isFalseGray ? '#5b7264' : tone(base.keyFalse));
    s.setProperty('--key-neutral', tone(base.keyNeutral));
    s.setProperty('--menu-rec', isGray ? '#585858' : rgbHex(base.rec));
    s.setProperty('--menu-error', isGray ? '#e4e4e4' : rgbHex(base.error));
    s.setProperty('--panel-bg', tone(panelBg));
    s.setProperty('--panel-surface', tone(panelSurface));
    s.setProperty('--panel-fg', tone(panelFg));
    s.setProperty('--panel-muted', tone(panelMuted));
    s.setProperty('--panel-border', tone(panelBorder));
  }

  function refreshStagePalette() {
    if (saloon) {
      const src =
        customMediaKind === 'image'
          ? posterImg
          : vid.readyState >= 2 && !vid.error
          ? vid
          : posterImg;
      const extracted = extractMediaPalette(src);
      if (extracted) detectedMediaPalette = extracted;
    }
    applyMenuPalette();
  }

  function clearFrameClick() {
    if (frameClickState) {
      window.clearTimeout(frameClickState.timer);
      frameClickState = null;
    }
  }

  function dataUrlToBlobUrl(dataUrl: string): string {
    try {
      const comma = dataUrl.indexOf(',');
      if (comma < 0) return dataUrl;
      const header = dataUrl.slice(0, comma);
      const mime = header.match(/data:([^;]+)/)?.[1] || 'video/mp4';
      const bin = atob(dataUrl.slice(comma + 1));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return URL.createObjectURL(new Blob([bytes], { type: mime }));
    } catch {
      return dataUrl;
    }
  }

  const stageConfig: StageConfig = {
    start: 0,
    end: 0.9,
    bar: 215,
    floor: 416,
    towel: [192, 218, 102, 145],
    title: '',
    notes: '',
  };

  document.getElementById('saloon-layer')?.remove();
  const saloonLayer = document.createElement('div');
  saloonLayer.id = 'saloon-layer';
  saloonLayer.className = 'saloon-projection';
  saloonLayer.setAttribute('aria-hidden', 'true');

  const posterImg = document.createElement('img');
  posterImg.src = SALOON_POSTER_DATA_URL;
  posterImg.alt = '';
  posterImg.draggable = false;
  posterImg.addEventListener('load', () => {
    refreshStagePalette();
  });

  const vid = document.createElement('video');
  vid.setAttribute('playsinline', '');
  vid.playsInline = true;
  vid.setAttribute('muted', '');
  vid.muted = true;
  vid.preload = 'auto';
  vid.poster = SALOON_POSTER_DATA_URL;
  vid.style.opacity = '0';
  const defaultVidBlobUrl = dataUrlToBlobUrl(SALOON_VIDEO_DATA_URL);
  vid.src = defaultVidBlobUrl;

  const revealVideoFrame = () => {
    if (customMediaKind === 'image') return;
    if (vid.readyState >= 2 && !vid.error) {
      vid.style.opacity = '1';
      refreshStagePalette();
    }
  };
  vid.addEventListener('loadeddata', revealVideoFrame);
  vid.addEventListener('canplay', revealVideoFrame);
  vid.addEventListener('seeked', revealVideoFrame);

  saloonLayer.append(posterImg, vid);
  stageWrap.insertBefore(saloonLayer, stage);
  document.body.classList.add('false-grayscale');
  document.body.dataset.grayscaleMode = 'false-gray';
  applyMenuPalette();

  function syncStageLayer() {
    if (!saloon) return;
    const wrapRect = stageWrap.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) return;
    const vbX = 100;
    const vbY = 350;
    const vbW = 1448;
    const vbH = 1400;
    const scale = Math.min(stageRect.width / vbW, stageRect.height / vbH);
    const ox = stageRect.left - wrapRect.left + (stageRect.width - vbW * scale) / 2 - vbX * scale;
    const oy = stageRect.top - wrapRect.top + (stageRect.height - vbH * scale) / 2 - vbY * scale;
    saloonLayer.style.left = `${ox + -76 * scale}px`;
    saloonLayer.style.top = `${oy + 350 * scale}px`;
    saloonLayer.style.width = `${1800 * scale}px`;
    saloonLayer.style.height = `${1400 * scale}px`;
  }

  const stageResizeObserver = new ResizeObserver(syncStageLayer);
  stageResizeObserver.observe(stage);
  stageResizeObserver.observe(stageWrap);
  window.addEventListener('resize', syncStageLayer);
  syncStageLayer();

  const bodyGroup = $el<SVGGElement>('body');
  const annotations = document.createElementNS(SVG_NS, 'g');
  annotations.setAttribute('pointer-events', 'none');
  annotations.setAttribute('class', 'saloon-projection');
  stage.insertBefore(annotations, bodyGroup);

  const ghosts = document.createElementNS(SVG_NS, 'g');
  ghosts.setAttribute('class', 'pghost');
  stage.insertBefore(ghosts, bodyGroup);

  function message(s: string, err = false) {
    const msg = $el('pmessage');
    msg.textContent = s;
    msg.dataset.error = String(err);
  }

  function count() {
    return frames.length;
  }

  function fps() {
    return +$el<HTMLSelectElement>('pfps').value;
  }

  function rate() {
    return +$el<HTMLSelectElement>('prate').value;
  }

  function frame(s: RigSnapshot, role: FrameRole = 'neutral'): FrameEntry {
    return { role, state: copy(s) };
  }

  function validate(s: RigSnapshot, render = false) {
    const bad = ua(s);
    if (bad) throw Error(bad);
    sa(s, render);
    if (!La()) throw Error('Native FK invariant rejected pose');
  }

  function safeRestore(s: RigSnapshot): boolean {
    const old = fresh();
    try {
      validate(s, true);
      return true;
    } catch (e) {
      sa(old, true);
      message(e instanceof Error ? e.message : String(e), true);
      return false;
    }
  }

  function contacts(): ContactPoint[] {
    return copy(window.PerpetualFK?.contacts() ?? []);
  }

  function snapshotFrame() {
    const s = fresh();
    return { state: s, contacts: contacts() };
  }

  function current(): FrameEntry {
    return (preview || frames)[cursor];
  }

  function tweenEnabled() {
    return $el<HTMLInputElement>('ptween').checked;
  }

  function saveHistory() {
    historyP.push(copy({ frames, takes, cursor, interpolate: tweenEnabled() }));
    if (historyP.length > 30) historyP.shift();
    redoP = [];
  }

  function restoreHistory(
    from: Array<{ frames: FrameEntry[]; takes: TakeEntry[]; cursor: number; interpolate: boolean }>,
    to: Array<{ frames: FrameEntry[]; takes: TakeEntry[]; cursor: number; interpolate: boolean }>
  ) {
    clearFrameClick();
    if (recording || playing || !from.length) return;
    preview = null;
    to.push(copy({ frames, takes, cursor, interpolate: tweenEnabled() }));
    const h = from.pop()!;
    frames = h.frames;
    takes = h.takes;
    cursor = clampP(h.cursor, 0, count() - 1);
    $el<HTMLInputElement>('ptween').checked = h.interpolate !== false;
    showFrame(cursor);
    update();
  }

  function interpolate(
    a: RigSnapshot,
    b: RigSnapshot,
    u: number,
    aPelvis?: PosePinTarget,
    bPelvis?: PosePinTarget
  ): RigSnapshot {
    if (u <= 0 || JSON.stringify(a) === JSON.stringify(b)) return copy(a);
    if (u >= 1) return copy(b);
    if (a.pose.pin.id !== b.pose.pin.id && (!aPelvis || !bPelvis)) {
      return copy(u < 0.5 ? a : b);
    }
    const s = copy(u < 0.5 ? a : b);
    for (const k of Object.keys(s.pose.angles)) {
      const x = a.pose.angles[k];
      const y = b.pose.angles[k];
      s.pose.angles[k] = x === y ? x : p(x + diff(x, y) * u);
    }
    if (a.pose.fk || b.pose.fk) {
      s.pose.fk ??= {};
      for (const k of Object.keys(s.pose.angles)) {
        const fa = a.pose.fk?.[k] ?? a.pose.angles[k];
        const fb = b.pose.fk?.[k] ?? b.pose.angles[k];
        s.pose.fk[k] = fa === fb ? fa : p(fa + diff(fa, fb) * u);
      }
    }
    if (a.pose.ik || b.pose.ik) {
      s.pose.ik ??= {};
      for (const k of Object.keys(s.pose.angles)) {
        const ia = a.pose.ik?.[k] ?? 0;
        const ib = b.pose.ik?.[k] ?? 0;
        s.pose.ik[k] = ia === ib ? ia : ia + (ib - ia) * u;
      }
    }
    s.pose.bodyAngle =
      a.pose.bodyAngle === b.pose.bodyAngle
        ? a.pose.bodyAngle
        : p(a.pose.bodyAngle + diff(a.pose.bodyAngle, b.pose.bodyAngle) * u);
    for (const side of ['R', 'L'] as const) {
      const ta = a.pose.thumbOffsets?.[side] ?? 0;
      const tb = b.pose.thumbOffsets?.[side] ?? 0;
      s.pose.thumbOffsets[side] = Math.max(-0.75, Math.min(0.75, ta + (tb - ta) * u));
    }
    for (const k of Object.keys(s.pose.legBounds)) {
      const ba = a.pose.legBounds[k];
      const bb = b.pose.legBounds[k];
      if (ba && bb) {
        s.pose.legBounds[k] = [Math.min(ba[0], bb[0]), Math.max(ba[1], bb[1])];
      }
    }
    if (a.pose.pin.id === b.pose.pin.id) {
      for (const k of ['x', 'y'] as const) {
        s.pose.pin.target[k] = a.pose.pin.target[k] + (b.pose.pin.target[k] - a.pose.pin.target[k]) * u;
      }
    } else if (aPelvis && bPelvis) {
      s.pose.pin = {
        id: 'pelvis',
        target: {
          x: aPelvis.x + (bPelvis.x - aPelvis.x) * u,
          y: aPelvis.y + (bPelvis.y - aPelvis.y) * u,
        },
      };
    }
    return s;
  }

  function resolve(
    a: RigSnapshot,
    b: RigSnapshot,
    u: number
  ): { state: RigSnapshot; contacts?: ContactPoint[]; held?: boolean } {
    const old = fresh();
    try {
      validate(a, false);
      const aPelvis = pelvisWorld();
      validate(b, false);
      const bPelvis = pelvisWorld();
      const s = interpolate(a, b, u, aPelvis, bPelvis);
      validate(s, false);
      return { state: s, contacts: contacts() };
    } catch {
      const s = copy(u < 0.5 ? a : b);
      try {
        validate(s, false);
        return { state: s, contacts: contacts(), held: true };
      } catch {
        return { state: old, held: true };
      }
    } finally {
      sa(old, true);
    }
  }

  function rebuildNeutral() {
    const keys = frames.map((f, i) => (f.role !== 'neutral' ? i : -1)).filter((i) => i >= 0);
    if (!keys.length) return;
    const isLoop = $el<HTMLInputElement>('ploop').checked;
    const doTween = tweenEnabled();
    for (let i = 0; i < count(); i++) {
      if (frames[i].role !== 'neutral') continue;
      const prevKey = keys.filter((k) => k < i).at(-1);
      const nextKey = keys.find((k) => k > i);
      const a = prevKey ?? (isLoop ? keys.at(-1)! - count() : keys[0]);
      const b = nextKey ?? (isLoop ? count() + keys[0] : a);
      const l = frames[((a % count()) + count()) % count()];
      const h = frames[((b % count()) + count()) % count()];
      if (!doTween) {
        frames[i] = {
          state: copy(l.state),
          contacts: l.contacts ? copy(l.contacts) : undefined,
          role: 'neutral',
        };
      } else {
        frames[i] = { ...resolve(l.state, h.state, a === b ? 0 : (i - a) / (b - a)), role: 'neutral' };
      }
    }
  }

  function renderGhost() {
    ghosts.replaceChildren();
    if (!onion || playing || recording) return;
    const old = fresh();
    try {
      for (const i of [cursor - 1, cursor + 1]) {
        if (i < 0 || i >= count()) continue;
        validate((preview || frames)[i].state, true);
        const g = bodyGroup.cloneNode(true) as SVGGElement;
        g.removeAttribute('id');
        g.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
        g.setAttribute('opacity', '.18');
        g.setAttribute('pointer-events', 'none');
        g.querySelectorAll('[data-joint]').forEach((n) => n.removeAttribute('data-joint'));
        ghosts.append(g);
      }
    } catch {
      // ignore invalid ghost state
    } finally {
      sa(old, true);
    }
  }

  function projectionTime(i: number) {
    const d = stageConfig.end - stageConfig.start;
    return stageConfig.start + ((((i / fps()) % d) + d) % d);
  }

  function clampProjectionBounds() {
    if (!saloon || vid.readyState < 1) return;
    const maxT = Number.isFinite(vid.duration) ? Math.max(0, vid.duration - 0.025) : stageConfig.end;
    const outBound = Math.min(stageConfig.end, maxT);
    if (vid.currentTime >= outBound || vid.currentTime < stageConfig.start - 0.01) {
      try {
        vid.currentTime = Math.min(stageConfig.start, maxT);
      } catch {
        // ignore seek error before decode
      }
    }
    if ((playing || (recording && !recordArmed)) && rate() > 0 && vid.paused) {
      vid.playbackRate = Math.max(0.25, rate());
      vid.play().catch(() => {});
    }
  }

  function syncProjection(i: number, live = false) {
    if (!saloon) return;
    const time = projectionTime(i);
    if (vid.readyState >= 1) {
      const outOfBounds = vid.currentTime >= stageConfig.end - 0.005 || vid.currentTime < stageConfig.start - 0.005;
      if (!live || outOfBounds || Math.abs(vid.currentTime - time) > 0.13) {
        try {
          const maxT = Number.isFinite(vid.duration) ? Math.max(0, vid.duration - 0.025) : time;
          vid.currentTime = Math.min(time, maxT);
        } catch {
          // ignore seek failure
        }
      }
    }
  }

  function showFrame(i: number) {
    cursor = clampP(i, 0, count() - 1);
    if (!safeRestore(current().state)) return;
    syncProjection(cursor, playing || (!!recording && !recordArmed));
    renderGhost();
    update(false);
  }

  function updateToolbarStates() {
    const locked = playing || !!recording;
    $el<HTMLButtonElement>('pundo').disabled = locked || !historyP.length;
    $el<HTMLButtonElement>('predo').disabled = locked || !redoP.length;
    $el<HTMLButtonElement>('pdiscard').disabled = locked || !preview;
    $el<HTMLButtonElement>('pcommit').disabled = locked || !preview;
    $el<HTMLButtonElement>('papply').disabled = locked || !!preview || !takes.length;
    $el<HTMLButtonElement>('psmooth').disabled = locked || !!preview;
    $el<HTMLButtonElement>('pkey').disabled = locked || !!preview;
    $el<HTMLButtonElement>('pgreen').disabled = locked || !!preview;
    $el<HTMLInputElement>('ptween').disabled = locked || !!preview;
    $el<HTMLInputElement>('ploop').disabled = locked || !!preview;
    const rigActive = document.body.classList.contains('native-tools');
    $el('ptabpanel-anim').hidden = rigActive;
    $el('ptabpanel-rig').hidden = !rigActive;
    $el<HTMLButtonElement>('ptab-anim').setAttribute('aria-selected', String(!rigActive));
    $el<HTMLButtonElement>('ptools').setAttribute('aria-selected', String(rigActive));
    $el<HTMLButtonElement>('pclean').setAttribute('aria-pressed', String(document.body.classList.contains('clean-view')));
    $el<HTMLButtonElement>('pmarks').setAttribute('aria-pressed', String(marks));
  }

  function update(rebuild = true) {
    $el('pstatus').textContent = `${cursor + 1}/${count()} · ${(cursor / fps()).toFixed(2)}s${
      recording ? (recordArmed ? ' · ARMED' : ' · REC') : preview ? ' · PREVIEW' : ''
    }`;
    const recBtn = $el<HTMLButtonElement>('prec');
    recBtn.textContent = recording ? 'Stop' : 'Record';
    recBtn.setAttribute('aria-pressed', String(!!recording));
    const playBtn = $el<HTMLButtonElement>('pplay');
    playBtn.textContent = playing ? 'Pause' : 'Play';
    playBtn.setAttribute('aria-pressed', String(playing));
    $el<HTMLInputElement>('pcount').value = String(count());

    const framesEl = $el('pframes');
    if (rebuild || framesEl.children.length !== count()) {
      framesEl.replaceChildren(
        ...(preview || frames).map((f, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = String(i + 1);
          b.dataset.role = f.role;
          b.dataset.active = String(i === cursor);
          b.title = `${f.role}${f.held ? ' (held: incompatible transition)' : ''} — Click: load · Double-click: save pose · Triple-click: revert`;
          b.onclick = (e) => {
            if (recording || playing) return;
            if (e.shiftKey) {
              clearFrameClick();
              if (preview) {
                message('Commit or discard cleanup before keying.', true);
                return;
              }
              const s = fresh();
              saveHistory();
              frames[i] = { state: s, contacts: contacts(), role: 'true' };
              cursor = i;
              rebuildNeutral();
              showFrame(i);
              update();
              return;
            }
            if (e.detail === 0) {
              clearFrameClick();
              showFrame(i);
              return;
            }
            const now = performance.now();
            const sameTarget =
              frameClickState !== null &&
              frameClickState.index === i &&
              now - frameClickState.lastTime <= CLICK_WINDOW_MS;
            const nextCount = sameTarget ? frameClickState!.count + 1 : 1;
            clearFrameClick();
            if (nextCount >= 3) {
              revertFrame(i);
              return;
            }
            const timer = window.setTimeout(() => {
              frameClickState = null;
              if (recording || playing) return;
              if (nextCount === 1) {
                showFrame(i);
              } else {
                saveFramePose(i);
              }
            }, CLICK_WINDOW_MS);
            frameClickState = { index: i, count: nextCount, lastTime: now, timer };
          };
          return b;
        })
      );
      const sel = $el<HTMLSelectElement>('ptakes');
      const prevVal = sel.value;
      sel.replaceChildren(...takes.map((t, i) => new Option(`${t.name} (${t.samples.length} samples)`, String(i))));
      if (prevVal !== '' && +prevVal < takes.length) sel.value = prevVal;
    } else {
      Array.from(framesEl.children).forEach((b, i) => {
        (b as HTMLElement).dataset.active = String(i === cursor);
      });
    }
    updateToolbarStates();
  }

  function refreshRegions() {
    const sx = 1800 / 576;
    const sy = 1400 / 448;
    const x = -76;
    const y = 350;
    annotations.innerHTML =
      marks && saloon
        ? `<g fill="none" stroke="#e1c870" stroke-width="3" stroke-dasharray="12 8"><path d="M${x} ${
            y + stageConfig.bar * sy
          }h1800 M${x} ${y + stageConfig.floor * sy}h1800"/><rect x="${x + stageConfig.towel[0] * sx}" y="${
            y + stageConfig.towel[1] * sy
          }" width="${stageConfig.towel[2] * sx}" height="${stageConfig.towel[3] * sy}"/></g>`
        : '';
    $el<HTMLButtonElement>('pmarks').setAttribute('aria-pressed', String(marks));
  }

  function updateStage() {
    saloonLayer.style.display = saloon ? '' : 'none';
    document.body.classList.toggle('show-saloon', saloon);
    document.body.classList.toggle('false-grayscale', grayscaleMode === 'false-gray');
    document.body.classList.toggle('grayscale-stage', grayscaleMode === 'full-gray');
    document.body.dataset.grayscaleMode = grayscaleMode;
    const stageBtn = $el<HTMLButtonElement>('pstage');
    stageBtn.textContent = saloon ? 'Saloon' : 'Blank page';
    stageBtn.setAttribute('aria-pressed', String(saloon));
    const grayBtn = $el<HTMLButtonElement>('pgray');
    grayBtn.setAttribute('aria-pressed', String(grayscaleMode !== 'color'));
    grayBtn.dataset.filterMode = grayscaleMode;
    grayBtn.textContent =
      grayscaleMode === 'false-gray'
        ? 'False gray'
        : grayscaleMode === 'full-gray'
        ? 'Full gray'
        : 'Color';
    grayBtn.title =
      grayscaleMode === 'false-gray'
        ? 'Filter: False Grayscale (subtle slate with faint green & purple undertones). Click for Full Gray.'
        : grayscaleMode === 'full-gray'
        ? 'Filter: Full Grayscale (100% monochrome). Click for Color.'
        : 'Filter: Color (natural footage palette). Click for False Gray.';
    $el('pintertitle').textContent = stageConfig.title;
    refreshRegions();
    syncStageLayer();
    refreshStagePalette();
    if (!saloon || customMediaKind === 'image') {
      vid.pause();
    } else {
      syncProjection(cursor, false);
      if ((playing || (recording && !recordArmed)) && rate() > 0) {
        vid.playbackRate = Math.max(0.25, rate());
        vid.play().catch(() => {});
      }
    }
  }

  function saveFramePose(i: number) {
    if (playing || recording || preview) {
      return message('Stop playback or commit/discard preview.', true);
    }
    saveHistory();
    frames[i] = {
      ...snapshotFrame(),
      role: frames[i].role === 'true' ? 'true' : 'false',
    };
    cursor = i;
    rebuildNeutral();
    showFrame(i);
    update();
    message(`Pose saved to frame ${i + 1}.`);
  }

  function revertFrame(i: number) {
    if (playing || recording || preview) {
      return message('Stop playback or commit/discard preview.', true);
    }
    if (frames[i].role !== 'neutral') {
      saveHistory();
      frames[i] = { ...frames[i], role: 'neutral' };
      const hasOtherKey = frames.some((f) => f.role !== 'neutral');
      if (!hasOtherKey) {
        frames[i] = {
          state: copy(initialSnapshot.state),
          contacts: copy(initialSnapshot.contacts),
          role: i === 0 ? 'true' : 'neutral',
        };
      }
      rebuildNeutral();
      cursor = i;
      showFrame(i);
      update();
    } else {
      cursor = i;
      showFrame(i);
      update(false);
    }
    message(`Frame ${i + 1} reverted.`);
  }

  function capture(role: FrameRole = 'false') {
    if (playing || recording || preview) {
      return message('Stop playback or commit/discard preview.', true);
    }
    saveHistory();
    frames[cursor] = {
      ...snapshotFrame(),
      role: role === 'true' || frames[cursor].role === 'true' ? 'true' : 'false',
    };
    rebuildNeutral();
    update();
    message('Pose captured.');
  }

  function stopPlay() {
    playing = false;
    cancelAnimationFrame(raf);
    vid.pause();
    update();
    renderGhost();
  }

  function stopRecord() {
    if (!recording) return;
    cancelAnimationFrame(raf);
    const wasArmed = recordArmed;
    recordArmed = false;
    const t = recording;
    recording = null;
    vid.pause();
    if (stage.classList.contains('dragging')) {
      stage.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
    }
    if (t.samples.length) {
      saveHistory();
      takes.push(t);
      message(`Take saved: ${t.samples.length} frames. Use take to apply.`);
    } else {
      message(wasArmed ? 'Recording cancelled.' : 'No frames recorded.');
    }
    showFrame(cursor);
    update();
  }

  function recordSample(i: number, hold = false) {
    if (!recording || recordArmed) return;
    const prev = recording.samples.at(-1);
    const s =
      hold && prev
        ? { state: copy(prev.state), contacts: copy(prev.contacts) }
        : snapshotFrame();
    recording.samples.push({
      frame: i,
      ...s,
      observedMs: performance.now() - recording.started,
      held: !!hold,
    });
    cursor = i;
    syncProjection(i, true);
    update(false);
  }

  function beginArmedRecording() {
    if (!recording || !recordArmed) return;
    recordArmed = false;
    const now = performance.now();
    recording.started = now;
    recording.start = cursor;
    startFrame = cursor;
    startTime = now;
    if (saloon && rate() > 0) {
      syncProjection(cursor, false);
      vid.playbackRate = Math.max(0.25, rate());
      vid.play().catch(() => {});
    }
    recordSample(cursor);
    if (rate() > 0) {
      raf = requestAnimationFrame(tick);
    }
    message('Recording native poses; manipulate the puppet.');
  }

  function tick(now: number) {
    if ((!recording || recordArmed) && !playing) return;
    const speed = rate();
    if (!speed) {
      raf = requestAnimationFrame(tick);
      return;
    }
    clampProjectionBounds();
    const target = startFrame + Math.floor((Math.max(0, now - startTime) * fps() * speed) / 1000);
    if (recording) {
      let next = recording.samples.length ? recording.samples.at(-1)!.frame + 1 : startFrame;
      while (next <= Math.min(target, count() - 1)) {
        recordSample(next, next < Math.min(target, count() - 1));
        next++;
      }
      if (target >= count()) {
        stopRecord();
        return;
      }
    } else {
      if (target >= count() && !$el<HTMLInputElement>('ploop').checked) {
        showFrame(count() - 1);
        stopPlay();
        return;
      }
      const i = target % count();
      if (i !== lastPaint) {
        lastPaint = i;
        showFrame(i);
      }
    }
    raf = requestAnimationFrame(tick);
  }

  function record() {
    clearFrameClick();
    if (recording) return stopRecord();
    if (playing) stopPlay();
    if (preview) return message('Discard or commit cleanup first.', true);
    if (cursor >= count() - 1) {
      showFrame(0);
    }
    recordArmed = true;
    recording = {
      name: 'Take ' + (takes.length + 1),
      fps: fps(),
      start: cursor,
      started: 0,
      samples: [],
      events: [],
    };
    ghosts.replaceChildren();
    update();
    message('Record armed — click or drag on the canvas to begin recording.');
  }

  function play() {
    clearFrameClick();
    if (playing) return stopPlay();
    if (recording) return stopRecord();
    playing = true;
    startFrame = cursor;
    startTime = performance.now();
    lastPaint = -1;
    ghosts.replaceChildren();
    if (saloon && rate() > 0) {
      syncProjection(cursor, false);
      vid.playbackRate = Math.max(0.25, rate());
      vid.play().catch(() => {});
    }
    update();
    raf = requestAnimationFrame(tick);
  }

  function step(dir: number) {
    if (recording && rate() === 0) {
      if (recordArmed) {
        beginArmedRecording();
        return;
      }
      if (dir > 0 && cursor < count() - 1) recordSample(cursor + 1);
      else if (cursor === count() - 1) stopRecord();
      return;
    }
    if (recording) return;
    if (playing) stopPlay();
    showFrame(cursor + dir);
  }

  function applyTake() {
    if (recording || playing || preview) return;
    const t = takes[+$el<HTMLSelectElement>('ptakes').value];
    if (!t) return message('Record a take first.');
    if (t.fps !== fps()) return message('Take FPS differs; explicit retiming required.', true);
    saveHistory();
    let n = 0;
    for (const f of t.samples) {
      if (f.frame >= count() || frames[f.frame].role === 'true') continue;
      frames[f.frame] = { state: copy(f.state), contacts: copy(f.contacts), role: 'false' };
      n++;
    }
    rebuildNeutral();
    showFrame(cursor);
    update();
    message(`${n} frames applied; TRUE keys protected.`);
  }

  function cleanup() {
    if (playing || recording || preview) return;
    const candidate = copy(frames);
    let n = 0;
    for (let i = 1; i < count() - 1; i++) {
      if (
        frames[i].role !== 'false' ||
        frames[i].contacts?.length ||
        frames[i - 1].contacts?.length ||
        frames[i + 1].contacts?.length
      ) {
        continue;
      }
      const q = resolve(frames[i - 1].state, frames[i + 1].state, 0.5);
      if (!q.held) {
        const s = resolve(frames[i].state, q.state, 0.25);
        if (!s.held) {
          candidate[i] = { ...s, role: 'false' };
          n++;
        }
      }
    }
    if (!n) {
      preview = null;
      update();
      return message('No unpinned uncontacted frames to smooth.');
    }
    preview = candidate;
    showFrame(cursor);
    update();
    message(`Cleanup preview: ${n} unpinned frames; contact frames untouched.`);
  }

  function project(): SaloonProject {
    return {
      schema,
      revision,
      fps: fps(),
      loop: $el<HTMLInputElement>('ploop').checked,
      interpolate: tweenEnabled(),
      frames: copy(frames),
      takes: copy(takes),
      stage: { ...copy(stageConfig), saloon, grayscale: grayscaleMode },
      source: 'Kansas Saloon Smashers copy.mp4',
    };
  }

  function writeStageControls() {
    const map: Record<string, string | number> = {
      pinstart: stageConfig.start,
      pinend: stageConfig.end,
      pbar: stageConfig.bar,
      pfloor: stageConfig.floor,
      ptx: stageConfig.towel[0],
      pty: stageConfig.towel[1],
      ptw: stageConfig.towel[2],
      pth: stageConfig.towel[3],
      ptitle: stageConfig.title,
      pnotetext: stageConfig.notes,
    };
    for (const [id, v] of Object.entries(map)) {
      $el<HTMLInputElement | HTMLTextAreaElement>(id).value = String(v);
    }
  }

  function loadProject(raw: unknown) {
    clearFrameClick();
    if (playing) stopPlay();
    if (recording) stopRecord();
    const v = raw as Partial<SaloonProject> | null;
    if (
      !v ||
      typeof v !== 'object' ||
      v.schema !== schema ||
      v.revision !== revision ||
      !Array.isArray(v.frames) ||
      v.frames.length < 2 ||
      v.frames.length > maxFrames ||
      ![6, 8, 12, 24, 30].includes(Number(v.fps)) ||
      !Array.isArray(v.takes) ||
      v.takes.length > 100
    ) {
      throw Error('Incompatible project or rig revision');
    }

    const old = fresh();
    try {
      for (const f of v.frames) {
        if (!f || !['true', 'false', 'neutral'].includes(f.role)) throw Error('Unknown authority');
        validate(f.state, false);
      }
      for (const t of v.takes) {
        if (!t || !Array.isArray(t.samples) || t.samples.length > maxFrames) throw Error('Invalid take');
        for (const f of t.samples) {
          if (!f || !Number.isInteger(f.frame) || f.frame < 0 || f.frame >= maxFrames) {
            throw Error('Invalid take index');
          }
          validate(f.state, false);
        }
      }
    } finally {
      sa(old, true);
    }

    const c = v.stage;
    if (
      !c ||
      !Number.isFinite(c.start) ||
      !Number.isFinite(c.end) ||
      c.start < 0 ||
      c.end > maxStageDuration() ||
      c.end - c.start < 0.03 ||
      !Array.isArray(c.towel) ||
      c.towel.length !== 4 ||
      !c.towel.every(Number.isFinite) ||
      ![c.bar, c.floor].every(Number.isFinite)
    ) {
      throw Error('Invalid stage');
    }

    saveHistory();
    preview = null;
    frames = copy(v.frames);
    takes = copy(v.takes);
    $el<HTMLSelectElement>('pfps').value = String(v.fps);
    $el<HTMLInputElement>('ploop').checked = !!v.loop;
    $el<HTMLInputElement>('ptween').checked = v.interpolate !== false;
    Object.assign(stageConfig, copy(c), {
      title: typeof c.title === 'string' ? c.title : '',
      notes: typeof c.notes === 'string' ? c.notes : '',
    });
    saloon = c.saloon !== false;
    if (typeof c.grayscale === 'string' && ['false-gray', 'full-gray', 'color'].includes(c.grayscale)) {
      grayscaleMode = c.grayscale as GrayscaleFilterMode;
    } else if (c.grayscale === false) {
      grayscaleMode = 'color';
    } else {
      grayscaleMode = 'false-gray';
    }
    writeStageControls();
    updateStage();
    showFrame(0);
    update();
  }

  function maxStageDuration() {
    return customMediaKind === 'video' && customVideoDuration ? Math.max(1.25, customVideoDuration) : 1.25;
  }

  function readStage(commit = false) {
    const aStr = $el<HTMLInputElement>('pinstart').value;
    const bStr = $el<HTMLInputElement>('pinend').value;
    const a = +aStr;
    const b = +bStr;
    const maxEnd = maxStageDuration();
    const cutValid = Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b <= maxEnd && b - a >= 0.03;

    if (!cutValid) {
      if (commit) {
        writeStageControls();
        message(`Cut requires 0 ≤ in < out ≤ ${maxEnd.toFixed(2)}.`, true);
      }
      return;
    }

    const tx = +$el<HTMLInputElement>('ptx').value;
    const ty = +$el<HTMLInputElement>('pty').value;
    const tw = +$el<HTMLInputElement>('ptw').value;
    const th = +$el<HTMLInputElement>('pth').value;

    if (commit && (!Number.isFinite(tw) || tw < 1 || !Number.isFinite(th) || th < 1)) {
      writeStageControls();
      return message('Towel width and height must be at least 1.', true);
    }

    stageConfig.start = a;
    stageConfig.end = b;
    stageConfig.bar = clampP(+$el<HTMLInputElement>('pbar').value || 0, 0, 448);
    stageConfig.floor = clampP(+$el<HTMLInputElement>('pfloor').value || 0, 0, 448);
    stageConfig.towel = [
      clampP(Number.isFinite(tx) ? tx : stageConfig.towel[0], 0, 576),
      clampP(Number.isFinite(ty) ? ty : stageConfig.towel[1], 0, 448),
      clampP(Number.isFinite(tw) && tw >= 1 ? tw : stageConfig.towel[2], 1, 576),
      clampP(Number.isFinite(th) && th >= 1 ? th : stageConfig.towel[3], 1, 448),
    ];
    stageConfig.title = $el<HTMLTextAreaElement>('ptitle').value;
    stageConfig.notes = $el<HTMLTextAreaElement>('pnotetext').value;
    if (commit) writeStageControls();
    updateStage();
  }

  function seam() {
    const a = frames[0].state.pose;
    const b = frames.at(-1)!.state.pose;
    const angle = Math.max(...Object.keys(a.angles).map((k) => Math.abs(diff(a.angles[k], b.angles[k]))));
    const pin = Math.hypot(a.pin.target.x - b.pin.target.x, a.pin.target.y - b.pin.target.y);
    message(
      `Seam Δ ${angle.toFixed(1)}° / ${pin.toFixed(1)} units; pin ${
        a.pin.id === b.pin.id ? 'same' : 'changed'
      }. No automatic correction.`
    );
  }

  $el('prec').onclick = record;
  $el('pplay').onclick = play;
  $el('pprev').onclick = () => step(-1);
  $el('pnext').onclick = () => step(1);
  $el('pkey').onclick = () => capture('true');
  $el('pgreen').onclick = () => capture('false');
  $el('ponion').onclick = () => {
    onion = !onion;
    $el('ponion').setAttribute('aria-pressed', String(onion));
    renderGhost();
  };
  $el('pundo').onclick = () => restoreHistory(historyP, redoP);
  $el('predo').onclick = () => restoreHistory(redoP, historyP);
  $el('pstage').onclick = () => {
    saloon = !saloon;
    updateStage();
  };
  $el('pgray').onclick = () => {
    if (grayscaleMode === 'false-gray') {
      grayscaleMode = 'full-gray';
    } else if (grayscaleMode === 'full-gray') {
      grayscaleMode = 'color';
    } else {
      grayscaleMode = 'false-gray';
    }
    updateStage();
  };
  function setMenuTab(tab: 'animation' | 'rig') {
    const isRig = tab === 'rig';
    document.body.classList.toggle('native-tools', isRig);
    if (!isRig) {
      $el('control-panel').hidden = true;
      $el('taffy-panel').hidden = true;
      document.getElementById('taffy-open')?.setAttribute('aria-expanded', 'false');
      document.getElementById('controls')?.setAttribute('aria-expanded', 'false');
    }
    updateToolbarStates();
  }

  $el('ptab-anim').onclick = () => setMenuTab('animation');
  $el('ptools').onclick = () => setMenuTab('rig');
  $el('pclean').onclick = () => {
    document.body.classList.toggle('clean-view');
    updateToolbarStates();
  };
  $el('pmarks').onclick = () => {
    marks = !marks;
    refreshRegions();
  };
  $el('pfull').onclick = () => {
    stageConfig.start = 0;
    stageConfig.end = customMediaKind === 'video' && customVideoDuration ? customVideoDuration : 1.25;
    writeStageControls();
    updateStage();
  };
  $el('pcut').onclick = () => {
    stageConfig.start = 0;
    stageConfig.end = Math.min(0.9, maxStageDuration());
    writeStageControls();
    updateStage();
  };

  function handleStageMediaFile(f: File) {
    if (recording || playing) return;
    const isImage = f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(f.name);
    const isVideo = f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(f.name);
    if (!isImage && !isVideo) {
      message('Unsupported file type; select a video, image, or project JSON.', true);
      return;
    }
    if (customMediaUrl) {
      URL.revokeObjectURL(customMediaUrl);
      customMediaUrl = null;
    }
    const url = URL.createObjectURL(f);
    customMediaUrl = url;
    saloon = true;
    const btn = document.getElementById('presetstage') as HTMLButtonElement | null;
    if (btn) btn.hidden = false;
    if (isImage) {
      customMediaKind = 'image';
      customVideoDuration = null;
      vid.pause();
      vid.style.opacity = '0';
      posterImg.src = url;
      updateStage();
      message(`Stage image loaded: ${f.name}. Menu palette updated.`);
    } else {
      customMediaKind = 'video';
      customVideoDuration = null;
      vid.style.opacity = '0';
      vid.removeAttribute('poster');
      vid.src = url;
      vid.load();
      updateStage();
      message(`Stage video loading: ${f.name}...`);
    }
  }

  const uploadBtn = document.getElementById('pupload');
  if (uploadBtn) {
    uploadBtn.onclick = () => {
      if (!recording && !playing) $el<HTMLInputElement>('pmediafile').click();
    };
  }

  const presetBtn = document.getElementById('presetstage');
  if (presetBtn) {
    presetBtn.onclick = () => {
      if (recording || playing) return;
      if (customMediaUrl) {
        URL.revokeObjectURL(customMediaUrl);
        customMediaUrl = null;
      }
      customMediaKind = 'default';
      customVideoDuration = null;
      const b2 = document.getElementById('presetstage') as HTMLButtonElement | null;
      if (b2) b2.hidden = true;
      $el<HTMLInputElement>('pinstart').max = '1.217';
      $el<HTMLInputElement>('pinend').max = '1.25';
      stageConfig.start = 0;
      stageConfig.end = 0.9;
      vid.style.opacity = '0';
      posterImg.src = SALOON_POSTER_DATA_URL;
      vid.poster = SALOON_POSTER_DATA_URL;
      vid.src = defaultVidBlobUrl;
      vid.load();
      saloon = true;
      writeStageControls();
      updateStage();
      message('Restored default saloon footage and palette.');
    };
  }

  $el<HTMLInputElement>('pmediafile').onchange = (e) => {
    const target = e.target as HTMLInputElement;
    const f = target.files?.[0];
    if (f) handleStageMediaFile(f);
    target.value = '';
  };

  stageWrap.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
    }
  });
  stageWrap.addEventListener('drop', (e) => {
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    if (/\.json$/i.test(f.name) || f.type === 'application/json') {
      f.text()
        .then((txt) => {
          loadProject(JSON.parse(txt));
          message('Project loaded; menu palette updated.');
        })
        .catch((err) => message(err instanceof Error ? err.message : String(err), true));
      return;
    }
    handleStageMediaFile(f);
  });

  for (const id of ['pinstart', 'pinend', 'pbar', 'pfloor', 'ptx', 'pty', 'ptw', 'pth', 'ptitle', 'pnotetext']) {
    const input = $el<HTMLInputElement | HTMLTextAreaElement>(id);
    input.oninput = () => readStage(false);
    input.onchange = () => readStage(true);
  }

  $el<HTMLInputElement>('pcount').onchange = () => {
    clearFrameClick();
    if (playing || recording || preview) {
      update();
      return;
    }
    saveHistory();
    const n = clampP(Math.round(+$el<HTMLInputElement>('pcount').value) || 24, 2, maxFrames);
    while (frames.length < n) frames.push(frame(frames.at(-1)!.state));
    frames.length = n;
    cursor = clampP(cursor, 0, n - 1);
    rebuildNeutral();
    showFrame(cursor);
    update();
  };

  $el<HTMLSelectElement>('pfps').onchange = () => {
    if (recording) stopRecord();
    if (playing) stopPlay();
    syncProjection(cursor);
    update();
  };

  $el<HTMLSelectElement>('prate').onchange = () => {
    if (playing || (recording && !recordArmed)) {
      startFrame = cursor;
      startTime = performance.now();
      if (rate() === 0) vid.pause();
      else {
        if (saloon) {
          syncProjection(cursor, false);
          vid.playbackRate = Math.max(0.25, rate());
          vid.play().catch(() => {});
        }
        if (recording) {
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(tick);
        }
      }
    }
  };

  $el<HTMLInputElement>('ploop').onchange = () => {
    clearFrameClick();
    if (!playing && !recording && !preview) {
      saveHistory();
      rebuildNeutral();
      showFrame(cursor);
      update();
    }
  };

  $el<HTMLInputElement>('ptween').onchange = () => {
    clearFrameClick();
    const el = $el<HTMLInputElement>('ptween');
    if (playing || recording || preview) {
      el.checked = !el.checked;
      message('Stop playback or commit/discard preview.', true);
      return;
    }
    saveHistory();
    rebuildNeutral();
    showFrame(cursor);
    update();
    message(el.checked ? 'In-between interpolation enabled.' : 'In-between interpolation off (stepped hold).');
  };

  $el('papply').onclick = applyTake;
  $el('psmooth').onclick = cleanup;
  $el('pdiscard').onclick = () => {
    preview = null;
    showFrame(cursor);
    update();
  };
  $el('pcommit').onclick = () => {
    if (!preview) return;
    saveHistory();
    frames = preview;
    preview = null;
    showFrame(cursor);
    update();
    message('Cleanup committed; original takes preserved.');
  };
  $el('pseam').onclick = seam;

  $el('pexport').onclick = () => {
    if (recording || playing) return;
    const blob = new Blob([JSON.stringify(project(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Bytruvyus-Saloon-project.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  $el('pimport').onclick = () => {
    if (!recording && !playing) $el<HTMLInputElement>('pfile').click();
  };

  $el<HTMLInputElement>('pfile').onchange = async (e) => {
    const target = e.target as HTMLInputElement;
    try {
      const f = target.files?.[0];
      if (!f) return;
      if (f.size > 25e6) throw Error('Project exceeds 25 MB');
      loadProject(JSON.parse(await f.text()));
      message('Project loaded.');
    } catch (err) {
      message(err instanceof Error ? err.message : String(err), true);
    }
    target.value = '';
  };

  window.addEventListener(
    'keydown',
    (e) => {
      const el = e.target as Element | null;
      if (el?.closest?.('input,select,textarea,button,[contenteditable]')) return;
      const m = /^Digit([0-9])$/.exec(e.code);
      if (e.shiftKey && m && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && !recording && !playing && !preview) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const i = (+m[1] || 10) - 1;
        if (i < count()) {
          saveHistory();
          frames[i] = { ...snapshotFrame(), role: 'true' };
          cursor = i;
          rebuildNeutral();
          showFrame(i);
          update();
        }
        return;
      }
      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) play();
        return;
      }
      if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        record();
        return;
      }
      if (e.code === 'KeyG' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        $el('pgray').click();
        return;
      }
    },
    true
  );

  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (playing) {
        e.stopImmediatePropagation();
        stopPlay();
        return;
      }
      if (preview) {
        e.stopImmediatePropagation();
        message('Commit or discard preview before posing.', true);
        return;
      }
      if (recording) {
        if (recordArmed) {
          beginArmedRecording();
        }
        recording.events.push({
          type: 'down',
          frame: cursor,
          ms: performance.now() - recording.started,
          x: e.clientX,
          y: e.clientY,
          joint: (e.target as Element | null)?.closest('[data-joint]')?.getAttribute('data-joint') || null,
        });
      }
    },
    true
  );

  stage.addEventListener('pointerup', (e) => {
    if (recording && !recordArmed) {
      recording.events.push({
        type: 'up',
        frame: cursor,
        ms: performance.now() - recording.started,
        x: e.clientX,
        y: e.clientY,
      });
    }
  });

  stage.addEventListener('pointermove', (e) => {
    if (recording && !recordArmed && e.buttons && recording.events.length < 20000) {
      recording.events.push({
        type: 'move',
        frame: cursor,
        ms: performance.now() - recording.started,
        x: e.clientX,
        y: e.clientY,
      });
    }
  });

  vid.addEventListener('loadedmetadata', () => {
    if (customMediaKind === 'video' && Number.isFinite(vid.duration) && vid.duration > 0) {
      customVideoDuration = vid.duration;
      stageConfig.start = 0;
      stageConfig.end = Number(vid.duration.toFixed(3));
      $el<HTMLInputElement>('pinstart').max = String(Math.max(0, stageConfig.end - 0.03));
      $el<HTMLInputElement>('pinend').max = String(stageConfig.end);
      writeStageControls();
    }
    syncProjection(cursor);
  });
  vid.addEventListener('loadeddata', () => {
    refreshStagePalette();
    if (customMediaKind === 'video') {
      message('Stage video loaded; menu palette updated.');
    }
  });
  vid.addEventListener('timeupdate', () => {
    if ((playing || (recording && !recordArmed)) && (vid.currentTime >= stageConfig.end || vid.currentTime < stageConfig.start)) {
      vid.currentTime = stageConfig.start;
    }
  });
  vid.addEventListener('ended', () => {
    if ((playing || (recording && !recordArmed)) && saloon && rate() > 0) {
      try {
        vid.currentTime = stageConfig.start;
        vid.playbackRate = Math.max(0.25, rate());
        vid.play().catch(() => {});
      } catch {
        // ignore loop seek error
      }
    }
  });
  vid.addEventListener('error', () => {
    vid.style.opacity = '0';
    message('Video decoder unavailable; still image remains.', true);
  });

  function checks(): SaloonCheckResult[] {
    const old = fresh();
    const result: SaloonCheckResult[] = [];
    function test(name: string, f: () => unknown) {
      try {
        result.push({ name, pass: !!f() });
      } catch (e) {
        result.push({ name, pass: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    try {
      test('Native snapshot valid', () => {
        validate(old, false);
        return true;
      });
      test('Frame count bounded', () => count() >= 2 && count() <= maxFrames);
      test('Project round trip', () => JSON.stringify(JSON.parse(JSON.stringify(project()))) === JSON.stringify(project()));
      test('Rig revision fixed', () => project().revision === revision);
      test('Projection cut valid', () => stageConfig.end > stageConfig.start && stageConfig.end <= maxStageDuration());
      test('All frames validate', () => {
        for (const f of frames) validate(f.state, false);
        return true;
      });
      test('Exact same-pose interpolation', () =>
        JSON.stringify(interpolate(old, old, 0.5).pose.angles) === JSON.stringify(old.pose.angles));
    } finally {
      sa(old, true);
    }
    return result;
  }

  $el('pselftest').onclick = () => {
    $el('presults').textContent = checks()
      .map((t) => (t.pass ? 'PASS ' : 'FAIL ') + t.name + (t.error ? ' ' + t.error : ''))
      .join('\n');
  };

  window.SaloonPerformance = {
    get project() {
      return project();
    },
    checks,
    load: loadProject,
    record,
    stopRecord,
    applyTake,
    showFrame,
    play,
    stopPlay,
    step,
    capture,
    revision,
  };

  const initialSnapshot = snapshotFrame();
  frames = Array.from({ length: 24 }, (_, i) => ({
    ...snapshotFrame(),
    role: i === 0 ? 'true' : 'neutral',
  }));
  try {
    MechanicalCompass.hide();
  } catch {
    // ignore
  }
  writeStageControls();
  updateStage();
  update();
  message('Drag the puppet. Click frame to load, double-click to save pose, triple-click to revert.');
}
