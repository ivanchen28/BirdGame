import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { allBonusIds, getBonus } from "../cardLookup";
import { BonusCardDisplay, BonusScoreContext } from "./BonusCardDisplay";

const render = (id: number, score: number) =>
  renderToStaticMarkup(
    <BonusScoreContext.Provider value={() => score}>
      <BonusCardDisplay card={getBonus(id)} />
    </BonusScoreContext.Provider>,
  );
const goldParts = (html: string) => [...html.matchAll(/color:#c8961e[^>]*>(?:<[^>]+>)*([^<]*)/g)].map((m) => m[1]);

describe("bonus card shows the reached tier in gold", () => {
  const monitor = allBonusIds.find((id) => getBonus(id)["Bonus card"].startsWith("Forest Population Monitor"))!;

  it("highlights the tier matching the current score", () => {
    expect(goldParts(render(monitor, 5))).toEqual(["5"]);
    expect(goldParts(render(monitor, 8))).toEqual(["8"]);
  });

  it("highlights nothing when no tier is reached", () => {
    expect(goldParts(render(monitor, 0))).toEqual([]);
  });

  it("highlights a per-item card whenever it scores", () => {
    const perItem = allBonusIds.find((id) => (getBonus(id).VP ?? "").split(";").length === 1 && /per/i.test(getBonus(id).VP ?? ""))!;
    expect(goldParts(render(perItem, 6)).length).toBe(1);
  });
});
