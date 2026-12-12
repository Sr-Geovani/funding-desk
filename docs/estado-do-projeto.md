# Estado do projeto (para continuar em outra conversa)

Atualizado em 30/10/2026. Em uma conversa nova, peça: "leia docs/estado-do-projeto.md e o README e continue".

## O que é
Funding Desk: painel web (PWA, HTML/JS sem build) em https://sr-geovani.github.io/funding-desk/ para operar
**arbitragem de funding** (manual) e **mineração com hash alugado** (manual + robô para BCH), com copiloto em PT-BR.
Dono: Geovani. Regras: sem chaves no front-end nem no repositório; textos em português; dado real vs projeção
sempre identificado; nada de prometer previsão de sorte (Poisson é sem memória).

## Arquitetura
| Arquivo | Papel |
|---|---|
| `core.js` | funding: parsers de 6 exchanges (Binance, Bybit, Hyperliquid, OKX, Bitget, Gate), `cycle()`, oportunidades, filtro só cripto, diário CSV/JSON |
| `mining.js` | mineração: Poisson, hashprice, aluguel, livro NiceHash, blocos BCH, diário de sessões |
| `copilot.js` | vereditos em linguagem simples, jornadas, momentos, glossário |
| `radar.js` | mapas de funding e mineração (9 algoritmos, WhatToMine), sentimento, alertas (agora/histórico), pools e players |
| `insights.js` | plano do ciclo, curto prazo, ficar/sair/trocar, backtest, meta, previsão de mineração, plano combinado |
| `app.js` / `index.html` | interface: Início, Radar, Funding, Mineração (Agora, Jornada, Planejar, Algoritmos, Operar, Rede), Diário, Ajustes |
| `worker/` | backend Cloudflare: API com token, contas (NiceHash/Telegram) cifradas no KV via painel (`creds.js`), robô (cron 3 min), alertas + Telegram, proxy |
| `scripts/deploy-backend.sh` | instala/atualiza o backend só com um token do Cloudflare e imprime o link de conexão do painel |
| `tests/` | `node --test tests/*.test.js tests/*.test.mjs` (NiceHash e Telegram falsos em `worker/dev/mock.mjs`) |
| `.github/workflows/` | `pages.yml` (testes + Pages + fotos de mercado), `worker.yml` (testes + deploy do backend + resumo) |

## Decisões importantes
- Funding: o painel **não executa** ordens; recomenda e registra. Regra de permanência: ficar enquanto o funding for
  positivo (entrada já paga), sair quando negativo; trocar só se o ganho extra cobrir a nova entrada e saída.
- Mineração: veredito = aluguel (mediana NiceHash + 3%) vs receita (após 2% do pool). Livro com < 5 ordens pagando
  = "raso" (no máximo "no limite"). Moedas com < 10 BTC/dia de volume ficam fora do mapa principal.
- Robô (backend): só SHA-256/BCH solo; modos off/observe/active; teto = empate − margem; encerra quando a coinbase
  paga o endereço; stop-loss, limite diário, emergência. Outros algoritmos: ordem manual (aba Algoritmos guia).
- Alertas: "Agora" = condições ativas (somem sozinhas); histórico 7 dias com começo/fim; Telegram: saída/risco na hora,
  entradas em resumo de 30 min.

- NiceHash: o mercado SHA-256 líquido é o **SHA256ASICBOOST** (≈ 19 EH/s, centenas de ordens). O "SHA256" puro
  tem poucas ordens; painel, robô, radar e fotos usam ASICBOOST (`NH_ALGO` no Worker troca, se preciso).
  Unidades: mínimo 1 PH/s, preço só desce 0,002 BTC/EH a cada ~10 min. Pools da ordem precisam ser do mesmo algoritmo.
- Cotações no backend: CoinGecko → Kraken → Coinbase (a CoinGecko bloqueia o Cloudflare).
- Simulação (modo Observar, `worker/src/paper.js`): a cada ciclo soma o que o robô teria gasto, a receita média
  esperada (λ × valor do bloco) e a chance de ≥1 bloco; não sorteia blocos. Resultado real (Ativo): gasto pago nas
  ordens gerenciadas + blocos no endereço. Ambos por dia (30 dias), em Operar.
- Alertas do servidor entram no histórico do Radar de cada aparelho (Safari, atalho e outros ficam iguais).
- Diário → Robô (simulado): operações simuladas com regras fixas, registradas na hora (sem olhar o futuro).
  Funding (`worker/src/paperfund.js`): entra após 2 leituras "Compensa" (até 3, uma por moeda, US$1.000, 2x),
  recebe/paga nos horários de cada exchange com a taxa prevista, sai com diferença ≤ 0 em 2 leituras; taxas taker
  nas 4 execuções + 0,03%. Mineração: cada "compraria → pausaria" vira uma operação (gasto, receita média, chance).
- Placar dos alertas de funding (`alertScoreStep`): cada alerta de entrada vira posição hipotética pelo prazo projetado
  (3 dias), sem saída antecipada; realizado = pagamentos − taxas; acerto = positivo. Em Diário → Robô e resumo no Radar.
- Mineração simulada com sorteio honesto: cada bloco real da rede BCH achado enquanto o robô estaria comprando seria
  "seu" com chance = potência ÷ (rede + potência); o número sorteado são os últimos 32 bits do hash do bloco (ninguém
  controla). Bloco encerra a operação (como o robô real) e ela reabre se o mercado seguir favorável.
- Mineração simulada mostra os desfechos reais: sem bloco (o mais provável) perde o aluguel; com bloco, bloco − aluguel;
  a média de longo prazo é separada. Simulação (Operar) e Diário usam os mesmos totais.
- Outras moedas (`worker/src/paperalgo.js`): a cada 15 min o servidor monta o mesmo mapa de mineração do painel
  (WhatToMine + livros da NiceHash) e simula pool PPS com orçamento igual por algoritmo (US$100/dia enquanto
  "Compensa"); PPS não tem sorte de bloco, então o resultado é o esperado. Margem > 100% é ignorada (dado suspeito).
- Horários: cabeçalho com hora local e UTC; diário e log mostram as duas; dias das tabelas são UTC.
- IA do funding em modo sombra: `scripts/train-funding-model.mjs` treina um modelo logístico (90 dias de funding pago de
  Hyperliquid, OKX e Bitget; teste fora da amostra) e grava `worker/src/fundmodel.js` + `docs/modelo-funding.md`.
  O servidor guarda o previsto de hora em hora (KV `fhist`, 72 h), dá nota aos pares (`fundai.js`) e roda o robô
  "Regras + IA" ao lado do "Regras"; o placar registra a nota da IA em cada alerta. Retreinar: rodar o script e publicar.
