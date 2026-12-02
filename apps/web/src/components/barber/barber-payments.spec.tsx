import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AppointmentPayments,
  PaymentSummary,
  financialLabels,
} from "./barber-payments";

const balances = {
  dueCents: 3000,
  grossCents: 1500,
  refundedCents: 500,
  netCents: 1000,
  balanceCents: 2000,
  appointmentStatus: "CONFIRMED",
};

describe("Barber payment presentation", () => {
  it.each(Object.entries(financialLabels))(
    "labels %s in text",
    (key, label) => {
      const markup = renderToStaticMarkup(
        <PaymentSummary
          history={{ ...balances, status: key as keyof typeof financialLabels }}
        />,
      );
      expect(markup).toContain(label);
    },
  );

  it("shows formatted partial balances and accessible progress", () => {
    const markup = renderToStaticMarkup(
      <PaymentSummary history={{ ...balances, status: "PARTIALLY_PAID" }} />,
    );
    expect(markup).toContain("20,00");
    expect(markup).toContain("5,00");
    expect(markup).toContain('aria-label="Progresso do pagamento"');
    expect(markup).toContain('value="1000"');
  });

  it("warns that a cancelled appointment is not a customer charge", () => {
    const markup = renderToStaticMarkup(
      <PaymentSummary
        history={{
          ...balances,
          appointmentStatus: "CANCELLED",
          status: "REFUNDED",
        }}
      />,
    );
    expect(markup).toContain("Marcação cancelada");
  });

  it("announces loading before financial data or actions are available", () => {
    const markup = renderToStaticMarkup(
      <AppointmentPayments
        slug="demo"
        id="fixture"
        canWrite={false}
        canRefund={false}
        onClose={() => undefined}
        onChanged={() => undefined}
      />,
    );
    expect(markup).toContain('role="status">A carregar pagamentos');
    expect(markup).not.toContain("Confirmar recebimento");
    expect(markup).not.toContain("Confirmar reembolso");
  });
});
