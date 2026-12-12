// The Blender-built units and props (assets/models/*.glb). Parsed once from the inlined file (no fetch,
// so it works inside the Claude link too). If parsing fails the game falls back to the code-built frames.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import hangarUrl from '../../assets/models/ns_hangar.glb';
import crewUrl from '../../assets/models/ns_crew.glb';
import hangarLmUrl from '../../assets/tex/hangar_lm.jpg';
import hangarLmInfo from '../../assets/tex/hangar_lm.json';
import unitsUrl from '../../assets/models/ns_units.glb';
import propsUrl from '../../assets/models/ns_props.glb';
import cineUrl from '../../assets/models/ns_cine.glb';
import worldUrl from '../../assets/models/ns_world.glb';
import stagesUrl from '../../assets/models/ns_stages.glb';

export const MODELS: { units: THREE.Object3D | null; props: THREE.Object3D | null; cine: THREE.Object3D | null; world: THREE.Object3D | null; stages: THREE.Object3D | null; hangar: THREE.Object3D | null; crew: THREE.Object3D | null; crewClips: THREE.AnimationClip[] } = { units: null, props: null, cine: null, world: null, stages: null, hangar: null, crew: null, crewClips: [] };

function bytes(url: string): ArrayBuffer {
  const b64 = url.slice(url.indexOf(',') + 1), bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
function parseFull(url: string): Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null> {
  const L = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  return new Promise(res => {
    if (!url.startsWith('data:')) { fetch(url).then(r => r.arrayBuffer()).then(b => L().parse(b, '', g => res(g), () => res(null))).catch(() => res(null)); return; }
    try { L().parse(bytes(url), '', g => res(g), () => res(null)); } catch { res(null); }
  });
}
async function parse(url: string): Promise<THREE.Object3D | null> { const g = await parseFull(url); return g ? g.scene : null; }
export async function loadModels() {
  if (new URLSearchParams(location.search).has('nomodels')) return;
  MODELS.units = await parse(unitsUrl);
  MODELS.props = await parse(propsUrl);
  MODELS.cine = await parse(cineUrl);
  MODELS.world = await parse(worldUrl);
  MODELS.stages = await parse(stagesUrl);
  MODELS.hangar = await parse(hangarUrl);
  const cr = await parseFull(crewUrl); if (cr) { MODELS.crew = cr.scene; MODELS.crewClips = cr.animations; }
  if (MODELS.world) MODELS.world.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  if (MODELS.props) MODELS.props.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  if (MODELS.units) MODELS.units.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
}
/** A deep copy of one named unit from the units file (geometry shared, materials shared until replaced). */
export function unit(name: string): THREE.Object3D | null {
  const t = MODELS.units?.getObjectByName(name);
  return t ? t.clone(true) : null;
}
export function prop(name: string): THREE.Object3D | null {
  const t = MODELS.props?.getObjectByName(name) ?? MODELS.world?.getObjectByName(name) ?? MODELS.stages?.getObjectByName(name);
  return t ? t.clone(true) : null;
}
/** The first mesh of a prop (for instancing many copies). */
export function propMesh(name: string): THREE.Mesh | null {
  const t = MODELS.props?.getObjectByName(name) ?? MODELS.stages?.getObjectByName(name); let m: THREE.Mesh | null = null;
  t?.traverse(o => { if (!m && (o as THREE.Mesh).isMesh) m = o as THREE.Mesh; });
  return m;
}
/** One piece of the opening's sets (hangar, shuttle, crew, pod), deep-copied. */
export function cine(name: string): THREE.Object3D | null {
  const t = MODELS.cine?.getObjectByName(name);
  return t ? t.clone(true) : null;
}

// ---------------------------------------------------------------- 0.20.0: the baked hangar and the deck crew
let _lmTex: THREE.Texture | null = null, _hMat: THREE.MeshBasicMaterial | null = null;
/** HANGAR_GAIN scales the baked light (the game's tone mapping differs from Blender's). */
export const HANGAR_GAIN = { value: 1.0 };
/**
 * The launch hangar with its light baked in: drawn unlit (MeshBasicMaterial + lightmap), so it costs one cheap
 * draw however many lamps it shows. The glow pieces (lamp*, ll*, ctrl, bcn*) keep their names for the game to drive.
 */
export function hangarSet(): THREE.Object3D | null {
  const t = MODELS.hangar?.getObjectByName('hangar'); if (!t) return null;
  const h = t.clone(true);
  if (!_lmTex) { _lmTex = new THREE.TextureLoader().load(hangarLmUrl); _lmTex.colorSpace = THREE.SRGBColorSpace; _lmTex.flipY = false; _lmTex.channel = 0; _lmTex.anisotropy = 4; }
  if (!_hMat) {
    _hMat = new THREE.MeshBasicMaterial({ vertexColors: true, lightMap: _lmTex, lightMapIntensity: (hangarLmInfo as { scale: number }).scale * Math.PI * HANGAR_GAIN.value, fog: true });
  }
  h.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.getAttribute('uv') && !/^(lamp|ll[LR]|ctrl|bcn)/.test(m.name)) { m.material = _hMat!; m.castShadow = false; m.receiveShadow = false; } });
  return h;
}
export function setHangarGain(g: number) { HANGAR_GAIN.value = g; if (_hMat) _hMat.lightMapIntensity = (hangarLmInfo as { scale: number }).scale * Math.PI * g; }
let _crewMat: THREE.MeshStandardMaterial | null = null;
export interface CrewMember { root: THREE.Object3D; mixer: THREE.AnimationMixer; play(name: 'idle' | 'work' | 'walk', fade?: number): void; bone(n: string): THREE.Object3D | undefined }
/** A deck crew member (crewMarshal, crewMech, crewOfficer): skinned, with its idle / work / walk clips. */
export function crewMember(name: 'crewMarshal' | 'crewMech' | 'crewOfficer'): CrewMember | null {
  const t = MODELS.crew?.getObjectByName(name); if (!t) return null;
  const root = skClone(t);
  if (!_crewMat) _crewMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  root.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isMesh) { m.material = _crewMat!; m.frustumCulled = false; } });
  const mixer = new THREE.AnimationMixer(root);
  // the clips come out of Blender named per armature track (idle, work, walk); pick the ones that drive this rig
  const byName = (n: string) => MODELS.crewClips.find(c => c.name === `${name}|${n}`);
  let cur: THREE.AnimationAction | null = null;
  return {
    root, mixer, bone: (n: string) => { let f: THREE.Object3D | undefined; root.traverse(o => { if (!f && (o.name === n || new RegExp('^' + n + '_\\d+$').test(o.name))) f = o; }); return f; },
    play(n, fade = 0.3) {
      const c = byName(n); if (!c) return;
      const a = mixer.clipAction(c); if (a === cur) return;
      a.reset().setEffectiveWeight(1).fadeIn(fade).play(); a.time = Math.random() * c.duration; if (cur) cur.fadeOut(fade); cur = a;
    },
  };
}
