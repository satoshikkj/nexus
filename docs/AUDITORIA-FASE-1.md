# NEXUS — Project Happy Nation / Fase 1.1
Data: 20/12/2026. Base: commit a338862f8b006ec3bfc13e1da602232c1fcc0be4 (main).
Atualização proposta em branch de desenvolvimento; não implantada.

## Auditoria da base
- 23 arquivos (incluindo 3 .gitkeep); 6 páginas HTML operacionais, 7 módulos JS, sem testes, backend próprio ou regras Firestore versionadas.
- Autenticação Firebase e perfis existentes: cadastro Auth seguido de duas escritas Firestore independentes, caixa "lembrar" sem função. Falha parcial podia deixar perfil órfão.
- Sidebar inconsistente: pedidos/clientes eram links # em algumas páginas; relatórios/configurações não existiam; acesso rápido financeiro ainda mostrava alerta.
- Dashboard: contagem de produtos/estoque real; receita, pedidos, clientes e atividade não conectados.
- Produtos: preço, estoque, categoria, descrição, estado. Exclusão física podia invalidar pedidos históricos; edição absoluta de estoque podia sobrepor venda concorrente.
- Pedidos: criação e edição usavam transações, mas havia função duplicada sem uso. Exclusão de pedido concluído não devolvia estoque. Verificação no formulário não considerava estoque que já havia sido baixado pelo próprio pedido editado.
- Financeiro: leitura de pedidos concluídos/cancelados, períodos baseados em criação, nenhuma despesa ou pagamento real.
- Regras anteriores relatadas no chat (não foi possível consultar as regras ativas): vínculo empresaId mutável pelo próprio usuário; possível falha de isolamento. Não considerar as regras existentes verificadas.
- Landing, PDV, testes, integração fiscal, assinaturas, IA, produção, automação e equipe não presentes.
- O SDK público Firebase e caminhos das coleções foram preservados. Nenhum acesso a registros reais foi solicitado ou realizado.

## Entrega incremental
| Recurso | Estado | Critério de aceitação |
|---|---|---|
| Landing e demo | Implementado, verificações estáticas | Demo atualiza somente dados locais; carrinho, remoção, validação de estoque, conclusão e reset; calculadora; sem cobrança |
| Cadastro/autenticação | Implementado, integração pendente | Batch empresa + perfil; falha reporta perfil incompleto; lembrar sessão funciona; login antigo intacto |
| Navegação | Testado estaticamente | Links locais existentes; relatórios/configurações indicados como planejados, sem links mortos |
| Dashboard | Implementado | Faturamento por período, ticket, pedidos recentes, clientes, estoque; indisponibilidade explícita |
| Produtos | Implementado | Metadados opcionais; estoque mínimo; arquivamento; concorrência na edição |
| Pedidos/estoque | Regras puras testadas, integração pendente | Transação conjunta; consumo apenas concluído; cancelamento restitui; bloquear exclusão de concluído; agrega duplicatas e rejeita estoque negativo |
| PDV inicial | Implementado, integração pendente | Pesquisa por nome/SKU/código, carrinho, balcão sem cliente, seleção e confirmação manual de pagamento; cancelamento não faz estorno bancário |
| Financeiro inicial | Implementado, integração pendente | Despesas reais cadastradas, anulação preserva registro, faturamento menos despesas, CSV; não confundir com lucro/caixa |
| Firestore Rules | Proposta, não implantada | Dono da empresa como fonte de autorização; vínculo e papel imutáveis, negação por padrão; testes emulator pendentes |
| Fase 1 completa | Em desenvolvimento | Aplicação end-to-end testada, sem regressões, com segurança validada antes de produção |

## Plano de migração / publicação
1. Registrar backup autorizado dos dados/regras do projeto (Firestore), confirmar permissões e custos. Não sobrescrever as regras ativas cegamente.
2. Usar emulador ou projeto de homologação separado; revisar o modelo com usuários existentes. Nesta fase, acesso apenas ao proprietário. Usuários com papel de funcionário/gerente ainda não são suportados pelas novas regras.
3. Conferir manualmente pedidos concluídos anteriores: o código anterior não grava marcador de baixa. A regra de negócio assume que a baixa ocorreu, como nos testes do fundador; reconciliar estoque antes de editar/cancelar registros antigos. Não executar migração em massa. Documentos antigos preservados. Para pedidos históricos sem concluidoEm usa-se criadoEm como aproximação explícita.
4. Campos adicionados são opcionais ou novos: produtos.custo/estoqueMinimo/sku/codigoBarras; pedidos.concluidoEm/origem/pagamento; subcoleção despesas. Nenhuma remoção de documento/mudança de ID.
5. Validar lote de criação de conta, leitura, isolamento, transações concorrentes, falhas offline, limites de tamanho e permissões. Regras propostas validam campos básicos e isolamento, mas **não tornam o cliente um backend confiável**: validação autoritativa de itens, preços, estoque e registros de pagamento precisa de serviço servidor antes de produção. Não afirmar proteção contra toda fraude.
6. Depois da aprovação, publicar a atualização web e regras coordenadamente. Confirmar operação de clientes já cadastrados. Regras incluem bloqueio de exclusão de produtos e pedidos concluídos; não aplicar antes de validar a nova versão web.
7. Preparar recuperação de perfis Auth órfãos com administrador autorizado; não excluir automaticamente contas/dados.

## Testes executados localmente
- node --test tests/domain.test.mjs — 5 testes passando.
- python3 tests/check_html.py — sete páginas, IDs únicos, links locais e menus válidos.
- node --input-type=module --check — todos os módulos JS e MJS da aplicação.
- git diff --check — sem erros de whitespace.
- Arquivos de teste do emulador entregues, NÃO executados (dependências/Firebase CLI não disponíveis). Nenhum teste de autenticação ou transação real; teste de navegador preparado e tentado, mas bloqueado por ausência do binário Chromium; nenhuma afirmação de prontidão comercial.

## Próximas prioridades
- Homologação em Firebase Emulator e backend transacional autorizado; validação robusta de papéis, logs, deduplicação de operação e pagamentos (não armazenar dados de cartão).
- Reconciliar estoque histórico; trilha de movimentações, entradas, perdas e inventário, fornecedores, custo de vendas.
- PDV: caixa, operador, troco, descontos, pagamentos divididos, comprovante não fiscal, devoluções, e integração fiscal/gateway somente após validação específica.
- Financeiro: contas a pagar/receber, vencimentos, pagamentos, fluxo de caixa, lucro (com CMV), categorias; diferenciar competência/caixa.
- Dashboard: personalização, gráficos reais, estoque crítico, alertas e comparativos.
- Landing como página padrão em lançamento (mantida em landing.html nesta versão para preservar o link de login); modo claro, preços validados, políticas jurídicas revisadas, onboarding, acessibilidade e teste móvel. Não há cobrança ativa, depoimentos ou indicadores de clientes inventados.
- Fases 2–5 seguem o protocolo: CRM, produção, relatórios, equipe; inteligência/automações; monetização; escala. Não serão marcadas como concluídas antes de validação.
