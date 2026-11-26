# Atendimento WhatsApp – Conversas e Pendências (com Chatwoot)

App para celular e computador (PWA) com dois módulos:

## Módulo Conversas
- Todas as conversas dos números conectados, com filtros: **Abertas, Não lidas, Pendentes, Minhas, Resolvidas**, por número e pesquisa.
- Abre a conversa com as mensagens em balões, **áudios, fotos, vídeos e arquivos**. Os áudios do WhatsApp são convertidos no servidor para tocar no iPhone.
- **Responder por ali mesmo**: a mensagem sai em nome do atendente logado (texto).
- Ações: assumir, marcar como pendência (com anotação), adiar, "não é pendência", resolver/reabrir, ignorar contato.
- **Respostas rápidas**: toque no raio ou digite `/` e o atalho. São as "respostas prontas" do Chatwoot; dá para criar e apagar pelo painel. `{{contact.name}}` vira o primeiro nome do cliente.
- **Nota interna**: anotação que só a equipe vê (não vai para o WhatsApp).
- **Hora real das mensagens**: o Chatwoot guarda a hora em que a mensagem chegou a ele; se um número fica desconectado e sincroniza depois, mensagens de dias atrás entrariam como "de hoje". O painel consulta a hora original do WhatsApp (guardada pela Evolution) e usa essa hora na conversa, na lista, no "aguardando há" e nas pendências. A mensagem que entrou depois ganha o aviso "chegou ao sistema ...".
- **Nome dos contatos**: quem aparece só com o número (ou ponto, ou emojis) ganha nome sozinho, a cada 3 minutos. O painel procura na agenda dos celulares conectados, depois no cadastro externo (arquivo `nomes-externos.json` na pasta de dados, no formato `{ "41999998888": "Nome" }`) e por fim no nome de perfil do WhatsApp. Nunca troca um nome que já existe. Também dá para mudar à mão em Ações → "Renomear contato".
- **IA do WhatsApp**: a lista mostra "IA atendendo" quando a última resposta foi do assistente virtual, tem o filtro "Com a IA", e a conversa vira pendência urgente "IA chamou a equipe" quando a IA diz que vai passar para uma pessoa e ninguém assume.
- **Fixar conversas**: até 6 ficam no topo da lista, para toda a equipe (ação *Fixar conversa*). Ao resolver a conversa, a vaga é liberada.
- No computador, a lista e a conversa ficam lado a lado.

## Módulo Pendências
- **Agora**: um cartão por cliente que está esperando, com o **resumo do que ele espera**, o **próximo passo sugerido**, a urgência, há quanto tempo e quem é o responsável. Ordenado por urgência.
- **Verificações**: de hora em hora, das 8h às 18h (segunda a sábado). A aba mostra uma lista só: os clientes que já passaram por alguma verificação e **continuam aguardando**, com desde quando e por quantas verificações já passaram. Dá para selecionar e gerar o relatório para a recepção.
- **Indicadores**: totais, por situação, por responsável, por número e o pico dos últimos 7 dias.

### Como a pendência é decidida
Com uma chave de IA no `.env` (`GEMINI_API_KEY`, do Google, ou `ANTHROPIC_API_KEY`, do Claude), **a IA lê o contexto da conversa** e decide se a "bola está com a equipe":
- **Pediu atendente**: o cliente quer uma pessoa e nenhum humano respondeu.
- **Retorno prometido**: a equipe disse que ia ver, calcular, enviar ou retornar (com qualquer frase) e ainda não entregou.
- **Sem resposta**: pergunta, pedido, reclamação, áudio ou foto sem resposta útil.
- **Não é pendência**: cliente só agradeceu, equipe está esperando o cliente, oferta de fornecedor, propaganda.

Cada conversa só é reanalisada quando chega mensagem nova (o resultado fica guardado), e há um limite por varredura (`AI_MAX_POR_VARREDURA`). Sem a chave, ou se a IA falhar, o painel usa **regras por palavra-chave**. O conteúdo das conversas analisadas é enviado à API do serviço escolhido (Google ou Anthropic). No plano gratuito do Gemini o Google pode usar esse conteúdo para melhorar os produtos dele; no plano pago, não. No Gemini os pedidos vão um de cada vez, com intervalo, para caber no limite por minuto; ao bater o limite do dia o painel segue pelas regras e tenta de novo depois.

Por cima da análise entram as **marcações da equipe**:
- **Marcar como pendência**: fica na lista até alguém concluir, com a anotação do que falta.
- **Adiar** (1h, 3h, até amanhã 8:30): some da lista e volta sozinha.
- **Não é pendência**: sai da lista até chegar mensagem nova daquele cliente.

