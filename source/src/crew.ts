// 0.20.0: the deck crew in the hangar and the opening. Real-proportion people (make_crew.py) placed round the
// frame, each playing its role's loop (marshaller with light wands, mechanic with a tablet, the deck officer),
// and crew walking across the deck behind. Cheap: three skinned meshes of ~7k triangles, one shared material.
import * as THREE from 'three';
import { crewMember, type CrewMember } from './render/models';

type Name = 'crewMarshal' | 'crewMech' | 'crewOfficer';
export interface Post { name: Name; x: number; y: number; z: number; face?: [number, number]; ry?: number; clip: 'idle' | 'work' | 'walk' }
export interface Walk { name: Name; from: [number, number]; to: [number, number]; speed?: number; y?: number }
interface Walker { c: CrewMember; a: THREE.Vector3; b: THREE.Vector3; t: number; len: number; speed: number; dir: number }

const wandMat = new THREE.MeshBasicMaterial({ color: 0xff9a30 });
const padMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff });
const padBack = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.6 });

export class DeckCrew {
  list: CrewMember[] = []; private walkers: Walker[] = []; wands: THREE.Mesh[] = [];
  constructor(scene: THREE.Object3D, posts: Post[], walks: Walk[] = []) {
    for (const p of posts) {
      const c = crewMember(p.name); if (!c) continue;
      c.root.position.set(p.x, p.y, p.z);
      c.root.rotation.y = p.face ? Math.atan2(p.face[0] - p.x, p.face[1] - p.z) : (p.ry ?? 0);
      scene.add(c.root); c.play(p.clip, 0); this.list.push(c);
      if (p.name === 'crewMarshal' && p.clip === 'work') for (const h of ['hand_l', 'hand_r']) {
        const b = c.bone(h); if (!b) continue;
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.48, 6), wandMat); w.position.set(0, 0.26, 0.02); b.add(w); this.wands.push(w);
      }
      if (p.name === 'crewMech' && p.clip === 'work') {
        const b = c.bone('hand_l'); if (b) {
          const pad = new THREE.Group(); const back = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.27), padBack); pad.add(back);
          const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.23), padMat); scr.rotation.x = -Math.PI / 2; scr.position.y = 0.007; pad.add(scr);
          pad.position.set(-0.04, 0.09, 0.06); pad.rotation.set(0.3, 0, 1.3); b.add(pad);
        }
      }
    }
    for (const w of walks) {
      const c = crewMember(w.name); if (!c) continue;
      const a = new THREE.Vector3(w.from[0], w.y ?? 0, w.from[1]), b = new THREE.Vector3(w.to[0], w.y ?? 0, w.to[1]);
      scene.add(c.root); c.play('walk', 0);
      this.walkers.push({ c, a, b, t: Math.random(), len: a.distanceTo(b), speed: w.speed ?? 1.35, dir: 1 });
      this.list.push(c);
    }
  }
  /** wand glow colour: amber while waiting, green when the frame is cleared to launch */
  setWands(hex: number) { wandMat.color.setHex(hex); }
  update(dt: number) {
    for (const c of this.list) c.mixer.update(dt);
    for (const w of this.walkers) {
      w.t += (w.speed * dt / w.len) * w.dir;
      if (w.t > 1 || w.t < 0) { w.dir *= -1; w.t = Math.max(0, Math.min(1, w.t)); }
      const from = w.dir > 0 ? w.a : w.b, to = w.dir > 0 ? w.b : w.a;
      w.c.root.position.lerpVectors(w.a, w.b, w.t);
      w.c.root.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    }
  }
  dispose(scene: THREE.Object3D) { for (const c of this.list) scene.remove(c.root); this.list = []; this.walkers = []; }
}
