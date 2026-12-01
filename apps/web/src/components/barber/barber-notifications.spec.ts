import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BarberNotifications,
  parseReminderMinutes,
  requestBarberNotification,
} from "./barber-notifications";

function renderNotifications(administrator: boolean) {
  return renderToStaticMarkup(
    createElement(BarberNotifications, {
      slug: "demo barber",
      administrator,
      professionals: [
        {
          id: "professional-1",
          displayName: "Ana",
          canManagePreferences: true,
        },
        {
          id: "professional-2",
          displayName: "Rui",
          canManagePreferences: false,
        },
      ],
      onEmailPolicyChange: () => undefined,
    }),
  );
}

describe("Barber notifications before API responses", () => {
  it("announces both loading states for administrators", () => {
    const markup = renderNotifications(true);
    expect(markup).toContain('role="status">A carregar configurações…');
    expect(markup).toContain('role="status">A carregar histórico…');
  });

  it("keeps the professional selector and history available to members", () => {
    const markup = renderNotifications(false);
    expect(markup).toContain("Preferências de profissionais");
    expect(markup).toContain('<option value="professional-1">Ana</option>');
    expect(markup).toContain('role="status">A carregar histórico…');
    expect(markup).not.toContain("A carregar configurações");
    expect(markup).not.toContain("Configuração de email");
    expect(markup).not.toContain("Enviar teste para o meu email");
  });

  it("uses the encoded organisation slug on the same-origin CSV download", () => {
    expect(renderNotifications(false)).toContain(
      'href="/api/organizations/demo%20barber/barber/notifications/history-csv?"',
    );
  });

  it("offers delegated professionals only in the history filter", () => {
    const markup = renderNotifications(false);
    const historyHeading = markup.indexOf('id="barber-notification-history"');
    const delegatedOption = '<option value="professional-2">Rui</option>';
    expect(markup.slice(0, historyHeading)).not.toContain(delegatedOption);
    expect(markup.slice(historyHeading)).toContain(delegatedOption);
  });
});

describe("Barber reminder validation", () => {
  it("accepts an empty list and keeps the configured intervals", () => {
    expect(parseReminderMinutes(" ")).toEqual([]);
    expect(parseReminderMinutes(" 1, 60, 10080 ")).toEqual([1, 60, 10080]);
  });

  it.each([
    "60,60",
    "0",
    "10081",
    "2.5",
    "60,",
    "hora",
    "1,2,3,4,5,6,7,8,9,10,11,12,13",
  ])("rejects invalid intervals in %s", (input) => {
    expect(() => parseReminderMinutes(input)).toThrow("intervalos distintos");
  });
});

describe("Barber notification API requests", () => {
  const base = "/api/organizations/demo/barber/notifications";

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["settings", "PUT", { enabled: false }],
    ["preferences/professional-id", "PUT", { eventTypes: ["REMINDER"] }],
    [
      "templates/customer-created/preview",
      "POST",
      { subject: "Marcação", body: "{{customer}}" },
    ],
    ["history?page=2&status=FAILED", "GET", undefined],
  ] as const)(
    "calls %s with the requested method and data",
    async (path, method, data) => {
      const result = { saved: true };
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(Response.json(result));
      const { signal } = new AbortController();

      await expect(
        requestBarberNotification(base, path, method, data, signal),
      ).resolves.toEqual(result);
      expect(fetchMock).toHaveBeenCalledWith(`${base}/${path}`, {
        method,
        signal,
        cache: "no-store",
        headers: data ? { "content-type": "application/json" } : undefined,
        body: data ? JSON.stringify(data) : undefined,
      });
    },
  );

  it("preserves validation errors from the API", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        { message: ["Campo obrigatório.", "Intervalo inválido."] },
        { status: 400 },
      ),
    );
    await expect(
      requestBarberNotification(base, "settings", "PUT", {}),
    ).rejects.toThrow("Campo obrigatório. Intervalo inválido.");
  });

  it("reports a fallback error for an unavailable proxy", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("Bad gateway", { status: 502 }),
    );
    await expect(
      requestBarberNotification(base, "history", "GET"),
    ).rejects.toThrow("A operação falhou.");
  });
});