- Mineração: variante "rajada" (50 PH/s, para no bloco, método do vídeo) ao lado da contínua, mesmos blocos e sorteio.
- Registro dos blocos da rede BCH (`worker/src/blocks.js`, KV `blocks`, até 600): pool pela assinatura do coinbase
  (solo ou não), intervalo, tamanho, transações, recompensa, taxas, taxa do pool solo, hash da rede e, ao vivo, hash
  alugado na NiceHash, preço, empate, margem e a simulação (potência, chance, sorteio). `/api/blocks` + resumo de
  padrões; `/api/blocks/backfill` busca blocos anteriores (só blockchain). Tela: Mineração → Rede, com CSV.
- Funding (regra validada, 31/10): "Compensa" exige diferença acima do empate nas últimas 24 h seguidas; execução padrão
  maker (ordem limite). Painel: histórico pago de 72 h (`stable24` em `ensureStability`). Servidor: `stablePairs` sobre o
  histórico horário próprio (`fhist`), precisa de 24 h; `fundStable24` na config desliga. Simulações e placar com taxa maker.
  Enquanto o servidor não tem 24 h, o painel envia os pares que conferiu (`POST /api/funding/verified`, válidos 6 h,
  só com esperado positivo) e o robô de funding usa essa conferência.
- Mineração: abas em grade 3 × 2; Rede com uma lista só de blocos (servidor; Blockchair sem backend) e cartão de padrões.
- iPhone: barra inferior reancorada pelo visualViewport ao voltar do segundo plano.
- Sinais além da sorte (`worker/src/signals.js`, pesquisa em `docs/pesquisa-mineracao.md`): DARR (BCH paga por hash ÷
  BTC paga) a cada ciclo, com dificuldade e taxas do BTC (mempool.space) e BCH/BTC horário (Kraken) a cada 15 min;
  reajuste do BTC com DARR previsto; BCH/BTC contra a média de 2 dias; medidor "janela fechando" (blocos/hora e fatia
  dos pools que trocam de moeda); gravador do livro da NiceHash por hora da semana (`nhWeek`) e preço FIXED.
  Tela: Mineração → Agora ("Janela do BCH"); Rede: mapa hora × dia e auditoria dos pools solo.
- Funding: meia-vida (AR(1)) da diferença no histórico de 72 h; "Compensa" exige também esperado positivo pela meia-vida.
  Servidor guarda `pairStats` dos pares acompanhados.
- Copiloto IA (`worker/src/brain.js`): a cada ciclo junta todos os sinais e cria previsões conferíveis (8 tipos:
  compra BCH, janela abre, dificuldade sobe, evitar alugar, DARR pós-reajuste, funding paga as taxas, pico some,
  outra moeda segue). No prazo, confere com dados reais: acerto dá XP (até 15), erro 1. Confiança por tipo aprende com
  o histórico (Laplace); tipos com 20+ conferidas e 60%+ viram "confiáveis". Níveis: Aprendiz → Analista (30) →
  Estrategista (100, ≥55%) → Mestre (300, ≥60%). Tela: barra no topo + cartão no Início. Log com eventos "ia".
- Rede: cartão "Próximo bloco" (tempo desde o último, média, mempool, dificuldade exata do próximo, hash da rede);
  confirmações nos detalhes de cada bloco.
- Plano de ação (`actionPlan`): potência = orçamento da sessão (stop-loss) ÷ (custo por PH/s/h × 2 h), até o teto e 5% do
  mercado; recalculado na hora ao salvar a configuração; mostra "sua configuração × sugestão". Ajustes do operador ficam
  em `opLog` (e no log como "operador"). Simulação roda 3 cenários com os mesmos blocos: sua config, copiloto, rajada 50.
- Painel (31/10): atualiza ao voltar do segundo plano e em qualquer aba (`freshen`: servidor 60 s, mineração 5 min,
  funding 2 min); leitura presa (iPhone congela o fetch em segundo plano) destrava em 45 s; barra da IA mostra a hora
  dos dados do servidor e avisa se ele parou. Antes, Robô/Rede/IA só recarregavam ao abrir o app ou entrar em Operar.
- IA, XP v2 (31/10): previsões fáceis (o que está aí continua: compra segue boa, evitar alugar, pico some, outra moeda
  segue) valem 2 XP; difíceis (janela abre, dificuldade sobe, DARR pós-reajuste, funding paga) valem 10 (+5 se o tipo é
  confiável); erro 0. Nível exige difíceis conferidas e acerto nelas. XP antigo refeito com o peso novo.
- Outras moedas, margem realista (31/10): a WhatToMine usa a dificuldade do momento; DOGE e DASH reajustam a cada bloco
  e num vale mostravam +20% (Scrypt) e +130% (X11). Agora: dificuldade média de 24 h quando a do momento está abaixo,
  pool PPS 4%, shares perdidos e venda 2,5%; mercado que gasta < US$1.000/dia é "livro raso". `rawEdgePct` guarda a
  conta bruta. Simulação de outras moedas recomeçou (v2).
- Mineração: cenário "sempre ligado" (sua potência, sem pausar nem stop-loss, mesmos blocos); simulação baixa o preço
  só um degrau a cada 10 min, como a NiceHash e o robô real.
- Auditoria 100% (31/10, `docs/auditoria-ia-e-simulacoes.md`): stop-loss por tentativa com espera (`stopCooldownH`,
  robô e simulação); IA confere com a régua do robô, reajuste só depois de acontecer, funding acompanhado pela própria
  IA, grupo de controle (vantagem sobre o acaso; nível 3+ exige > 0), calibração (Brier) e "não conferidas"; sorteio
  só no trecho cobrado e chance = h ÷ rede; funding mostra "se 1 perna fosse a mercado".
- Fornecedores (`docs/fornecedores-hash.md`, `worker/src/hashmarkets.js`): Braiins Hashpower e MiningRigRentals lidos a
  cada 15 min (`hashMkts`); `POST /api/pool/check` confere extranonce2 do pool (Braiins exige ≥ 7) via Stratum.
- Início → "Resultado financeiro" (31/10): Simulado × Real. Simulado soma as simulações do servidor (mineração BCH,
  outras moedas, funding) com "sem sorte" (média esperada); Real soma o robô na NiceHash (`real`), as sessões e posições
  do Diário e os aportes/retiradas que o usuário registra (`fd_cash`, só no aparelho). Gráfico do resultado acumulado
  por dia (UTC), tabela por dia. Servidor: `algoPaper.days` e totais de funding (`fundingUsd`, `feesUsd`, `capitalUsd`).
