"use server";

import { redirect } from "next/navigation";
import { serverCommerceRequest } from "@/lib/server-commerce";
import { revalidatePath } from "next/cache";

export async function contextGuide(_: string, form: FormData) {
  const [organization, source, purpose] = String(form.get("context")).split(
    "/",
  );
  const response = await serverCommerceRequest(
    "/commerce/support/context-guide",
    "POST",
    {
      organization,
      source,
      purpose,
      skill: form.get("skill"),
      level: form.get("level"),
      save: form.get("save") === "on",
    },
  );
  if (!response?.ok)
    return response?.status === 429
      ? "Limite atingido."
      : "Contexto indisponível. Pode abrir um pedido de apoio.";
  const result = (await response.json()) as { answer: string };
  revalidatePath("/subscription");
  return result.answer;
}

export async function askSupport(_: string, form: FormData) {
  const response = await serverCommerceRequest(
    "/commerce/support/ask",
    "POST",
    { question: form.get("question") },
  );
  if (response?.status === 429)
    return "Limite atingido. Pode abrir um pedido de apoio.";
  if (!response?.ok)
    return "Assistente indisponível. Pode abrir um pedido abaixo.";
  const result = (await response.json()) as { answer: string };
  return result.answer;
}

export async function requestSupport(_: string, form: FormData) {
  const response = await serverCommerceRequest("/commerce/support", "POST", {
    category: form.get("category"),
    subject: form.get("subject"),
    description: form.get("description"),
    ...(form.get("shareHistory") === "on"
      ? { shareHistory: true, history: form.get("history") }
      : {}),
  });
  if (response?.status === 429) return "Demasiados pedidos. Aguarde um minuto.";
  if (!response?.ok)
    return "Não foi possível abrir o pedido. Verifique os campos e a sessão.";
  revalidatePath("/subscription");
  return "Pedido registado. Consulte a resposta nesta página.";
}

export async function privacyAction(_: string, form: FormData) {
  const purpose = form.get("purpose");
  const response = purpose
    ? await serverCommerceRequest("/commerce/privacy/consent", "POST", {
        purpose,
        accepted: form.get("accepted") === "on",
      })
    : await serverCommerceRequest("/commerce/privacy/requests", "POST", {
        kind: form.get("kind"),
      });
  return response?.ok
    ? purpose
      ? "Preferência registada."
      : "Pedido registado para análise humana."
    : "Não foi possível registar o pedido.";
}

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