**Fora da análise:** grupos (sempre), **contatos ignorados** (*Ajustes → Contatos ignorados*) e conversas com a etiqueta **`ignorar-pendencia`** no Chatwoot.

Alertas no celular: nas verificações, quando alguém pede atendente e quando um retorno prometido passa de 2 horas. As conversas pendentes também ganham a etiqueta **`pendencia`** no Chatwoot.

Os atendentes entram no painel com o **mesmo e-mail e senha do Chatwoot**.

Os números de WhatsApp são conectados **por QR Code direto no app** (*Ajustes → Números de WhatsApp*), usando a **Evolution API**, que já vem no `docker-compose.yml`. Cada número vira uma caixa de entrada no Chatwoot, e as respostas saem para o cliente com o nome do atendente.

> ⚠️ A conexão por QR Code **não é a API oficial** do WhatsApp. Funciona como o WhatsApp Web e pode levar a bloqueio do número, principalmente se mandar muitas mensagens para quem não tem seu contato. Use para atendimento (responder quem te chama), evite disparos em massa, e **não conecte por QR o número verificado com IA da Meta**.

---

## 1. Testar no computador (sem Chatwoot)

```bash
npm install
npm run demo          # abre em http://localhost:3100 com conversas fictícias
```

Qualquer e-mail e senha entram no modo demonstração.

## 2. Instalar no VPS da Hostinger

Pré-requisito: VPS (KVM 2 ou maior, 8 GB de RAM) com o Chatwoot já rodando, por exemplo com o modelo **"Ubuntu 24.04 with Chatwoot"**. Esse modelo deixa o Chatwoot em `/root/chatwoot`.

**Antes de começar, no Chatwoot:**
1. Crie sua conta de administrador e entre.
2. Em *Configurações → Agentes*, crie um usuário **"Celular"** com papel **Administrador** (pode usar um e-mail seu com `+celular`, ex.: `voce+celular@gmail.com`). Entre com ele uma vez e copie o **Token de acesso** (foto → *Configurações do perfil*). Mensagens enviadas direto pelo celular vão aparecer com o nome "Celular".
3. Copie também o token do **seu** usuário administrador.

### 2.1 Copiar o projeto para o servidor

No painel da Hostinger, abra o **Terminal do navegador** do VPS (ou use SSH) e rode:

```bash
cd /opt
git clone -b claude/dreamy-ramanujan-6uzw0g https://github.com/pietrouww/roleta-oscar.git painel-src
cp -r painel-src/painel-whatsapp /opt/painel-whatsapp
cd /opt/painel-whatsapp
cp .env.example .env
nano .env
```

> Se o repositório for privado, o `git clone` vai pedir usuário e um *token* do GitHub (não a senha). Outra opção é baixar o ZIP do projeto no GitHub e enviar pelo gerenciador de arquivos.

### 2.2 Preencher o `.env`

| Campo | Onde pegar |
|---|---|
| `CHATWOOT_URL` / `CHATWOOT_PUBLIC_URL` | Endereço do seu Chatwoot (ex.: `https://atendimento.suaempresa.com.br`) |
| `CHATWOOT_ACCOUNT_ID` | Número que aparece na URL do Chatwoot: `.../app/accounts/`**`1`**`/...` |
| `CHATWOOT_API_TOKEN` | Token do **seu** usuário administrador (foto → *Configurações do perfil* → *Token de acesso*) |
| `CHATWOOT_TOKEN_CELULAR` | Token do usuário **"Celular"** criado acima |
| `EVOLUTION_API_KEY` | Rode `openssl rand -hex 24` e cole o resultado |
| `EVOLUTION_DB_PASSWORD` | Rode `openssl rand -hex 16` e cole o resultado |
| `EVOLUTION_PUBLIC_URL` / `EVOLUTION_DOMINIO` | Subdomínio da Evolution, ex.: `https://evolution.suaempresa.com.br` / `evolution.suaempresa.com.br` |
| `SESSION_SECRET` | Rode `openssl rand -hex 32` e cole o resultado |
| `VAPID_SUBJECT` | `mailto:` + um e-mail seu (usado pelas notificações) |
| `PAINEL_DOMINIO` | Subdomínio do painel, ex.: `painel.suaempresa.com.br` |

Salve com `Ctrl+O`, `Enter`, `Ctrl+X`.

### 2.3 Apontar o subdomínio

No DNS do seu domínio (na Hostinger: *Domínios → DNS*), crie dois registros **A** apontando para o **IP do VPS**:

| Nome | Para quê |
|---|---|
| `painel` | O app dos atendentes |
| `evolution` | A Evolution API (o Chatwoot usa esse endereço para mandar as respostas ao WhatsApp) |

