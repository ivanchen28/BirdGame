import trayBg from "../../assets/bird-tray-background.png";
import { getBird } from "../cardLookup";
import { anchor } from "../ui/anchors";
import { BirdCardDisplay } from "./BirdCardDisplay";

interface BirdTrayProps {
  cards: (number | null)[];
  cardWidth: number;
  cardHeight: number;
  /** Tray indices that can be taken right now. */
  targets?: number[];
  onPick?: (index: number) => void;
}

export function BirdTray({ cards, cardWidth, cardHeight, targets, onPick }: BirdTrayProps) {
  return (
    <div
      {...anchor("tray")}
      className="flex items-stretch gap-0 rounded-lg p-1 bg-cover bg-center self-center"
      style={{ backgroundImage: `url(${trayBg})`, border: "2px solid rgba(255,255,255,0.3)" }}
    >
      <div className="flex items-start gap-2">
        {cards.map((id, i) => {
          const isTarget = id != null && !!targets?.includes(i);
          return (
            <div key={id ?? `empty-${i}`} {...anchor(`tray:${i}`)} className="relative">
              {id != null ? (
                <div
                  className={`rounded-lg transition-shadow ${
                    isTarget ? "cursor-pointer ring-2 ring-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.6)] hover:scale-[1.03]" : ""
                  }`}
                  onClick={
                    isTarget
                      ? (e) => {
                          e.stopPropagation();
                          onPick?.(i);
                        }
                      : undefined
                  }
                >
                  <BirdCardDisplay bird={getBird(id)} cardHeight={cardHeight} />
                </div>
              ) : (
                <div
                  className="rounded-lg border-2 border-dashed border-white/30 flex items-center justify-center"
                  style={{ width: cardWidth, height: cardHeight }}
                >
                  <span className="text-white/30 text-xs">Empty</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
