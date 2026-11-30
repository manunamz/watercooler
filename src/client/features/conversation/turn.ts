// What a turn in the conversation is made of: the reply as parsed, the sentences being voiced, and
// the line it leaves in the log. Types and two dice, shared by the director and its helpers.

import type { Emotion } from '../../../shared/emotions';
import type { Article } from '../../../shared/types';
import type { Character } from '../coworkers/character';

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

/** A reply as the format asks for it: a feeling, a private thought, and what's said. */
export interface Reply {
  feel: Emotion | null;
  intensity: number;
  think: string;
  say: string;
  sawMarkers: boolean;
}

/** A line in the conversation log, from the player or a coworker. */
export interface LogEntry {
  /** 'player', or the coworker's spec id. */
  who: string;
  name: string;
  text: string;
  ts: number;
  emotion?: Emotion | null;
  intensity?: number;
  thought?: string;
  /** Cut off mid-sentence. */
  cut?: boolean;
}

/** What the director tells the HUD and the feed rail. */
export interface DirectorUi {
  addLine(e: LogEntry): void;
  toast(message: string, kind?: string): void;
  prefill?(text: string): void;
  address?(name: string, stack: boolean): void;
  talkingAbout?(postId: string, who: string): void;
}

export type TurnKind = 'open' | 'newtopic' | 'followup' | 'event' | 'answer' | 'reply';

/** One sentence of a spoken line: synthesized by Kokoro, or left to the system voice. */
export interface Sentence {
  start: number;
  end: number;
  text: string;
  state: 'system' | 'synth' | 'ready';
  buffer: AudioBuffer | null;
}

export interface Playing {
  sent: Sentence;
  t0: number;
  dur: number;
  src?: AudioBufferSourceNode;
  system?: boolean;
  waiting?: boolean;
  ended?: boolean;
}

/** A coworker's turn to talk, from planning it to the last word. */
export interface Turn {
  agent: Character;
  kind: TurnKind;
  group?: Character[] | 'all' | null;
  topic?: Article | null;
  label?: string;
  raw: string;
  parsed: Reply | null;
  revealed: number;
  started: boolean;
  streamDone: boolean;
  failed: unknown;
  spokenTo: number;
  ttsPending: number;
  abort?: AbortController;
  activeAt?: number;
  entry?: LogEntry;
  felt?: boolean;
  shownThink?: string;
  speakAt?: number;
  shown?: number;
  reacted?: boolean;
  doneAt?: number;
  sents?: Sentence[];
  cut?: number;
  playIdx?: number;
  playing?: Playing | null;
  stopAudio?: () => void;
}
