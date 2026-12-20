// Keyboard + mouse, gamepads and touch (twin sticks or a D-pad), merged into one player input.
import { XBOX } from './platform';
import { iconSvg } from './buttons';
import { defaultKeys, defaultPad, RESERVED_KEYS, RESERVED_PAD, type KeyBinds, type PadBinds } from './controls';

export interface PlayerInput { mx: number; mz: number; ax: number; az: number; fire: boolean; boost: boolean; missile: boolean; saber: boolean; repair: boolean; reload: boolean; map: boolean; aimed: boolean; strike: boolean; hop: boolean; special: boolean;
  /** 0.24.0 third-person controls: crosshair elevation (set by main), zoom held, lock pressed, target switch (-1 left, +1 right). */
  pitch?: number; zoom?: boolean; lockTap?: boolean; flick?: number;
  /** 0.26.1: the exact world point under the crosshair (rounds fly from the muzzle to it). */
  aimPt?: [number, number, number] }
export interface MenuInput { dx: number; dy: number; confirm: boolean; back: boolean; pause: boolean }

const DEAD = 0.22;
const stick = (x: number, y: number): [number, number] => {
  const l = Math.hypot(x, y);
  if (l < DEAD) return [0, 0];
  const k = Math.min(1, (l - DEAD) / (0.92 - DEAD)) / l;
  return [x * k, y * k];
};
const blank = (): PlayerInput => ({ mx: 0, mz: 0, ax: 0, az: 0, fire: false, boost: false, missile: false, saber: false, repair: false, reload: false, map: false, aimed: false, strike: false, hop: false, special: false });
const ACTS = ['boost', 'missile', 'saber', 'repair', 'strike', 'hop', 'special'] as const;
type Act = typeof ACTS[number];

interface TouchStick { id: number; ox: number; oy: number; x: number; y: number; el: HTMLElement; knob: HTMLElement }

export class Input {
  private keys = new Set<string>();
  /** 0.25.4: where the mouse pointer is on screen (for free-cursor aiming when the pointer isn't locked). */
  get cursor(): [number, number] { return [this.mouseX, this.mouseY]; }
  private mouseX = 0; private mouseY = 0; private mouseDown = false; private rightDown = false; mouseActive = false;
  private menu: MenuInput = { dx: 0, dy: 0, confirm: false, back: false, pause: false };
  private padPrev: Record<number, { x: number; y: number; a: boolean; b: boolean; start: boolean; t: number }> = {};
  private moveStick: TouchStick | null = null;
  private aimStick: TouchStick | null = null;
  private tBtn: Record<Act, boolean> = { boost: false, missile: false, saber: false, repair: false, strike: false, hop: false, special: false };
  touchUsed = false;
  private mapTap = false;
  /** 0.22.0: chase (third-person) camera: the right stick / arrows / mouse turn the view instead of aiming. */
  chase = false; private camTap = false; private lookDX = 0; private lookDY = 0;
  /** 0.24.0: edge-triggered lock / switch presses since the last poll, and the touch ZOOM / FIRE buttons. */
  private lockTapQ = false; private flickQ = 0; private lockPrev: Record<number, boolean> = {}; private dpPrev: Record<number, number> = {}; private tZoom = false; private tFire = false; private tLast: Record<number, [number, number]> = {};
  /** 0.26.2: third person on touch, a finger on the screen is the cursor: the crosshair sits under it and the frame fires there. */
  tCursor: [number, number] | null = null; tCursorDown = false;
  resetTouchCursor() { this.tCursor = null; this.tCursorDown = false; }
  /** One press of the CAMERA VIEW key / button / touch key since the last call. */
  takeCam() { const t = this.camTap; this.camTap = false; return t; }
  /** Mouse movement since the last call (pixels), for turning the chase camera. */
  takeLook(): [number, number] { const r: [number, number] = [this.lookDX, this.lookDY]; this.lookDX = this.lookDY = 0; return r; }
  touchDevice = false;
  padUsed = XBOX;
  private axisSeen: Record<number, boolean[]> = {};
  private viewPrev: Record<number, boolean> = {}; private camPrev: Record<number, boolean> = {};
  private mouseMovedAt = -1e9; private midDown = false;
  /** Current bindings (main.ts hands in the saved ones). */
  keyBinds: KeyBinds = defaultKeys(); padBinds: PadBinds = defaultPad();
  /** Waiting for a key / button to bind: the next press goes to the callback (null = cancelled). */
  private listenKey: ((code: string | null) => void) | null = null; private listenPad: ((btn: number | null) => void) | null = null;
  private padArmed = false; private swallowClick = false; private swallowCtx = false;
  listenForKey(cb: (code: string | null) => void) { this.listenKey = cb; this.keys.clear(); }
  listenForPad(cb: (btn: number | null) => void) { this.listenPad = cb; this.padArmed = false; }
  get listening() { return !!(this.listenKey || this.listenPad); }
  private keyHeld(act: keyof KeyBinds) { for (const k of this.keyBinds[act]) { if (k === 'Mouse0' ? this.mouseDown : k === 'Mouse2' ? this.rightDown : k === 'Mouse1' ? this.midDown : this.keys.has(k)) return true; } return false; }
  /** Set by the game: screen point -> ground point. */
  screenToGround: (x: number, y: number) => { x: number; z: number } | null = () => null;
  /** Set by the game: the nearest foe's direction from the player, for aim assist. */
  nearestFoe: () => [number, number] | null = () => null;
  playerPos: () => { x: number; z: number } = () => ({ x: 0, z: 0 });

