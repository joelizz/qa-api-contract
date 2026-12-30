# Como investigo um contrato de API

Contrato é tudo em que quem consome a API pode confiar: rotas, campos, tipos, status, erros e comportamento. Este é o roteiro que sigo, com exemplos da API deste repositório. Suba com `npm run app`.

## 1. Ler a documentação e desconfiar dela

- Onde está o contrato? Aqui, `openapi.json` no `qa-lab-app` e `GET /docs/json` na API de pé.
- Ele é gerado do código ou escrito à mão? Gerado envelhece menos. Mesmo assim comparo o arquivo com o que a API serve (`responses.test.ts`, "the API serves the same document that is committed").
- Listo rotas e respostas. São 6 caminhos, 7 operações e 20 respostas documentadas.
- Anoto o que o documento **não** diz. Aqui ele não avisa que o pedido nasce `PROCESSING` e muda sozinho, nem que mais de 10 unidades é rejeitado.

## 2. Comparar a resposta real com o schema

- Chamo cada rota e valido o corpo contra o documento (`tests/schema/`).
- Olho se o schema é aberto. Sem `additionalProperties: false`, campo a mais não é erro para o validador; por isso fecho o schema nos testes.
- Olho o que o schema deixa vago. `orderId` é só `string`; o formato `o-<tempo>-<id>` é detalhe interno, e ninguém deve depender dele.
- Confiro unidade e formato: `totalCents` é inteiro em centavos, `createdAt` é data e hora ISO 8601 em UTC.

## 3. Códigos de status

Para cada rota pergunto o que acontece quando o pedido está mal formado, sem autenticação, não existe ou não pode ser feito agora.

| Situação | Aqui |
|---|---|
| Criou | `201` |
| Repetiu com a mesma chave | `200`, o mesmo pedido |
| Corpo inválido | `400 VALIDATION_ERROR` |
| Sem token ou token inválido | `401 UNAUTHORIZED` |
| Não existe, ou é de outro cliente | `404 ORDER_NOT_FOUND` |
| O estado não permite | `409 ORDER_NOT_CANCELLABLE` |
| Bem formado, mas o produto não existe | `422 UNKNOWN_PRODUCT` |
| Chave de idempotência já usada com outro corpo | `422 IDEMPOTENCY_KEY_REUSED` |

Depois procuro status que acontecem e não estão no documento. Um exemplo que achei: `POST /orders/{orderId}/cancel` com `Content-Type: application/json` e corpo vazio respondia `400`, e o documento dessa rota só lista 200, 401, 404 e 409. A rota não tem corpo, então a correção foi na API, que agora o ignora, e não no documento.

## 4. Campos obrigatórios e opcionais

- **Na requisição**: tiro um campo por vez e espero `400` (login sem `password`). Mando o tipo errado: `"2"` no lugar de `2` também dá `400`, porque a API não converte.
- **Nos limites**: lista vazia, quantidade 0, quantidade 1,5.
- **Na resposta**: campo fora de `required` pode faltar, e o cliente precisa aguentar. Aqui todos são obrigatórios.
- Diferencio ausente, `null` e vazio. São três casos, e a documentação raramente fala dos três.

## 5. Erros

- O formato é o mesmo em toda a API? Aqui é sempre `{ error, message }`, conferido em toda resposta de erro da coleção.
- O cliente deve decidir pelo quê? Pelo status e pelo código `error`; a `message` é texto para pessoas e pode mudar. A tela deste app mostra a `message` e decide pelo status, e o contrato Pact registra exatamente isso.
- O erro entrega informação demais (stack, nome de tabela, existência de dado alheio)?

## 6. Idempotência

- Quais operações podem ser repetidas sem efeito extra? `GET`, por definição. `POST /orders`, só com `Idempotency-Key`.
- Repito com a mesma chave e confiro o id **e** a quantidade de pedidos.
- Confiro o escopo da chave: a mesma chave de outro cliente cria outro pedido.
- Pergunto o que ninguém escreveu: **mesma chave com corpo diferente?** Quando investiguei, a API devolvia `200` com o pedido original e ignorava o corpo novo, então o cliente achava que ele tinha sido aceito. Levei como decisão a tomar; hoje a resposta é `422 IDEMPOTENCY_KEY_REUSED`, e está no documento.
- Pergunto também o que acontece se o servidor cair no meio: a repetição tem de concluir o pedido, não devolver um que não existe. Isso não se provoca de fora; o teste fica no repositório da API.
- Por quanto tempo a chave vale? O documento não diz.

## 7. Autenticação e autorização

- Quais rotas são públicas? `/health`, `/auth/login`, `/products` e `/docs/json`. As outras declaram `bearerAuth`.
- Testo sem token e com token inválido em cada rota protegida, porque proteger é por rota e esquecer uma é comum.
- Com token válido, tento o dado de **outro** cliente. É a falha mais grave e a que o schema não vê.
- Qual a validade do token? Aqui, uma hora, e o documento não diz. O que o cliente faz no `401`? A tela volta para o login.

## 8. Versionamento

- Há versão na rota, no cabeçalho ou só no documento? Aqui só `info.version: 1.0.0`, sem versão na rota.
- Então mudança incompatível não tem como conviver com a antiga. O caminho seria acrescentar o campo novo, manter o velho por um prazo, avisar e só depois remover.

## 9. O que conta como quebra

| Mudança | Quebra? |
|---|---|
| Remover ou renomear campo da resposta | Sim, para quem lê. `priceCents` quebra a tela; `updatedAt`, não |
| Mudar o tipo ou a unidade | Sim. Unidade é pior: centavos viram reais e nenhum schema percebe |
| Acrescentar campo na resposta | Em geral não. Quebra cliente que recusa campo desconhecido |
| Acrescentar campo **obrigatório** na requisição | Sim |
| Tornar obrigatório opcional na requisição | Não |
| Valor novo num enum da resposta | Pode quebrar. Um estado `SHIPPED` pegaria o cliente de surpresa |
| Apertar validação (máximo de itens) | Sim, para quem já passava do limite |
| Trocar o status (`404` por `403`) | Sim, para quem decide por ele |
| Mudar o texto de `message` | Não deveria. Por isso o Pact confere só que é texto |

O teste de schema deste repositório reprova campo a mais, embora isso quase nunca quebre um cliente. É de propósito: ele responde "a API faz o que o documento diz?". Quem responde "isto quebra alguém?" é o Pact.

## 10. O que entrego no fim

- As divergências entre documento e comportamento, com requisição e resposta para reproduzir.
- As perguntas sem dono (por quanto tempo a chave vale, validade do token).
- Os casos automatizados na camada certa: regra no Newman, formato no schema, dependência do cliente no Pact.
