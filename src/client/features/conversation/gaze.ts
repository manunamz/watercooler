// Where everyone at the cooler looks: the speaker at you or whoever spoke last, listeners at the
// speaker, all of them at the jug when something turns up in it; and the view drifts to the speaker.

import * as THREE from 'three';
import type { Character } from '../coworkers/character';
import type { Director } from './director';
import { pick, rand } from './turn';

export type GazeTarget = Character | 'player' | 'surprise' | 'cooler' | 'paper' | 'down';

export function updateGaze(d: Director, dt: number, t: number) {
  const speaker = d.active?.agent;
  const typing = t < d.typingUntil;
  const playerHead = d.ctx.camera.position;
  const lastPlayer = d.history.length && d.history[d.history.length - 1].who === 'player';
  for (const a of d.agents) {
    let g = d.gaze.get(a);
    if (!g || t > g.until) {
      g = { until: t + rand(1.8, 5) } as { until: number; target?: GazeTarget };
      const others = d.agents.filter((x) => x !== a);
      if (d.event && t < d.event.until) g.target = 'surprise';
      else if (a === speaker) {
        const prev = d.history[d.history.length - 2];
        const prevAgent = prev && d.agents.find((x) => x.spec.id === prev.who && x !== a);
        const r = Math.random();
        g.target = r < (lastPlayer || d.active!.kind === 'reply' || d.active!.kind === 'open' ? 0.6 : 0.3) ? 'player' : prevAgent && r < 0.75 ? prevAgent : others.length ? pick(others) : 'player';
        g.until = t + rand(1.2, 3);
      } else if (speaker) {
        g.target = Math.random() < 0.85 ? speaker : Math.random() < 0.5 ? 'player' : 'paper';
      } else if (typing) {
        g.target = Math.random() < 0.8 ? 'player' : pick([...others, 'player']);
      } else {
        const r = Math.random();
        g.target = r < 0.35 ? 'player' : r < 0.7 && others.length ? pick(others) : r < 0.85 ? 'cooler' : 'down';
      }
      d.gaze.set(a, g);
    }
    if (d.event && t < d.event.until && g.target !== 'surprise') g.until = 0;
    let p: THREE.Vector3;
    if (g.target === 'player') p = playerHead.clone();
    else if (g.target === 'surprise') p = d.cooler()!.surpriseWorld || new THREE.Vector3(0, 1.2, 0);
    else if (g.target === 'cooler') p = new THREE.Vector3(0, 1.2, 0);
    else if (g.target === 'paper') p = d.cooler()!.paperWorld.clone().setY(1.5);
    else if (g.target === 'down') p = a.root.localToWorld(new THREE.Vector3(0.1, 0.6, 0.8));
    else if (typeof g.target === 'object') p = g.target.headWorld();
    else p = playerHead.clone();
    a.setLook(p);
  }
  if (d.s.autoFocus && speaker && (speaker.speaking || speaker.thinking)) d.ctx.view.focus = speaker.headWorld().clone().add(new THREE.Vector3(0, -0.15, 0));
  else d.ctx.view.focus = null;
}
