import {
  Body,
  Get,
  Header,
  NotFoundException,
  Controller,
  HttpException,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsString, Length, IsUUID, IsBoolean } from 'class-validator';
import { contextSql, contextSkills } from './guide-context.js';
import { DataSource } from 'typeorm';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { accountPlan } from './entitlements.js';

const answers = {
  developer:
    'Em Developer, ligue a conta do fornecedor e selecione o repositório autorizado. Antes de sincronizar, confirme a organização e o projeto. Não cole tokens no chat.',
  learning:
    'Escolha uma competência, defina um exercício pequeno e registe o que conseguiu fazer sem ajuda. Reveja as dificuldades na próxima sessão de estudo.',
  recruitment:
    'Prepare perguntas sobre os requisitos da função e use os mesmos critérios em todas as entrevistas. A avaliação e a decisão cabem à equipa humana. Não envie currículos pelo chat.',
  plans:
    'O plano Free não exige cartão. Consulte os preços atuais na página de planos.',
  billing:
    'Em Assinatura, consulte o histórico financeiro e abra o portal quando disponível.',
  renewal:
    'Após uma falha de renovação, a tolerância é de três dias a partir da primeira falha.',
  integrations:
    'O proprietário pode criar um projeto e gerir credenciais em Projetos externos.',
};
const fallback =
  'Não tenho informação suficiente. Abra um pedido de apoio abaixo.';
const allowed = new Set(
  'plano planos premium free preço preços cartão pagamento pagamentos fatura faturas histórico portal cobrança renovação falha tolerância integração integrações projeto projetos externos credenciais'.split(
    ' ',
  ),
);
for (const word of [
  'developer',
  'github',
  'gitlab',
  'repositório',
  'estudos',
  'estudar',
  'aprendizagem',
  'recrutamento',
  'entrevista',
])
  allowed.add(word);
