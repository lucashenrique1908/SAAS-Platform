"use client";
import { useState } from "react";
import { organizationRequest, organizationUpload } from "@/lib/auth-api";
type Batch = {
  id: string;
  quantity: number;
  confirmed_at: string;
  undone_at: string | null;
};
type Preview = {
  id?: string;
  quantity?: number;
  preview?: string[];
  errors: { line: number; reason: string }[];
};
export function ClientCsv({
  endpoint,
  refresh,
}: {
  endpoint: string;
  refresh: () => void;
}) {
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<Preview>();
  const [history, setHistory] = useState<Batch[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(
    action: "preview" | "confirm" | "undo" | "history",
    id?: string,
  ) {
    setBusy(true);
    setMessage("");
    try {
      if (action === "preview" && file) {
        setPreview(
          await organizationUpload<Preview>(endpoint + "/preview", file),
        );
        return;
      }
      if (action === "confirm" && file && id)
        await organizationUpload(endpoint + "/" + id + "/confirm", file);
      if (action === "undo" && id)
        await organizationRequest(endpoint + "/" + id + "/undo", {
          method: "POST",
        });
      if (action !== "history") {
        setPreview(undefined);
        refresh();
        setMessage(
          action === "undo" ? "Importação desfeita." : "Importação concluída.",
        );
      }
      setHistory(await organizationRequest<Batch[]>(endpoint + "/history"));
    } catch {
      setMessage(
        "Operação indisponível. Confirme o módulo Barber, o formato, os limites e a disponibilidade do antivírus.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="rounded border p-4">
      <summary>Clientes Barber · Importar ou exportar CSV</summary>
      <p className="my-3">
        Ficheiro UTF-8 até 256 KiB e 500 clientes. Cabeçalho name,email,phone.
        Use números com 7 a 15 dígitos. A pré-visualização expira em 15 minutos.
      </p>
      <fieldset disabled={busy} className="flex flex-wrap gap-3">
        <input
          aria-label="CSV de clientes"
          type="file"
          accept=".csv"
          className="w-full"
          onChange={(e) => {
            setFile(e.target.files?.[0]);
            setPreview(undefined);
            setMessage("");
          }}
        />
        <button
          type="button"
          className="rounded border p-2"
          disabled={!file}
          onClick={() => void run("preview")}
        >
          Verificar CSV
        </button>
        <button
          type="button"
          className="rounded border p-2"
          onClick={() => void run("history")}
        >
          Ver histórico
        </button>
        <a
          className="p-2 underline"
          download="clients.csv"
          href={"/api/organizations/" + endpoint + "/export"}
        >
          Exportar clientes
        </a>
        {preview?.id && (
          <div className="w-full break-words">
            <p>Amostra · {preview.preview?.join(", ")}</p>
            <button
              type="button"
              className="rounded border p-2"
              onClick={() => void run("confirm", preview.id)}
            >
              Confirmar importação de {preview.quantity} clientes
            </button>
          </div>
        )}
      </fieldset>
      <p role="status">{busy ? "A processar…" : message}</p>
      {preview?.errors.map((e) => (
        <p key={e.line}>
          Linha {e.line} · {e.reason}
        </p>
      ))}
      {history.map((b) => (
        <div key={b.id} className="mt-2">
          {b.confirmed_at.slice(0, 10)} · {b.quantity} clientes{" "}
          {b.undone_at ? (
            "· Desfeita"
          ) : (
            <button
              type="button"
              disabled={busy}
              className="underline"
              onClick={() => {
                if (
                  window.confirm(
                    "Desfazer a importação dos clientes sem alterações ou utilização?",
                  )
                )
                  void run("undo", b.id);
              }}
            >
              Desfazer
            </button>
          )}
        </div>
      ))}
    </details>
  );
}
