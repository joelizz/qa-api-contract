# Explicação do projeto

## O que este projeto prova

- Que sei testar uma API em três camadas (comportamento, formato e contrato com quem consome) e dizer o que cada uma pega e deixa passar.
- Que automatizo uma coleção Postman de verdade: variáveis, encadeamento, espera de estado assíncrono e relatório.
- Que um teste verde meu significa algo: quebrei a API de propósito e mostro abaixo quem percebeu.

## Por que cada ferramenta

| Ferramenta | Motivo |
|---|---|
| Postman | Pedido nas vagas. A mesma coleção serve para explorar à mão e para automatizar. |
| Newman | Roda a coleção na linha de comando e devolve código de saída diferente de zero na falha, que é o que o CI precisa. |
| `newman-reporter-htmlextra` | Relatório HTML com requisição e resposta de cada passo. O JUnit sai junto, para ferramenta de CI ler. |
| Ajv | Valida JSON Schema, o formato que o OpenAPI 3.0 usa (com pequenas diferenças) para descrever os corpos. |
| Vitest | Executor dos testes de schema e de Pact; lê TypeScript sem passo de build. |
| Pact | Contrato escrito a partir do que o consumidor usa, verificado contra o provedor real. |
| `start-server-and-test` | Sobe a API, espera `/health`, roda os testes e derruba. |
| `npm-run-all2` | `run-s --continue-on-error`: se o Newman falhar, schema e Pact rodam mesmo assim, e o resultado final continua sendo falha. |

## Por que cada padrão

### Postman (`postman/`)

- **Ambiente e variáveis de coleção**: no ambiente fica o que muda de um lugar para outro (`baseUrl`, usuários, limite de tentativas). Em variável de coleção fica o que nasce durante a execução (`demoToken`, `orderId`).
- **Token herdado**: a coleção define `Bearer {{demoToken}}` uma vez. A pasta de isolamento troca por `{{otherToken}}`, e os casos sem token usam `noauth`.
- **Teste no nível da coleção**: roda depois de toda requisição. Garante que a resposta é JSON e que todo erro tem só `error` e `message`.
- **Espera com limite** (`Wait until confirmed`): se o pedido está `PROCESSING` e ainda há tentativa, `pm.execution.setNextRequest` manda repetir a própria requisição. O `setTimeout` do pré-script só dá o intervalo entre tentativas; a espera termina assim que o estado muda. Esgotado o limite, a asserção roda e falha.
- **Idempotência em cinco passos**: contar os pedidos, criar, repetir com a mesma chave, tentar a mesma chave com outro corpo (`422`) e contar de novo. Só comparar o `orderId` não provaria que não nasceu um segundo pedido.
- **Mesma chave com outro cliente** (`Other uses demo's idempotency key`): tem de criar um pedido novo. Se a chave fosse global, um cliente receberia o pedido do outro.
- **Lista do outro cliente não vazia**: "todos os pedidos são dele" é verdade numa lista vazia, então o teste cria um antes.

### Schema (`tests/schema/`)

- **`closeObjects`** (`openapi.ts`): o JSON Schema aceita propriedade desconhecida por padrão, e o documento do app não a proíbe. A função copia o schema com `additionalProperties: false` em todos os níveis; sem ela, campo a mais passaria.
- **`allErrors`** (`openapi.ts`): lista todos os problemas da resposta, não só o primeiro.
- **Tabela de casos** (`responses.test.ts`): a chave (`POST /orders 422`) diz a rota e o status que a requisição tem de obter. Um teste compara as chaves com o `openapi.json`: resposta nova documentada sem caso aqui reprova.
- **Documento servido igual ao gravado** (`responses.test.ts`): compara `/docs/json` com o `openapi.json`. Pega rota alterada sem regerar o arquivo.
- **Resposta adulterada** (`tampered.test.ts`): pega uma resposta real, estraga uma coisa por vez e exige a mensagem de erro exata. É o teste do meu validador.

### Pact (`tests/pact/`)

- **Cliente real** (`consumer.test.ts`): importo o `web/src/api.ts` do app pelo apelido `@web/api` (`vitest.config.ts` para rodar, `tsconfig.json` para os tipos). Uma cópia ficaria para trás quando a tela mudasse.
- **`withMockServer`**: o cliente chama `/api/...` na própria origem e o Vite repassa sem o prefixo. O teste troca o `fetch` por um que faz esse mesmo repasse para o servidor falso do Pact.
- **Casar por tipo** (`string`, `integer`, `regex`): o contrato exige que `totalCents` seja inteiro, não que seja 8990. Valor fixo só onde ele é o significado: `PROCESSING` ao criar, `CANCELLED` ao cancelar.
- **Só o que a tela usa**: o contrato não cita `customerId`, `createdAt` nem o código `error`, porque o cliente não lê. A API pode mudar isso sem quebrar esta tela.
- **`stateHandlers`** (`provider.test.ts`): cada estado ("a signed-in customer with a PROCESSING order") prepara os dados pela própria API antes da requisição.
- **`fromProviderState`**: token e `orderId` reais só existem na hora da verificação. O contrato guarda a expressão `Bearer ${token}`, e o que o `stateHandler` devolve a preenche.
- **`clean-pacts.mjs`**: o Pact acrescenta ao arquivo existente. Sem apagar antes, interação removida do teste continuaria no contrato.

## Teste de schema e contrato dirigido pelo consumidor