  constructor(private canvas: HTMLElement, private touchLayer: HTMLElement) {
    window.addEventListener('keydown', e => {
      if (this.listenKey && !(e.key && e.key.startsWith('Gamepad'))) {
        e.preventDefault(); if (e.repeat) return;
        const cb = this.listenKey; if (e.code === 'Escape') { this.listenKey = null; cb(null); } else if (!RESERVED_KEYS.has(e.code)) { this.listenKey = null; cb(e.code); }
        return;
      }
      if (e.key && e.key.startsWith('Gamepad')) {
        e.preventDefault();
        if (e.repeat || this.pads().length) return;
        switch (e.key) {
          case 'GamepadDPadUp': case 'GamepadLeftThumbstickUp': this.menu.dy = -1; break;
          case 'GamepadDPadDown': case 'GamepadLeftThumbstickDown': this.menu.dy = 1; break;
          case 'GamepadDPadLeft': case 'GamepadLeftThumbstickLeft': this.menu.dx = -1; break;
          case 'GamepadDPadRight': case 'GamepadLeftThumbstickRight': this.menu.dx = 1; break;
          case 'GamepadA': this.menu.confirm = true; break;
          case 'GamepadB': this.menu.back = true; break;
          case 'GamepadMenu': case 'GamepadView': this.menu.pause = true; break;
        }
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (this.keyBinds.map.includes(e.code)) this.mapTap = true;
      if (!e.repeat && this.keyBinds.cam?.includes(e.code)) this.camTap = true;
      if (!e.repeat && this.chase && e.code === 'KeyZ') this.lockTapQ = true;
      if (e.repeat) return;
      this.keys.add(e.code);
      switch (e.code) {
        case 'ArrowUp': case 'KeyW': this.menu.dy = -1; break;
        case 'ArrowDown': case 'KeyS': this.menu.dy = 1; break;
        case 'ArrowLeft': case 'KeyA': this.menu.dx = -1; break;
        case 'ArrowRight': case 'KeyD': this.menu.dx = 1; break;
        case 'Enter': case 'Space': this.menu.confirm = true; break;
        case 'Escape': this.menu.back = true; this.menu.pause = true; break;
        case 'KeyP': this.menu.pause = true; break;
      }
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; this.rightDown = false; });
    // binding a mouse button: take the press, and swallow the click that follows so the menu row doesn't fire again
    window.addEventListener('mousedown', e => { if (!this.listenKey) return; e.preventDefault(); e.stopPropagation(); this.swallowClick = e.button === 0; this.swallowCtx = e.button === 2; const cb = this.listenKey; this.listenKey = null; cb('Mouse' + e.button); }, true);
    window.addEventListener('contextmenu', e => { if (this.swallowCtx) { this.swallowCtx = false; e.preventDefault(); } }, true);
    window.addEventListener('click', e => { if (this.swallowClick) { this.swallowClick = false; e.preventDefault(); e.stopPropagation(); } }, true);
    window.addEventListener('mousemove', e => { if (this.chase) { this.lookDX += e.movementX || 0; this.lookDY += e.movementY || 0; } this.mouseX = e.clientX; this.mouseY = e.clientY; if (!XBOX) this.mouseActive = true; this.mouseMovedAt = performance.now(); });
    // 0.24.0: during play the touch layer lies over the canvas, so mouse presses land there: take them from both
    const md = (e: MouseEvent) => {
      this.mouseX = e.clientX; this.mouseY = e.clientY; if (!XBOX) this.mouseActive = true; this.padUsed = false;
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.rightDown = true;
      if (e.button === 1) { this.midDown = true; e.preventDefault(); if (this.chase) this.lockTapQ = true; }
    };
    canvas.addEventListener('mousedown', md); touchLayer.addEventListener('mousedown', e => { if ((e.target as HTMLElement).closest('.tmap, .tcam, .tbtn, .tcx')) return; md(e); });
    window.addEventListener('mouseup', e => { if (e.button === 0) this.mouseDown = false; if (e.button === 2) this.rightDown = false; if (e.button === 1) this.midDown = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    touchLayer.addEventListener('contextmenu', e => e.preventDefault());
    this.initTouch();
  }

  get pointerMoving(): boolean { return performance.now() - this.mouseMovedAt < 4000; }

  // ---------------------------------------------------------------- touch
  dpad = false;
  private dpadEl: HTMLElement | null = null;
  setDpad(on: boolean) { this.dpad = on; this.touchLayer.classList.toggle('dp', on); }
  private dpadDir(s: TouchStick): [number, number] {
    const dx = s.x - s.ox, dy = s.y - s.oy;
    if (Math.hypot(dx, dy) < (this.dpadEl?.offsetWidth || 160) * 0.12) return [0, 0];
    const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    return [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
  }
  private makeStick(cls: string, label: string) {
    const el = document.createElement('div'); el.className = 'tstick ' + cls;
    const knob = document.createElement('div'); knob.className = 'tknob'; el.appendChild(knob);
    const tag = document.createElement('span'); tag.className = 'tlabel'; tag.textContent = label; el.appendChild(tag);
    this.touchLayer.appendChild(el);
    return { el, knob };
  }
  private initTouch() {
    const layer = this.touchLayer;
    const mv = this.makeStick('move', 'MOVE'), am = this.makeStick('aim', 'AIM + FIRE');
    const mapB = document.createElement('div'); mapB.className = 'tmap'; mapB.innerHTML = '<span>MAP</span>'; layer.appendChild(mapB);
    mapB.addEventListener('pointerdown', e => { this.mapTap = true; e.stopPropagation(); e.preventDefault(); });
    const camB = document.createElement('div'); camB.className = 'tcam'; camB.innerHTML = '<span>VIEW</span>'; layer.appendChild(camB);
    camB.addEventListener('pointerdown', e => { this.camTap = true; e.stopPropagation(); e.preventDefault(); });
    const dp = document.createElement('div'); dp.className = 'tdpad';
    dp.innerHTML = '<b></b><i class="u"></i><i class="r"></i><i class="d"></i><i class="l"></i>';
    layer.appendChild(dp); this.dpadEl = dp;
    const arms = Array.from(dp.querySelectorAll('i')) as HTMLElement[];
    const showArms = (x: number, y: number) => { for (const a of arms) a.classList.toggle('on', (a.className.startsWith('u') && y < 0) || (a.className.startsWith('d') && y > 0) || (a.className.startsWith('l') && x < 0) || (a.className.startsWith('r') && x > 0)); };
    this.touchDevice = !XBOX && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    if (this.touchDevice) layer.classList.add('used');
    const btns: Record<string, HTMLElement> = {};
    for (const [k, label, col] of [['boost', 'BOOST', '#8fe0ff'], ['missile', 'MISSILE', '#ffa050'], ['saber', 'SABER', '#c8f4ff'], ['repair', 'REPAIR', '#8dffb0'], ['strike', 'STRIKE', '#ff9a3c'], ['hop', 'HOP', '#b8f0ff'], ['special', 'SPECIAL', '#60d8ff']] as const) {
      const b = document.createElement('div'); b.className = `tbtn tb-${k}`; b.dataset.k = k; b.style.setProperty('--ic', col);
      b.innerHTML = `${iconSvg(k)}<span>${label}</span>`; layer.appendChild(b); btns[k] = b;
    }
    // 0.24.0: third-person buttons (shown only in the chase view): FIRE (hold, and drag it to aim), ZOOM (toggle), LOCK
    for (const [k, label] of [['fire', 'FIRE'], ['zoom', 'ZOOM'], ['lock', 'LOCK']] as const) {
      const b = document.createElement('div'); b.className = `tcx tc-${k}`; b.dataset.k = k; b.innerHTML = `<span>${label}</span>`; layer.appendChild(b);
    }
    const R = 56;
    const place = (s: TouchStick) => {
      if (s.el === dp) { const [x, y] = this.dpadDir(s); showArms(x, y); return; }
      let dx = s.x - s.ox, dy = s.y - s.oy; const l = Math.hypot(dx, dy);
      if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
      s.el.style.left = s.ox + 'px'; s.el.style.top = s.oy + 'px'; s.el.classList.add('on');
      s.knob.style.transform = `translate(${dx}px,${dy}px)`;
    };
    const release = (s: TouchStick) => {
      if (s.el === dp) { showArms(0, 0); return; }
      s.el.classList.remove('on'); s.el.style.left = ''; s.el.style.top = ''; s.knob.style.transform = '';
    };
    const btnIds: Record<number, string> = {};
    layer.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return;
      this.touchUsed = true; this.mouseActive = false; this.padUsed = false; layer.classList.add('used');
      const t = (e.target as HTMLElement).closest('.tbtn') as HTMLElement | null;
      const c = (e.target as HTMLElement).closest('.tcx') as HTMLElement | null;
      if (c) { const k = c.dataset.k!; btnIds[e.pointerId] = k; this.tLast[e.pointerId] = [e.clientX, e.clientY]; c.classList.add('dn'); if (k === 'fire') this.tFire = true; else if (k === 'zoom') { this.tZoom = !this.tZoom; c.classList.toggle('on', this.tZoom); } else if (k === 'lock') this.lockTapQ = true; e.preventDefault(); return; }
      if (t) { const k = t.dataset.k as Act; this.tBtn[k] = true; btnIds[e.pointerId] = k; t.classList.add('dn'); e.preventDefault(); return; }
      const left = e.clientX < window.innerWidth / 2;
      if (left && !this.moveStick && this.dpad) { const r = dp.getBoundingClientRect(); this.moveStick = { id: e.pointerId, ox: r.left + r.width / 2, oy: r.top + r.height / 2, x: e.clientX, y: e.clientY, el: dp, knob: dp }; place(this.moveStick); }
      else if (left && !this.moveStick) { this.moveStick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY, ...mv }; place(this.moveStick); }
      else if (!left && !this.aimStick) { this.aimStick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY, ...am }; if (!this.chase) place(this.aimStick); else { this.tCursor = [e.clientX, e.clientY]; this.tCursorDown = true; } }
      e.preventDefault();
    });
    layer.addEventListener('pointermove', e => {
      // 0.24.0: in third person the right thumb drags the view (from anywhere on the right, or while holding FIRE)
      // 0.26.2: the aiming finger moves the crosshair with it (FIRE dragged still turns the view)
      if (this.chase && this.aimStick && this.aimStick.id === e.pointerId) { this.aimStick.x = e.clientX; this.aimStick.y = e.clientY; this.tCursor = [e.clientX, e.clientY]; this.tCursorDown = true; return; }
      if (this.chase && btnIds[e.pointerId] === 'fire') {
        const s = this.aimStick && this.aimStick.id === e.pointerId ? this.aimStick : null, px = (s ? s.x : this.tLast[e.pointerId]?.[0]) ?? e.clientX, py = (s ? s.y : this.tLast[e.pointerId]?.[1]) ?? e.clientY;
        this.lookDX += (e.clientX - px) * 1.15; this.lookDY += (e.clientY - py) * 1.15; this.tLast[e.pointerId] = [e.clientX, e.clientY];
        if (s) { s.x = e.clientX; s.y = e.clientY; } return;
      }
      for (const s of [this.moveStick, this.aimStick]) if (s && s.id === e.pointerId) { s.x = e.clientX; s.y = e.clientY; place(s); }
    });
    const up = (e: PointerEvent) => {
      const k = btnIds[e.pointerId];
      if (k && (k === 'fire' || k === 'zoom' || k === 'lock')) { if (k === 'fire') this.tFire = false; layer.querySelector('.tc-' + k)?.classList.remove('dn'); delete btnIds[e.pointerId]; delete this.tLast[e.pointerId]; }
      else if (k) { (this.tBtn as any)[k] = false; btns[k].classList.remove('dn'); delete btnIds[e.pointerId]; }
      if (this.moveStick && this.moveStick.id === e.pointerId) { release(this.moveStick); this.moveStick = null; }
      if (this.aimStick && this.aimStick.id === e.pointerId) { release(this.aimStick); this.aimStick = null; this.tCursorDown = false; }
    };
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
    layer.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  }
  private touchVec(s: TouchStick | null): [number, number] {
    if (!s) return [0, 0];
    if (s.el === this.dpadEl) { const [x, y] = this.dpadDir(s); const n = Math.hypot(x, y) || 1; return [x / n, y / n]; }
    const R = 56; const dx = (s.x - s.ox) / R, dy = (s.y - s.oy) / R; const l = Math.hypot(dx, dy);
    if (l < 0.18) return [0, 0];
    return l > 1 ? [dx / l, dy / l] : [dx, dy];
  }

