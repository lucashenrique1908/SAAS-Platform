"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { formatMoney } from "@/lib/value-format";

export type PublicBookingCatalog = {
  name: string;
  description: string;
  contact: string;
  logoUrl: string;
  socialLinks?: { label: string; url: string }[];
  professionalChoice?: "REQUIRED" | "AUTO" | "OPTIONAL";
  accentColor: string;
  availableFrom: string;
  confirmation: "AUTO" | "MANUAL";
  minLeadMinutes: number;
  minCancelMinutes: number;
  minRescheduleMinutes: number;
  allowCancel: boolean;
  allowReschedule: boolean;
  services: {
    id: string;
    name: string;
    priceCents: number;
    durationMinutes: number;
  }[];
  professionals: { id: string; name: string }[];
  associations: { serviceId: string; professionalId: string }[];
};
type Selection = { serviceId: string; professionalId: string };
type CombinationItem = Selection & {
  date: string;
  startTime: string;
  endTime: string;
  serviceName: string;
  professionalName: string;
  waitMinutes: number;
  priceCents: number;
};
type Combination = {
  items: CombinationItem[];
  elapsedMinutes: number;
  priceCents: number;
};
type Slot = { startTime: string; endTime: string; combination?: Combination };
type Booking = {
  status: string;
  service: string;
  professional: string;
  serviceId: string | null;
  professionalId: string | null;
  date: string;
  startTime: string;
  message: string;
  allowCancel: boolean;
  allowReschedule: boolean;
  token?: string;
  reference?: string;
  priceCents?: number;
  items?: (Omit<Booking, "items"> & { id: string })[];
};
type Details = { name: string; phone: string; email: string };
const field = "w-full rounded-md border border-input bg-background px-3 py-2";
const button =
  "rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-50";
const primary =
  "rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground disabled:opacity-50";