### 2.4 Subir o painel e a Evolution API

As notificações do iPhone **exigem HTTPS**. Antes, veja se as portas 80/443 já estão em uso (o Chatwoot pode já ter um proxy):

```bash
sudo ss -ltnp | grep -E ':(80|443) '
```

**A) Portas 80/443 livres.** Use o Caddy incluído, que gera o certificado HTTPS sozinho:

```bash
docker compose --profile https up -d --build
```

**B) Portas já usadas por um Nginx no servidor.** Suba sem o Caddy e acrescente dois sites no Nginx:

```bash
docker compose up -d --build
```

```nginx
server {
    server_name painel.suaempresa.com.br;
    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```nginx
server {
    server_name evolution.suaempresa.com.br;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Depois rode `sudo certbot --nginx -d painel.suaempresa.com.br -d evolution.suaempresa.com.br` para o HTTPS.

**C) Portas usadas pelo Traefik ou por outro proxy em Docker.** Suba com `docker compose up -d --build` e crie no proxy existente duas rotas: `painel.…` → `http://127.0.0.1:3100` e `evolution.…` → `http://127.0.0.1:8080`.

Conferir se está no ar:

```bash
docker compose logs -f painel      # deve mostrar "Painel de pendências rodando na porta 3100"
curl http://127.0.0.1:3100/health  # {"ok":true,...}
docker compose logs -f evolution   # a Evolution API deve subir sem erros de banco
curl https://evolution.suaempresa.com.br   # deve responder (mensagem de boas-vindas da Evolution)
```

### 2.5 Pendências dentro do Chatwoot (automático)

Ao iniciar, o painel prepara o Chatwoot sozinho (desligue com `CHATWOOT_SETUP=false`):

- **Etiqueta `pendencia`** (vermelha): aparece na própria conversa, na lista de conversas do Chatwoot (no computador e no celular), do jeito das etiquetas do WhatsApp Business. Entra e sai sozinha. Não fica no menu lateral.
- **Aba "Pendências" em cada conversa**: cadastra o painel como *Dashboard App* (precisa de `PAINEL_PUBLIC_URL`). Dentro de qualquer conversa aparece a aba **Pendências** com a lista completa e um aviso dizendo se **aquela conversa** está pendente.

> O painel e o Chatwoot precisam estar no **mesmo domínio** (ex.: `atendimento.efiscus.com.br` e `pendencias.efiscus.com.br`) para o login funcionar dentro da aba. Na primeira vez, cada atendente entra com o e-mail e a senha do Chatwoot dentro da própria aba.

### 2.6 Instalar no iPhone de cada atendente

1. Abra `https://painel.suaempresa.com.br` no **Safari**.
2. Toque em **Compartilhar → Adicionar à Tela de Início**.
3. Abra pelo ícone, entre com o login do Chatwoot.
4. Vá em **Ajustes → Ativar notificações** e toque em **Enviar teste**.

> As notificações no iPhone precisam do iOS 16.4 ou mais novo e do app aberto pelo ícone da Tela de Início.

### 2.7 Conectar os números por QR Code

1. Num computador ou outro celular, abra o painel e entre com um usuário **administrador** do Chatwoot.
2. Vá em **Ajustes → Números de WhatsApp → Conectar novo número** e dê um nome (ex.: `Comercial`).
3. Aparece o QR Code. No celular do número: **WhatsApp Business → Configurações → Aparelhos conectados → Conectar um aparelho** e aponte para o código.
   - Se o painel estiver aberto no **mesmo celular** do número, use *Conectar com número de telefone*: o painel mostra um código de 8 letras para digitar no WhatsApp.
4. Em alguns segundos aparece **"Número conectado!"**. No Chatwoot surge uma caixa de entrada com o mesmo nome.
5. Repita para o segundo número.
6. No Chatwoot, em *Configurações → Caixas de entrada → (a caixa nova) → Colaboradores*, adicione os atendentes que vão responder por ela.

O celular continua funcionando normalmente. Ele só precisa entrar na internet de vez em quando (pelo menos a cada 14 dias) para a conexão não cair.

## 3. Nome do atendente na mensagem para o cliente

Com a conexão por QR Code isso **já é automático**: quando a Ana responde pelo Chatwoot, o cliente recebe

```
*Ana Souza:*
Bom dia! Temos sim.
```

Não ative também a "Assinatura de mensagem" do Chatwoot, senão o nome sai duas vezes. Se um dia migrar para a API oficial, aí sim use a assinatura do Chatwoot (foto → *Configurações do perfil* → **Assinatura de mensagem**).

## 4. Selo IA e números com IA da Meta

