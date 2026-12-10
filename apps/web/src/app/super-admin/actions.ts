"use server";

import { revalidatePath } from "next/cache";
import { serverCommerceRequest } from "@/lib/server-commerce";

export async function changePlanLimit(_: string, form: FormData) {
  const plan = String(form.get("plan") ?? "");
  const key = String(form.get("limit") ?? "");
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(plan) || !/^[a-zA-Z]+$/.test(key))
    return "Plano ou limite inválido.";
  const response = await serverCommerceRequest(
    "/super-admin/plans/" + plan + "/limits/" + key,
    "PATCH",
    {
      value: Number(form.get("value")),
      reason: form.get("reason"),
      password: form.get("password"),
    },
  );
  if (!response?.ok)
    return "Alteração recusada. Verifique a autorização, a senha e o valor.";
  revalidatePath("/super-admin");
  return "Limite atualizado e registado na auditoria.";
}

export async function changeAccountState(_: string, form: FormData) {
  const account = String(form.get("account") ?? "");
  const state = form.get("state");
  if (
    !/^[\da-f-]{36}$/i.test(account) ||
    (state !== "active" && state !== "suspended")
  )
    return "Selecione uma conta e um estado.";
  const response = await serverCommerceRequest(
    "/super-admin/accounts/" + account + "/state",
    "POST",
    {
      active: state === "active",
      reason: form.get("reason"),
      password: form.get("password"),
    },
  );
  if (!response?.ok) return "Alteração de conta recusada.";
  revalidatePath("/super-admin");
  return "Estado da conta atualizado.";
}

export async function changeGrant(_: string, form: FormData) {
  const account = String(form.get("account") ?? "");
  const grant = String(form.get("grant") ?? "");
  const plan = String(form.get("plan") ?? "");
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  if (
    !uuid.test(account) ||
    (grant ? !uuid.test(grant) : !/^[a-z][a-z0-9-]{0,39}$/.test(plan))
  ) {
    return "Selecione uma conta e um benefício válido.";
  }
  const credentials = {
    reason: form.get("reason"),
    password: form.get("password"),
  };
  const path = "/super-admin/accounts/" + account + "/grants";
  const response = await serverCommerceRequest(
    grant ? path + "/" + grant + "/revoke" : path,
    "POST",
    grant
      ? credentials
      : {
          ...credentials,
          plan,
          days:
            form.get("permanent") === "on"
              ? undefined
              : Number(form.get("days")),
        },
  );
  if (!response?.ok) return "Alteração de benefício recusada.";
  revalidatePath("/super-admin");
  return "Benefício atualizado e registado na auditoria.";
}

export async function changePlanPrice(_: string, form: FormData) {
  const plan = String(form.get("plan") ?? "");
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(plan)) return "Plano inválido.";
  const response = await serverCommerceRequest(
    "/super-admin/plans/" + plan + "/prices",
    "PATCH",
    {
      period: form.get("period"),
      amountCents: Number(form.get("amountCents")),
      reason: form.get("reason"),
      password: form.get("password"),
    },
  );
  if (!response?.ok) return "Alteração de preço recusada.";
  revalidatePath("/super-admin");
  revalidatePath("/pricing");
  return "Preço atualizado e registado no histórico.";
}

export async function savePrivatePlan(_: string, form: FormData) {
  const response = await serverCommerceRequest(
    "/super-admin/private-plans",
    "POST",
    {
      code: form.get("code"),
      label: form.get("label"),
      description: form.get("description"),
      enabled: form.get("enabled") === "on",
      clientId: form.get("clientId") || undefined,
      projectId: form.get("projectId") || undefined,
      benefits: form.getAll("benefit"),
      reason: form.get("reason"),
      password: form.get("password"),
    },
  );
  if (!response?.ok) return "Alteração do plano privado recusada.";
  revalidatePath("/super-admin");
  return "Plano privado guardado.";
}

export async function savePrivateReceipt(_: string, form: FormData) {
  const response = await serverCommerceRequest(
    "/super-admin/billing/private-receipts",
    "POST",
    {
      grantId: form.get("grantId"),
      reference: form.get("reference"),
      amountCents: Number(form.get("amountCents")),
      reason: form.get("reason"),
      password: form.get("password"),
    },
  );
  if (!response?.ok)
    return "Registo recusado. Confirme a concessão e a referência.";
  revalidatePath("/super-admin");
  return "Recebimento registado.";
}

export async function reprocessBillingEvent(_: string, form: FormData) {
  const event = String(form.get("eventId") ?? "");
  if (!/^evt_[a-zA-Z0-9]{1,90}$/.test(event))
    return "Identificador Stripe inválido.";
  const response = await serverCommerceRequest(
    "/super-admin/billing/stripe-events/" + event + "/reprocess",
    "POST",
    {
      reason: form.get("reason"),
      password: form.get("password"),
    },
  );
  if (!response?.ok)
    return "Reprocessamento recusado. Confirme o evento e o Test Mode.";
  revalidatePath("/super-admin");
  return "Evento consultado e processado de forma idempotente.";
}