| | Schema | Pact |
|---|---|---|
| Pergunta | A resposta é igual ao que a API documentou? | A API ainda entrega o que esta tela usa? |
| Quem escreve | O provedor (`openapi.json`) | O consumidor (o teste do cliente) |
| Cobre | Todos os campos e respostas documentadas | Só o que o consumidor lê |
| Não pega | Mudança feita no código **e** no documento: os dois concordam e o cliente quebra | Campo que nenhum consumidor declarou |

### A prova: quebrei a API de propósito

Fiz as mudanças numa cópia do `qa-lab-app` (`APP_DIR` apontando para ela), rodei `npm test` e descartei a cópia. O app original não foi tocado e voltou a passar.

**A. `priceCents` virou `price` em `GET /products`, com o `openapi.json` regerado.** É o caso do time que muda a API "do jeito certo" e esquece quem consome.

| Parte | Resultado |
|---|---|
| Schema | 31 de 31 passaram: documento e resposta mudaram juntos |
| Newman | 1 asserção falhou, a que calcula o total a partir do preço |
| Pact, consumidor | 8 de 8 passaram: o cliente não mudou |
| Pact, provedor | **falhou**, dizendo o campo e a interação |

```text
a request for the products
  returns a response which
    has status code 200 (OK)
    includes headers
      "Content-Type" with value "application/json" (OK)
    has a matching body (FAILED)

Failures:

1) Verifying a pact between qa-lab-web and qa-lab-api - a request for the products
    1.1) has a matching body
           $[0] -> Actual map is missing the following keys: priceCents
           $[1] -> Actual map is missing the following keys: priceCents
           (mais quatro linhas iguais, uma por produto)

There were 1 pact failures
```

**B. `updatedAt` virou `modifiedAt` no pedido, sem regerar o documento.** O inverso: Newman e Pact passaram inteiros, porque nenhum dos dois olha esse campo, e o schema reprovou 13 de 31.

```text
/ must have required property 'updatedAt'
/ must NOT have additional properties: modifiedAt
```

**C. Processamento de 10 minutos e limite de 3 tentativas.** O Newman parou no limite e falhou com `the order ends as CONFIRMED`, em vez de ficar em laço.

### Um defeito que o Pact achou

Na primeira verificação, os dois cancelamentos deram `400`. Apontei o verificador para um servidor que só imprimia a requisição: ele manda POST sem corpo como `Transfer-Encoding: chunked`, e a API recusava. O mesmo acontecia com `Content-Type: application/json` e corpo vazio, e esse `400` não estava no OpenAPI. Contornei com um `requestFilter` e relatei; depois a API passou a ignorar o corpo nessa rota, e o contorno saiu. A coleção Postman tem um caso para isso não voltar.

### Onde entraria o Pact Broker

Aqui consumidor e provedor são testados no mesmo repositório, e o contrato passa de um para o outro pela pasta `pacts/`. Em times separados, o Broker é o intermediário:

1. O CI do consumidor gera o contrato e publica no Broker, com a versão (commit) e o branch.
2. O Broker avisa o CI do provedor por webhook, que verifica o contrato e publica o resultado.
3. Antes do deploy, cada lado roda `can-i-deploy`: ele consulta se a versão que vai subir é compatível com as que estão naquele ambiente.

O ganho é o provedor saber, antes de subir, quais consumidores uma mudança quebra.

## O que eu faria diferente num projeto real

- Pact Broker (ou PactFlow) e `can-i-deploy`, com a verificação no repositório do provedor.
- `stateHandlers` gravando direto no banco de teste ou por rota interna: pela API é simples, mas um defeito em `POST /orders` derruba também a verificação do cancelamento.
- Um cliente novo por execução. Hoje o banco nasce vazio a cada `npm test`, então a contagem de pedidos é segura; num ambiente compartilhado não seria.
- Comparar o OpenAPI do branch com o da `main` no CI e barrar mudança incompatível.
- Escolher onde cada regra é testada. Aqui há sobreposição de propósito, para comparar.
- Avaliar trocar o Newman: a árvore de dependências dele tem alertas no `npm audit`.

## Perguntas de entrevista que ele responde

**Qual a diferença entre teste de schema e teste de contrato com Pact?** O schema compara a resposta com o que a API documentou. O Pact compara com o que um consumidor usa. Se a API muda junto com o documento, só o segundo percebe.

**Pact substitui teste funcional?** Não. Ele não confere se o total está certo, só que é um inteiro. A regra fica no Newman ou nos testes da API.

**Por que não verificar todos os campos no Pact?** Porque o contrato impediria mudanças que não afetam ninguém. O valor dele é dizer o que é seguro mudar.

**Como o Pact lida com autenticação?** O estado faz login e devolve o token, e `fromProviderState` o coloca no cabeçalho.

**Como você testa algo assíncrono no Postman?** Nova consulta com `setNextRequest`, intervalo curto e limite de tentativas. Ao esgotar, o teste falha.

**Como testa idempotência?** Mesma chave e mesmo pedido: a segunda resposta traz o mesmo id **e** a contagem de pedidos não sobe. A mesma chave com outro corpo tem de ser recusada. E a mesma chave de outro cliente tem de criar outro pedido.

**Por que 404 e não 403 no pedido de outro cliente?** O 403 confirmaria que o pedido existe.

**Como sabe que o seu teste pega defeito?** Tenho testes com resposta adulterada e quebrei a API em três cenários; a seção da prova mostra quem falhou em cada um.