- Nos números conectados por QR Code, o que alguém mandar **direto pelo celular** aparece no Chatwoot como enviado pelo usuário **"Celular"** e conta como resposta humana.

- Em `AI_DETECTION=sem_usuario` (padrão), toda resposta que **não** saiu de um atendente do Chatwoot recebe o selo **IA**: a IA da Meta, robôs (Agent Bot) e automações.
- Se a equipe também responder **pelo app do celular** nesse número, essas respostas também ganham o selo IA. Nesse caso use `AI_DETECTION=assinatura` e `AI_SIGNATURE_REGEX` com um trecho que só a IA escreve (ex.: `assistente virtual`). As outras respostas fora do Chatwoot aparecem como **Celular**.
- **Importante:** confirme com a Meta que o número verificado mantém o **selo Meta Verified** e a **IA** ao ser conectado à API em modo coexistência *antes* de conectá-lo.

## 5. Ajustes finos (`.env`)

| Variável | Padrão | O que faz |
|---|---|---|
| `CHECK_TIMES` | `08:00-18:00/60` | Horários das verificações. Faixa com intervalo em minutos (`08:00-18:00/60` = de hora em hora) ou horários soltos (`08:30,12:00,17:00`) |
| `CHECK_DAYS` | `1-6` | Dias (1=segunda … 6=sábado) |
| `WAIT_MIN_MINUTES` | `15` | Tempo para "sem resposta" virar pendência |
| `PROMISE_MIN_MINUTES` | `30` | Tempo para "vou verificar" sem retorno virar pendência |
| `PROMISE_ALERT_MINUTES` | `120` | Alerta imediato quando o retorno prometido atrasa |
| `PROMISE_EXTRA_TERMS` | – | Frases extras de promessa, separadas por vírgula (ex.: `vou orçar,te mando o orçamento`) |
| `ATTENDANT_EXTRA_TERMS` | – | Frases extras de pedido de atendente |
| `LIVE_INTERVAL_MINUTES` | `5` | Intervalo dos alertas imediatos |
| `LIVE_ALERT_WINDOW` | `07:00-19:00` | Horário em que os alertas imediatos são enviados |
| `INBOX_IDS` | todas | Monitorar só algumas caixas de entrada |

Depois de mudar o `.env`: `docker compose up -d`.

## 6. Atualizar, backup e problemas comuns

```bash
cd /opt/painel-src && git pull && cp -r painel-whatsapp/. /opt/painel-whatsapp/
cd /opt/painel-whatsapp && docker compose up -d --build
```

- **Backup**: a pasta `data/` guarda o histórico das verificações, as inscrições de notificação e as chaves. Copie essa pasta.
- **"Falha ao consultar o Chatwoot"**: confira `CHATWOOT_URL`, `CHATWOOT_ACCOUNT_ID` e se o token é de um administrador (`docker compose logs painel`).
- **Login não funciona**: se o usuário usa verificação em duas etapas no Chatwoot, o login direto pode ser recusado.
- **Verificação "não executada"**: o servidor estava desligado no horário.
- **"Evolution API não configurada"**: falta `EVOLUTION_API_KEY` no `.env`.
- **QR Code não aparece ou não conecta**: veja `docker compose logs evolution`. O WhatsApp muda com frequência; atualize a versão da imagem `evoapicloud/evolution-api` no `docker-compose.yml` para a mais recente e rode `docker compose up -d`.
- **Mensagens do cliente não chegam no Chatwoot**: confira `CHATWOOT_TOKEN_CELULAR`, `CHATWOOT_ACCOUNT_ID` e se a Evolution consegue abrir o endereço do Chatwoot (`docker compose exec evolution wget -qO- $CHATWOOT_URL`).
- **Respostas do Chatwoot não chegam no cliente**: o Chatwoot precisa abrir `EVOLUTION_PUBLIC_URL`. Teste no navegador `https://evolution.suaempresa.com.br`.
- **Número desconectou sozinho**: em *Ajustes → Números de WhatsApp*, toque em **Conectar** e leia o QR Code de novo.

## Estrutura

```
src/classifier.js   regras de pendência (frases de promessa e de pedido de atendente)
src/chatwoot.js     comunicação com a API do Chatwoot
src/ia.js           análise inteligente das conversas (Claude)
src/pendencias.js   varredura das conversas, IA ou regras, marcações da equipe e etiqueta "pendencia"
src/midia.js        áudios, fotos e arquivos (cache e conversão de áudio)
src/scheduler.js    verificações de hora em hora, acompanhamento do que continua pendente e alertas imediatos
src/push.js         notificações no celular
src/evolution.js    conexão dos números por QR Code (Evolution API)
public/             app (PWA) que roda no iPhone
test/               testes (npm test)
```
