"use server";

import { redirect } from "next/navigation";
import { serverCommerceRequest } from "@/lib/server-commerce";

export async function goToBilling(_: string, form: FormData) {
  const operation = form.get("operation");
  if (operation !== "month" && operation !== "year" && operation !== "portal")
    return "Selecione uma opção de cobrança.";
  const response = await serverCommerceRequest(
    operation === "portal"
      ? "/commerce/billing/portal"
      : "/commerce/billing/checkout",
    "POST",
    operation === "portal" ? undefined : { period: operation },
  );
  if (!response?.ok)
    return "A cobrança de testes está indisponível para esta operação.";
  const result = (await response.json()) as { url: string };
  const url = new URL(result.url);
  const expected =
    operation === "portal" ? "billing.stripe.com" : "checkout.stripe.com";
  if (url.protocol !== "https:" || url.host !== expected)
    return "Endereço de cobrança inválido.";
  redirect(url.href);
}
