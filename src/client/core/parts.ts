/**
 * Every part of the game main.ts makes and installs, by name, for the parts that need one another.
 * Each is set as it's made (see the install list in main.ts) and read when something happens (a
 * click, a key, a frame, a change), never while installing: so the order parts are installed in is
 * only the order they register in, and a part can reach one installed after it. Each part names the
 * ones it reaches for (a `Pick` of these). Types only.
 */
import type { installConversation } from '../features/conversation';
import type { installCooler } from '../features/cooler';
import type { installCoworkers } from '../features/coworkers';
import type { installHud } from '../features/hud';
import type { installNews } from '../features/news';
import type { installNewspaper } from '../features/newspaper';
import type { installSettings } from '../features/settings';
import type { installSocial } from '../features/social';
import type { installSpeech } from '../features/speech';
import type { installTitle } from '../features/title';
import type { Rooms } from './rooms';
import type { Stage } from './scene';
import type { View } from './view';

type Made<F extends (...args: never[]) => unknown> = ReturnType<F>;

export interface Parts {
  stage: Stage;
  view: View;
  rooms: Rooms;
  cooler: Made<typeof installCooler>;
  coworkers: Made<typeof installCoworkers>;
  hud: Made<typeof installHud>;
  conversation: Made<typeof installConversation>;
  newspaper: Made<typeof installNewspaper>;
  settings: Made<typeof installSettings>;
  social: Made<typeof installSocial>;
  speech: Made<typeof installSpeech>;
  title: Made<typeof installTitle>;
  news: Made<typeof installNews>;
}
