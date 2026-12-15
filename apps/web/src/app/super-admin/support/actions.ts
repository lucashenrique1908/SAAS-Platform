"use server";
import { revalidatePath } from "next/cache";
import { serverCommerceRequest } from "@/lib/server-commerce";
export async function reply(_: string, form: FormData) {
  const id = form.get("id");
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id))
    return "Pedido inválido.";
  const response = await serverCommerceRequest(
    "/commerce/support/" + id + "/replies",
    "POST",
    { message: form.get("message"), status: form.get("status") },
  );
  if (!response?.ok)
    return "Não foi possível responder. Confirme o estado e a sessão.";
  revalidatePath("/super-admin/support");
  return "Resposta registada.";
}
