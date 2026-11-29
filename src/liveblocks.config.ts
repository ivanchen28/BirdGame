import { createClient, LiveList } from "@liveblocks/client";
import { createRoomContext } from "@liveblocks/react";
import type { Action } from "./engine/types";

const client = createClient({
  publicApiKey: "pk_prod_YrPRZ9Jq9G6RnsNXsozxohxv-knwkFi02iqrbxoNUCZkXZifXE0ER9RKNqBUhfEw",
});

export type Presence = {
  name: string | null;
  color: string | null;
};

export const initialPresence: Presence = { name: null, color: null };

export type LobbyPlayer = { name: string; color: string };

export type GameInfo = {
  seed: string;
  players: LobbyPlayer[];
  startedAt: number;
};

/**
 * Storage v2: only the lobby, the game setup (seed + seating) and the append-only action log.
 * The whole game state is derived on every client by replaying `actions` through the engine.
 */
export type Storage = {
  version: number;
  lobby: LobbyPlayer[];
  game: GameInfo | null;
  actions: LiveList<Action>;
};

export const STORAGE_VERSION = 2;

export function createInitialStorage(): Storage {
  return { version: STORAGE_VERSION, lobby: [], game: null, actions: new LiveList<Action>([]) };
}

/** Each game lives in its own room. Old manual-mode rooms ("wingspan-game") are left untouched. */
export function roomIdFor(code: string): string {
  return `wingspan-v2-${code.toLowerCase()}`;
}

const roomContext = createRoomContext<Presence, Storage>(client);
export const { RoomProvider } = roomContext;
// Suspense hooks: storage is always loaded when components render (wrapped in ClientSideSuspense).
export const { useStorage, useMutation, useUpdateMyPresence, useOthers, useSelf } = roomContext.suspense;
