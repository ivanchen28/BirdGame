import { LiveList } from "@liveblocks/client";
import { ClientSideSuspense } from "@liveblocks/react";
import { useEffect, useState } from "react";
import { Lobby } from "./components/Lobby";
import type { Action } from "./engine/types";
import {
  createInitialStorage,
  initialPresence,
  RoomProvider,
  roomIdFor,
  STORAGE_VERSION,
  useMutation,
  useStorage,
} from "./liveblocks.config";
import { GameScreen } from "./ui/GameScreen";

function readRoomCode(): string | null {
  const m = window.location.hash.match(/^#\/?([a-z0-9-]{3,32})$/i);
  return m ? m[1].toLowerCase() : null;
}

function randomCode(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  return Array.from({ length: 5 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-gradient-to-br from-emerald-800 to-emerald-950 flex items-center justify-center">
      {children}
    </div>
  );
}

function Home({ onEnter }: { onEnter: (code: string) => void }) {
  const [code, setCode] = useState("");
  return (
    <Screen>
      <div className="bg-black/40 rounded-2xl p-8 flex flex-col items-center gap-5 border border-white/20 min-w-[380px]">
        <h1 className="text-white text-3xl font-bold">Wingspan</h1>
        <button
          onClick={() => onEnter(randomCode())}
          className="w-full px-6 py-3 rounded-xl text-emerald-950 font-semibold cursor-pointer bg-yellow-400 hover:bg-yellow-300"
        >
          Create a new game
        </button>
        <div className="text-white/40 text-sm">or join one</div>
        <div className="flex gap-2 w-full">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && code.trim() && onEnter(code.trim().toLowerCase())}
            placeholder="Room code"
            className="flex-1 px-4 py-2 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/40 outline-none font-mono uppercase"
          />
          <button
            disabled={!code.trim()}
            onClick={() => onEnter(code.trim().toLowerCase())}
            className="px-4 py-2 rounded-lg bg-white/15 text-white cursor-pointer disabled:opacity-40"
          >
            Join
          </button>
        </div>
      </div>
    </Screen>
  );
}

function Room({ code, onLeave }: { code: string; onLeave: () => void }) {
  const nameKey = `wingspan-name-${code}`;
  // Identity is per tab (sessionStorage) so two tabs can be two players; the last name used is
  // remembered in localStorage only as a suggestion.
  const [playerName, setPlayerName] = useState<string | null>(() => sessionStorage.getItem(nameKey));
  const game = useStorage((root) => root.game);
  const version = useStorage((root) => root.version);

  const setName = (name: string | null) => {
    if (name) {
      sessionStorage.setItem(nameKey, name);
      localStorage.setItem("wingspan-playerName", name);
    } else sessionStorage.removeItem(nameKey);
    setPlayerName(name);
  };

  const newGame = useMutation(({ storage }) => {
    storage.set("game", null);
    storage.set("actions", new LiveList<Action>([]));
  }, []);

  if (version !== STORAGE_VERSION) {
    return (
      <Screen>
        <div className="text-white">This room was made with an older version of the game. Create a new game instead.</div>
      </Screen>
    );
  }

  if (!game) return <Lobby roomCode={code} playerName={playerName} onSetName={setName} onLeave={onLeave} />;

  const inGame = !!playerName && game.players.some((p) => p.name === playerName);
  return (
    <>
      <GameScreen key={game.seed} game={game} myName={inGame ? playerName : null} onLeave={onLeave} />
      <button
        onClick={() => confirm("End this game for everyone and return to the lobby?") && newGame()}
        className="fixed bottom-3 left-28 z-30 text-white/40 hover:text-white/80 text-xs cursor-pointer"
      >
        New game
      </button>
    </>
  );
}

function App() {
  const [code, setCode] = useState<string | null>(readRoomCode);

  useEffect(() => {
    const onHash = () => setCode(readRoomCode());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const enter = (c: string) => {
    window.location.hash = `/${c}`;
    setCode(c);
  };
  const leave = () => {
    history.pushState(null, "", window.location.pathname);
    setCode(null);
  };

  if (!code) return <Home onEnter={enter} />;

  return (
    <RoomProvider id={roomIdFor(code)} initialPresence={initialPresence} initialStorage={createInitialStorage}>
      <ClientSideSuspense
        fallback={
          <Screen>
            <div className="text-white text-xl font-semibold">Connecting…</div>
          </Screen>
        }
      >
        <Room code={code} onLeave={leave} />
      </ClientSideSuspense>
    </RoomProvider>
  );
}

export default App;
