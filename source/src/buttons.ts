// Touch keys: a gunmetal hexagon cockpit key with a Halcyon-orange rim, rendered in Blender
// (tools/blender/cockpit_buttons.py), up and pressed. Each action's stencil icon is drawn over it and backlit.
import keyUp from '../assets/ui/cockpit/key_up.png';
import keyDown from '../assets/ui/cockpit/key_down.png';
export function skinButtons() {
  const st = document.documentElement.style;
  st.setProperty('--key-up', `url(${keyUp})`); st.setProperty('--key-dn', `url(${keyDown})`);
}
/** Stencil icons (24x24, stroked in the key's glow colour). */
export const ICONS: Record<string, string> = {
  boost: '<path d="M5 15l7-6 7 6M5 20l7-6 7 6M12 3v4"/>',
  missile: '<path d="M4 20l3-3M7 17l9-9 3-5-5 3-9 9zM9 19l-1 2M5 15l-2 1M15 9l2 2"/>',
  saber: '<path d="M4 20l3-3M7 17l12-12M6 14l4 4M18 3l3 3"/>',
  repair: '<path d="M12 5v14M5 12h14M8 3h8M8 21h8"/>',
  hop: '<path d="M12 4v10M7 9l5-5 5 5M6 20h12M9 17l-2 3M15 17l2 3"/>',
  special: '<path d="M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"/>',
  rail: '<path d="M3 9h14M3 15h14M17 7v10M20 12h2M7 7v10M11 7v10"/>',
  bits: '<path d="M6 4l2 5-4 1zM18 4l-2 5 4 1zM6 20l2-5-4-1zM18 20l-2-5 4-1z"/><circle cx="12" cy="12" r="2"/>',
  harpoon: '<path d="M3 21l11-11M14 10l2-6 4 4-6 2M9 9l-3 3M15 15l3-3"/>',
  bazooka: '<path d="M2 14h15v-4H2zM17 9l4-2v10l-4-2M7 14l-1 5h3l1-5"/>',
  strike: '<path d="M12 3v6M12 15v6M3 12h6M15 12h6"/><circle cx="12" cy="12" r="3"/>',
};
export function iconSvg(k: string) { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[k] ?? ''}</svg>`; }
