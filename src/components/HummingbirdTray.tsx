import trayBg from "../../assets/bird-tray-background.png";
import { getHummingbird } from "../cardLookup";
import { anchor } from "../ui/anchors";
import { HummingbirdCardDisplay } from "./HummingbirdCardDisplay";

interface HummingbirdTrayProps {
  /** The garden: 5 stacks of hummingbird ids, top of stack last. */
  slots: number[][];
  cardWidth: number;
  cardHeight: number;
  /** Garden spaces that can be clicked right now. */
  targets?: number[];
  onPick?: (index: number) => void;
}

const RING = "ring-2 ring-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.6)] cursor-pointer";

export function HummingbirdTray({ slots, cardWidth, cardHeight, targets, onPick }: HummingbirdTrayProps) {
  return (
    <div
      {...anchor("garden")}
      className="flex items-stretch gap-0 rounded-lg p-1 bg-cover bg-center"
      style={{ backgroundImage: `url(${trayBg})`, border: "2px solid rgba(255,255,255,0.3)" }}
    >
      <div className="flex items-start gap-2">
        {slots.map((slot, i) => {
          const top = slot.length > 0 ? slot[slot.length - 1] : null;
          const isTarget = !!targets?.includes(i);
          const click = isTarget
            ? (e: React.MouseEvent) => {
                e.stopPropagation();
                onPick?.(i);
              }
            : undefined;
          return (
            <div key={i} {...anchor(`garden:${i}`)} className="relative">
              {top != null ? (
                <div className={`relative rounded-lg transition-shadow ${isTarget ? RING : ""}`} onClick={click}>
                  <HummingbirdCardDisplay card={getHummingbird(top)} cardHeight={cardHeight} />
                  {slot.length > 1 && (
                    <div
                      className="absolute bg-black/60 text-white text-xs font-bold rounded-full w-4 h-4 flex items-center justify-center"
                      style={{ top: 4, right: 4 }}
                      title={`${slot.length} hummingbirds stacked here`}
                    >
                      {slot.length}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className={`rounded-lg border-2 flex items-center justify-center ${
                    isTarget ? `border-yellow-400 bg-black/20 ${RING}` : "border-dashed border-white/30"
                  }`}
                  style={{ width: cardWidth, height: cardHeight }}
                  onClick={click}
                >
                  <span className="text-white/30 text-xs" style={{ fontFamily: "CardenioModernBold, sans-serif" }}>
                    Empty
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