export function PublicBookingForm({
  slug,
  module,
  initialCatalog,
}: {
  slug: string;
  module: string;
  initialCatalog?: PublicBookingCatalog | null;
}) {
  const base = `/api/public-booking/${encodeURIComponent(slug)}/${encodeURIComponent(module)}`;
  const [catalog, setCatalog] = useState(initialCatalog);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [serviceId, setService] = useState("");
  const [extra, setExtra] = useState<Selection[]>([]);
  const [managedItem, setManagedItem] = useState<string>();
  const [movingItems, setMovingItems] = useState<string[]>([]);
  const [showRecovery, setShowRecovery] = useState(false);
  const [professionalId, setProfessional] = useState("");
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [startTime, setStartTime] = useState("");
  const [details, setDetails] = useState<Details | null>(null);
  const [flow, setFlow] = useState("");
  const [verified, setVerified] = useState({ phone: false, email: false });
  const [draft, setDraft] = useState<Details | null>(null);
  const [result, setResult] = useState<Booking | null>(null);
  const [token, setToken] = useState("");
  const [manageLink, setManageLink] = useState("");
  const [rescheduling, setRescheduling] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestKey = useRef<{ fingerprint: string; value: string } | null>(
    null,
  );
  const foreground = useRef(false);
  const confirmation = useRef<HTMLHeadingElement>(null);

  const request = useCallback(
    async <T,>(
      path: string,
      body?: unknown,
      signal?: AbortSignal,
    ): Promise<T> => {
      const response = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal,
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const message = data?.message;
        throw new Error(
          Array.isArray(message)
            ? message.join(" ")
            : (message ?? "O pedido não foi concluído."),
        );
      }
      return data as T;
    },
    [base],
  );

  useEffect(() => {
    if (initialCatalog !== undefined) return;
    const abort = new AbortController();
    async function loadCatalog() {
      try {
        const response = await fetch(base, {
          signal: abort.signal,
          cache: "no-store",
        });
        if (response.status === 404) {
          if (!abort.signal.aborted) setCatalog(null);
          return;
        }
        if (!response.ok) throw new Error();
        const data = (await response.json()) as PublicBookingCatalog;
        if (!abort.signal.aborted) setCatalog(data);
      } catch {
        if (!abort.signal.aborted)
          setError("Não foi possível carregar o catálogo. Tente novamente.");
      }
    }
    void loadCatalog();
    return () => abort.abort();
  }, [base, catalogAttempt, initialCatalog]);

  useEffect(() => {
    if (!catalog) return;
    const fragment = new URLSearchParams(location.hash.slice(1)).get("gerir");
    if (!fragment) return;
    const abort = new AbortController();
    async function init() {
      setLoading(true);
      try {
        history.replaceState(null, "", location.pathname + location.search);
        if (!/^[A-Za-z0-9_-]{43}$/.test(fragment ?? ""))
          throw new Error("Ligação de gestão inválida.");
        const booking = await request<Booking>(
          "/manage",
          { token: fragment },
          abort.signal,
        );
        if (abort.signal.aborted) return;
        setToken(fragment ?? "");
        setManageLink(
          location.origin + location.pathname + "#gerir=" + fragment,
        );
        setResult(booking);
      } catch (reason) {
        if (!abort.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : "Não foi possível carregar.",
          );
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }
    void init();
    return () => abort.abort();
  }, [catalog, request]);

  useEffect(() => {
    if (
      !serviceId ||
      !professionalId ||
      !date ||
      (result && !rescheduling) ||
      ((!rescheduling || movingItems.length > 0) &&
        extra.some((item) => !item.serviceId || !item.professionalId))
    )
      return;
    const abort = new AbortController();
    async function load() {
      setLoadingSlots(true);
      try {
        if (
          (extra.length && !rescheduling) ||
          movingItems.length ||
          professionalId === "any"
        ) {
          const combinations = await request<Combination[]>(
            "/combinations",
            {
              date,
              items: [
                { serviceId, professionalId },
                ...(!rescheduling || movingItems.length ? extra : []),
              ].map((item) => ({
                serviceId: item.serviceId,
                professionalId:
                  item.professionalId === "any"
                    ? undefined
                    : item.professionalId,
              })),
            },
            abort.signal,
          );
          if (!abort.signal.aborted)
            setSlots(
              combinations.map((combination) => ({
                startTime: combination.items[0].startTime,
                endTime: combination.items.at(-1)!.endTime,
                combination,
              })),
            );
          return;
        }
        const params = new URLSearchParams({ serviceId, professionalId, date });
        const data = await request<Slot[]>(
          "/availability?" + params.toString(),
          undefined,
          abort.signal,
        );
        if (!abort.signal.aborted) setSlots(data);
      } catch (reason) {
        if (!abort.signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : "Horários indisponíveis.",
          );
      } finally {
        if (!abort.signal.aborted) setLoadingSlots(false);
      }
    }
    void load();
    return () => abort.abort();
  }, [
    serviceId,
    professionalId,
    date,
    request,
    result,
    rescheduling,
    extra,
    movingItems,
  ]);

  useEffect(() => {
    if (result && !rescheduling) confirmation.current?.focus();
  }, [result, rescheduling]);

  async function submit(action: "appointments" | "cancel" | "reschedule") {
    if (foreground.current) return;
    foreground.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const selected = slots.find(
        (item) => item.startTime === startTime,
      )?.combination;
      const slot = {
        serviceId,
        professionalId: selected?.items[0].professionalId ?? professionalId,
        date,
        startTime,
      };
      let payload: unknown;
      if (action === "appointments") {
        if (!details) return;
        const additionalItems = slots
          .find((item) => item.startTime === startTime)
          ?.combination?.items.slice(1)
          .map(({ serviceId, professionalId, date, startTime }) => ({
            serviceId,
            professionalId,
            date,
            startTime,
          }));
        const requestBody = {
          ...slot,
          ...details,
          additionalItems,
          verificationFlow: flow,
        };
        const fingerprint = JSON.stringify(requestBody);
        if (requestKey.current?.fingerprint !== fingerprint)
          requestKey.current = { fingerprint, value: crypto.randomUUID() };
        payload = { ...requestBody, requestKey: requestKey.current.value };
      } else
        payload =
          action === "cancel"
            ? { token, itemId: managedItem }
            : {
                ...slot,
                token,
                itemId: managedItem,
                additionalMoves: movingItems.length
                  ? selected?.items
                      .slice(1)
                      .map(
                        (
                          { serviceId, professionalId, date, startTime },
                          position,
                        ) => ({
                          serviceId,
                          professionalId,
                          date,
                          startTime,
                          itemId: movingItems[position + 1],
                        }),
                      )
                  : undefined,
              };
      const booking = await request<Booking>("/" + action, payload);
      setResult(booking);
      setRescheduling(false);
      setCancelling(false);
      setDetails(null);
      if (booking.token) {
        setToken(booking.token);
        setManageLink(
          location.origin + location.pathname + "#gerir=" + booking.token,
        );
      } else if (action === "appointments") {
        setNotice(
          "O pedido foi encontrado. A ligação de gestão aparece apenas na primeira confirmação.",
        );
      }
      if (action === "cancel" && !managedItem) {
        setToken("");
        setManageLink("");
      }
      setManagedItem(undefined);
      setMovingItems([]);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "O pedido não foi concluído.",
      );
    } finally {
      foreground.current = false;
      setBusy(false);
    }
  }

  async function sendCodes() {
    if (!details || foreground.current) return;
    foreground.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await request<{ flow: string }>("/verification/start", {
        phone: details.phone,
        email: details.email,
      });
      setFlow(result.flow);
      setVerified({ phone: false, email: false });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Não foi possível enviar os códigos.",
      );
    } finally {
      foreground.current = false;
      setBusy(false);
    }
  }

  async function verifyCodes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (foreground.current) return;
    foreground.current = true;
    setBusy(true);
    setError("");
    const codes = new FormData(event.currentTarget);
    try {
      for (const channel of ["phone", "email"] as const) {
        if (verified[channel]) continue;
        await request("/verification/verify", {
          flow,
          channel,
          code: codes.get(channel),
        });
        setVerified((current) => ({ ...current, [channel]: true }));
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Código inválido ou expirado.",
      );
    } finally {
      foreground.current = false;
      setBusy(false);
    }
  }

  async function recover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (foreground.current) return;
    foreground.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const data = new FormData(event.currentTarget);
    try {
      await request("/recover", {
        reference: data.get("reference"),
        email: data.get("email"),
      });
      setNotice(
        "Se os dados corresponderem a uma reserva elegível, receberá uma ligação no email verificado.",
      );
      setShowRecovery(false);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "A recuperação está temporariamente indisponível.",
      );
    } finally {
      foreground.current = false;
      setBusy(false);
    }
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rescheduling) {
      void submit("reschedule");
      return;
    }
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const contact = {
      name: String(form.get("name") ?? "").trim(),
      phone: String(form.get("phone") ?? "").trim(),
      email,
    };
    if (
      draft?.phone !== contact.phone ||
      draft?.email.toLowerCase() !== contact.email.toLowerCase()
    ) {
      setFlow("");
      setVerified({ phone: false, email: false });
    }
    setDraft(contact);
    setDetails(contact);
  }

  function resetSlots() {
    setStartTime("");
    setSlots([]);
    setLoadingSlots(false);
    setError("");
  }

  const combination = slots.find(
    (item) => item.startTime === startTime,
  )?.combination;

  function startMoving(item: Omit<Booking, "items">, itemId?: string) {
    setManagedItem(itemId);
    setMovingItems([]);
    setService(item.serviceId ?? "");
    setProfessional(
      catalog?.professionalChoice === "AUTO"
        ? "any"
        : (item.professionalId ?? ""),
    );
    setDate(item.date);
    resetSlots();
    setRescheduling(true);
  }

  if (catalog === undefined && error)
    return (
      <main lang="pt-PT" className="mx-auto max-w-xl space-y-3 p-6">
        <h1 className="text-2xl font-semibold">
          Agendamento temporariamente indisponível
        </h1>
        <p role="alert">{error}</p>
        <button
          className={button}
          type="button"
          onClick={() => {
            setError("");
            setCatalogAttempt((attempt) => attempt + 1);
          }}
        >
          Tentar novamente
        </button>
      </main>
    );

  if (loading || catalog === undefined)
    return (
      <p lang="pt-PT" role="status" className="p-6">
        A carregar o agendamento…
      </p>
    );
  if (!catalog)
    return (
      <main lang="pt-PT" className="mx-auto max-w-xl space-y-3 p-6">
        <h1 className="text-2xl font-semibold">Agendamento indisponível</h1>
        <p role="alert">
          {error || "A empresa ainda não publicou o agendamento."}
        </p>
      </main>
    );

  const service = catalog.services.find((item) => item.id === serviceId);
  const professional = catalog.professionals.find(
    (item) => item.id === professionalId,
  );
  const professionals = catalog.professionals.filter((item) =>
    catalog.associations.some(
      (pair) => pair.serviceId === serviceId && pair.professionalId === item.id,
    ),
  );

  return (
    <main
      lang="pt-PT"
      className="mx-auto max-w-2xl space-y-5 px-4 py-8 sm:px-6"
    >
      <header
        className="space-y-2 border-t-4 pt-4"
        style={{ borderColor: catalog.accentColor }}
      >
        {catalog.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- Published HTTPS links are rendered directly.
          <img
            alt=""
            className="h-14 max-w-40 object-contain"
            src={catalog.logoUrl}
            referrerPolicy="no-referrer"
          />
        )}
        <h1 className="break-words text-2xl font-semibold">{catalog.name}</h1>
        {catalog.description && (
          <p className="break-words text-sm text-muted-foreground">
            {catalog.description}
          </p>
        )}
        {catalog.contact && (
          <p className="break-words text-sm">{catalog.contact}</p>
        )}
        {!!catalog.socialLinks?.length && (
          <ul className="flex flex-wrap gap-3 text-sm">
            {catalog.socialLinks.map((link, index) => (
              <li key={index}>
                <a
                  href={link.url}
                  rel="noreferrer"
                  className="underline break-all"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </header>
      {error && (
        <p role="alert" className="rounded-lg border p-3">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!result && !details && (
        <div>
          <button
            type="button"
            className={button}
            aria-expanded={showRecovery}
            onClick={() => setShowRecovery(!showRecovery)}
          >
            Recuperar ligação de gestão
          </button>
          {showRecovery && (
            <form
              onSubmit={recover}
              className="mt-3 space-y-3 rounded-md border p-3"
            >
              <label className="block">
                Referência da reserva
                <input
                  className={field}
                  name="reference"
                  required
                  maxLength={36}
                />
              </label>
              <label className="block">
                Email verificado
                <input
                  className={field}
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                />
              </label>
              <button className={button} disabled={busy}>
                Pedir nova ligação
              </button>
            </form>
          )}
        </div>
      )}
      {result && !rescheduling ? (
        <section className="space-y-4 rounded-lg border p-4 sm:p-6">
          <h2
            className="text-xl font-semibold"
            tabIndex={-1}
            ref={confirmation}
          >
            {result.status === "CANCELLED"
              ? "Agendamento cancelado"
              : result.status === "PENDING"
                ? "Pedido recebido"
                : result.status === "EXPIRED"
                  ? "Pedido expirado"
                  : result.status === "MIXED"
                    ? "Estado dos serviços"
                    : "Agendamento confirmado"}
          </h2>
          <p>{result.message}</p>
          {result.reference && (
            <p className="break-all text-sm">Referência {result.reference}</p>
          )}
          {result.items ? (
            <ol className="space-y-3">
              {result.items.map((item) => (
                <li key={item.id} className="space-y-2 border-b pb-3">
                  <p>
                    {item.service} · {item.professional} · {item.date},{" "}
                    {item.startTime} · {formatMoney(item.priceCents ?? 0)}
                  </p>
                  <p>{item.message}</p>
                  {token && (
                    <div className="flex flex-wrap gap-2">
                      {item.allowReschedule && (
                        <button
                          className={button}
                          type="button"
                          onClick={() => startMoving(item, item.id)}
                        >
                          Remarcar serviço
                        </button>
                      )}
                      {item.allowCancel && (
                        <button
                          className={button}
                          type="button"
                          onClick={() => {
                            setManagedItem(item.id);
                            setCancelling(true);
                          }}
                        >
                          Cancelar serviço
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p>
              {result.service} · {result.professional} · {result.date},{" "}
              {result.startTime}
            </p>
          )}
          {manageLink && result.status !== "CANCELLED" && (
            <div className="space-y-2">
              <label className="block">
                Ligação privada para gerir o agendamento
                <input
                  className={field}
                  readOnly
                  value={manageLink}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
              <p className="text-sm text-muted-foreground">
                Guarde esta ligação. Quem a tiver pode gerir o agendamento
                conforme a política da empresa.
              </p>
              <button
                className={button}
                type="button"
                onClick={() => {
                  if (!navigator.clipboard) {
                    setNotice("Copie a ligação no campo acima.");
                    return;
                  }
                  void navigator.clipboard
                    .writeText(manageLink)
                    .then(() => setNotice("Ligação copiada."))
                    .catch(() => setNotice("Copie a ligação no campo acima."));
                }}
              >
                Copiar ligação
              </button>
            </div>
          )}
          {token &&
            result.items &&
            result.items.filter((item) => item.allowReschedule).length > 1 && (
              <button
                type="button"
                className={button}
                onClick={() => {
                  const affected =
                    result.items?.filter(
                      (item) =>
                        item.status === "PENDING" ||
                        item.status === "CONFIRMED",
                    ) ?? [];
                  if (
                    !affected.length ||
                    !affected.every((item) => item.allowReschedule)
                  )
                    return;
                  startMoving(affected[0], affected[0].id);
                  setMovingItems(affected.map((item) => item.id));
                  setExtra(
                    affected.slice(1).map((item) => ({
                      serviceId: item.serviceId ?? "",
                      professionalId:
                        catalog.professionalChoice === "AUTO"
                          ? "any"
                          : (item.professionalId ?? ""),
                    })),
                  );
                }}
              >
                Remarcar reserva completa
              </button>
            )}
          {token && result.status !== "CANCELLED" && (
            <div className="flex flex-wrap gap-2">
              {result.allowReschedule && !result.items && (
                <button
                  className={button}
                  type="button"
                  onClick={() => startMoving(result)}
                >
                  Remarcar
                </button>
              )}
              {result.allowCancel && (
                <button
                  className={button}
                  type="button"
                  onClick={() => {
                    setManagedItem(undefined);
                    setCancelling(true);
                  }}
                >
                  Cancelar agendamento
                </button>
              )}
            </div>
          )}
          {cancelling && (
            <div className="space-y-2 rounded-md border p-3">
              <p>Confirma o cancelamento deste agendamento?</p>
              <button
                className={button}
                type="button"
                disabled={busy}
                onClick={() => void submit("cancel")}
              >
                Confirmar cancelamento
              </button>
              <button
                className={button}
                type="button"
                disabled={busy}
                onClick={() => setCancelling(false)}
              >
                Voltar
              </button>
            </div>
          )}
        </section>
      ) : details ? (
        <section className="space-y-4 rounded-lg border p-4 sm:p-6">
          <h2 className="text-xl font-semibold">Rever agendamento</h2>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div>
              <dt>Serviço</dt>
              <dd>{service?.name}</dd>
            </div>
            <div>
              <dt>Profissional</dt>
              <dd>{professional?.name}</dd>
            </div>
            <div>
              <dt>Data e horário</dt>
              <dd>
                {date}, {startTime}
              </dd>
            </div>
            <div>
              <dt>Nome</dt>
              <dd className="break-words">{details.name}</dd>
            </div>
          </dl>
          {combination && (
            <>
              <ol className="list-decimal space-y-1 pl-5">
                {combination.items.map((item, index) => (
                  <li key={index}>
                    {item.serviceName} · {item.professionalName} ·{" "}
                    {item.startTime}–{item.endTime} ·{" "}
                    {formatMoney(item.priceCents)}
                    {item.waitMinutes > 0 && (
                      <span> · Espera de {item.waitMinutes} min</span>
                    )}
                  </li>
                ))}
              </ol>
              <p>
                Total de {formatMoney(combination.priceCents)} em{" "}
                {combination.elapsedMinutes} min
              </p>
            </>
          )}
          <ul className="space-y-1 text-sm">
            <li>
              {catalog.confirmation === "AUTO"
                ? "Confirmação automática."
                : "Confirmação pela empresa."}
            </li>
            <li>
              Antecedência para reservar de {catalog.minLeadMinutes} minutos.
            </li>
            <li>
              {catalog.allowCancel
                ? `Cancelamento online até ${catalog.minCancelMinutes} minutos antes.`
                : "Cancelamento online indisponível."}
            </li>
            <li>
              {catalog.allowReschedule
                ? `Remarcação online até ${catalog.minRescheduleMinutes} minutos antes.`
                : "Remarcação online indisponível."}
            </li>
          </ul>
          {flow && (!verified.phone || !verified.email) && (
            <form onSubmit={verifyCodes} className="grid gap-3 sm:grid-cols-2">
              {!verified.phone && (
                <label>
                  Código SMS
                  <input
                    className={field}
                    name="phone"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    required
                  />
                </label>
              )}
              {!verified.email && (
                <label>
                  Código de email
                  <input
                    className={field}
                    name="email"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    required
                  />
                </label>
              )}
              <button className={button} disabled={busy}>
                Verificar contactos
              </button>
            </form>
          )}
          {(!verified.phone || !verified.email) && (
            <button
              className={button}
              type="button"
              disabled={busy}
              onClick={() => void sendCodes()}
            >
              {flow ? "Pedir novos códigos" : "Enviar códigos de verificação"}
            </button>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className={primary}
              type="button"
              disabled={busy || !verified.phone || !verified.email}
              onClick={() => void submit("appointments")}
            >
              {busy ? "A confirmar…" : "Confirmar agendamento"}
            </button>
            <button
              className={button}
              type="button"
              disabled={busy}
              onClick={() => setDetails(null)}
            >
              Alterar dados
            </button>
          </div>
        </section>
      ) : (
        <form
          onSubmit={review}
          className="space-y-4 rounded-lg border p-4 sm:p-6"
        >
          <h2 className="text-xl font-semibold">
            {rescheduling ? "Remarcar agendamento" : "Marcar serviço"}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Serviço
              <select
                className={field}
                value={serviceId}
                disabled={rescheduling}
                required
                onChange={(event) => {
                  setService(event.target.value);
                  setProfessional(
                    catalog.professionalChoice === "AUTO" ? "any" : "",
                  );
                  resetSlots();
                }}
              >
                <option value="">Escolher serviço</option>
                {catalog.services.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.durationMinutes} min ·{" "}
                    {formatMoney(item.priceCents)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Profissional
              <select
                className={field}
                value={professionalId}
                disabled={!serviceId || catalog.professionalChoice === "AUTO"}
                required
                onChange={(event) => {
                  setProfessional(event.target.value);
                  resetSlots();
                }}
              >
                <option value="">Escolher profissional</option>
                {catalog.professionalChoice &&
                  catalog.professionalChoice !== "REQUIRED" && (
                    <option value="any">
                      Qualquer profissional disponível
                    </option>
                  )}
                {professionals.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Data
              <input
                className={field}
                type="date"
                min={catalog.availableFrom}
                value={date}
                required
                onChange={(event) => {
                  setDate(event.target.value);
                  resetSlots();
                }}
              />
            </label>
            <label>
              Horário
              <select
                className={field}
                value={startTime}
                disabled={
                  loadingSlots || !date || !professionalId || !slots.length
                }
                required
                onChange={(event) => setStartTime(event.target.value)}
              >
                <option value="">Escolher horário</option>
                {slots.map((slot) => (
                  <option key={slot.startTime} value={slot.startTime}>
                    {slot.startTime} – {slot.endTime}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {(!rescheduling || movingItems.length > 0) && (
            <div className="space-y-3">
              {extra.map((item, index) => (
                <fieldset
                  key={index}
                  className="grid gap-3 rounded-md border p-3 sm:grid-cols-2"
                >
                  <legend>Serviço {index + 2}</legend>
                  <label>
                    Serviço
                    <select
                      className={field}
                      required
                      value={item.serviceId}
                      disabled={rescheduling}
                      onChange={(event) => {
                        const serviceId = event.target.value;
                        setExtra(
                          extra.map((row, i) =>
                            i === index
                              ? {
                                  serviceId,
                                  professionalId:
                                    catalog.professionalChoice === "AUTO"
                                      ? "any"
                                      : "",
                                }
                              : row,
                          ),
                        );
                        resetSlots();
                      }}
                    >
                      <option value="">Escolher serviço</option>
                      {catalog.services.map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Profissional
                    <select
                      className={field}
                      required
                      value={item.professionalId}
                      disabled={
                        !item.serviceId || catalog.professionalChoice === "AUTO"
                      }
                      onChange={(event) => {
                        const professionalId = event.target.value;
                        setExtra(
                          extra.map((row, i) =>
                            i === index ? { ...row, professionalId } : row,
                          ),
                        );
                        resetSlots();
                      }}
                    >
                      <option value="">Escolher profissional</option>
                      {catalog.professionalChoice &&
                        catalog.professionalChoice !== "REQUIRED" && (
                          <option value="any">
                            Qualquer profissional disponível
                          </option>
                        )}
                      {catalog.professionals
                        .filter((professional) =>
                          catalog.associations.some(
                            (pair) =>
                              pair.serviceId === item.serviceId &&
                              pair.professionalId === professional.id,
                          ),
                        )
                        .map((professional) => (
                          <option key={professional.id} value={professional.id}>
                            {professional.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  {!rescheduling && (
                    <button
                      type="button"
                      className={button}
                      onClick={() => {
                        setExtra(extra.filter((_, i) => i !== index));
                        resetSlots();
                      }}
                    >
                      Remover serviço {index + 2}
                    </button>
                  )}
                </fieldset>
              ))}
              {!rescheduling && extra.length < 3 && (
                <button
                  className={button}
                  type="button"
                  onClick={() => {
                    setExtra([...extra, { serviceId: "", professionalId: "" }]);
                    resetSlots();
                  }}
                >
                  Adicionar serviço
                </button>
              )}
            </div>
          )}
          {rescheduling && combination && (
            <ol className="list-decimal space-y-1 pl-5">
              {combination.items.map((item, index) => (
                <li key={index}>
                  {item.serviceName} · {item.professionalName} ·{" "}
                  {item.startTime}–{item.endTime}
                </li>
              ))}
            </ol>
          )}
          {rescheduling && catalog.confirmation === "MANUAL" && (
            <p>
              A empresa terá de confirmar o novo horário. O horário anterior
              será libertado e o pedido expira em até 30 minutos.
            </p>
          )}
          {loadingSlots && <p role="status">A procurar horários…</p>}
          {date && professionalId && !loadingSlots && !slots.length && (
            <p>Não há horários disponíveis. Escolha outra data.</p>
          )}
          {!rescheduling && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                Nome
                <input
                  className={field}
                  name="name"
                  autoComplete="name"
                  defaultValue={draft?.name}
                  required
                  maxLength={120}
                />
              </label>
              <label>
                Telefone
                <input
                  className={field}
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  defaultValue={draft?.phone}
                  required
                  maxLength={40}
                />
              </label>
              <label>
                Email
                <input
                  className={field}
                  name="email"
                  type="email"
                  autoComplete="email"
                  defaultValue={draft?.email}
                  required
                  maxLength={254}
                />
              </label>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button className={primary} disabled={!startTime || busy}>
              {rescheduling ? "Confirmar remarcação" : "Rever agendamento"}
            </button>
            {rescheduling && (
              <button
                className={button}
                type="button"
                disabled={busy}
                onClick={() => setRescheduling(false)}
              >
                Voltar
              </button>
            )}
          </div>
        </form>
      )}
    </main>
  );
}
