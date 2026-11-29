import { LiveList } from "@liveblocks/client";
import { useEffect, useState } from "react";
import { HexColorInput, HexColorPicker } from "react-colorful";
import { randomSeed } from "../engine/rng";
import type { Action } from "../engine/types";
import { useMutation, useOthers, useStorage, useUpdateMyPresence, type Presence } from "../liveblocks.config";

const MAX_PLAYERS = 4;
const PRESET_COLORS = ["#e11d48", "#2563eb", "#16a34a", "#f59e0b", "#9333ea", "#0891b2", "#f97316", "#ffffff"];

export function Lobby({
  roomCode,
  playerName,
  onSetName,
  onLeave,
}: {
  roomCode: string;
  playerName: string | null;
  onSetName: (name: string | null) => void;
  onLeave: () => void;
}) {
  const lobby = useStorage((root) => root.lobby);
  const updateMyPresence = useUpdateMyPresence();
  const others = useOthers();
  const [nameInput, setNameInput] = useState(playerName ?? "");
  const suggested = localStorage.getItem("wingspan-playerName");
  const [color, setColor] = useState(PRESET_COLORS[0]);

  const joined = !!playerName && lobby.some((p) => p.name === playerName);
  const me = lobby.find((p) => p.name === playerName);

  useEffect(() => {
    updateMyPresence({ name: joined ? playerName : null, color: me?.color ?? null });
  }, [joined, playerName, me?.color, updateMyPresence]);

  const online = new Set<string>(others.map((o) => (o.presence as Presence).name).filter((n): n is string => !!n));
  if (joined && playerName) online.add(playerName);

  const join = useMutation(({ storage }, name: string, c: string) => {
    const list = storage.get("lobby");
    if (list.some((p) => p.name === name) || list.length >= MAX_PLAYERS) return;
    storage.set("lobby", [...list, { name, color: c }]);
  }, []);

  const leave = useMutation(({ storage }, name: string) => {
    storage.set(
      "lobby",
      storage.get("lobby").filter((p) => p.name !== name),
    );
  }, []);

  const start = useMutation(({ storage }) => {
    const players = storage.get("lobby");
    if (players.length === 0) return;
    storage.set("actions", new LiveList<Action>([]));
    storage.set("game", { seed: randomSeed(), players: [...players], startedAt: Date.now() });
  }, []);

  const handleJoin = () => {
    const name = nameInput.trim();
    if (!name) return;
    if (!lobby.some((p) => p.name === name)) join(name, color);
    onSetName(name);
  };

  const taken = new Set(lobby.map((p) => p.color));
  const shareUrl = window.location.href;

  return (
    <div className="fixed inset-0 bg-gradient-to-br from-emerald-800 to-emerald-950 flex items-center justify-center">
      <div className="bg-black/40 rounded-2xl p-8 flex flex-col items-center gap-6 border border-white/20 min-w-[420px]">
        <h1 className="text-white text-2xl font-bold">Wingspan — Lobby</h1>
        <div className="text-white/70 text-sm text-center">
          Room code <span className="font-mono text-yellow-300 text-lg">{roomCode.toUpperCase()}</span>
          <br />
          <button
            className="underline text-white/60 hover:text-white cursor-pointer"
            onClick={() => navigator.clipboard?.writeText(shareUrl)}
          >
            Copy invite link
          </button>
        </div>

        <div className="w-full">
          <h2 className="text-white/70 text-sm font-semibold mb-2">
            Players ({lobby.length}/{MAX_PLAYERS})
          </h2>
          {lobby.length === 0 && <div className="text-white/40 text-sm">Nobody has joined yet.</div>}
          <div className="flex flex-col gap-1">
            {lobby.map((p) => (
              <div key={p.name} className="flex items-center gap-2 text-white text-sm">
                <div className="w-4 h-4 rounded-sm border border-white/40" style={{ backgroundColor: p.color }} />
                <span>{p.name}</span>
                {p.name === playerName && <span className="text-white/40 text-xs">(you)</span>}
                <span
                  className={`w-2 h-2 rounded-full ${online.has(p.name) ? "bg-green-400" : "bg-white/20"}`}
                  title={online.has(p.name) ? "Online" : "Offline"}
                />
              </div>
            ))}
          </div>
        </div>

        {!joined ? (
          <>
            <div className="w-full flex flex-col gap-1">
              <label className="text-white/70 text-sm font-semibold">Your name</label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleJoin()}
                placeholder={suggested ? `e.g. ${suggested}` : "Enter your name…"}
                className="px-4 py-2 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/40 outline-none focus:border-white/50"
                autoFocus
              />
            </div>
            {!lobby.some((p) => p.name === nameInput.trim()) && (
              <div className="w-full flex flex-col gap-2">
                <label className="text-white/70 text-sm font-semibold">Cube colour</label>
                <div className="flex gap-2 flex-wrap">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      disabled={taken.has(c)}
                      onClick={() => setColor(c)}
                      className={`w-8 h-8 rounded-md border-2 cursor-pointer disabled:opacity-20 ${color === c ? "border-yellow-300" : "border-white/30"}`}
                      style={{ background: c }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <HexColorPicker color={color} onChange={setColor} style={{ width: 140, height: 100 }} />
                  <HexColorInput
                    color={color}
                    onChange={setColor}
                    className="w-[5rem] px-1.5 py-0.5 rounded bg-white/10 border border-white/20 text-white text-xs font-mono outline-none"
                  />
                </div>
              </div>
            )}
            <button
              onClick={handleJoin}
              disabled={!nameInput.trim() || (!lobby.some((p) => p.name === nameInput.trim()) && lobby.length >= MAX_PLAYERS)}
              className="px-6 py-3 rounded-xl text-white font-semibold cursor-pointer transition-all hover:scale-105 disabled:opacity-40 disabled:cursor-not-allowed bg-white/15 border-2 border-white/30"
            >
              {lobby.some((p) => p.name === nameInput.trim()) ? "Rejoin" : "Join game"}
            </button>
          </>
        ) : (
          <div className="flex gap-3">
            <button
              onClick={start}
              className="px-6 py-3 rounded-xl text-emerald-950 font-semibold cursor-pointer transition-all hover:scale-105 bg-yellow-400"
            >
              Start game ({lobby.length} player{lobby.length === 1 ? "" : "s"})
            </button>
            <button
              onClick={() => {
                leave(playerName!);
                onSetName(null);
              }}
              className="px-4 py-3 rounded-xl text-white/70 cursor-pointer bg-white/10 hover:bg-white/20"
            >
              Leave
            </button>
          </div>
        )}
        <button onClick={onLeave} className="text-white/40 hover:text-white/80 text-xs cursor-pointer">
          ← Back to start
        </button>
      </div>
    </div>
  );
}