- Frentes em observação (31/10, `docs/pesquisa-frentes.md`, `worker/src/fronts.js`): a cada 15 min, fora do ciclo do
  mapa de mineração, lê Lighter (funding de Binance/Bybit/HL/Lighter normalizado por 8 h e contratos em aberto),
  Bitfinex (empréstimo de USDT), Deribit (base de futuros), Ethena, HLP, zpool (pago de fato), Mercado Bitcoin + PTAX
  (ágio) e CDI. `frontsPaper`: US$1.000 por frente passiva com o CDI ao lado; `fronts.hist` 60 dias. `fundPaperLT`:
  robô simulado de funding com uma perna na Lighter (taxa zero), regra de 24 h acima do empate (`ltStreak`), só
  cripto e OI ≥ US$300 mil. Tela: Radar → "Frentes em observação"; Início → Simulado inclui o robô da Lighter.
- Catálogo global de frentes (31/10, `docs/catalogo-frentes-cripto.md`): ~45 frentes em 6 grupos (mineração e outros
  "hashes", validação, DeFi, trading, eventos de tokens, serviços) com número medido, risco e prioridade. O monitor das
  frentes ganhou ASIC próprio (`asicOf`: hashprice e lucro/dia por preço de energia) e GPU (`gpuOf`: moedas que mais
  pagam por placa, WhatToMine `coins.json`). MiningRigRentals passou a ler o SHA-256 AsicBoost (`sha256ab`), o mercado
  certo (o simples é pequeno e mais caro).
- Lastro neutro (31/10): catálogo sem veredito nem filtro (`docs/catalogo-frentes-cripto.md`, ~70 frentes com número,
  requisitos, variáveis e acesso como informação). `market2` (a cada 30 min, num ciclo livre): ágio local (Coreia/Upbit,
  Brasil/Mercado Bitcoin, Argentina/CriptoYa) sobre BTC/USD da Kraken e câmbio do BCE (Frankfurter); BTC entre 7
  cotações (Kraken, Coinbase, Bitfinex, OKX, Gate, Bitget); Polymarket (recompensa de liquidez, 20 mercados de maior
  volume); rendimentos de referência da DefiLlama (stETH, jitoSOL, Aave USDC/USDT, sUSDS). O cartão das frentes não dá
  veredito: mostra os números e a distância até o CDI.
- Panorama do mercado (copiloto, 31/10, `worker/src/panorama.js`): a cada ciclo junta frentes + lastro e escreve regime
  (alavancagem quente/neutra/fria pela base, FRR, sUSDe e funding dos majors), demanda local (ágios), mineração (hashprice,
  DARR) e juros (CDI, juro real pelo Focus, CDI − T-bill); ranking do retorno anual medido de tudo, com o CDI ao lado;
  tetos teóricos (Polymarket) separados; mudanças em 7 dias. `market2.macro`: Selic, IPCA 12 m, Focus, T-bill 13 semanas.
  Telas: Início (cartão do copiloto) e Radar (topo das frentes). Catálogo ganhou o grupo G (fora de cripto).
- Preço real do hash (31/10): o livro só conta ordens com máquinas (`rigsCount > 0`) em `parseBook`, `bookPerHash` e
  `parseNiceHashBook`; antes, ordens sem máquinas com velocidade média > 0 baixavam o "menor preço recebendo" de ~0,4254
  para 0,40 e a simulação comprava ~6% barato demais. Simulações de mineração arquivadas (`paperArchive`, `paperPriceV: 2`)
  e recomeçadas. Potência ideal (IA, `powerPlan`): lucro esperado por dia em cada potência com lance pela profundidade
  do livro (`book.depth`), sorte de 1 dia e capital mínimo pelo critério de Kelly (bloco ÷ 2 × margem); o plano nunca
  passa da potência que mais lucra e mostra 0 PH/s quando nenhuma tem lucro esperado.
- Placar da sorte (31/10, `luckBoard` em `worker/src/blocks.js`, `/api/blocks` → `luck`): para 6 h, 24 h e 3 dias, quem
  estivesse ligado o tempo todo com 10–500 PH/s: blocos que seriam seus (potência mínima de cada bloco = sorteio × hash da
  rede), esperado, custo no preço de cada momento (mediana registrada do livro), receita, lucro e %. Testes de padrão
  em todo o registro (correlação entre blocos seguidos, "fácil depois de fácil", hora do dia, qui² dos sorteios): com
  1.039 blocos reais de 7 dias, tudo dentro do acaso. Tela: Mineração → Rede.