export function keywords(question: string) {
  return [
    ...new Set(
      question
        .toLowerCase()
        .match(/\p{L}+/gu)
        ?.filter((word) => allowed.has(word)),
    ),
  ].join(' ');
}
export function approvedAnswer(key: string) {
  return Object.hasOwn(answers, key)
    ? answers[key as keyof typeof answers]
    : fallback;
}
class Question {
  @IsString() @Length(3, 400) question!: string;
}
function limit(key: string) {
  const value = Number(process.env[key]);
  if (!Number.isSafeInteger(value) || value <= 0 || value > 1_000_000_000)
    throw new ServiceUnavailableException();
  return value;
}
type Classification = { topic: string; input: number; output: number };
export interface TopicProvider {
  classify(words: string): Promise<Classification>;
}
export class GuideInput {
  @IsIn(['developer', 'learning', 'recruitment', 'interview']) purpose!:
    'developer' | 'learning' | 'recruitment' | 'interview';
  @IsIn([
    'typescript',
    'javascript',
    'sql',
    'python',
    'git',
    'react',
    'testing',
  ])
  skill!: string;
  @IsIn(['beginner', 'intermediate', 'advanced']) level!: string;
}
class SelectedGuide extends GuideInput {
  @IsUUID() organization!: string;
  @IsUUID() source!: string;
  @IsBoolean() save!: boolean;
}
export function guideInstruction(purpose: GuideInput['purpose']) {
  return {
    interview:
      'Prepare um exercício de entrevista para o próprio candidato, com três perguntas e pistas de estudo.',
    developer:
      'Proponha uma pequena tarefa de programação e critérios verificáveis para os testes.',
    learning:
      'Proponha um plano de estudo de três sessões com exercícios e autoavaliação.',
    recruitment:
      'Escreva três perguntas técnicas abertas sobre a competência. Não avalie, pontue, classifique, recomende, contrate ou rejeite pessoas.',
  }[purpose];
}
class OpenAIProvider implements TopicProvider {
  constructor(
    private readonly model: string,
    private readonly key: string,
  ) {}
  async classify(words: string, guide?: GuideInput) {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Bearer ' + this.key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        store: false,
        max_output_tokens: guide ? 384 : 64,
        instructions: guide
          ? guideInstruction(guide.purpose) +
            ' Responda em português europeu, em texto simples sem links, sem dados pessoais e sem executar ações.'
          : 'Classify Portuguese SaaS keywords. Reply with only one word: plans, billing, renewal, integrations, developer, learning, recruitment or unknown.',
        input: words,
      }),
    });
    if (!response.ok) throw new Error();
    const payload = (await response.json()) as {
      output: { type: string; content?: { type: string; text: string }[] }[];
      usage: { input_tokens: number; output_tokens: number };
    };
    const topic =
      payload.output
        .find((item) => item.type === 'message')
        ?.content?.find((item) => item.type === 'output_text')
        ?.text.trim() ?? 'unknown';
    const { input_tokens: input, output_tokens: output } = payload.usage;
    if (![input, output].every((n) => Number.isSafeInteger(n) && n >= 0))
      throw new Error();
    return { topic, input, output };
  }
}
@Controller('commerce/support')
export class SupportAiController {
  constructor(private readonly data: DataSource) {}
  @Get('contexts')
  @Header('Cache-Control', 'private, no-store')
  async contexts(@Req() req: AuthenticatedRequest) {
    const args = [req.authUser!.id];
    const sources = await this.data.query<unknown[]>(
      contextSql +
        ' SELECT org,workspace,id,purpose,title FROM contexts ORDER BY workspace,title LIMIT 150',
      args,
    );
    const history = await this.data.query<unknown[]>(
      contextSql +
        ` SELECT c.workspace,c.title,h.answer,h.created_at FROM guide_history h JOIN contexts c ON c.org=h.organization_id AND c.id=h.source_id AND c.purpose=h.purpose WHERE h.user_id=$1 ORDER BY h.created_at DESC LIMIT 10`,
      args,
    );
    return { sources, history };
  }
  @Post('context-guide')
  @Throttle({ default: { limit: 4, ttl: 60000 } })
  async contextGuide(
    @Req() req: AuthenticatedRequest,
    @Body() dto: SelectedGuide,
  ) {
    const args = [req.authUser!.id, dto.organization, dto.source, dto.purpose];
    const authorized = async () => {
      const [source] = await this.data.query<{ tags: string }[]>(
        contextSql +
          ' SELECT tags FROM contexts WHERE org=$2 AND id=$3 AND purpose=$4',
        args,
      );
      if (!source) throw new NotFoundException();
      return contextSkills(source.tags);
    };
    const skills = await authorized();
    const result = await this.run(
      req,
      [dto.skill, dto.level, skills].join(' '),
      dto,
    );
    if ((await authorized()) !== skills) throw new NotFoundException();
    if (dto.save)
      await this.data.query(
        'INSERT INTO guide_history(user_id,organization_id,source_id,purpose,answer) VALUES($1,$2,$3,$4,$5)',
        [...args, result.answer],
      );
    return result;
  }
  @Post('ask')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async ask(@Req() req: AuthenticatedRequest, @Body() dto: Question) {
    const words = keywords(dto.question);
    if (!words) return { answer: fallback };
    const result = await this.run(req, words);
    const plan = await accountPlan(this.data, req.authUser!.id);
    return { answer: result.answer + ' Plano atual: ' + plan.label + '.' };
  }
  @Post('guide')
  @Throttle({ default: { limit: 4, ttl: 60000 } })
  guide(@Req() req: AuthenticatedRequest, @Body() dto: GuideInput) {
    return this.run(req, dto.skill + ' ' + dto.level, dto);
  }
  private async run(
    req: AuthenticatedRequest,
    words: string,
    guide?: GuideInput,
  ) {
    const {
      OPENAI_API_KEY: key,
      SUPPORT_AI_MODEL: model,
      SUPPORT_AI_ENABLED: enabled,
      NODE_ENV: env,
    } = process.env;
    if (env === 'test' || enabled !== 'true' || !key || !model)
      throw new ServiceUnavailableException();
    const uid = req.authUser!.id;
    const { code } = await accountPlan(this.data, uid);
    const daily = limit('SUPPORT_AI_DAILY_' + code.toUpperCase());
    const budget = limit('SUPPORT_AI_DAILY_MICROS');
    const rate = limit('SUPPORT_AI_MICROS_PER_TOKEN');
    const reserve = (guide ? 896 : 576) * rate;
    const id = await this.data.transaction(async (manager) => {
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('support_ai_daily'))",
      );
      const [row] = await manager.query<{ id: string }[]>(
        `INSERT INTO support_ai_usage(user_id,plan,model,reserved_micros)
 SELECT $1::uuid,$2,$3,$4::bigint WHERE (SELECT count(*) FILTER(WHERE user_id=$1) < $5::bigint
 AND coalesce(sum(greatest(reserved_micros,estimated_micros)),0)+$4::bigint <= $6::bigint
 FROM support_ai_usage WHERE started_at>=now()-interval '24 hours') RETURNING id`,
        [uid, code, model, reserve, daily, budget],
      );
      if (!row) throw new HttpException('Usage limit', 429);
      return row.id;
    });
    const started = Date.now();
    try {
      const { topic, input, output } = await new OpenAIProvider(
        model,
        key,
      ).classify(words, guide);
      await this.data.query(
        `UPDATE support_ai_usage SET result='completed',elapsed_ms=$2,input_tokens=$3,output_tokens=$4,estimated_micros=$5 WHERE id=$1`,
        [id, Date.now() - started, input, output, rate * (input + output)],
      );
      return {
        answer: guide
          ? !safeGuide(topic)
            ? fallback
            : topic.slice(0, 2400)
          : approvedAnswer(topic),
      };
    } catch {
      await this.data.query(
        "UPDATE support_ai_usage SET result='failed',elapsed_ms=$2 WHERE id=$1 AND result='reserved'",
        [id, Date.now() - started],
      );
      throw new ServiceUnavailableException();
    }
  }
}
export function safeGuide(text: string) {
  return (
    !!text &&
    text !== 'unknown' &&
    !/(?:https?:|www\.|@|\bBearer\s|sk[-_]|gh[pousr]_|glpat-|-----BEGIN|\d{8,}|\b(?:password|api[_ -]?key|token|senha)\s*[:=]|<\/?[a-z])/i.test(
      text.normalize('NFKC'),
    )
  );
}
