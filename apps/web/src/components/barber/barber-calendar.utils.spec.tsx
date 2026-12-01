import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  appointmentStatusPresentation,
  shiftCalendarDate,
} from "./barber-calendar.utils";

describe("Barber calendar presentation", () => {
  it("gives each appointment status a readable label and distinct styling", () => {
    const styles = ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED"].map(
      (status) => appointmentStatusPresentation(status),
    );
    expect(styles.map((item) => item.label)).toEqual([
      "Pendente",
      "Confirmada",
      "Concluída",
      "Cancelada",
    ]);
    expect(new Set(styles.map((item) => item.className)).size).toBe(4);
    const markup = renderToStaticMarkup(
      createElement(
        "span",
        { className: styles[1].className },
        styles[1].label,
      ),
    );
    expect(markup).toContain("Confirmada");
    expect(markup).toContain("bg-blue-100");
  });

  it("moves between local calendar dates across month and year boundaries", () => {
    expect(shiftCalendarDate("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftCalendarDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftCalendarDate("2026-03-29", 1)).toBe("2026-03-30");
  });
});
