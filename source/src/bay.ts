// 0.15.0: the hangar bay between sorties. The Kestrel stands on the Halcyon's launch deck with the crew around it;
// the camera drifts round it and swings in on whichever part of the frame the loadout menu is pointing at.
// Built light (like the iPad opening): a sky fill and two point lights, no shadows, few particles.
import * as THREE from 'three';
import { HERO, nightSky } from './game';
import { Mech, type MechKind } from './render/mechs';
import { cine, hangarSet } from './render/models';
import { DeckCrew } from './crew';
import { HangarLife } from './hangarlife';
import { blob } from './render/textures';
import type { Slot } from './loot';
import type { Sub } from './arms';

export type Focus = Slot | 'SPECIAL' | 'ALL' | 'LAUNCH';
const v = new THREE.Vector3(), v2 = new THREE.Vector3();

export class Bay {
  scene = new THREE.Scene();
  mech: Mech;
  focus: Focus = 'ALL';
  private t = 0; private crew: DeckCrew; private lls: THREE.MeshBasicMaterial[] = [];
  private camPos = new THREE.Vector3(9, 3.2, 13); private camLook = new THREE.Vector3(0, 2.4, 2);
  private spark: { m: THREE.Mesh; v: THREE.Vector3; t: number }[] = []; private sparkT = 1;
  private weld: THREE.PointLight; private launchT = -1;
  // 0.20: the install moment: a parts crate lowered on the crane cable, a long weld, then the kit appears
  private installT = -1; private crate: THREE.Group; private cable: THREE.Mesh; private crateTop = new THREE.Vector3(); private crateAt = new THREE.Vector3(); private crateSet = false;
  life: HangarLife;
  constructor(env: THREE.Texture | null, lite = false) {
    const s = this.scene;
    s.background = nightSky(); s.environment = env; s.environmentIntensity = 0.12;
    s.fog = new THREE.Fog(0x05060c, 45, 130);
    s.add(new THREE.HemisphereLight(0x6a7aa0, 0x18181c, 1.35));
    const key = new THREE.PointLight(0xffe6c8, 120, 60, 1.2); key.position.set(4, 10, 8); s.add(key);
    const rim = new THREE.PointLight(0x80b0ff, 70, 40, 1.3); rim.position.set(-6, 6, -6); s.add(rim);
    this.weld = new THREE.PointLight(0x9fd8ff, 0, 10, 1.6); s.add(this.weld);
    // 0.20: the rebuilt hangar with its light baked in (drawn unlit), so the lamps below only light the frame
    const hangar = hangarSet() ?? cine('hangar');
    if (hangar) {
      s.add(hangar);
      hangar.traverse(o => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        if (/^ll[LR]\d/.test(m.name)) { const mat = new THREE.MeshBasicMaterial({ color: 0xff2010 }); m.material = mat; this.lls.push(mat); }
        else if (/^lamp|^ctrl|^bcn/.test(m.name)) m.material = new THREE.MeshBasicMaterial({ color: /^ctrl/.test(m.name) ? 0x60ffb0 : /^bcn/.test(m.name) ? 0xffa020 : 0xfff0d8, fog: false });
      });
    } else {
      const f = new THREE.Mesh(new THREE.BoxGeometry(16, 0.3, 64), new THREE.MeshStandardMaterial({ color: 0x3a3e46 })); f.position.set(0, -0.15, 26); s.add(f);
    }
    const sh = cine('shuttle'); if (sh) { sh.position.set(0, 0, 2); s.add(sh); }
    this.life = new HangarLife(s, hangar, lite);
    // contact shadow under the frame and the shuttle (the bake has no frame in it)
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(7, 8), new THREE.MeshBasicMaterial({ map: blob(), color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.03, 2); s.add(shadow);
    // the deck crew: marshaller in front, mechanic on the tower walkway, the deck officer watching, two crossing
    this.crew = new DeckCrew(s, [
      { name: 'crewMarshal', x: -2.6, y: 0, z: 8.2, face: [0, 2], clip: 'work' },
      { name: 'crewMech', x: 4.3, y: 3.05, z: 1.2, face: [1.5, 2], clip: 'work' },
      { name: 'crewOfficer', x: -5.6, y: 0, z: -1.5, face: [0, 3], clip: 'work' },
    ], [
      { name: 'crewMech', from: [-8.6, 12], to: [-8.6, 30], speed: 1.3 },
      { name: 'crewOfficer', from: [8.4, 16], to: [8.4, 4], speed: 1.1 },
    ]);
    this.mech = new Mech('kestrel', HERO); this.mech.root.position.set(0, 0.45, 2); s.add(this.mech.root);
    this.mech.setHatch(1, true);
    const sg = new THREE.SphereGeometry(0.05, 4, 3);
    this.crate = new THREE.Group(); this.crate.visible = false; s.add(this.crate);
    const cm = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.7, metalness: 0.3 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.7), cm); this.crate.add(box);
    for (const y of [-0.31, 0.31]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.06, 0.76), new THREE.MeshStandardMaterial({ color: 0xd8a020, roughness: 0.6 })); f.position.y = y; this.crate.add(f); }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.72), new THREE.MeshBasicMaterial({ color: 0x7fb4ff })); stripe.name = 'stripe'; this.crate.add(stripe);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 10), new THREE.MeshStandardMaterial({ color: 0x202226, metalness: 0.6, roughness: 0.4 })); hook.position.y = 0.48; this.crate.add(hook);
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 5).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0x15171a })); this.cable.visible = false; s.add(this.cable);
    for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xffe0a0 })); m.visible = false; s.add(m); this.spark.push({ m, v: new THREE.Vector3(), t: 0 }); }
  }
  setSub(s: Sub | null) { this.mech.setSub(s); }
  /** 0.21.0: swap the frame on the deck for another class. */
  setFrame(kind: MechKind, sub: Sub | null) {
    if (this.mech.kind === kind) return;
    this.scene.remove(this.mech.root);
    this.mech = new Mech(kind, HERO); this.mech.root.position.set(0, 0.45, 2); this.scene.add(this.mech.root);
    this.mech.setHatch(1, true); this.mech.setSub(sub);
  }
  /** Something was fitted or tuned: a shower of welding sparks where the camera is looking. */
  fitFx() { this.sparkT = 0; }
  launch() { this.launchT = 0; }
  /** The install moment for a part on the focused slot (crate colour = the part's grade). */
  install(gradeHex: number) {
    this.installT = 0; this.crateSet = false;
    ((this.crate.getObjectByName('stripe') as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(gradeHex);
  }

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
    this.crew.update(dt); this.crew.setWands(this.launchT >= 0 ? 0x40ff80 : 0xff9a30);
    this.life.setScale(window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.6) * 0.5 / Math.tan(cam.fov * Math.PI / 360)); this.life.update(dt);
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
    // install: the crate comes down beside the part, the weld runs, the crate goes back up
    if (this.installT >= 0) {
      const t = (this.installT += dt);
      if (!this.crateSet && t > 0.15) { this.crateSet = true; this.crateAt.copy(this.camLook); this.crateAt.x += this.crateAt.x >= 0 ? 1.1 : -1.1; this.crateAt.y += 0.6; this.crateTop.copy(this.crateAt); this.crateTop.y = 12.5; }
      const down = t < 0.9 ? 1 - Math.pow(1 - t / 0.9, 3) : t < 1.9 ? 1 : Math.max(0, 1 - (t - 1.9) / 0.7);
      this.crate.visible = this.cable.visible = this.crateSet && t < 2.6;
      this.crate.position.lerpVectors(this.crateTop, this.crateAt, down);
      this.crate.position.x += Math.sin(t * 5) * 0.05 * (t < 1.2 ? 1 : 0.3);
      this.cable.position.copy(this.crate.position); this.cable.position.y += 0.6; this.cable.scale.y = Math.max(0.01, 12.5 - this.cable.position.y);
      if (t > 0.9 && t < 1.9) { if (this.sparkT > 0.25) this.sparkT = 0.1; }
      if (t > 1.18 && t < 1.32) this.weld.intensity = 70;
      if (t > 2.6) { this.installT = -1; this.crate.visible = this.cable.visible = false; }
    }
    for (const p of this.spark) if (p.t > 0) { p.t -= dt; p.v.y -= 14 * dt; p.m.position.addScaledVector(p.v, dt); if (p.t <= 0) p.m.visible = false; }
  }
}
const look0 = new THREE.Vector3();
const at2 = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
