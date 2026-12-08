// 0.15.0: the hangar bay between sorties. The Kestrel stands on the Halcyon's launch deck with the crew around it;
// the camera drifts round it and swings in on whichever part of the frame the loadout menu is pointing at.
// Built light (like the iPad opening): a sky fill and two point lights, no shadows, few particles.
import * as THREE from 'three';
import { HERO, nightSky } from './game';
import { Mech } from './render/mechs';
import { cine } from './render/models';
import type { Slot } from './loot';
import type { Sub } from './arms';

export type Focus = Slot | 'SPECIAL' | 'ALL' | 'LAUNCH';
const v = new THREE.Vector3(), v2 = new THREE.Vector3();

export class Bay {
  scene = new THREE.Scene();
  mech: Mech;
  focus: Focus = 'ALL';
  private t = 0; private crew: THREE.Object3D[] = []; private lls: THREE.MeshBasicMaterial[] = [];
  private camPos = new THREE.Vector3(9, 3.2, 13); private camLook = new THREE.Vector3(0, 2.4, 2);
  private spark: { m: THREE.Mesh; v: THREE.Vector3; t: number }[] = []; private sparkT = 1;
  private weld: THREE.PointLight; private launchT = -1;
  constructor(env: THREE.Texture | null) {
    const s = this.scene;
    s.background = nightSky(); s.environment = env; s.environmentIntensity = 0.12;
    s.fog = new THREE.Fog(0x05060c, 30, 110);
    s.add(new THREE.HemisphereLight(0x6a7aa0, 0x18181c, 1.35));
    const key = new THREE.PointLight(0xffe6c8, 160, 60, 1.2); key.position.set(4, 10, 8); s.add(key);
    const rim = new THREE.PointLight(0x80b0ff, 70, 40, 1.3); rim.position.set(-6, 6, -6); s.add(rim);
    this.weld = new THREE.PointLight(0x9fd8ff, 0, 10, 1.6); s.add(this.weld);
    const hangar = cine('hangar');
    if (hangar) {
      s.add(hangar);
      hangar.traverse(o => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        if (/^ll[LR]\d/.test(m.name)) { const mat = new THREE.MeshBasicMaterial({ color: 0xff2010 }); m.material = mat; this.lls.push(mat); }
        else if (/^lamp|^ctrl/.test(m.name)) m.material = new THREE.MeshBasicMaterial({ color: /^ctrl/.test(m.name) ? 0x60ffb0 : 0xfff0d8 });
      });
    } else {
      const f = new THREE.Mesh(new THREE.BoxGeometry(16, 0.3, 64), new THREE.MeshStandardMaterial({ color: 0x3a3e46 })); f.position.set(0, -0.15, 26); s.add(f);
    }
    const sh = cine('shuttle'); if (sh) { sh.position.set(0, 0, 2); s.add(sh); }
    for (const [name, x, z, ry] of [['crewA', -3.6, 5.5, 2.6], ['crewB', 4.2, 6.5, -0.6], ['crewA', -4.6, -1.5, 0.9]] as const) {
      const c = cine(name); if (!c) continue; c.position.set(x, 0, z); c.rotation.y = ry; s.add(c); this.crew.push(c);
      c.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && /wand/.test(m.name)) m.material = new THREE.MeshBasicMaterial({ color: 0xff9a30 }); });
    }
    this.mech = new Mech('kestrel', HERO); this.mech.root.position.set(0, 0.45, 2); s.add(this.mech.root);
    this.mech.setHatch(1, true);
    const sg = new THREE.SphereGeometry(0.05, 4, 3);
    for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xffe0a0 })); m.visible = false; s.add(m); this.spark.push({ m, v: new THREE.Vector3(), t: 0 }); }
  }
  setSub(s: Sub | null) { this.mech.setSub(s); }
  /** Something was fitted or tuned: a shower of welding sparks where the camera is looking. */
  fitFx() { this.sparkT = 0; }
  launch() { this.launchT = 0; }

  /** Where the camera looks for each part of the loadout. */
  private target(out: THREE.Vector3, look: THREE.Vector3) {
    const m = this.mech, f = this.focus;
    m.root.updateMatrixWorld(true);
    const at = (o: THREE.Object3D) => o.getWorldPosition(look);
    const c = v2.set(0, 2.4, 2);
    const side = (dist: number, up: number, fwd: number) => {
      // camera on the same side of the frame as the part, a little in front of it
      const dx = look.x - c.x, sx = Math.abs(dx) < 0.05 ? 1 : Math.sign(dx);
      out.set(look.x + sx * dist, look.y + up, look.z + fwd);
    };
    switch (f) {
      case 'RIFLE': at(m.muzzle); look.lerp(at2(m.armR), 0.5); side(4.6, 0.7, 4.2); break;
      case 'MISSILES': at(m.pod); side(4.4, 1.8, 3.4); break;
      case 'SABER': at(m.armL); side(4.4, 0.4, 4); break;
      case 'ARMOUR': at(m.torso); look.y += 0.4; out.set(look.x + 1.8, look.y + 0.6, look.z + 4.6); break;
      case 'THRUSTERS': at(m.torso); look.y += 0.3; look.z -= 0.4; out.set(look.x + 3.2, look.y + 1.2, look.z - 4.8); break;
      case 'SPECIAL': if (m.sub) { m.sub.getWorldPosition(look); look.lerp(at2(m.torso), 0.4); side(5.6, 1.4, 4.6); } else { at(m.torso); out.set(look.x - 3.5, look.y + 1, look.z + 3.5); } break;
      case 'LAUNCH': look.set(0, 2.2, 6); out.set(2.4, 2.6, -6); break;
      default: {
        // the whole frame, drifting slowly round the front
        const a = 0.55 + Math.sin(this.t * 0.11) * 0.45;
        look.set(0, 2.3, 2); out.set(Math.sin(a) * 9.5, 3.1 + Math.sin(this.t * 0.07) * 0.4, 2 + Math.cos(a) * 9.5);
      }
    }
  }
  update(dt: number, cam: THREE.PerspectiveCamera) {
    this.t += dt;
    const m = this.mech;
    m.animate(dt, 0, false, 0, 0);
    // eyes on, hatch open while it waits; it shuts on launch
    for (const e of m.eyes) e.visible = true; for (const h of m.halos) h.visible = true;
    m.setHatch(this.launchT >= 0 ? 0 : 1);
    if (this.launchT >= 0) { this.launchT += dt; m.crouch = 1; m.flare = Math.min(1, this.launchT * 2); for (const f of m.flames) f.scale.set(1.2, 1.6 + this.launchT * 2, 1.2); }
    // deck crew: one waves the wands, the others work
    this.crew.forEach((c, i) => { for (const a of c.children) if (/arm/.test(a.name)) a.rotation.x = i === 1 ? Math.PI * 0.85 + Math.sin(this.t * 4 + (a.name.endsWith('L') ? 0 : 1.4)) * 0.4 : 0.3 + Math.sin(this.t * 1.3 + i) * 0.15; });
    // launch lights pulse red while the frame is on the deck, green at launch
    const green = this.launchT >= 0;
    for (const l of this.lls) l.color.setHex(green ? 0x30ff70 : (Math.sin(this.t * 3) > 0 ? 0xff2010 : 0x601008));
    // camera
    this.target(v, look0);
    const k = Math.min(1, dt * 2.6);
    this.camPos.lerp(v, k); this.camLook.lerp(look0, k);
    cam.position.copy(this.camPos); cam.lookAt(this.camLook);
    // sparks after a fitting
    this.sparkT += dt;
    if (this.sparkT < 0.5) {
      for (const p of this.spark) if (p.t <= 0 && Math.random() < 0.5) { p.m.position.copy(this.camLook); p.v.set((Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6); p.t = 0.4 + Math.random() * 0.5; p.m.visible = true; }
      this.weld.position.copy(this.camLook); this.weld.intensity = 40 * (1 - this.sparkT / 0.5) * (0.6 + Math.random() * 0.4);
    } else this.weld.intensity = 0;
    for (const p of this.spark) if (p.t > 0) { p.t -= dt; p.v.y -= 14 * dt; p.m.position.addScaledVector(p.v, dt); if (p.t <= 0) p.m.visible = false; }
  }
}
const look0 = new THREE.Vector3();
const at2 = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
