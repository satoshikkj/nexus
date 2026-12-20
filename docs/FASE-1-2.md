# NEXUS — Happy Nation / Fase 1.2
20/12/2026 • Continuação da branch happy-nation/fase-1-1 (base 1f0517ef648657ffa2701c1e36448d82cb9289b1). Não implantada.

## Entrega
| Recurso | Estado | Aceitação |
|---|---|---|
| Estoque e inventário | Implementado; motor testado | Entrada, saída, perdas, contagem física, histórico antes/depois e alerta crítico. Ajuste simultâneo exige nova conferência. |
| PDV e caixa físico | Implementado; motor testado | Abertura, suprimento, sangria, saldo esperado, conferência, diferença, fechamento, histórico. Um caixa ativo por empresa. |
| Pagamentos | Implementado; motor testado | Dinheiro, PIX, cartão ou combinação; soma exata, troco, confirmação manual, sem transação bancária falsa. |
| Pedidos | Implementado; motor testado | Deduplicação por ID da operação, preço consultado no catálogo, baixa/restituição atômicas, pedidos encerrados imutáveis, cancelamento com motivo. |
| Comprovante | Implementado, integração pendente | Página autorizada por empresa; impressão pelo navegador; não fiscal, não comprovante bancário. |
| Conciliação histórica | Implementado; motor testado | Pedidos concluídos antigos sem marcador não podem devolver estoque até o proprietário comprovar e registrar a baixa anterior. Nunca mexe automaticamente em estoque na conciliação. PDV histórico sem pagamentos conciliados exige revisão manual. |
| Contas a pagar/receber | Implementado; motor testado | Vencimentos, totais em aberto, filtro, registro manual integral de liquidação e cancelamento; contas independentes para evitar dupla contagem. |
| Financeiro | Implementado; motor testado | Custo unitário registrado nos itens; CMV e margem bruta em reais somente com cobertura completa; ausência de custo notificada. Não representa resultado contábil ou saldo bancário. |
| Backend autorizado | Código implementado; emulador pendente | Callable Auth + autorização pelo proprietário + transação; modo servidor bloqueia escritas diretas nos dados operacionais. |
| Segurança | Testes de motor aprovados, testes de regras pendentes | Isolamento, rejeição de preço arbitrário e operação duplicada. Modo piloto não é apropriado para produção. |

## Arquitetura
- `functions/operations.mjs`: motor compartilhado, independente de SDK. Transação recebe interface de leitura/escrita, UID, fingerprint e timestamp. Todas as leituras antecedem escritas.
- `functions/index.mjs`: callable Firebase Auth, Admin SDK, validação de proprietário na própria transação, limites de payload e instâncias. Nenhuma credencial privada no frontend.
- `src/operations.js`: adaptadores piloto (transaction do navegador, para teste) e servidor (callable; sem fallback).
- `src/config.mjs`: configuração explícita. Padrão piloto preservado para evitar cobrança ou interrupção. Para ativar servidor, usar regras específicas e mudar APP_MODE. Regras de servidor não são compatíveis com modo piloto.
- `firestore.rules`: proposta piloto incluindo novas coleções; não assegura integridade contra um proprietário adulterando seu cliente.
- `firestore.server.rules`: proposta servidor, nega escrita direta em produtos, pedidos, despesas, caixa, contas e logs; cliente ainda grava cadastro de empresa/perfil e clientes conforme regras. Não foi testada no emulador.

## Dados e migração
- Nenhuma regravação ou remoção automática de documentos antigos. Nenhuma atuação em Firebase de produção.
- Novas coleções por empresa: operacoes, movimentosEstoque, caixas/atual, sessoesCaixa, movimentosCaixa e contas. Valores de pagamentos/contas/caixa em centavos inteiros.
- Pedidos concluídos novos têm registroVersao=2, baixaEstoque=true, custoUnitario por item e concluidoEm. Pedido cancelado mantém o registro e motivo; venda encerrada não é editável (criar novo pedido corrigido ou cancelar).
- Para pedido legado concluído sem PDV: verificar comprovantes e estoque físico; se necessário lançar ajuste de inventário; somente quando a saída já está refletida escolher "Conciliar baixa histórica" e registrar justificativa. Não usar esta opção se incerto. O registro não altera o estoque; a devolução posterior restaura a quantidade. Pedidos POS legados exigem reconciliação aprovada separadamente.
- Vendas de balcão exigem caixa aberto e fechamento manual do dinheiro; o estorno manual requer confirmação externa e caixa aberto. Não há estorno bancário automático. Sem pagamentos divididos para pedidos comuns; PDV somente.
- Idempotência por operação com hash do payload. Formulários mantêm identificador em memória enquanto uma tentativa está em curso; reconciliação manual após recarregar o navegador/timeout ainda pode ser necessária. Não é garantida deduplicação entre sessões.
- Consultas de produtos/contas abertas ainda leem a coleção da empresa; movimentos exibem 50 registros mais recentes. Paginação e projeções em escala pendentes.
- Equipes e filiais não estão habilitadas: proprietário apenas. Logs são operacionais, não auditoria regulamentar imutável fora do modo servidor.

## Homologação sem dados reais
1. Instalar Node 22, Java e Firebase CLI; em `functions`, executar `npm install`; na raiz instalar dependências dos testes (ver README).
2. Alterar temporariamente `src/config.mjs` para APP_MODE='server' e USE_EMULATORS=true. Não commitar configuração local.
3. Na raiz, iniciar `npx firebase emulators:start --config firebase.server.json --project demo-nexus-audit --only auth,firestore,functions`.
4. Em outro terminal `python3 -m http.server 8000`; abrir http://localhost:8000/index.html; cadastrar conta de teste, produto, cliente e caixa.
5. Registrar venda dividida, testar falta de estoque/valor incorreto, verificar movimentos, fechar caixa com diferença, registrar conta e liquidar, conferir comprovante; testar segunda empresa isolada.
6. Rodar testes de regras; confirmar que chamadas diretas são negadas em modo servidor. Nenhum teste real deve apontar para nexus-e5303.
7. Restaurar configuração local. Antes de qualquer publicação, revisão independente das regras, backup autorizado, reconciliação de estoque legado e teste de regressão. Implantar Cloud Functions em produção exige Blaze; somente após autorização de custo. Não há cobrança ativada nesta entrega.

## Verificação executada
- `node --test tests/domain.test.mjs tests/operations.test.mjs`: 16 aprovados, 0 falhas. Adaptador de transação em memória verifica ausência de leituras após escritas e descarte de operações que falham.
- `python3 tests/check_html.py`: 9 páginas, IDs únicos, links locais válidos.
- Verificação sintática de todos os módulos JS/MJS/CJS e git diff --check concluídos.
- Dependências Firebase Admin/Functions, Firebase CLI e Chromium funcional não disponíveis no ambiente. Testes de regras, integração real, concorrência real e teste visual interativo NÃO executados. Pré-requisitos de publicação seguem bloqueados.

## Próximas entregas
- Homologação com emuladores e validação operacional; proteção contra abuso e quota; logs de infraestrutura; CI.
- Fornecedores, validade/lotes, importação/exportação de estoque, descontos autorizados, devolução parcial, operador/múltiplos caixas, parcelamentos e conciliação real.
- Contas automáticas vinculadas aos pedidos e despesas sem duplicidade; fluxo de caixa completo; relatórios e metas.
- Fase 2: produção/fichas técnicas para padarias, fidelidade, CRM, equipes e relatórios avançados.
