"use client";
import Link from "next/link";
import { useActionState } from "react";
import {
  askSupport,
  requestSupport,
  privacyAction,
  contextGuide,
} from "./actions";
export type Sources = {
  sources: {
    org: string;
    id: string;
    purpose: string;
    title: string;
    workspace: string;
  }[];
  history: {
    workspace: string;
    title: string;
    answer: string;
    created_at: string;
  }[];
};
export function StudyGuide({ data }: { data: Sources }) {
  const [answer, action, pending] = useActionState(contextGuide, "");
  const labels: Record<string, string> = {
    developer: "Projeto",
    learning: "Roadmap",
    interview: "Preparação de entrevista",
    recruitment: "Perguntas para recrutamento",
  };
  return (
    <section id="orientacao" className="space-y-3 rounded border p-4">
      <h2 className="text-xl font-semibold">Orientação para Developer</h2>
      <p>
        Escolha um projeto, roadmap ou vaga. Só enviamos à OpenAI o nível e
        competências reconhecidas. A avaliação das pessoas cabe à equipa humana.
      </p>
      {data.sources.length ? (
        <form action={action} className="grid min-w-0 gap-3">
          <label>
            Contexto
            <select
              className="block w-full min-w-0 rounded border p-2"
              name="context"
            >
              {data.sources.map((s) => {
                const key = [s.org, s.id, s.purpose].join("/");
                return (
                  <option key={key} value={key}>
                    {s.workspace} · {labels[s.purpose]} · {s.title}
                  </option>
                );
              })}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Competência
              <select name="skill" className="block w-full rounded border p-2">
                {[
                  "TypeScript",
                  "JavaScript",
                  "SQL",
                  "Python",
                  "Git",
                  "React",
                  "Testing",
                ].map((s) => (
                  <option key={s} value={s.toLowerCase()}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nível
              <select name="level" className="block w-full rounded border p-2">
                <option value="beginner">Inicial</option>
                <option value="intermediate">Intermédio</option>
                <option value="advanced">Avançado</option>
              </select>
            </label>
          </div>
          <label>
            <input type="checkbox" name="save" /> Guardar esta resposta no meu
            histórico
          </label>
          <button
            className="justify-self-start rounded border px-3 py-2"
            disabled={pending}
          >
            {pending ? "A preparar…" : "Pedir orientação"}
          </button>
          <p role="status" className="whitespace-pre-wrap break-words">
            {answer}
          </p>
        </form>
      ) : (
        <p>Não há contextos disponíveis nesta conta.</p>
      )}
      {data.history.map((h) => (
        <details key={h.created_at}>
          <summary>
            {h.workspace} · {h.title}
          </summary>
          <p className="whitespace-pre-wrap break-words">{h.answer}</p>
        </details>
      ))}
      <a href="#apoio-humano" className="underline">
        Pedir apoio humano e selecionar o que partilhar
      </a>
    </section>
  );
}

export function Assistant() {
  const [answer, action, busy] = useActionState(askSupport, "");
  return (
    <form action={action} className="space-y-3 rounded border p-4">
      <h2 className="text-xl font-semibold">Assistente de apoio</h2>
      <p>
        Para identificar o tema, enviamos à OpenAI apenas palavras de uma lista
        predefinida. A pergunta não é anexada ao pedido de apoio humano.
      </p>
      <label className="block">
        Pergunta sobre planos, pagamentos ou integrações
        <input
          name="question"
          required
          minLength={3}
          maxLength={400}
          className="mt-1 block w-full rounded border p-2"
        />
      </label>
      <button className="rounded border px-3 py-2" disabled={busy}>
        {busy ? "A consultar…" : "Perguntar"}
      </button>
      <p role="status">{answer}</p>
    </form>
  );
}

export function SupportForm() {
  const [message, action, busy] = useActionState(requestSupport, "");
  const [notice, privacy, pending] = useActionState(privacyAction, "");
  return (
    <>
      <form
        id="apoio-humano"
        action={action}
        className="space-y-3 rounded border p-4"
      >
        <h2 className="text-xl font-semibold">Apoio ao cliente</h2>
        <p>
          Procuramos dar uma primeira resposta humana em 24 horas, todos os
          dias.
        </p>
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <label>
            Categoria
            <select className="block w-full rounded border p-2" name="category">
              <option value="billing">Pagamento</option>
              <option value="technical">Problema técnico</option>
              <option value="privacy">Privacidade e dados</option>
              <option value="other">Outro assunto</option>
            </select>
          </label>
          <label>
            Assunto
            <input
              className="block w-full rounded border p-2"
              name="subject"
              required
              minLength={3}
              maxLength={140}
            />
          </label>
          <label>
            Descrição
            <textarea
              className="block w-full rounded border p-2"
              name="description"
              rows={4}
              required
              minLength={5}
              maxLength={3000}
              aria-describedby="privacy-tip"
            />
          </label>
          <p id="privacy-tip">
            Não inclua palavras-passe, dados bancários ou informação de
            terceiros.
          </p>
          <details>
            <summary>Partilhar parte da conversa com a equipa</summary>
            <label>
              Excerto a enviar
              <textarea
                name="history"
                maxLength={1200}
                className="block w-full rounded border p-2"
              />
            </label>
            <label>
              <input name="shareHistory" type="checkbox" /> Autorizo anexar este
              excerto ao pedido para atendimento humano.
            </label>
          </details>
          <button className="rounded border px-3 py-2">
            {busy ? "A enviar…" : "Abrir pedido"}
          </button>
        </fieldset>
        <p role="status">{message}</p>
      </form>
      <section className="space-y-3 rounded border p-4">
        <h2 className="text-xl font-semibold">Privacidade e segurança</h2>
        <a className="block underline" href="/privacy/export" download>
          Exportar dados da conta em JSON
        </a>
        <Link className="block underline" href="/super-admin/mfa">
          Segundo fator para proprietários e administração
        </Link>
        <form action={privacy} className="flex flex-wrap gap-3">
          <select
            aria-label="Direito a exercer"
            name="kind"
            className="rounded border p-2"
          >
            <option value="access">Acesso</option>
            <option value="correct">Correção</option>
            <option value="delete">Exclusão de conta</option>
            <option value="portability">Portabilidade</option>
          </select>
          <button className="rounded border p-2" disabled={pending}>
            Solicitar análise
          </button>
        </form>
        <form action={privacy} className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Canal opcional"
            name="purpose"
            className="rounded border p-2"
          >
            <option value="email">E-mail</option>
            <option value="sms">SMS</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
          <label>
            <input type="checkbox" name="accepted" /> Autorizar avisos opcionais
          </label>
          <button className="rounded border p-2" disabled={pending}>
            Guardar escolha
          </button>
        </form>
        <p>
          Desmarque para revogar. Se o número WhatsApp for do SaaS, a empresa
          também recebe um aviso sobre problemas comunicados, sem o conteúdo da
          conversa.
        </p>
        <p role="status">{notice}</p>
      </section>
    </>
  );
}
