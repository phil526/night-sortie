// The Blender-built units and props (assets/models/*.glb). Parsed once from the inlined file (no fetch,
// so it works inside the Claude link too). If parsing fails the game falls back to the code-built frames.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import unitsUrl from '../../assets/models/ns_units.glb';
import propsUrl from '../../assets/models/ns_props.glb';
import cineUrl from '../../assets/models/ns_cine.glb';
import worldUrl from '../../assets/models/ns_world.glb';
import stagesUrl from '../../assets/models/ns_stages.glb';

export const MODELS: { units: THREE.Object3D | null; props: THREE.Object3D | null; cine: THREE.Object3D | null; world: THREE.Object3D | null; stages: THREE.Object3D | null } = { units: null, props: null, cine: null, world: null, stages: null };

function bytes(url: string): ArrayBuffer {
  const b64 = url.slice(url.indexOf(',') + 1), bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
function parse(url: string): Promise<THREE.Object3D | null> {
  return new Promise(res => {
    if (!url.startsWith('data:')) { fetch(url).then(r => r.arrayBuffer()).then(b => new GLTFLoader().parse(b, '', g => res(g.scene), () => res(null))).catch(() => res(null)); return; }
    try { new GLTFLoader().parse(bytes(url), '', g => res(g.scene), () => res(null)); } catch { res(null); }
  });
}
export async function loadModels() {
  if (new URLSearchParams(location.search).has('nomodels')) return;
  MODELS.units = await parse(unitsUrl);
  MODELS.props = await parse(propsUrl);
  MODELS.cine = await parse(cineUrl);
  MODELS.world = await parse(worldUrl);
  MODELS.stages = await parse(stagesUrl);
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
