"use server";

import { revalidatePath } from "next/cache";
import { serverCommerceRequest } from "@/lib/server-commerce";

export type MfaResult = {
  message?: string;
  setup?: string;
  recoveryCodes?: string[];
  verified?: boolean;
};
export async function administerMfa(
  state: MfaResult,
  form: FormData,
): Promise<MfaResult> {
  const operation = form.get("operation");
  if (
    operation !== "begin" &&
    operation !== "activate" &&
    operation !== "verify" &&
    operation !== "recover"
  )
    return {};
  const data =
    operation === "begin"
      ? {
          password: form.get("password"),
          bootstrap: form.get("bootstrap") || undefined,
        }
      : operation === "recover"
        ? { password: form.get("password"), code: form.get("code") }
        : { code: form.get("code") };
  const response = await serverCommerceRequest(
    "/super-admin/mfa/" + operation,
    "POST",
    data,
  );
  if (!response?.ok)
    return {
      setup: state.setup,
      message:
        "Operação recusada. Verifique a senha, o código ou o intervalo de bloqueio.",
    };
  revalidatePath("/super-admin/mfa");
  revalidatePath("/super-admin");
  return (await response.json()) as MfaResult;
}