- Cartilha de entrada (mineração): `worker/src/entry.js` avalia a cada ciclo os 9 fatores em sequência (margem real na NiceHash, margem sem taxa na Braiins, DARR, BCH/BTC × média de 2 dias, blocos em 6 h, reajuste do BTC, horário, potência ideal e capital, a tentativa) e dá o veredito (entrar, cautela, esperar, não entrar); fica em `entryCheck` no status e aparece em Mineração → Agora. Explicação do ecossistema e da sequência: `docs/cartilha-mineracao.md`.
- Cenários (01/11): Diário → Robô mostra uma tabela só, uma linha por cenário (blocos, custo, lucro com sorte, média). Em cima os 4 acompanhados ao vivo (Sua, Copiloto, Rajada, Sempre ligado); embaixo os 5 que teriam dado mais lucro em dólar e os 5 com mais lucro por dólar gasto ("Eficiente", sem repetir os primeiros) na mesma janela, calculados pelo servidor a cada 15 min (`bestScenarios` em `worker/src/replay.js`, `state.bestScen`): 112 combinações de potência (10–500 PH/s) × entrada (sempre, margem ≥ −1%, ≥ 0, ≥ mínimo) × stop-loss (sem, US$150, o seu, US$600), com os mesmos blocos e o mesmo sorteio e o preço gravado em cada bloco (antes da correção de 31/10: +5,8%). São retrovisor: mostram o que teria ganhado mais, não o que vai ganhar.
- Preço pelo tamanho (01/11, `sizeMarket` em `worker/src/bot.js`): o lance passa a ser o do nível do livro em que o hash acumulado chega na potência alvo, não o da ordem mais barata recebendo (que às vezes tem só 1–2 máquinas). Antes, uma ordem minúscula deixava o sinal verde por alguns minutos (ex.: bloco 975490: compra a ~0,404 no ciclo anterior, registro a 0,4262 com margem −2,3%). Rajada e Copiloto usam o preço da própria potência. O registro de cada bloco guarda o preço e a margem em que o cenário Sua estava comprando (`simBid`, `simEdge`).
- Margem do mercado (01/11, `marginStats` em `worker/src/signals.js`, `state.mktMargin`): média, mediana, % do tempo com margem ≥ 0 e ≥ o mínimo, e posição da margem de agora, em 24 h e 7 dias (leituras de antes de 31/10 com preço corrigido). Aparece na cartilha (Mineração → Agora) e na análise da IA, que compara o momento com o mercado e, quando o mínimo quase nunca acontece, explica que o caminho é custo menor, não baixar o mínimo.
- Código só de leitura (01/11): Ajustes → "Acesso só leitura (suporte)" gera um código derivado do token do painel (HMAC) que só abre GET `/api/status` e `/api/blocks`, sem endereço, chaves e Telegram. Para revogar, trocar o PANEL_TOKEN.
- IA e cartilha "onde a chance é maior" (01/11): em vez de só dizer para não entrar, mostram a faixa de margem dos 10% e 25% melhores momentos, os horários (Brasília) com melhor margem média e o DARR nesses momentos (`marginStats`: `top10`, `top25`, `bestHours`, `darrTop`).
- IA que aprende a faixa (01/11, `bandStep`/`bandThreshold` em `worker/src/brain.js`, `ai.band`): a cada leitura de margem (15 min) confere se a média das 2 horas seguintes ficou positiva, agrupa por faixa de 1 ponto (peso cai à metade em ~1 semana) e define a faixa boa (a partir de onde mais de 60% deu positivo, mínimo 8 casos). Guarda o próprio placar (vezes em que disse "faixa boa" e acertou). A análise diz o motivo da pausa com a média do mercado, sugere a margem mínima (aumentar, manter ou ajustar), os horários e os limites do usuário; texto sem símbolos (`plain`). Tabela por faixa na cartilha.
- Funding simulado: saída só quando a diferença fica negativa ou zero por 1 h (antes eram 2 leituras de 3 min: 4 operações em 31/10–01/11 saíram em 4,7 h em média, pagando taxa à toa).
- Margem de erro e lucro esperado (01/11): a faixa aprendida só vale se o lucro esperado das 2 h seguintes, já descontado 0,5 ponto de execução, ficar positivo no limite de baixo do intervalo (80%) e o acerto ficar acima de 50% no limite de baixo (Wilson). Placar da faixa com intervalo.
- Teste fora da amostra (01/11): os melhores cenários escolhidos na 1ª metade da janela são conferidos na 2ª metade (`bestScen.oos`), pela sorte e pela média.
- Limite de perda semanal (01/11, `weeklyLossUsd`, padrão US$1.000): perda real em 7 dias (gasto − recebido) acima do limite encerra as ordens, bloqueia novas e avisa no Telegram; a simulação segue a mesma regra.
- Previsão ASERT (01/11, `asertForecast` em `worker/src/signals.js`): dificuldade em 1, 6 e 24 h pelo ritmo de blocos (fator 2^((600·b·H − 3600·H)/172800)) e a margem depois disso.
- Registro de execução (01/11, `execStep`/`execSummary` em `worker/src/paper.js`, modo Ativo): por ordem do robô, tempo até o hash chegar, entrega média e preço efetivo; cartão "Execução real (calibração)" em Mineração → Operar.
- Relatório do copiloto (01/11, `worker/src/report.js`, `state.aiReport`): padrão de nota de mercado (manchete com selo, números do momento, por que está assim, o que esperar, níveis de decisão concretos, o que fazer, ajustes sugeridos, riscos, confiança da IA, funding e outras moedas). Cartilha: cada passo com "Leitura" (o que o valor de agora significa) e "Por que importa". Referências: notas matinais de mesa e Hashrate Index (Luxor), em `docs/pesquisa-metodos.md`.
- Auditoria de UX/UI (01/11): todas as abas no tamanho de iPhone sem estouro de largura nem erro; números em pt-BR (vírgula decimal) no painel e nos textos do servidor (campos de formulário seguem com ponto); texto sem símbolos também no registro de eventos (`plain` em `appendLog`); barra inferior confirmada fixa no rodapé. Início mostra o relatório completo do copiloto e o cartão "Prontidão para o dinheiro real" (6 critérios); o plano de mineração detalhado fica só em Mineração → Agora, com chance de bloco neutra e textos coerentes com margem negativa.
- Teste de calibração (01/11, `/api/calib/start|stop|clear`, `state.calib`): botão em Mineração → Operar abre uma ordem de 10 PH/s por 2 h (0,001 BTC, mínimo da NiceHash) no preço que entrega a potência, fora do controle do robô; o servidor encerra no prazo, compara pago × simulação, entrega média e tempo até o hash, avisa no Telegram e alimenta o cartão de prontidão (aprovado com entrega de 90% ou mais e custo até 10% da simulação). Registro de execução passa a gravar em qualquer modo.
- Calibração julgada pelo custo por hash recebido (`effVsPricePct`) e pelo tempo com o mercado acima do preço da ordem (`outbidPct`): entrega baixa por causa do mercado não reprova; valor final pago buscado na ordem (`getOrder`) ao encerrar.
- Teste do robô (01/11, `/api/robottest/start|stop|clear`, `state.robotTest`): guarda a configuração, aplica modo Ativo com 10 PH/s, margem mínima −5%, stop-loss US$15, espera 30 min, limite diário US$30 e ordem mínima; registra cada ação real e confere criar, ajustar, stop-loss e espera; encerra no prazo (2 h) ou depois do stop-loss e da espera, cancela as ordens do teste e devolve a configuração. Cartão em Mineração → Operar; Telegram no fim.
- Calibração aprovada em 01/11 (19:57–21:57): gasto real US$27,05 × simulado US$27,76, custo por hash −3,4% do preço, entrega 99%, hash em 3 min, mercado acima do preço 0% do tempo.
- Barra inferior presa à área visível (`visualViewport`, variáveis `--vvb`/`--vvt`): corrige o defeito do iOS em que, depois do teclado, os elementos fixos sobem para o meio; some enquanto um campo está em edição.
- Telegram de erro só para falhas que afetam a operação, repetidas no ciclo seguinte e no máximo 1 vez a cada 6 h por fonte (`errNotified`); mempool.space e frentes ficam só no painel.
- Teste do robô (01/11, 22:00): criou a ordem e ajustou o preço na NiceHash real; revelou o erro 5061 (a NiceHash só deixa baixar o preço 10 min depois de qualquer mudança de preço ou da criação). Corrigido em `decide` (`lastPriceChange`). Painel: valores em BTC e dólar lado a lado e tempo decorrido nas ordens e nos testes.
- Teste do robô aprovado na NiceHash real (01/11, 22:00–23:00): criou ordem, ajustou preço, stop-loss (US$10,25 de US$10) e espera; gasto ~US$10,22. Defeito encontrado: no ciclo em que a espera acabou, o robô criou uma ordem nova que o encerramento não cancelou. Corrigido: o ciclo final não cria ordem e o encerramento cancela todas as ordens do teste.
- Contexto para minerar (02/11, topo da cartilha): média das últimas 24 h, onde está a sua meta, o que ajustar para operar agora e o custo esperado por tentativa, a regra relativa e os blocos das 24 h por potência (`state.luck24`).
- Regra de entrada relativa opcional (`minEdgeMode: 'relativo'`, `relPct`, `relFloorPct`; `relativeMinEdge` em signals.js): margem mínima = percentil das margens das últimas 24 h, com piso; a configuração salva não muda (`saveCfg`). O teste do robô força a regra fixa.
- Prontidão separada por frente: mineração (faixa, IA, sua regra, calibração, limites) e funding (resultado simulado, limites).
- Plano para o saldo (02/11, `balancePlan` em brain.js, `/api/balanceplan/apply|undo`, cartão em Mineração → Operar): uma ordem com o saldo (menos a taxa de 0,00001 BTC por ordem nova), regra relativa nos 25% melhores momentos das 24 h com piso −2%, potência para gastar nas janelas de uma madrugada (~8 h), potência mínima fora delas, stop-loss igual ao valor da ordem; mostra chance de bloco, ganho se achar, perda se não achar e perda média; guarda a configuração para desfazer.
- MODO_SNIPER (03/11, publicado; desligado por padrão): flag `sniper` isola a regra de entrada por idade do último bloco (`sniperDecide` em bot.js): tiro de 25 PH/s quando o bloco passa de 20 min e a margem do tiro é de pelo menos −7%; recuo para 1 PH/s no bloco novo ou após 4 min (um tiro por bloco atrasado). Travas inalteradas. Cenário simulado "Sniper" com a mesma função. Ciclo de 3 min: sem WebSocket.
- MODO_SNIPER, gatilhos v2 (03/11): tiro quando a dificuldade atual fica `sniperDiffDropPct` (10%) abaixo da média dos últimos 12 blocos (`state.dHist`) ou a mempool chega a `sniperFeeX` (3) vezes a média das 24 h (`state.mpHist`, em bytes; taxas estimadas a 1 sat/byte), com a trava de margem do tiro; atraso do bloco vira opcional (`sniperUseAge`). Depois de um recuo, o próximo tiro só no ciclo seguinte. Medido em 300 blocos (01–03/11): queda máxima da dificuldade 1,19% (0 vezes acima de 10%); taxas médias 0,047% do bloco, máxima 0,84%.
- MODO_SNIPER, calibração v3 (03/11): dificuldade 1% abaixo da média de 12 blocos, atraso de 15 min ligado, mempool 100 (desligada), trava de margem −7%, kill switch de 7 min; aplicada uma vez à configuração salva (`sniperCalV: 3`). Regra "um tiro por ID de bloco" (altura): depois do kill switch, sem novo tiro no mesmo bloco; a trava zera na virada e o novo bloco pode receber o tiro no mesmo ciclo (efeito estilingue).
- Ciclo do servidor: 3 min. Mínimo do Cloudflare é 1 min, mas o KV grátis aceita 1.000 gravações/dia e propaga em até
  60 s; abaixo de 3 min exige plano pago + Durable Objects. Atraso de 3 min custa < US$1 com 10 PH/s.

