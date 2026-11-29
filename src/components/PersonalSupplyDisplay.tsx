import { foodUrl } from "../icons";
import { FoodTypes, type Player } from "../types";
import { anchor } from "../ui/anchors";
import { ActionCube } from "./ActionCube";

const LABEL_STYLE = { fontFamily: "CardenioModernBold, SiliciStrong, sans-serif", fontSize: "0.9rem" };

export const PersonalSupplyDisplay: React.FC<{ player: Player; playerIndex: number }> = ({ player, playerIndex }) => (
  <div
    {...anchor(`supply:${playerIndex}`)}
    className="flex items-center gap-3 rounded-lg px-3 py-1.5"
    style={{ background: "rgba(0,0,0,0.35)", border: "2px solid rgba(255,255,255,0.3)" }}
  >
    <div className="flex items-center gap-1 px-1 py-0.5" {...anchor(`cubes:${playerIndex}`)} title="Actions left this round">
      <ActionCube color={player.cubeColor} size={20} />
      <span className="text-white font-bold drop-shadow" style={LABEL_STYLE}>
        {player.actionCubes}
      </span>
    </div>
    <div className="w-px h-5 bg-white/20" />
    {FoodTypes.map((food) => (
      <div key={food} {...anchor(`supply:${playerIndex}:${food}`)} className="flex items-center gap-1 px-1 py-0.5">
        <img src={foodUrl(food)} alt={food} className="h-5 drop-shadow" />
        <span className="text-white font-bold drop-shadow min-w-[1rem] text-center" style={LABEL_STYLE}>
          {player.food[food]}
        </span>
      </div>
    ))}
  </div>
);