  // ---------------------------------------------------------------- pads
  pads(): Gamepad[] {
    const list = navigator.getGamepads ? ((globalThis as typeof globalThis & { TrocaderoPad?: { read(): ReturnType<Navigator['getGamepads']> } }).TrocaderoPad?.read() ?? navigator.getGamepads()) : [];
    const out: Gamepad[] = [];
    for (const p of list) if (p && p.connected && p.axes.length >= 2 && p.buttons.length >= 4) out.push(p);
    return out;
  }
  rumble(strong: number, weak: number, ms: number) {
    for (const p of this.pads()) { const a = (p as any).vibrationActuator; try { a?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch { /* ignore */ } }
  }
  private padInput(p: Gamepad, second = false): PlayerInput {
    const inp = blank();
    const [lx, ly] = stick(p.axes[0] || 0, p.axes[1] || 0);
    const seen = this.axisSeen[p.index] || (this.axisSeen[p.index] = []);
    const axis = (i: number) => { const v = p.axes[i] || 0; if (Math.abs(v) < 0.2) seen[i] = true; return p.mapping === 'standard' || seen[i] ? v : 0; };
    const [rx, ry] = stick(axis(2), axis(3));
    const btn = (i: number) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.35);
    inp.mx = lx; inp.mz = ly;
    if (p.mapping === 'standard') { if (btn(14)) inp.mx = -1; if (btn(15)) inp.mx = 1; if (btn(12)) inp.mz = -1; if (btn(13)) inp.mz = 1; }
    inp.ax = rx; inp.az = ry;
    const aiming = Math.hypot(rx, ry) > 0.3;
    inp.aimed = aiming;
    const B = this.padBinds, any = (a: keyof PadBinds) => !!B[a]?.some(btn);
    inp.fire = (this.chase && !second ? false : Math.hypot(rx, ry) > 0.55) || any('fire');
    inp.boost = any('boost'); inp.missile = any('missile'); inp.saber = any('saber'); inp.repair = any('repair');
    inp.reload = any('reload'); inp.hop = any('hop'); inp.strike = any('strike'); inp.special = any('special');
    if (this.chase && !second) {
      // 0.24.0 lock-on shooter layout (third person only): RT fire, LT zoom, RB hold-to-paint missiles, R3 lock,
      // D-pad up fire support, down saber, left/right switch target. The other buttons keep their bindings.
      const taken = new Set([5, 6, 7, 11, 12, 13, 14, 15]), own = (a: keyof PadBinds) => !!B[a]?.some(i => !taken.has(i) && btn(i));
      inp.fire = btn(7); inp.zoom = btn(6); inp.missile = btn(5); inp.strike = btn(12); inp.reload = own('reload') || (B.reload?.includes(5) && btn(13)) || false;
      inp.boost = own('boost'); inp.saber = own('saber') || (!!B.saber?.includes(5) && btn(13)); inp.repair = own('repair'); inp.hop = own('hop'); inp.special = own('special');
      if (p.mapping === 'standard') { inp.mx = lx; inp.mz = ly; }
      const lk = btn(11); if (lk && !this.lockPrev[p.index]) this.lockTapQ = true; this.lockPrev[p.index] = lk;
      const dx = btn(14) ? -1 : btn(15) ? 1 : 0; if (dx && dx !== this.dpPrev[p.index]) this.flickQ = dx; this.dpPrev[p.index] = dx;
    }
    if (second) return inp;
    const view = any('map'); if (view && !this.viewPrev[p.index]) this.mapTap = true; this.viewPrev[p.index] = view;
    const cam = any('cam'); if (cam && !this.camPrev[p.index]) this.camTap = true; this.camPrev[p.index] = cam;
    if (aiming || inp.fire || inp.boost || inp.hop || inp.missile || inp.saber || Math.hypot(lx, ly) > 0.3) { this.padUsed = true; this.mouseActive = false; }
    return inp;
  }
  private pollPadMenu() {
    const now = performance.now();
    if (this.listenPad) {
      // binding a pad button: wait until everything is let go, then take the next press (MENU cancels)
      let down = -1;
      for (const p of this.pads()) p.buttons.forEach((b, i) => { if (b && (b.pressed || b.value > 0.5) && down < 0) down = i; });
      if (down < 0) this.padArmed = true;
      else if (this.padArmed) { const cb = this.listenPad; if (down === 9) { this.listenPad = null; cb(null); } else if (!RESERVED_PAD.has(down)) { this.listenPad = null; cb(down); } }
      for (const p of this.pads()) { const pr = this.padPrev[p.index] || (this.padPrev[p.index] = { x: 0, y: 0, a: true, b: true, start: true, t: 0 }); pr.a = pr.b = pr.start = true; pr.t = now; }
      return;
    }
    for (const p of this.pads()) {
      const prev = this.padPrev[p.index] || (this.padPrev[p.index] = { x: 0, y: 0, a: false, b: false, start: false, t: 0 });
      const btn = (i: number) => !!p.buttons[i] && p.buttons[i].pressed;
      let x = Math.abs(p.axes[0]) > 0.55 ? Math.sign(p.axes[0]) : 0;
      let y = Math.abs(p.axes[1]) > 0.55 ? Math.sign(p.axes[1]) : 0;
      if (p.mapping === 'standard') { if (btn(14)) x = -1; if (btn(15)) x = 1; if (btn(12)) y = -1; if (btn(13)) y = 1; }
      if ((x !== prev.x || y !== prev.y) || ((x || y) && now - prev.t > 260)) {
        if (x !== prev.x || now - prev.t > 260) this.menu.dx = x || this.menu.dx;
        if (y !== prev.y || now - prev.t > 260) this.menu.dy = y || this.menu.dy;
        prev.t = now;
      }
      prev.x = x; prev.y = y;
      const a = btn(0), b = btn(1), start = btn(9);
      if (a && !prev.a) { this.menu.confirm = true; this.padUsed = true; }
      if (b && !prev.b) this.menu.back = true;
      if (start && !prev.start) { this.menu.pause = true; this.padUsed = true; }
      prev.a = a; prev.b = b; prev.start = start;
    }
  }
  takeMenu(): MenuInput {
    this.pollPadMenu();
    const m = this.menu;
    this.menu = { dx: 0, dy: 0, confirm: false, back: false, pause: false };
    return m;
  }

