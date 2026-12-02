import { describe, expect, it } from "vitest";
import { financeTotals } from "./finance-totals";

describe("financeTotals", () => {
  it("deducts refunds before expenses and preserves a negative cash result", () => {
    expect(
      financeTotals({ received: "12000", refunded: "2000", spent: "12500" }),
    ).toEqual({ net: "10000", cash: "-2500" });
  });

  it("keeps aggregated cents exact above the safe Number range", () => {
    expect(
      financeTotals({
        received: "9007199254740993",
        refunded: "2",
        spent: "3",
      }),
    ).toEqual({ net: "9007199254740991", cash: "9007199254740988" });
  });
});
