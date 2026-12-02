"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { MoneyField } from "@/components/shared/value-fields";
import { organizationRequest } from "@/lib/auth-api";
import { formatMoney, parseMoneyToCents } from "@/lib/value-format";

export const financialLabels = {
  PENDING: "Pendente",
  PARTIALLY_PAID: "Parcialmente pago",
  PAID: "Pago",
  REFUNDED: "Reembolsado",
} as const;

type FinancialStatus = keyof typeof financialLabels;
type Method = {
  id: string;
  code: string | null;
  name: string;
  active: boolean;
  sortOrder: number;
};
type Movement = {
  id: string;
  kind: "PAYMENT" | "REFUND";
  status: string;
  amountCents: number;
  methodName: string;
  effectiveAt: string;
  recordedAt: string;
  actorId: string;
  actorEmail?: string;
  reference?: string;
  notes?: string;
  reason?: string;
  originalId?: string;
  refundableCents: number;
};
type History = {
  dueCents: number;
  grossCents: number;
  refundedCents: number;
  netCents: number;
  balanceCents: number;
  status: FinancialStatus;
  appointmentStatus: string;
  rows: Movement[];
  page: number;
  hasMore: boolean;
};

const field =
  "w-full min-w-0 rounded-md border bg-background p-2 text-sm focus-visible:outline-2 focus-visible:outline-blue-700";
const button =
  "rounded-md border bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50";
const errorStyle = "break-words text-red-700 dark:text-red-300";

export function PaymentSummary({
  history,
}: {
  history: Pick<
    History,
    | "dueCents"
    | "grossCents"
    | "refundedCents"
    | "netCents"
    | "balanceCents"
    | "status"
    | "appointmentStatus"
  >;
}) {
  return (
    <>
      <dl className="my-4 grid grid-cols-2 gap-3 rounded-md border p-3 sm:grid-cols-3">
        {(
          [
            ["Total", history.dueCents],
            ["Recebido", history.grossCents],
            ["Reembolsado", history.refundedCents],
            ["Líquido", history.netCents],
            ["Saldo", history.balanceCents],
          ] as const
        ).map(([label, cents]) => (
          <div key={label}>
            <dt className="text-sm">{label}</dt>
            <dd className="font-semibold">{formatMoney(cents)}</dd>
          </div>
        ))}
        <div>
          <dt className="text-sm">Estado financeiro</dt>
          <dd className="font-semibold">{financialLabels[history.status]}</dd>
        </div>
      </dl>
      {history.dueCents > 0 && (
        <progress
          className="w-full"
          aria-label="Progresso do pagamento"
          max={history.dueCents}
          value={history.netCents}
        />
      )}
      {history.appointmentStatus === "CANCELLED" && (
        <p className="text-sm">
          Marcação cancelada. O saldo contabilizado não representa uma cobrança
          ao cliente.
        </p>
      )}
    </>
  );
}

function usePaymentsApi(slug: string) {
  return useCallback(
    <T,>(path: string, method = "GET", data?: object, signal?: AbortSignal) =>
      organizationRequest<T>(encodeURIComponent(slug) + "/barber/" + path, {
        method,
        signal,
        body: data === undefined ? undefined : JSON.stringify(data),
      }),
    [slug],
  );
}

export function BarberPaymentMethods({ slug }: { slug: string }) {
  const request = usePaymentsApi(slug);
  const [methods, setMethods] = useState<Method[]>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    request<Method[]>("payment-methods", "GET", undefined, controller.signal)
      .then(setMethods)
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [request]);

  async function save(event: FormEvent<HTMLFormElement>, item?: Method) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    const form = event.currentTarget;
    const values = new FormData(form);
    const name = String(values.get("name") ?? "").trim();
    const sortOrder = Number(values.get("sortOrder"));
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(
        item ? "payment-methods/" + item.id : "payment-methods",
        item ? "PATCH" : "POST",
        {
          ...(item?.code ? {} : { name }),
          sortOrder,
          ...(item ? { active: values.has("active") } : {}),
        },
      );
      setMethods(await request<Method[]>("payment-methods"));
      if (!item) form.reset();
      setNotice("Método guardado.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível guardar o método.",
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <details className="space-y-4 rounded-lg border p-4">
      <summary className="cursor-pointer font-semibold">
        Métodos de pagamento
      </summary>
      {error && (
        <p role="alert" className={errorStyle}>
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!methods && !error && <p role="status">A carregar métodos…</p>}
      {methods?.length === 0 && <p>Sem métodos de pagamento.</p>}
      {methods?.map((method) => (
        <form
          key={method.id}
          onSubmit={(event) => void save(event, method)}
          className="grid items-end gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_6rem_auto_auto]"
        >
          <label className="min-w-0 text-sm">
            Nome
            <input
              name="name"
              disabled={Boolean(method.code)}
              defaultValue={method.name}
              maxLength={80}
              required
              className={field}
            />
          </label>
          <label className="text-sm">
            Ordem
            <input
              name="sortOrder"
              type="number"
              defaultValue={method.sortOrder}
              min={0}
              max={10000}
              required
              className={field}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              name="active"
              type="checkbox"
              defaultChecked={method.active}
            />{" "}
            Ativo
          </label>
          <button disabled={busy} className={button}>
            Guardar
          </button>
        </form>
      ))}
      <form
        onSubmit={(event) => void save(event)}
        className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_auto]"
      >
        <label className="text-sm">
          Novo método
          <input name="name" required maxLength={80} className={field} />
        </label>
        <label className="text-sm">
          Ordem
          <input
            name="sortOrder"
            type="number"
            defaultValue={100}
            min={0}
            max={10000}
            required
            className={field}
          />
        </label>
        <button disabled={busy} className={button}>
          Criar método
        </button>
      </form>
    </details>
  );
}