  // ---------------------------------------------------------------- game
  private keyboard(): PlayerInput {
    const inp = blank();
    const k = (a: keyof KeyBinds) => this.keyHeld(a);
    inp.mx = (k('right') ? 1 : 0) - (k('left') ? 1 : 0);
    inp.mz = (k('down') ? 1 : 0) - (k('up') ? 1 : 0);
    inp.boost = k('boost'); inp.hop = k('hop'); inp.missile = k('missile'); inp.saber = k('saber');
    inp.repair = k('repair'); inp.reload = k('reload'); inp.strike = k('strike'); inp.special = k('special');
    const ax = (k('aimRight') ? 1 : 0) - (k('aimLeft') ? 1 : 0);
    const az = (k('aimDown') ? 1 : 0) - (k('aimUp') ? 1 : 0);
    if (this.chase) {
      // 0.24.0: right mouse zooms, Q is held to paint missile targets, V is the special, middle-click / Z locks on
      inp.ax = ax; inp.az = az; inp.aimed = !!(ax || az); inp.fire = k('fire');
      inp.zoom = this.rightDown || this.keys.has('ControlLeft');
      inp.missile = this.keyBinds.missile.some(c => c !== 'Mouse2' && (c === 'Mouse0' ? this.mouseDown : c === 'Mouse1' ? this.midDown : this.keys.has(c)));
      inp.special = this.keyBinds.special.some(c => c !== 'Mouse1' && c !== 'Mouse2' && (c === 'Mouse0' ? this.mouseDown : this.keys.has(c)));
      return inp;
    }
    if (ax || az) { const l = Math.hypot(ax, az); inp.ax = ax / l; inp.az = az / l; inp.fire = true; inp.aimed = true; this.mouseActive = false; return inp; }
    if (this.mouseActive) {
      const g = this.screenToGround(this.mouseX, this.mouseY), p = this.playerPos();
      if (g) { const dx = g.x - p.x, dz = g.z - p.z, l = Math.hypot(dx, dz); if (l > 0.2) { inp.ax = dx / l; inp.az = dz / l; inp.aimed = true; } }
    }
    if (k('fire')) inp.fire = true;
    return inp;
  }
  private touch(): PlayerInput {
    const inp = blank();
    const [mx, mz] = this.touchVec(this.moveStick), [ax, az] = this.touchVec(this.aimStick);
    inp.mx = mx; inp.mz = mz; inp.ax = ax; inp.az = az; inp.aimed = Math.hypot(ax, az) > 0.2;
    inp.fire = !!this.aimStick;
    if (this.chase) { inp.ax = inp.az = 0; inp.aimed = false; inp.fire = this.tFire || this.tCursorDown; inp.zoom = this.tZoom; }
    inp.boost = this.tBtn.boost; inp.missile = this.tBtn.missile; inp.saber = this.tBtn.saber; inp.repair = this.tBtn.repair; inp.strike = this.tBtn.strike; inp.hop = this.tBtn.hop; inp.special = this.tBtn.special;
    return inp;
  }
  private merge(a: PlayerInput, b: PlayerInput): PlayerInput {
    const out = blank();
    if (Math.hypot(a.mx, a.mz) >= Math.hypot(b.mx, b.mz)) { out.mx = a.mx; out.mz = a.mz; } else { out.mx = b.mx; out.mz = b.mz; }
    const pick = b.aimed && !a.aimed ? b : a.aimed && !b.aimed ? a : b.fire && !a.fire ? b : a;
    out.ax = pick.ax; out.az = pick.az; out.aimed = a.aimed || b.aimed;
    out.fire = a.fire || b.fire; out.boost = a.boost || b.boost; out.missile = a.missile || b.missile; out.saber = a.saber || b.saber; out.repair = a.repair || b.repair; out.reload = a.reload || b.reload; out.strike = a.strike || b.strike; out.hop = a.hop || b.hop; out.special = a.special || b.special; out.zoom = a.zoom || b.zoom;
    return out;
  }
  /** 0.21.0: the pad flying the second frame in co-op; it is left out of P1's input. */
  p2Pad: number | null = null;
  /** The second frame's input from its own pad (null if that pad is gone). */
  pollPad(index: number): PlayerInput | null { const p = this.pads().find(o => o.index === index); return p ? this.padInput(p, true) : null; }
  poll(): PlayerInput {
    let inp = this.merge(this.keyboard(), this.touch());
    for (const p of this.pads()) if (p.index !== this.p2Pad) inp = this.merge(inp, this.padInput(p));
    inp.map = this.mapTap; this.mapTap = false;
    inp.lockTap = this.lockTapQ; this.lockTapQ = false; inp.flick = this.flickQ; this.flickQ = 0;
    if (!this.chase) this.tZoom = false;
    // Firing with no aim given (fire key, touch tap, trigger): aim at the nearest foe.
    if (!this.chase && (!inp.aimed || Math.hypot(inp.ax, inp.az) < 0.3)) {
      const f = this.nearestFoe();
      if (f && (inp.fire || !this.mouseActive)) { inp.ax = f[0]; inp.az = f[1]; }
      else if (Math.hypot(inp.mx, inp.mz) > 0.2) { const l = Math.hypot(inp.mx, inp.mz); inp.ax = inp.mx / l; inp.az = inp.mz / l; }
    }
    return inp;
  }
}
