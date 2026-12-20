# NEXUS V1.3 — Production (piloto)
20/12/2026 · Project Happy Nation

## Entrega e estado
A produção foi antecipada da Fase 2 para atender padarias, confeitarias e negócios que fabricam seus próprios produtos. Não implica conclusão da Fase 1. Preservamos autenticação, rotas e coleções existentes. As quatro novas coleções ficam exclusivamente sob `empresas/{empresaId}`; não é necessária migração dos registros existentes para criar as primeiras fichas.

| Recurso | Estado |
|---|---|
| Cadastro e movimentação de insumos | Implementado; regras de negócio testadas |
| Ficha técnica com até 40 ingredientes e revisão | Implementado; regras de negócio testadas |
| Estimativa de consumo, rendimento, perda e custo | Testado localmente |
| Fabricação: consumo e entrada de produto numa transação | Testado com adaptador em memória |
| Registro de lote, validade, histórico e CSV | Implementado; navegador e integração pendentes |
| Novas regras Firestore (piloto e servidor) | Implementadas; emulador pendente |
| Baixa por lote físico, reversão, validade por saldo, planejamento e previsão | Planejado |

## Como usar na homologação
1. Cadastre um produto final em Produtos, com estoque zero.
2. Em Produção → Matérias-primas, cadastre farinha (g), ovos (un) e outros ingredientes. Informe o estoque real, a quantidade de referência e o preço pago por essa quantidade; por exemplo, 1000 g por R$ 5,00. Custo desconhecido fica vazio — zero só quando conhecido como zero.
3. Crie uma ficha técnica vinculada ao produto final, com rendimento esperado e consumo de cada ingrediente. O custo adicional por receita é opcional (ex.: energia estimada).
4. Em Fabricar, escolha a ficha, a quantidade de lotes e o rendimento de fato obtido. Confira consumo, faltas, perdas, custo estimado; informe lote/validade se conhecidos. Marque a confirmação somente quando a fabricação realmente ocorreu.
5. Confira o estoque de matérias-primas, de produtos e o histórico de movimentações. O CSV baixa os 50 lotes recentes apresentados na tela.
6. Venda o produto pelo PDV existente; a baixa da venda segue as regras já implementadas.

## Critérios de aceitação (dados descartáveis)
- Farinha 1000 g com custo R$ 5/1000 g; receita usa 500 g e rende 10 unidades; fabricar dois lotes com rendimento real 18 deve consumir 1000 g, adicionar 18 produtos e indicar 2 unidades de perda. Custo da farinha: R$ 5; custo unitário estimado: R$ 0,28 (sem custos adicionais).
- Estoque insuficiente ou ficha alterada por outra sessão: rejeitar a fabricação inteira.
- Repetir a mesma operação identificada: não consumir ou produzir em duplicidade.
- Matéria-prima sem custo: custo total e unitário desconhecidos; nunca preencher com zero automaticamente.
- Rendimento zero: exigir motivo e registrar consumo/perda integral sem adicionar produto final.
- Não permitir leitura/escrita de outra empresa; no modo servidor, negar escritas diretas mesmo ao proprietário.
- Verificar layout em celular e desktop, login, navegação, CSV e erros de conexão.

## Cálculo e limites
Quantidades são inteiras em gramas, mililitros ou unidades. O consumo corresponde à ficha multiplicada pelo número de lotes, não a uma medição individual real de cada ingrediente. Custos de referência são rateados com arredondamento em centavos por ingrediente do lote. Custo unitário considera rendimento real. No produto final, o custo médio estimado combina o estoque anterior e o novo lote; se um dos custos necessários não for conhecido, o custo médio fica desconhecido. A contabilização usa custo médio arredondado e não substitui contabilidade ou valoração fiscal.

Os lotes e as validades são registros históricos declarados, não saldo rastreado por lote. Não há vínculo automático de produção com receitas/despesas, compras, caixa ou pagamento; produzir não é faturar. Não há reversão automática de lotes registrados: correções precisam ser projetadas com trilha de auditoria. Não há conversão automática entre massa e volume. Histórico recente limitado a 50 registros por coleção. A operação exige conectividade.

## Testes e implantação
- `node --test tests/domain.test.mjs tests/operations.test.mjs tests/production.test.mjs`: 25 testes, incluindo nove novos de produção.
- `python3 tests/check_html.py`: 10 páginas verificadas quanto a IDs e arquivos locais.
- Teste de sintaxe dos módulos JS e MJS.
- Testes de segurança adicionais no emulador foram escritos, mas não executados neste ambiente. Os testes locais não equivalem à validação em Firebase, navegador ou produção.
- As regras do piloto continuam permitindo escritas autorizadas no cliente, sem impor todas as invariantes do motor de negócio. Para venda comercial, use o modo servidor após homologar as regras, funções, isolamento, integração e custo operacional. Não publique regras ou funções diretamente sobre o projeto real sem backup/teste.
- Não foram alterados dados, autenticação, faturamento ou regras implantadas do Firebase.

## Próximas prioridades
Homologação ponta a ponta do fluxo estoque → produção → PDV → caixa/financeiro, aperfeiçoamento do CRM e relatórios, e manutenção do caminho para backend autoritativo. Antes de comercializar, validar privacidade, permissões, backup e recuperação, acessibilidade e operações concorrentes com empresas de teste.
