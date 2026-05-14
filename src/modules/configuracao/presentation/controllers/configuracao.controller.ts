/**
 * Controller HTTP do contexto Configuracao.
 *
 * Mantido sem framework decorator e sem container DI mágico:
 * dependências injetadas pelo construtor (DIP), rotas mapeadas
 * em `router.ts`. Cada handler recebe req/res e devolve render
 * ou redirect — nunca lógica de negócio inline.
 */
import type { Request, Response } from 'express';

import { ValidationError } from '../../../../shared/kernel/error.js';
import type { CriarConfiguracaoUseCase } from '../../application/use-cases/criar-configuracao.use-case.js';
import type { ObterConfiguracaoAtivaUseCase } from '../../application/use-cases/obter-configuracao-ativa.use-case.js';
import { TIPOS_BENEFICIO, BeneficioFiscal } from '../../domain/value-objects/beneficio-fiscal.js';
import { RAMOS_EMPRESA } from '../../domain/value-objects/ramo-empresa.js';
import { ToleranciaCentavos } from '../../domain/value-objects/tolerancia-centavos.js';
import { UF } from '../../domain/value-objects/uf.js';
import { criarConfiguracaoSchema } from '../schemas/criar-configuracao.schema.js';

function ufsListadas(): readonly { readonly codigo: string; readonly sigla: string }[] {
  return UF.listar();
}

function beneficiosListados(): readonly { readonly valor: string; readonly label: string }[] {
  return TIPOS_BENEFICIO.map((v) => ({
    valor: v,
    label: BeneficioFiscal.label(
      v === 'sem' ? BeneficioFiscal.sem() : BeneficioFiscal.competeAtacadista(),
    ),
  }));
}

export class ConfiguracaoController {
  public constructor(
    private readonly criarUseCase: CriarConfiguracaoUseCase,
    private readonly obterUseCase: ObterConfiguracaoAtivaUseCase,
  ) {}

  /** GET /configuracao — exibe form, pré-preenchido com a config ativa se houver. */
  public readonly mostrarForm = async (req: Request, res: Response): Promise<void> => {
    const ativaResult = await this.obterUseCase.execute();
    const ativa = ativaResult.kind === 'ok' ? ativaResult.value : null;
    res.render('configuracao/form', {
      title: 'Configuração',
      active: 'configuracao',
      ativa,
      ufs: ufsListadas(),
      ramos: RAMOS_EMPRESA,
      beneficios: beneficiosListados(),
      errorMessage: typeof req.query['erro'] === 'string' ? req.query['erro'] : null,
      sucesso: req.query['sucesso'] === '1',
      // Preenche defaults razoáveis para a primeira vez:
      defaults: ativa ?? {
        mes: new Date().getMonth() + 1,
        ano: new Date().getFullYear(),
        uf: '32',
        siglaUf: 'ES',
        ramo: 'Comércio Atacadista',
        beneficioFiscal: 'compete-atacadista',
        toleranciaCentavos: ToleranciaCentavos.default(),
        validarUf: true,
        alerta2000: true,
      },
    });
  };

  /** POST /configuracao — valida + cria + redireciona. */
  public readonly criar = async (req: Request, res: Response): Promise<void> => {
    const parsed = criarConfiguracaoSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError('Dados do formulário inválidos', {
        details: {
          issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
    }

    const result = await this.criarUseCase.execute(parsed.data);
    if (result.kind === 'err') {
      throw result.error;
    }

    res.redirect('/configuracao?sucesso=1');
  };
}
