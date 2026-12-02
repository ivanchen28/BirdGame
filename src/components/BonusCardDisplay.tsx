import { createContext, useContext, useMemo } from "react";
import { resolveIconUrl } from "../icons";
import type { BonusCard } from "../types";

const CARD_HEIGHT = 460;
const CARD_RATIO = 1 / 1.526; // bonus cards are taller than wide

/** Renders text containing [icon_name] tokens as inline icon images */
function Iconize({ text, className }: { text: string; className?: string }) {
  const cls = className ?? "inline h-[1em] align-middle";
  return (
    <>
      {text.split(/(\[[^\]]+\])/).map((part, i) => {
        const match = part.match(/^\[([^\]]+)\]$/);
        if (match) {
          return <img key={i} src={resolveIconUrl(match[1])} alt={match[1]} className={cls} />;
        }
        return part ? <span key={i}>{part}</span> : null;
      })}
    </>
  );
}

/** Parse VP string like "2 to 3 birds: 3[point]; 4+ birds: 7[point]" into structured conditions */
function parsePointConditions(vp: string | null): { value: string; point: boolean }[][] {
  if (!vp) return [];
  return vp.split(";").reduce<{ value: string; point: boolean }[][]>((acc, condition) => {
    const match = condition.match(/[0-9]+\[point\]/);
    if (!match) return [...acc, [{ value: condition, point: false }]];
    if (!match.index)
      return [
        ...acc,
        [
          { value: match[0], point: true },
          { value: condition.slice(match[0].length), point: false },
        ],
      ];
    return [
      ...acc,
      [
        { value: condition.slice(0, match.index), point: false },
        { value: match[0], point: true },
      ],
    ];
  }, []);
}

/**
 * Points a bonus card would score right now for the player looking at it (provided by the game screen).
 * The tier they currently reach is shown in gold.
 */
export const BonusScoreContext = createContext<((bonusId: number) => number) | null>(null);

const GOLD = "#c8961e";
const GOLD_ICON = "inline h-[1em] align-middle [filter:sepia(1)_saturate(7)_hue-rotate(-8deg)_brightness(0.95)]";

/** Which condition (tier) the current score corresponds to, or -1. */
function reachedTier(conditions: { value: string; point: boolean }[][], score: number | undefined): number {
  if (!score || score <= 0) return -1;
  const points = conditions.map((c) => Number(c.find((part) => part.point)?.value.match(/\d+/)?.[0] ?? NaN));
  const exact = points.lastIndexOf(score);
  if (exact >= 0) return exact;
  // "N points per …" cards have a single condition: any score means it's reached.
  const withPoints = points.filter((n) => !Number.isNaN(n)).length;
  return withPoints === 1 ? points.findIndex((n) => !Number.isNaN(n)) : -1;
}

interface BonusCardDisplayProps {
  card: BonusCard;
  cardHeight?: number;
}

export function BonusCardDisplay({ card, cardHeight = CARD_HEIGHT }: BonusCardDisplayProps) {
  const cardWidth = cardHeight * CARD_RATIO;

  const conditions = useMemo(() => parsePointConditions(card.VP), [card.VP]);
  const scoreFor = useContext(BonusScoreContext);
  const reached = reachedTier(conditions, scoreFor?.(card.id));

  const titleFontSize = useMemo(() => {
    const charCount = card["Bonus card"].replace(/\[.*?\]/g, "1").length;
    if (charCount <= 16) return cardHeight * 0.056;
    if (charCount <= 22) return cardHeight * 0.048;
    if (charCount <= 28) return cardHeight * 0.042;
    return cardHeight * 0.036;
  }, [card, cardHeight]);

  const descriptionFontSize = useMemo(() => {
    const charCount = card.Condition.replace(/\[.*?\]/g, "1").length;
    return cardHeight * (charCount <= 100 ? 0.052 : 0.045);
  }, [card, cardHeight]);

  return (
    <div
      data-card={`bonus:${card.id}`}
      className="relative bg-[#f5f6f1] rounded-lg overflow-hidden shadow-xl flex flex-col"
      style={{ width: cardWidth, height: cardHeight }}
    >
      {/* ── Title ── */}
      <div
        className="flex justify-center items-center text-center uppercase"
        style={{
          margin: "4%",
          padding: "1%",
          height: "14%",
          backgroundColor: "#cee4e6",
          borderStyle: "double",
          borderWidth: 3,
          fontFamily: "Pangolin, sans-serif",
          color: "#666666",
          fontSize: titleFontSize,
          lineHeight: `${titleFontSize + 2}px`,
        }}
      >
        <Iconize text={card["Bonus card"]} />
      </div>

      {/* ── Description (Condition) ── */}
      <div
        className="text-center"
        style={{
          minHeight: "14%",
          margin: "7%",
          marginBottom: "2%",
          fontFamily: "Jost, sans-serif",
          fontWeight: 300,
          fontSize: descriptionFontSize,
          lineHeight: `${descriptionFontSize + 1}px`,
        }}
      >
        <Iconize text={card.Condition} />
      </div>

      {/* ── Points ── */}
      {conditions.length > 0 && (
        <div
          className="flex justify-around flex-wrap"
          style={{
            margin: "0 10%",
            fontFamily: "CardenioModernBold, SiliciStrong, sans-serif",
            color: "#666666",
            fontSize: cardHeight * 0.05,
            lineHeight: `${cardHeight * 0.05 + 2}px`,
          }}
        >
          {conditions.map((condition, ci) => (
            <div
              key={ci}
              className="flex flex-col items-center"
              style={{
                maxWidth: conditions.length >= 3 && ci === 0 ? "100%" : "50%",
                margin: "2% 0",
              }}
            >
              {condition.map((part, pi) => {
                const gold = ci === reached && part.point;
                return (
                  <div
                    key={pi}
                    className="text-center"
                    style={{
                      ...(part.point
                        ? {
                            fontSize: "1.5em",
                            lineHeight: "1.8em",
                            position: "relative",
                            top: "-8%",
                          }
                        : { margin: "0 2px" }),
                      ...(gold ? { color: GOLD } : {}),
                    }}
                  >
                    <Iconize text={part.value} className={gold ? GOLD_ICON : undefined} />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* ── Explanatory text ── */}
      {card["Explanatory text"] && (
        <div
          className="italic text-center"
          style={{
            fontFamily: "Jost, sans-serif",
            fontWeight: 300,
            margin: "4%",
            maxHeight: "9%",
            fontSize: cardHeight * 0.042,
            lineHeight: `${cardHeight * 0.042 + 1}px`,
          }}
        >
          <Iconize text={card["Explanatory text"]} />
        </div>
      )}

      {/* ── Percentage ── */}
      {card["%"] !== "-" && (
        <div
          className="text-center"
          style={{
            fontFamily: "Jost, sans-serif",
            fontWeight: 300,
            marginTop: "auto",
            marginBottom: "2%",
            fontSize: cardHeight * 0.034,
            lineHeight: `${cardHeight * 0.034 + 2}px`,
          }}
        >
          ({card["%"]}% of cards)
        </div>
      )}
    </div>
  );
}