## Estado e pendências
- [x] Painel publicado; dados ao vivo validados do Brasil (Binance/Bybit diretos no iPhone).
- [x] **Backend no Cloudflare** publicado pelo workflow em `https://funding-desk-api.<subdomínio>.workers.dev` (KV e ENC_KEY criados).
      Obs.: o segredo `CLOUDFLARE_ACCOUNT_ID` do GitHub guarda o comando de teste (curl), não o ID; o script descobre a conta pelo token.
- [ ] `PANEL_TOKEN`: segredo no GitHub (o workflow grava no Worker) e link de conexão no celular.
- [ ] NiceHash (teste, sem saque) e Telegram em Ajustes → Conectar contas (nunca no chat).
- [ ] Proxy da Binance pelo Worker responde 403 (bloqueio de região do Cloudflare/EUA); o painel usa chamada direta do Brasil.
- [ ] Validar robô em Observar (NiceHash de teste), depois ambiente Produção em Conectar contas.
- [ ] Funding automático: exige servidor no Brasil (Binance/Bybit bloqueiam EUA), chaves de trade sem saque.
- [ ] Robô multi-algoritmo (pool PPS) para Scrypt/RandomX/Equihash etc.
- [ ] Mais exchanges: dYdX (CORS ok), MEXC e KuCoin (via backend).
- Vigia de bloco do Sniper (03/11): cron a cada minuto; o ciclo completo segue a cada 3 min e, nos minutos entre eles, com o Sniper ligado, o servidor confere a altura da rede a cada 6 s e roda o ciclo assim que o bloco vira (recuo, trava zerada e novo tiro sem esperar os 3 min).
- Sniper v4 (03/11): a dificuldade comparada é a do bloco em mineração (fórmula ASERT a partir do último bloco e do intervalo dele; antes atrasava um bloco). Gatilho de dificuldade em 0,5% (1% disparava em 2,4% das viradas em 288 medidas; 0,5% em ~14%). Cada bloco do registro mostra a dificuldade do bloco seguinte × média de 12 e a aba Blocos mostra a frequência do gatilho por limite.
- Correção do Sniper (03/11): no tiro o preço da ordem não subia (ficava o da regra de margem, 0,3969, abaixo do mercado de ~0,427), então a potência pedida não chegava (entrega de ~4%). Agora o tiro sobe preço e potência juntos; na espera o preço segue a regra de margem e desce aos poucos.
- Correção do Sniper 2 (03/11): no meio do tiro, se o lance do mercado caísse um pouco abaixo do preço da ordem, a regra de baixar preço aos poucos cortava a potência para 1 PH/s (o tiro de 13:35 durou ~2 min). No tiro a potência agora fica.
- Correções de 04/11: (1) fonte de reserva da rede BCH (Haskoin) quando a principal cai; (2) sem dados de mercado o Sniper ainda encerra o tiro pelo prazo/bloco e reduz a potência (antes congelava: tiro de ~300 min); (3) salvar a configuração com a lista de pools sem carregar não apaga mais o pool, e o pool apagado em 04/11 é restaurado uma vez; (4) aviso no Telegram quando o gatilho dispara sem ordem aberta, com o motivo.
- Bloco ao vivo (04/11): o servidor lê a rede primeiro pela Haskoin (mostrou o bloco 975877 ~2,5 min antes da ActorForth), com a ActorForth de reserva, para altura, dificuldade e detalhes do bloco. O painel, aberto, segue o fluxo público de eventos da Haskoin: o bloco aparece em segundos com um aviso no topo, e o painel busca servidor, rede e registro de blocos logo depois.
- Cartões dos testes do robô e de calibração podem ser ocultados (botão Ocultar; viram uma linha com o resumo e o botão Mostrar; salvo no aparelho).
- Saldo e tiros (04/11): saldo da NiceHash lido a cada ciclo; ordem nova com todo o saldo livre (opção 'usar todo o saldo', padrão ligada; desligada usa o valor fixo) e reabastecimento da ordem quando entra saldo; com saldo abaixo do mínimo não tenta criar. O vigia passa a disparar também no gatilho de atraso e no prazo do tiro (antes esperavam o ciclo de 3 min). Registro de cada tiro (gatilho, atraso, ordem, potência recebida, fim) no quadro do Sniper.
- Texto do tiro (04/11): o ID do Sniper é o último bloco minerado; as mensagens agora dizem 'tiro mirando o bloco X+1 (o X já saiu)'. O registro separa o atraso do robô (depois que o bloco ficou visível) do atraso da rede (horário do bloco até ele aparecer). O vigia continua vigiando depois de um disparo.
- Bloco na hora (04/11): servidor e painel perguntam ao mesmo tempo às duas instâncias da Haskoin (pública e blockchain.com) e ficam com o bloco mais novo; o vigia registra quando cada fonte mostrou cada bloco (no quadro do Sniper). O painel põe o bloco novo no topo da lista de blocos e no cartão da Rede assim que ele aparece, marcado 'ao vivo' até o servidor gravar o contexto.
- Erro 5061 da NiceHash (04/11): quando ela recusa baixar o preço (10 min desde a última mudança, que pode não bater com a nossa), o robô aplica a potência com o preço atual e agenda a baixa pelo tempo que a NiceHash informa, sem erro. Criar ordem conta como mudança de preço.
- Revisão geral (04/11): fim de ordem com motivo (saldo da ordem, robô, fora) no Telegram, no registro e na faixa Agora, e a ordem sai da lista do robô; aviso antes, quando o saldo da ordem não cobre um tiro; aviso quando um tiro pagou e quase não recebeu hash; limite diário conta o gasto real do dia (inclui ordens que acabaram); registro dos tiros fecha tiros seguidos. Pool: mostra a senha/dificuldade do pool atual e cria cópia com d= (mínimo 500.000 da NiceHash). Operar: faixa 'Agora' no topo (bloco, Sniper, ordem, saldo), Ordens logo abaixo do Robô, testes recolhidos no fim; o cartão do Robô segue a trava do Sniper quando ele está ligado. Boas práticas em docs/boas-praticas-solo.md.
- Consistência (04/11): simulações rodam em qualquer modo; fora do Ativo o Sniper real não atira (o quadro Agora mostra o simulado e tem botões de modo e de Sniper); alertas de funding trazem o histórico real dos sinais. Auditoria da semana em docs/auditoria-semana-1.md.
- Armazenamento (04/11): o KV do plano gratuito estourou o limite de 1.000 gravações por dia (vigia a cada minuto) e o servidor parou de salvar. Estado, configuração, log e blocos passam para um Durable Object (SQLite, limite ~100 mil gravações/dia no gratuito), com migração automática do KV na primeira leitura. As credenciais cifradas continuam no KV (gravação rara).
- Copiloto (04/11): tipo de previsão com 8+ conferidas e acerto abaixo de 40% deixa de virar sugestão (fica 'não recomendado' com o placar) e a análise lista onde a IA ainda erra. Quadro Agora mostra o Plano para o saldo com botão de desfazer.
- Jarbas e Monero (04/11): operação Monero simulada como real (carteira virtual, ordem com mínimo e taxa, entra com margem ≥ 2% e sai abaixo de 0%, saldo no pool em XMR e saque a partir de 0,01); Jarbas no Telegram (webhook com segredo, só o chat cadastrado; comandos /status /bch /monero /funding /saldo /copiloto /relatorio /modo /sniper; perguntas livres pela IA da Anthropic quando a chave e o modelo forem cadastrados em Ajustes, cifrados); relatório diário às 08h; quadro Cérebro no Início.
- Oportunidades (04/11): operação 'como real' para todos os algoritmos PPS (cada um com carteira virtual), quadro Cérebro animado (núcleo Jarbas ligado às frentes; cor pelo estado, linha corre quando ativa) com 'Oportunidades agora' em ordem de margem e a atividade do servidor; Jarbas ganhou /oportunidades e o relatório soma as moedas PPS.
- Varredura (04/11): a cada 15 min (minutos 1, 16, 31, 46, numa chamada própria) entram mais 7 algoritmos de GPU alugáveis na NiceHash (KawPow, Autolykos, Octopus, NexaPow, FishHash, BeamHash III, Ethash; liquidez mínima 0,5 BTC/dia) nas operações PPS como real, e a MiningRigRentals é comparada em todos os algoritmos. Oportunidades mostram quantas janelas por dia e quanto duram; rendimentos em dólar (Bitfinex, base, Ethena, HLP, Aave, Sky, Lido, Jito) ao lado do CDI. Copiloto: previsão de outras moedas passou de 6 h para 1 h (as janelas duram ~30 min). Jarbas: /rendimentos e /mrr.
- PPS como real (04/11): uma ordem fica aberta entre as janelas (taxa de ordem nova paga uma vez; potência sobe na janela e desce para o mínimo quando fecha), gasto na janela até US$300/dia sem passar de 10% do mercado do algoritmo; saída por mercado raso com o motivo certo; janelas por dia só depois de 1 dia de observação. Cérebro: desenho de cérebro com neurônios disparando, sinapses correndo, regiões por frente e 'Pensando agora' girando a cada 4 s; margens explicadas (US$100 de aluguel voltam US$X; MRR negativa = mais cara que a receita).
- Arbitragem PPS (04/11): entra só se a janela típica (mediana das janelas, ou 30 min) rende mais que a parte da taxa de ordem nova (dividida pelas janelas que o valor da ordem cobre); entrada avisa lucro esperado e em quanto tempo a taxa se paga; saída avisa gasto, taxa, receita, lucro da operação e acumulado. Cérebro: canvas com ~900 neurônios no formato do cérebro da mosca (lobo central e dois ópticos), balançando de frente; cada frente é uma região, dispara mais quando ativa e os pulsos correm pelas ligações.
- Lastro e referências (04/11): preço do hash de hoje contra o último ano (histórico diário público da NiceHash, um algoritmo por varredura), margem de cada algoritmo gravada hora a hora por 60 dias (positivo, acima de +2%, melhores horários), placar das frentes com veredito no Cérebro e /placar no Jarbas; cérebro redesenhado como rede neural brilhante (silhueta de cérebro humano, ~1.200 nós, pulsos correndo). Referências em docs/referencias-globais.md.
- Moedas PPS em evidência (04/11): aba Mineração → Moedas PPS com o mapa por moeda (margem agora e se o mercado comporta, janelas desde 30/10 com frequência, duração e % do tempo, resultado no mapa e na operação como real, preço do aluguel contra o ano, tempo até juntar US$5 no pool), registro das janelas e o que falta para automatizar; o mapa de outras moedas passa a guardar 300 janelas por algoritmo.
- Cérebro 3D (04/11): ~1.500 neurônios num cérebro humano (dois hemisférios, lobos temporais, cerebelo e tronco) ligados aos vizinhos mais próximos, girando devagar; disparos se propagam pelas ligações; cada frente é uma região (frontal, parietal, hemisférios, temporal, cerebelo).
- Correções (04/11): a troca do cérebro tinha apagado a tela Moedas PPS e o placar (aba não abria e o cérebro não iniciava); restauradas, troca de aba não trava mais se uma tela falhar; com 'reduzir movimento' o cérebro gira devagar; operação PPS com ordem já aberta de antes não cobra a taxa de novo (caso do Monero com 4,3% que não entrou).
- Laboratório de novas frentes (04/11, 30 dias, só papel, como recomendado na pesquisa): a cada 15 min grava base spot × futuro (Deribit, já com custo de ida e volta), P2P USDT/BRL (Bybit, anúncios que aceitam R$500, ágio sobre o PTAX), Pendle Boros (fixo × flutuante, só mercados com posição aberta) e Pendle PT de stablecoin contra a Aave (primeira linha separada das exóticas); conta quanto do tempo cada frente passa da regra e abre posições em papel de US$500 só quando passa (base ≥10% líquido; PT de primeira linha ≥2 p.p. acima da Aave). Cartão no Início e /laboratorio no Jarbas. Regra: nada vira operação real por taxa anunciada, só com lucro líquido repetido.
- Laboratório com critério próprio (04/11): régua do CDI depois do IR (CDB 100% CDI ~11,3% líquido; em dólar no exterior precisa de ~13,3% bruto só para empatar, sem câmbio); Boros medido pela pergunta certa (o fixo de cada hora contra o funding que aconteceu nos 7 e 30 dias seguintes); P2P medido como comerciante (compra no bid, revende no ask 1 h e 6 h depois, contra a variação do dólar); nova frente Bitfinex (empréstimo de dólar) com dois papéis de US$500: sempre emprestado × só nos picos ≥16% ao ano, já sem os 15% da corretora; falha por fonte registrada.
- Correção (04/11): a operação Monero simulada com a ordem já aberta não leva mais a taxa de ordem nova paga lá atrás (estado antigo cobrava US$0,80 numa janela que não abriu ordem; o acumulado já estava certo).
- Auditoria da operação Monero (04/11): (1) gasto em dólar do momento (antes o gasto inteiro era recalculado pelo BTC de hoje e o resultado mexia sem minerar); (2) receita de cada intervalo com a margem média entre duas leituras (antes usava a do início, otimista quando a margem cai); (3) resultado da janela = receita − aluguel, e a taxa de ordem nova entra só no acumulado (paga uma vez por ordem); (4) XMR guardado separado do resultado (variação do preço "se vendesse hoje"), e a variação realizada aparece na venda; (5) ciclo completo: quando a ordem acaba, vende o XMR na Kraken (0,4%) e manda o BTC de volta pela Lightning (estimativas) para abrir a próxima ordem — antes a simulação parava quando a ordem acabava; (6) intervalo de até 3 h se o servidor falhar (a ordem real continuaria minerando); (7) ganho por dia só depois de 1 dia. Painel com "de onde vem" o resultado, margem lida × margem que rendeu, e resultado de cada janela; histórico gravado convertido.
- Correções (05/11): (1) livro da NiceHash com ordem a preço absurdo (0,001 contra 0,4265 em 04/11 18:06) gerou margem de BCH de 40.152%: agora ordens abaixo da metade da mediana ficam de fora e margem acima de 100% não decide nada; o histórico foi reparado uma vez (ponto tirado da margem média, gasto das três simulações de BCH refeito pelo preço certo, previsão da IA reconferida). (2) Monero: a margem do RandomX é relida a cada 3 min (livro novo + receita do último mapa) para entrar e sair na hora; entre janelas a ordem fica na potência mínima (100 kH/s, ~US$3,70/dia) e esse custo entra na conta. (3) Mapa de outras moedas: receita com a margem média do intervalo.
- Auditor automático (05/11): de hora em hora o servidor confere se as contas das simulações fecham — dinheiro de cada operação PPS (BTC do início + reposições = carteira + ordem + gasto + taxas), soma das janelas contra o total, margem que rendeu entre −50% e +100%, histórico do BCH sem leitura acima de 100%, preço das janelas do BCH perto da mediana, funding com resultado válido, laboratório e dados atualizados. Problema novo vai ao Telegram (sem repetir), aparece no Início e no /auditor; o relatório diário traz a linha do auditor.
- Monero, meta antes do dinheiro (05/11): 30 janelas com a margem lida a cada 3 min; regra escrita antes dos dados: lucro depois da taxa de ordem e da espera, margem que rendeu ≥ +1% e ≥ 70% das janelas positivas. Painel mostra n de 30, margem lida × que rendeu e o veredito; teste real só quando houver capital. Laboratório e funding marcados como "só medição".
- Preço da ordem (05/11): a simulação do Monero passa a ter o preço da própria ordem. Ela paga esse preço, não o do mercado: se o aluguel do mercado sobe acima dele (+2%), a ordem deixa de receber hash sem pagar mais caro (caso de 05/11 16:35–17:00, aluguel +56%, que aparecia como prejuízo e foi refeito); se o mercado cai, o preço da ordem só desce ~0,65% a cada 10 min (degrau da NiceHash) e a entrada usa o preço que a ordem consegue ter; se o mercado sobe e ainda paga acima da regra, a ordem sobe junto. O risco real que fica é a receita cair (preço do XMR ou dificuldade) com o preço da ordem parado.
- Monero (06/11): o XMR é vendido por BTC na Kraken a cada saque do pool (antes ficava guardado até a ordem acabar e o preço do Monero pesou −US$2,32 na venda de 06/11); o BTC fica na Kraken e vai para a NiceHash pela Lightning só na reposição (um envio por ordem). A meta das 30 janelas passa a descontar também venda, envio e variação do XMR (a partir de 06/11; mais exigente que a regra escrita antes). Telegram sem os avisos de rotina (saque, "não entra", livro raso); continuam no painel. Auditor avisa janela PPS com margem acima de 15% (Equihash de 06/11 chegou a +34%: não contar como lucro até conferir a receita).
- Arbitragem de stablecoins (08/11): mapa global a cada 3 min no servidor (~30 fontes públicas: 11 corretoras globais, 6 brasileiras, 5 DEX/agregadores) de USDC/USDT, USDT/BRL, USDC/BRL, USDT/USD e USDC/USD; oportunidades direta, triangular (BRL e USD) e com DEX, líquidas de taxa e gás; só conta o que persiste por duas leituras; papel com estoque por plataforma e reequilíbrio; robô de execução (Binance, OKX, Bybit, KuCoin, Foxbit) desligado, com ensaio, travas e desligamento automático; chaves só de negociação, cifradas. Aba Arbitragem → Stablecoins, /arbitragem no Jarbas. Detalhes em docs/arbitragem.md.
- Arbitragem (08/11, 2ª parte): DeFi — valor de resgate no contrato × preço na DEX para weETH (ether.fi), wstETH (Lido), rETH (Rocket Pool), sUSDe (Ethena), sUSDS/sDAI e DAI↔USDS (Sky), com prêmio (cunhar e vender) e desconto (comprar e resgatar, com fila contra o CDI); CoW Swap no mapa de stablecoins; cotação cruzada descartada; segunda simulação com taxa de 0,02% por perna e a taxa de empate de cada rota.
- Arbitragem no placar e no relatório (15/11): placar do Início com a linha da arbitragem (resultado, lucro depois das taxas, reequilíbrio, cenário com US$10 mil por corretora) e do DeFi; cartão do papel com a decomposição (bruto, taxas, lucro depois das taxas, reequilíbrio, resultado), fechamento por dia e cenários de saldo (US$1 mil, 5 mil, 10 mil por corretora); relatório diário e /arbitragem do Jarbas com os mesmos números.
- Correções (12/12): a meta do Monero somava o lucro só das 40 janelas guardadas, mas descontava os custos de todo o período desde 05/11 e virou 'reprovada' por engano; agora soma todas as janelas desde o início da leitura de 3 min (estado antigo começa pelos totais, incluindo ~1 dia antes). O dinheiro real aparecia como US$0 no painel e no Jarbas porque somava só os últimos 30 dias; agora usa o total guardado (US$198,13).
- Hash e robô do Monero (12/12): (1) a leitura da Braiins e da MRR saiu do ciclo principal (passava do limite de 50 chamadas por execução da Cloudflare e falhava) para os minutos 4, 7, 10...; (2) monitor de arbitragem entre mercados de hash SHA-256 (NiceHash → Braiins, Braiins → NiceHash, NiceHash/Braiins → MRR, e a mineração como referência), líquido de taxa de compra, de venda e ~1% de perda de shares, com confirmação em duas leituras e aviso no Telegram — na primeira leitura nenhuma rota fecha (−1,8% a −5,3%); (3) robô REAL do Monero (worker/src/xmrbot.js), desligado por padrão: off/ensaio/real, segue as janelas da simulação aprovada, uma ordem RandomX no pool de Monero escolhido, sobe/baixa a potência, abre nova ordem se houver saldo, limite por dia, desliga após 3 erros da API, e compara janela a janela o que a ordem pagou com o que a simulação gastou. Controles no cartão Operação Monero.
- Correção (12/12): a arbitragem de hash usava a média paga pelos compradores da Braiins (cada um paga o próprio lance, até 1,19) como preço de venda e mostrou +13% e +17,9% falsos, um deles avisado no Telegram; agora usa o preço de corte de quem vende (a oferta mais cara sendo atendida, ~0,474) e só preço lido nos últimos 15 min; o histórico da rota recomeçou. O vigia de bloco do BCH só roda com o Sniper real ligado (dividia o limite de chamadas).
- Modo foco e candidatos (12/12): painel com modo foco ligado por padrão (Ajustes) — ficam à vista Monero (mapa, operação, robô), funding, auditor e placar; BCH, Sniper, arbitragem de stablecoins, hash entre mercados, DeFi e laboratório saem da tela e continuam medindo no servidor. Busca de 'novos Moneros': o mapa passa a testar também moedas pequenas (volume ≥ 0,5 BTC/dia) quando elas são a melhor moeda do algoritmo — hoje QUAI no SHA-256 e no Scrypt (Kraken lista; Kryptex tem PPS+ em Scrypt) e QRL no RandomX —, simuladas como real com gasto limitado a 2% do volume diário da moeda e a mesma meta de 30 janelas; cartão 'Candidatos a novo Monero' em Mineração → Moedas PPS. A espera na potência mínima do SHA-256 (1 PH/s) entra na conta.
- Meta do funding (12/12): mesmo critério do Monero para os 3 robôs simulados de funding (Regras, Regras + IA, Lighter): 30 operações fechadas; lucro com execução realista (uma perna a mercado); continuar no lucro sem as 3 melhores operações; render ao ano, sobre o capital reservado (3 × US$1.000), pelo menos o CDI depois do IR convertido para quem paga 15% no exterior (CDI 13,65% → 13,25%). Escrita depois de 42 dias de dados, por isso mais dura. Cartão no topo de Funding. Na largada: Regras 26 ops (+US$151,71 realista, −US$9,15 sem as 3 maiores, 49% ao ano) e IA 22 ops — em teste, falhando no 'sem sorte'; Lighter 34 ops (+US$34,60, +US$11,31 sem as 3 maiores) reprovada só na renda (12,3% × 13,25%).