export function AppointmentPayments({
  slug,
  id,
  canWrite,
  canRefund,
  onChanged,
  onClose,
}: {
  slug: string;
  id: string;
  canWrite: boolean;
  canRefund: boolean;
  onChanged: () => void;
  onClose: () => void;
}) {
  const request = usePaymentsApi(slug);
  const path = "appointments/" + id + "/payments";
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const attempt = useRef<{ draft: string; key: string } | null>(null);
  const [history, setHistory] = useState<History>();
  const [methods, setMethods] = useState<Method[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [refund, setRefund] = useState<Movement>();
  const [amount, setAmount] = useState<number | null>(0);
  const [effectiveDate] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  });

  useEffect(() => {
    const panel = dialog.current;
    if (panel && !panel.open) panel.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      request<History>(
        path + "?page=" + page,
        "GET",
        undefined,
        controller.signal,
      ),
      canWrite
        ? request<Method[]>(
            "payment-methods",
            "GET",
            undefined,
            controller.signal,
          )
        : Promise.resolve([]),
    ])
      .then(([data, available]) => {
        if (!controller.signal.aborted) {
          setHistory(data);
          setMethods(available.filter((method) => method.active));
        }
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [canWrite, page, path, request, revision]);

  function chooseRefund(row?: Movement) {
    setAmount(0);
    setRefund(row);
    setError("");
    setNotice("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!history || submitting.current) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const cents = parseMoneyToCents(String(values.get("amount") ?? ""));
    if (
      cents === null ||
      cents <= 0 ||
      cents > (refund?.refundableCents ?? history.balanceCents)
    ) {
      setError("Indique um valor dentro do limite disponível.");
      return;
    }
    const destination = refund ? path + "/" + refund.id + "/refunds" : path;
    const date = new Date(String(values.get("effectiveAt")));
    if (!Number.isFinite(date.getTime())) {
      setError("Indique uma data válida.");
      return;
    }
    const payload = {
      amountCents: cents,
      effectiveAt: date.toISOString(),
      reference: String(values.get("reference") ?? ""),
      notes: String(values.get("notes") ?? ""),
      ...(refund
        ? { reason: String(values.get("reason") ?? "") }
        : { methodId: String(values.get("methodId")) }),
    };
    const draft = JSON.stringify([destination, payload]);
    if (attempt.current?.draft !== draft)
      attempt.current = { draft, key: crypto.randomUUID() };
    submitting.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(destination, "POST", {
        ...payload,
        idempotencyKey: attempt.current.key,
      });
      attempt.current = null;
      chooseRefund();
      setNotice("Movimento registado.");
      setHistory(undefined);
      setPage(1);
      setRevision((value) => value + 1);
      onChanged();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível registar o movimento.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      aria-labelledby="barber-payment-title"
      className="m-auto max-h-[90dvh] w-[calc(100%-1rem)] max-w-3xl overflow-auto rounded-xl border bg-card p-4 text-foreground backdrop:bg-black/50"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="barber-payment-title" className="text-lg font-semibold">
          Pagamentos da marcação
        </h2>
        <button
          type="button"
          disabled={busy}
          className={button}
          onClick={() => dialog.current?.close()}
        >
          Fechar
        </button>
      </div>
      {error && (
        <p role="alert" className={errorStyle}>
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!history && !error && <p role="status">A carregar pagamentos…</p>}
      {!history && error && (
        <button
          className={button}
          onClick={() => {
            setError("");
            setRevision((value) => value + 1);
          }}
        >
          Tentar novamente
        </button>
      )}
      {history && (
        <>
          <PaymentSummary history={history} />
          {canWrite &&
            history.balanceCents > 0 &&
            history.appointmentStatus !== "CANCELLED" &&
            !methods.length && <p>Não há métodos ativos.</p>}
          {(refund ||
            (canWrite &&
              history.balanceCents > 0 &&
              history.appointmentStatus !== "CANCELLED" &&
              methods.length > 0)) && (
            <form
              key={refund?.id ?? String(revision)}
              onSubmit={(event) => void save(event)}
              onInput={(event) => {
                if (
                  event.target instanceof HTMLInputElement &&
                  event.target.name === "amount"
                )
                  setAmount(parseMoneyToCents(event.target.value));
              }}
              className="my-4 space-y-3 rounded-md border p-3"
            >
              <h3 className="font-semibold">
                {refund ? "Registar reembolso" : "Registar recebimento"}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-sm">Valor</p>
                  <MoneyField
                    name="amount"
                    aria-label="Valor do movimento"
                    className={field}
                  />
                </div>
                <label className="text-sm">
                  Data e hora
                  <input
                    className={field}
                    name="effectiveAt"
                    type="datetime-local"
                    required
                    defaultValue={effectiveDate}
                  />
                </label>
                {!refund && (
                  <label className="text-sm">
                    Método
                    <select className={field} name="methodId" required>
                      {methods.map((method) => (
                        <option key={method.id} value={method.id}>
                          {method.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="text-sm">
                  Referência
                  <input className={field} name="reference" maxLength={120} />
                </label>
                <label className="text-sm">
                  Observações
                  <textarea className={field} name="notes" maxLength={500} />
                </label>
                {refund && (
                  <label className="text-sm">
                    Motivo
                    <textarea
                      className={field}
                      name="reason"
                      maxLength={500}
                      required
                    />
                  </label>
                )}
              </div>
              {amount !== null &&
                amount > 0 &&
                amount <= (refund?.refundableCents ?? history.balanceCents) && (
                  <p aria-live="polite">
                    Movimento de {formatMoney(amount)}. Saldo resultante de{" "}
                    {formatMoney(
                      history.balanceCents + (refund ? amount : -amount),
                    )}
                    .
                  </p>
                )}
              <div className="flex flex-wrap gap-2">
                <button className={button} disabled={busy}>
                  {refund ? "Confirmar reembolso" : "Confirmar recebimento"}
                </button>
                {refund && (
                  <button
                    type="button"
                    className={button}
                    disabled={busy}
                    onClick={() => chooseRefund()}
                  >
                    Cancelar reembolso
                  </button>
                )}
              </div>
            </form>
          )}
          <h3 className="mt-4 font-semibold">Histórico financeiro</h3>
          {history.rows.length === 0 && <p>Sem movimentos financeiros.</p>}
          <ul className="divide-y">
            {history.rows.map((row) => (
              <li
                key={row.id}
                className="space-y-1 break-words py-3 text-sm [overflow-wrap:anywhere]"
              >
                <p className="font-semibold">
                  {row.kind === "PAYMENT" ? "Recebimento" : "Reembolso"} ·{" "}
                  {formatMoney(row.amountCents)} · {row.methodName} · Confirmado
                </p>
                <p>
                  {new Date(row.effectiveAt).toLocaleString("pt-PT")} ·
                  Registado em{" "}
                  {new Date(row.recordedAt).toLocaleString("pt-PT")} ·{" "}
                  {row.actorEmail ?? row.actorId}
                </p>
                {row.reference && <p>Referência · {row.reference}</p>}
                {row.notes && <p>Observações · {row.notes}</p>}
                {row.reason && <p>Motivo · {row.reason}</p>}
                {row.originalId && (
                  <p>Recebimento original · {row.originalId}</p>
                )}
                {row.kind === "PAYMENT" && <p>Movimento · {row.id}</p>}
                {canRefund && row.refundableCents > 0 && (
                  <button
                    className={button}
                    disabled={busy}
                    type="button"
                    onClick={() => chooseRefund(row)}
                  >
                    Reembolsar {formatMoney(row.refundableCents)}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {(page > 1 || history.hasMore) && (
            <nav
              aria-label="Paginação financeira"
              className="flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                className={button}
                disabled={page === 1 || busy}
                onClick={() => {
                  setHistory(undefined);
                  setError("");
                  setPage(page - 1);
                }}
              >
                Anterior
              </button>
              <span>Página {page}</span>
              <button
                type="button"
                className={button}
                disabled={!history.hasMore || busy}
                onClick={() => {
                  setHistory(undefined);
                  setError("");
                  setPage(page + 1);
                }}
              >
                Seguinte
              </button>
            </nav>
          )}
        </>
      )}
    </dialog>
  );
}
