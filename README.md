# NEXUS — Smart Business System

Seu negócio. Seu controle. Seu futuro.

**Projeto Happy Nation — V1.3 (piloto; produção antecipada da Fase 2)**. Plataforma web HTML/CSS/JavaScript integrada ao Firebase. Veja [auditoria da Fase 1.1](docs/AUDITORIA-FASE-1.md) [entrega e homologação da Fase 1.2](docs/FASE-1-2.md) e [módulo de produção V1.3](docs/FASE-1-3.md).

## Rotas
- `landing.html`: apresentação e demo isolada (não acessa dados reais).
- `index.html`: login e cadastro existentes.
- `dashboard.html`, `produtos.html`, `clientes.html`, `pedidos.html`, `financeiro.html`: módulos existentes ampliados.
- `pedidos.html?pos=1`: venda de balcão com registro manual do pagamento.
- `operacoes.html?view=estoque|caixa|contas`: movimentações, sessões de caixa e agenda financeira.
- `producao.html?view=insumos|receitas|ordem|historico`: matérias-primas, fichas técnicas, fabricação, custos estimados e histórico.
- `comprovante.html?id=...`: comprovante gerencial não fiscal.
- `functions/operations.mjs`: motor comum; `src/operations.js`: adaptador piloto ou backend.
- `firebase.server.json` e `firestore.server.rules`: modo servidor com escrita operacional exclusivamente via callable (homologação pendente).
- `firestore.rules`: regras propostas, não implantadas.

## Verificação local
Sirva o diretório com `python3 -m http.server 8000`. Abra `http://localhost:8000/landing.html` para a demonstração isolada. As páginas operacionais usam a configuração Firebase existente: não faça testes com dados pessoais ou reais.

```sh
node --test tests/domain.test.mjs tests/operations.test.mjs tests/production.test.mjs
python3 tests/check_html.py
for f in *.js src/*.js src/*.mjs functions/*.mjs; do node --input-type=module --check < "$f" || exit 1; done
```

### Teste da demonstração no navegador

Em um ambiente com Playwright e Chromium instalados (`npm install --no-save playwright`, `npx playwright install chromium`), execute `node tests/browser-smoke.cjs`. O teste não acessa o Firebase.

### Testes de regras (somente homologação)
Instale Node.js, Java e dependências localmente: `npm install --no-save firebase @firebase/rules-unit-testing firebase-tools`. Execute `npx firebase emulators:exec --only firestore --project demo-nexus-audit "node --test tests/firestore.emulator.test.mjs"`. Não use o projeto de produção. O app web por padrão continua apontando para o projeto original; para testes manuais é necessário configurar um projeto separado ou conectar ambos os emuladores antes das primeiras operações.

A aplicação ainda não está pronta para produção. Não publique as novas regras/versão ou aceite dados reais de empresas antes de cumprir a checklist de homologação na auditoria.

O PDV agora exige caixa aberto. Veja [como homologar ambos os modos](docs/FASE-1-2.md#homologação-sem-dados-reais). O modo servidor exige implantação autorizada e regras compatíveis; Cloud Functions em produção exige plano Blaze. Não alteramos faturamento nem regras do projeto real.
