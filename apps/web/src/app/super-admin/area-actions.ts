"use server";

import { revalidatePath } from "next/cache";
import { serverCommerceRequest } from "@/lib/server-commerce";

export async function administerArea(_: string, form: FormData) {
  const operation = form.get("operation");
  const id = String(form.get("id") ?? "");
  const related = String(form.get("related") ?? "");
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const approval = {
    reason: form.get("reason"),
    password: form.get("password"),
  };
  let path: string;
  let method = "POST";
  let data: object = approval;
  if (operation === "benefit") {
    if (!["free", "premium"].includes(id) || !/^[a-z-]+$/.test(related))
      return "Benefício inválido.";
    path = "/super-admin/plans/" + id + "/benefits/" + related;
    method = "PATCH";
    data = { ...approval, enabled: form.get("state") === "active" };
  } else {
    if (!uuid.test(id)) return "Identificador inválido.";
    switch (operation) {
      case "company":
        path = "/super-admin/companies/" + id + "/state";
        data = { ...approval, active: form.get("state") === "active" };
        break;
      case "integration":
        path = "/super-admin/external-projects/" + id + "/state";
        data = { ...approval, active: form.get("state") === "active" };
        break;
      case "credential":
        if (!uuid.test(related)) return "Credencial inválida.";
        path =
          "/super-admin/external-projects/" +
          id +
          "/credentials/" +
          related +
          "/revoke";
        break;
      default:
        return "Operação inválida.";
    }
  }
  const response = await serverCommerceRequest(path, method, data);
  if (!response?.ok)
    return "Operação recusada. Verifique a autorização, a senha e o estado atual.";
  revalidatePath("/super-admin", "layout");
  revalidatePath("/pricing");
  revalidatePath("/subscription");
  return "Operação guardada na auditoria.";
}
