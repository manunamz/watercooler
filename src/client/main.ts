import './style.css';
import type { Ctx } from './core/context';
import { createCtx } from './core/ctx';
import { installLoop } from './core/loop';
import type { Parts } from './core/parts';
import { installRooms } from './core/rooms';
import { createStage } from './core/scene';
import { installView } from './core/view';
import { installConversation } from './features/conversation';
import { installCooler } from './features/cooler';
import { installCoworkers } from './features/coworkers';
import { installHud } from './features/hud';
import { installLinks } from './features/links';
import { installNews } from './features/news';
import { installNewspaper } from './features/newspaper';
import { installSettings } from './features/settings';
import { installSocial } from './features/social';
import { installSpeech } from './features/speech';
import { installTitle } from './features/title';
import { installKeyboard } from './input/keyboard';
import { installPointer } from './input/pointer';
import { loadSettings, saveSettings } from './settings';

declare global {
  interface Window {
    /** Handy from the devtools console (and used by scripts/speech-check.ts). */
    __watercooler?: { ctx: Ctx; parts: Parts; director: Parts['conversation']; speech: Ctx['speech']; audio: Ctx['audio']; settings: Ctx['settings'] };
  }
}

const settings = loadSettings();
// written straight back, so a first visit's dice (the coworkers' looks) are kept even before anything's changed
saveSettings(settings);

function webglOk() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}
if (!webglOk()) {
  document.querySelector('#title')!.innerHTML = '<div class="title-card"><h1>Watercooler</h1><p>This browser can’t run WebGL, which the office needs. Try a recent Chrome, Firefox, Safari or Edge.</p></div>';
  throw new Error('no webgl');
}

// ---- The context every part of the game plugs into (see core/context.ts) ---------------------------
// Every part below goes into `parts` as it's made; one reaches another only when something happens,
// so the order here is the order they register in (ticks, keys, interactions, listeners), and it's
// kept on purpose.
const parts = {} as Parts;
const { ctx, core } = createCtx(settings, parts);
parts.stage = createStage(document.querySelector<HTMLCanvasElement>('#scene')!);

// ---- The game's own parts ----------------------------------------------------------------------------
installLoop(ctx, core, parts.stage);
parts.view = installView(ctx, parts.stage);
installPointer(ctx, parts.view);
installKeyboard(ctx);
parts.rooms = installRooms(ctx, parts.stage);

// ---- The install list --------------------------------------------------------------------------------
// What stands in the room, and then the room itself: it goes up once they're installed, so it's built
// before anything else rolls dice.
parts.cooler = installCooler(ctx);
parts.coworkers = installCoworkers(ctx, parts);
ctx.rooms.enter(settings.skin, { sfPhase: settings.sfPhase });

parts.hud = installHud(ctx, parts);
parts.conversation = installConversation(ctx, parts);
parts.newspaper = installNewspaper(ctx, parts);
parts.settings = installSettings(ctx, parts);
parts.social = installSocial(ctx, parts);
parts.speech = installSpeech(ctx, parts);
installLinks(ctx);
parts.title = installTitle(ctx, parts);
parts.news = installNews(ctx, parts);

window.__watercooler = { ctx, parts, director: parts.conversation, speech: ctx.speech, audio: ctx.audio, settings };
