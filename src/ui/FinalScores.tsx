import type { GameState } from "../engine/types";

const ROWS: [keyof NonNullable<GameState["final"]>[number], string][] = [
  ["birds", "Birds"],
  ["bonus", "Bonus cards"],
  ["goals", "Round goals"],
  ["eggs", "Eggs"],
  ["cached", "Cached food"],
  ["tucked", "Tucked cards"],
  ["nectar", "Nectar majority"],
  ["hummingbirds", "Hummingbird track"],
];

export function FinalScores({ state, onClose }: { state: GameState; onClose: () => void }) {
  const final = state.final;
  if (!final) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center" onClick={onClose}>
      <div
        className="bg-emerald-950/95 border border-yellow-400/40 rounded-2xl p-8 text-white"
        style={{ fontFamily: "CardenioModernBold, SiliciStrong, sans-serif" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-yellow-300 text-3xl mb-4 text-center">Final scores</div>
        <table className="text-lg">
          <thead>
            <tr>
              <th />
              {final.map((f) => (
                <th key={f.player} className="px-5 pb-2" style={{ color: state.players[f.player].cubeColor }}>
                  {state.players[f.player].name}
                  {f.rank === 1 && " 🏆"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([key, label]) => (
              <tr key={key} className="border-t border-white/10">
                <td className="pr-6 py-1 text-white/70">{label}</td>
                {final.map((f) => (
                  <td key={f.player} className="px-5 text-center">
                    {f[key]}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t-2 border-yellow-400/60 text-yellow-300 text-xl">
              <td className="pr-6 py-2">Total</td>
              {final.map((f) => (
                <td key={f.player} className="px-5 text-center">
                  {f.total}
                </td>
              ))}
            </tr>
            <tr className="text-white/50 text-sm">
              <td className="pr-6">Leftover food (tiebreak)</td>
              {final.map((f) => (
                <td key={f.player} className="px-5 text-center">
                  {f.leftoverFood}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <div className="text-center mt-6">
          <button onClick={onClose} className="px-5 py-2 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer">
            View the board
          </button>
        </div>
      </div>
    </div>
  );
}
