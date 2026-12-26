# DOMAIN: SAM Barber

Regras do negócio da barbearia. Aprovado em 17/12/2026. É a fonte da verdade para banco, servidor e telas.

**R** é regra aprovada. Os testes citam o número, que nunca é reaproveitado.

## 1. Palavras do negócio

| Termo | Significado | No código |
|---|---|---|
| Serviço | O que a barbearia oferece, com duração e preço | `Service` |
| Barbeiro | Quem atende | `Barber` |
| Expediente | Dias e horas em que o barbeiro trabalha toda semana | `WorkingHours` |
| Jornada | Dias da semana com o mesmo horário. É só um jeito de preencher o expediente, que é guardado por dia | `shift` |
| Folga | Período em que o barbeiro não atende | `TimeOff` |
| Agendamento | Reserva de um serviço com um barbeiro, num horário | `Appointment` |
| Cliente | Quem agenda, com ou sem conta | `customer` |
| Conta | Cadastro opcional do cliente | `CustomerAccount` |
| Código | 6 dígitos que provam que o celular ou o e-mail é da pessoa | `VerificationCode` |
| Falta | O cliente não apareceu | `no_show` |
| Link de cancelamento | Endereço secreto que abre um único agendamento | `cancelToken` |
| Aviso | Mensagem enviada ao cliente | `Notification` |

## 2. Pessoas e permissões

| Ação | Cliente | Barbeiro | Admin |
|---|---|---|---|
| Cadastrar serviços, barbeiros, expedientes e folgas | Não | Não | Sim |
| Agendar | Sim | Sim, na própria agenda (R15) | Sim |
| Ver agenda | Só os próprios agendamentos, pelo link ou com código | Só a própria | Todas |
| Cancelar | Pelo link ou com código, dentro do prazo | Só os da própria agenda (R15), com motivo | Sim, com motivo |
| Marcar conclusão ou falta | Não | Só na própria agenda (R15) | Sim |
| Corrigir conclusão ou falta | Não | Não | Sim |

## 3. Regras

### Base

- **R1.** O admin cadastra serviços com duração e preço.
- **R2.** O admin cadastra barbeiros, com expediente e folgas.
- **R3.** O cliente escolhe serviço, barbeiro e horário livre, e agenda sem criar conta.
- **R4.** Nome, sobrenome e celular são obrigatórios para agendar.
- **R5.** Dois agendamentos ativos do mesmo barbeiro nunca ocupam o mesmo horário, nem em parte.
- **R6.** O cliente cancela pelo link até 2 horas antes do horário. Faltando exatamente 2 horas, ainda pode.
- **R7.** Uma folga é cadastrada com pelo menos 2 semanas (14 dias) de antecedência.
- **R8.** Ao cadastrar a folga, os agendamentos daquele período são cancelados e os clientes, avisados.
- **R9.** Admin e barbeiro também agendam, cancelam e registram falta.
- **R10.** O barbeiro informa o motivo quando cancela.
- **R11.** O agendamento atendido é marcado como concluído.
- **R12.** O admin vê todas as agendas; o barbeiro vê só a dele.
- **R13.** O cliente recebe o link de cancelamento e os avisos pelo WhatsApp.

### Complementares

- **R14.** E-mail é um campo opcional do agendamento. Se preenchido, o aviso também vai por e-mail.
- **R15.** O barbeiro só age na própria agenda.
- **R16.** Imprevisto com menos de 2 semanas não é folga: barbeiro ou admin cancela cada agendamento, com motivo.
- **R17.** O admin também informa o motivo quando cancela.
- **R18.** O motivo é interno. O cliente recebe só o aviso de cancelamento e o convite para remarcar, porque o texto pode ter algo pessoal.
- **R19.** O cliente agenda para até 30 dias à frente.
- **R20.** Quem agenda com menos de 2 horas de antecedência é avisado, antes de confirmar, de que não poderá cancelar pelo link.
- **R21.** Passado o prazo, o link mostra o agendamento e o telefone da barbearia, sem o botão de cancelar.
- **R22.** Conclusão e falta só podem ser marcadas depois do horário de início.
- **R23.** Cada agendamento tem um serviço, e todo barbeiro faz todos os serviços.
- **R24.** Os horários são oferecidos de 15 em 15 minutos, e o serviço inteiro precisa caber no expediente.
- **R25.** O agendamento guarda nome, duração e preço do serviço no momento da reserva. Mudança posterior não o altera.
- **R26.** Mudar o expediente não cancela o que já está marcado; o sistema mostra ao admin os agendamentos que ficaram fora.
- **R27.** Serviço ou barbeiro com histórico é desativado, não apagado. Um barbeiro com agendamentos futuros não pode ser desativado.
- **R28.** Um celular pode ter no máximo 2 agendamentos futuros feitos pelo site.
- **R29.** Todos os horários seguem o fuso de São Paulo.
- **R30.** Falha no envio do aviso não desfaz o agendamento nem o cancelamento. A falha fica visível ao admin.
- **R35.** Só o admin corrige uma conclusão ou falta marcada por engano, e fica registrado quem mudou e quando.
- **R49.** O nome do serviço é único, sem diferenciar maiúsculas de minúsculas, inclusive entre os desativados.
- **R50.** A duração do serviço é um múltiplo de 15 minutos.
- **R51.** Serviço nunca é excluído, com ou sem histórico: só desativado e reativado.
- **R52.** O expediente é semanal. Cada dia tem até 2 períodos, para permitir um intervalo. Os horários são múltiplos de 15 minutos, o fim é depois do início, os períodos do mesmo dia não se sobrepõem e nenhum passa da meia-noite. Dia sem período é dia sem atendimento.
- **R53.** O nome do barbeiro é único, sem diferenciar maiúsculas de minúsculas, inclusive entre os desativados.
- **R54.** O acesso do barbeiro é opcional e criado pelo admin, com o e-mail do barbeiro. O sistema gera uma senha provisória, mostrada uma única vez, e o barbeiro só usa a área interna depois de trocá-la. O admin pode corrigir o e-mail e gerar outra senha provisória, e as duas ações encerram as sessões do barbeiro. Senha nova tem pelo menos 12 caracteres.
- **R55.** Barbeiro nunca é excluído, só desativado e reativado. Desativado, ele perde o acesso na hora. Reativado, volta a entrar com a mesma senha.
- **R56.** A duração de um serviço é de no máximo 8 horas.
- **R58.** O site só oferece horários que ainda não começaram. Um horário igual ao minuto atual já não aparece.
- **R59.** Os 30 dias de R19 contam em datas de São Paulo: de hoje até hoje mais 30, os dois incluídos.
- **R60.** O serviço cabe inteiro dentro de um período do expediente e não atravessa o intervalo. Dois períodos encostados (um termina às 12:00 e o outro começa às 12:00) contam como um só.
- **R61.** O cliente só vê serviços ativos e barbeiros ativos com pelo menos um período de expediente. Do barbeiro, a parte pública mostra apenas nome e dias de atendimento.
- **R62.** Ao confirmar, o sistema confere tudo de novo: serviço e barbeiro ativos, prazo, expediente e horário livre. O que o cliente viu na tela não vale como prova.
- **R63.** Se o preço ou a duração do serviço mudou depois que o cliente viu o resumo, o sistema não agenda: mostra os valores novos e pede outra confirmação.
- **R64.** Repetir o mesmo envio, por clique duplo ou queda de conexão, não cria outro agendamento: o cliente recebe a mesma confirmação.
- **R65.** O limite de R28 conta só agendamentos com estado "Agendado" que ainda não começaram. Cancelado não conta.
- **R68.** Abrir o link nunca cancela. O cancelamento pede uma confirmação e não pode ser desfeito: para voltar atrás, o cliente agenda de novo.
- **R69.** O prazo de R6 é conferido pelo relógio do sistema quando o pedido de cancelamento chega, e não quando a página foi aberta.
- **R70.** Quando o próprio cliente cancela, nenhum aviso é enviado: o resultado aparece na tela.
- **R72.** A agenda mostra um dia por vez, passado ou futuro, e abre no dia de hoje. O admin vê os barbeiros ativos e também o desativado que tem agendamento naquele dia.
- **R73.** "Aguardando resultado" não é um estado: é um lembrete para o agendamento que ainda está "Agendado" e cujo horário já terminou.
- **R74.** Os agendamentos cancelados não ocupam lugar na agenda. Eles aparecem numa lista à parte, "Cancelados neste dia".
- **R75.** Para o barbeiro, o agendamento de outro barbeiro e o que não existe têm a mesma resposta.
- **R77.** A equipe cancela enquanto o agendamento estiver "Agendado", sem prazo mínimo e também depois do horário. O prazo de 2 horas vale só para o cliente.
- **R78.** O motivo do cancelamento tem de 1 a 500 caracteres. Ele aparece no detalhe do agendamento, só para o admin e para o barbeiro daquela agenda.
- **R79.** Conclusão e falta podem ser marcadas a partir do instante de início, conferido pelo relógio do sistema quando o pedido chega.
- **R80.** Repetir a mesma ação não muda nada nem gera outro aviso, e vale o primeiro motivo. Se o estado mudou em outra tela, o sistema não aplica a ação: mostra o estado atual.
- **R81.** A equipe agenda nos mesmos horários que o site oferece ao cliente, e com os mesmos dados obrigatórios. O barbeiro agenda só para si; o admin, para qualquer barbeiro ativo.
- **R82.** O limite de R28 não vale para a equipe, e o que ela agenda não conta para o limite do cliente.
- **R83.** O link de um agendamento feito pela equipe vai só na mensagem ao cliente. A equipe não o vê, porque cancelar por ele não registraria motivo nem quem cancelou.
- **R84.** A tela "Avisos" é só do admin. Ela lista os avisos do mais novo para o mais antigo, com um filtro para ver só os que falharam. Não mostra o link, o motivo nem dado completo do cliente.
- **R85.** Só o admin cadastra folga, e só para barbeiro ativo. A folga é de dias inteiros seguidos, no máximo 90, ou de um período dentro de um só dia, com horários múltiplos de 15 minutos e fim depois do início. Ela começa no máximo 365 dias à frente.
- **R86.** Os 14 dias de R7 contam em datas de São Paulo: a folga pode começar a partir de hoje mais 14.
- **R87.** Duas folgas do mesmo barbeiro não se sobrepõem, nem em parte. O fim de uma pode ser o começo da outra.
- **R88.** Antes de cadastrar, o admin vê os agendamentos que serão cancelados e confirma. São os "Agendado" que ocupam qualquer parte do período. Se surgir outro depois disso, nada é gravado, e o sistema mostra a lista nova e pede outra confirmação. O motivo gravado é "Folga do barbeiro".
- **R89.** O admin pode remover uma folga que ainda não começou. Os horários voltam a ser oferecidos, mas os agendamentos cancelados continuam cancelados. Folga não é editada: remove e cadastra outra, com os mesmos 14 dias.
- **R90.** Nenhum horário que ocupe parte de uma folga é oferecido, nem ao cliente nem à equipe. O cliente não fica sabendo que é folga.
- **R91.** Um agendamento futuro fica "fora do expediente" quando não cabe inteiro em um período do expediente atual, seguindo R60. O admin vê a lista ao salvar o expediente e, enquanto houver algum, na página do barbeiro. Só o estado "Agendado" conta.
- **R92.** A folga aparece na agenda do dia, para o admin e para o próprio barbeiro. O barbeiro só vê: não cadastra nem remove.

### Acesso do cliente

- **R36.** O site nunca mostra agendamentos só com o número do celular. Sempre pede um código.
- **R37.** O cliente entra com o celular e um código de 6 dígitos, enviado pelo WhatsApp. Não existe senha de cliente.
- **R38.** O código vale 5 minutos, funciona uma vez e aceita até 5 tentativas. Cada contato recebe no máximo 5 códigos por hora, com 1 minuto entre eles.
- **R39.** A resposta ao pedir o código é a mesma, tenha o contato agendamentos ou conta, ou não.
- **R40.** Sem conta, o código abre só os agendamentos futuros daquele celular, para ver ou cancelar no prazo de R6. O acesso dura 30 minutos.
- **R41.** Depois de validar o código, o cliente pode criar a conta com nome, sobrenome e e-mail opcional. Ele fica conectado por 30 dias, e os dados já vêm preenchidos ao agendar.
- **R42.** A conta mostra os agendamentos futuros e o histórico a partir da criação dela, com os filtros Próximos, Anteriores e Cancelados. O histórico de antes não aparece, porque o número pode ter sido de outra pessoa.
- **R43.** O cliente pode excluir a conta. Os agendamentos futuros continuam válidos e acessíveis pelo link.
- **R44.** A conta de cliente nunca dá acesso à área interna.
- **R46.** A conta tem identidade própria. Trocar o celular ou o e-mail não cria outra conta nem perde o histórico.
- **R47.** O e-mail confirmado por código também serve para entrar e recuperar a conta. E-mail não confirmado não serve.
- **R48.** Trocar o celular da conta exige um código no número novo e outro no número antigo ou no e-mail confirmado.
- **R93.** Vale só o último código pedido: um novo invalida o anterior. Código errado, vencido, já usado ou sem tentativas tem a mesma resposta.
- **R94.** Sem conta, a lista mostra os agendamentos com estado "Agendado" que ainda não começaram, daquele celular, tenham sido feitos pelo site ou pela equipe. Nome, celular e e-mail não aparecem.
- **R95.** Os 30 minutos de R40 contam da validação do código e não se renovam com o uso. "Sair" encerra o acesso na hora.
- **R96.** Para o cliente, o agendamento de outro celular e o que não existe têm a mesma resposta.
- **R97.** Cada celular tem no máximo uma conta. Quem valida o código de um celular que tem conta entra nela, por 30 dias contados da entrada, sem renovar com o uso. "Sair" encerra só aquele aparelho.
- **R98.** Ao ser criada, a conta recebe os agendamentos daquele celular com estado "Agendado" que ainda não começaram. Depois, recebe todo agendamento novo com o celular dela, feito pelo site ou pela equipe, com ou sem entrar na conta.
- **R99.** "Próximos" são os "Agendado" que ainda não começaram. "Anteriores" são os que já começaram e não foram cancelados; o que ainda não teve resultado aparece sem estado. "Cancelados" são os cancelados pelo cliente ou pela barbearia.
- **R100.** Quem agenda conectado usa sempre o celular da conta. Nome e e-mail vêm preenchidos e podem ser mudados só naquele agendamento, sem alterar a conta.
- **R101.** Ao trocar o celular da conta, os agendamentos dela que ainda não começaram e estão "Agendado" passam para o número novo, e os do número novo entram na conta. Os outros aparelhos são desconectados. Número que já tem conta é recusado. Passar do limite de R28 com a troca não cancela nada.
- **R102.** O e-mail da conta só é trocado depois de confirmado por código. Um e-mail confirmado pertence a uma única conta; e-mail não confirmado não reserva o endereço.
- **R103.** Excluir a conta apaga nome, sobrenome, celular e e-mail dela e desconecta todos os aparelhos. Os agendamentos continuam na agenda da barbearia, como foram feitos. Criar outra conta depois não traz o histórico de volta.
- **R104.** Um código serve só para o que foi pedido (entrar, confirmar e-mail ou trocar de número), e só para a conta que pediu. Os limites de R38 contam todos os códigos daquele contato, juntos.

### Só para a demo pública

- **R31.** O visitante entra na área interna por dois botões, "Ver como admin" e "Ver como barbeiro", sem senha.
- **R32.** Os avisos são simulados: o sistema mostra a mensagem que seria enviada, sem enviar nada.
- **R33.** O formulário já vem com dados fictícios e pede para não usar dados reais. Na área interna, sobrenome e celular aparecem mascarados, porque qualquer visitante pode entrar nela.
- **R34.** Todos os dados voltam ao exemplo inicial uma vez por dia.
- **R45.** O código aparece na tela, marcado como simulado. Por isso, agendamento, busca e conta só aceitam celulares de uma faixa de exemplo, e nenhum número real é guardado.
- **R66.** O celular do formulário só é aceito de (11) 90000-0000 a (11) 90000-9999, e cada visita recebe um número sorteado nessa faixa.
- **R67.** O e-mail, se preenchido, só é aceito com final `@example.com`, domínio reservado para exemplos.
- **R71.** O telefone da barbearia é de exemplo, (11) 90000-0001. Ele aparece só como texto, sem link para ligar, porque a faixa ainda não foi confirmada na Anatel.
- **R76.** A máscara de R33 mostra a primeira palavra do nome, a inicial do sobrenome e os dois últimos números do celular: "Pessoa E•••" e "(11) 9••••-••00". A quantidade de pontos é fixa. Ela é aplicada no servidor, e o dado completo nunca chega ao navegador. O e-mail não aparece.
- **R105.** O modo demo só existe quando uma variável de ambiente o liga. Desligado: os botões de R31 não aparecem, quem entrou por eles perde o acesso na hora, o código de entrada do cliente nunca aparece na tela, o pedido de código responde que a entrada não está disponível, e a limpeza de R34 não roda.
- **R106.** Os botões de R31 usam dois usuários próprios da demo, um admin e um barbeiro, o Caio. Eles não têm senha e nunca recebem uma, nem do admin de verdade. O acesso dura 2 horas, sem renovar com o uso. O admin de verdade continua entrando com e-mail e senha, e não é um usuário da demo.
- **R107.** O visitante da demo usa a agenda, os avisos e as folgas como o papel dele permite. Serviços, barbeiros, expediente e acessos ele só vê: não cria, não altera, não ativa nem desativa. Também não troca senha. Assim, nenhum texto escrito por um visitante aparece na parte pública do site.
- **R108.** No modo demo, cada visitante faz por dia no máximo 10 agendamentos pelo site, 20 pela área interna e 30 pedidos de código. Visitante é o endereço de rede de onde vem o pedido; por isso, pessoas na mesma rede dividem o limite. O dia é o de São Paulo. Repetir o mesmo envio (R64) não conta outra vez. O admin de verdade não tem esse limite.
- **R109.** A limpeza de R34 roda uma vez por dia, entre 4h e 5h de São Paulo. Ela apaga agendamentos, avisos, folgas, serviços, barbeiros, acessos de barbeiro, contas de clientes, códigos, acessos e contagens, e grava o exemplo de novo. Ficam só os admins de verdade, com a senha deles. É tudo ou nada: se falhar no meio, os dados de antes continuam. Repetir não muda o resultado.
- **R110.** O exemplo tem quatro serviços, três barbeiros e agendamentos de 7 dias antes até 13 dias depois do dia da limpeza, com todos os estados, uma folga futura e avisos. Tudo nele respeita as regras de um dado real, com nomes, celulares e e-mails de exemplo. Os celulares de (11) 90000-0000 a (11) 90000-0099 são do exemplo e da barbearia, e nunca são sorteados para um visitante.
- **R111.** O sistema não guarda o IP nem o navegador na sessão. O limite de R108 guarda só um valor derivado do endereço com uma chave secreta, que não permite voltar a ele sem a chave. O limite de tentativas de login usa o endereço, e a limpeza diária o apaga.
- **R112.** A limpeza só roda num banco preparado para a demo por um comando próprio, dado por uma pessoa. Ligar a variável de R105 num banco comum não apaga nada.

## 4. Estados do agendamento

| De | Para | Quem causa | Efeito |
|---|---|---|---|
| — | Agendado | Cliente, barbeiro ou admin | Ocupa o horário e envia o link |
| Agendado | Cancelado pelo cliente | Cliente, até 2 horas antes | Libera o horário |
| Agendado | Cancelado pela barbearia | Barbeiro, admin ou folga | Libera o horário, guarda o motivo e avisa o cliente |
| Agendado | Concluído | Barbeiro ou admin | Encerra |
| Agendado | Falta | Barbeiro ou admin | Encerra |
| Concluído | Falta | Admin, para corrigir | Registra quem mudou e quando |
| Falta | Concluído | Admin, para corrigir | Registra quem mudou e quando |

Transição fora da tabela é erro, e o sistema recusa. Repetir o cancelamento não gera um segundo aviso.

## 5. Dados

🔒 marca dado pessoal.

```mermaid
erDiagram
  BARBER ||--o{ WORKING_HOURS : "trabalha em"
  BARBER ||--o{ TIME_OFF : "tem"
  BARBER ||--o{ APPOINTMENT : "atende"
  SERVICE ||--o{ APPOINTMENT : "é reservado em"
  APPOINTMENT ||--o{ NOTIFICATION : "gera"
  APPOINTMENT ||--o{ APPOINTMENT_EVENT : "registra"
  USER |o--o| BARBER : "acessa como"
  VERIFICATION_CODE }o..o{ CUSTOMER_ACCESS : "abre"
  CUSTOMER_ACCOUNT |o--o{ CUSTOMER_ACCESS : "entra por"
  CUSTOMER_ACCOUNT |o--o{ APPOINTMENT : "reúne"

  USER {
    uuid id PK
    text email UK "🔒"
    enum role "admin, barber ou customer"
    boolean must_change_password "senha provisória"
    boolean demo "usuário da demo (R106)"
  }
  CUSTOMER_ACCOUNT {
    uuid id PK
    text first_name "🔒"
    text last_name "🔒"
    text phone UK "🔒"
    text email "🔒 opcional; único entre os confirmados"
    timestamptz email_confirmed_at "opcional"
    timestamptz created_at
  }
  VERIFICATION_CODE {
    uuid id PK
    text contact "🔒 celular ou e-mail"
    text code_hash "HMAC"
    int attempts "de 0 a 5"
    timestamptz created_at
    timestamptz expires_at
    timestamptz used_at "opcional"
  }
  CUSTOMER_ACCESS {
    uuid id PK
    text phone "🔒 sem conta"
    uuid account_id FK "com conta; um dos dois"
    text token_hash UK
    timestamptz created_at
    timestamptz expires_at
  }
  BARBER {
    uuid id PK
    uuid user_id FK "único, opcional"
    text name "🔒"
    boolean active
  }
  SERVICE {
    uuid id PK
    text name
    int duration_minutes "múltiplo de 15, de 15 a 480"
    int price_cents "zero ou mais"
    boolean active
  }
  WORKING_HOURS {
    uuid id PK
    uuid barber_id FK
    int weekday "0 domingo a 6 sábado"
    int position "1 ou 2"
    time starts_at "múltiplo de 15"
    time ends_at "depois do início, múltiplo de 15"
  }
  TIME_OFF {
    uuid id PK
    uuid barber_id FK
    timestamptz starts_at
    timestamptz ends_at "depois do início"
    timestamptz created_at
  }
  APPOINTMENT {
    uuid id PK
    uuid barber_id FK
    uuid service_id FK
    uuid customer_account_id FK "opcional"
    text service_name "cópia"
    int price_cents "cópia"
    timestamptz starts_at
    timestamptz ends_at "depois do início"
    enum status
    text customer_first_name "🔒"
    text customer_last_name "🔒"
    text customer_phone "🔒"
    text customer_email "🔒 opcional"
    text cancel_token_hash UK
    text cancel_reason "opcional; pode ter dado pessoal"
    timestamptz created_at
  }
  APPOINTMENT_EVENT {
    uuid id PK
    uuid appointment_id FK
    enum from_status "vazio na criação"
    enum to_status
    enum actor "customer, barber, admin ou system"
    uuid user_id FK "opcional"
    timestamptz created_at
  }
  DEMO_STATE {
    boolean id PK "no máximo uma linha (R112)"
    timestamptz prepared_at
    timestamptz reset_at "opcional; a última limpeza"
  }
  VISITOR_USAGE {
    text visitor PK "HMAC do endereço (R111)"
    text kind PK "agendamento, agendamento interno ou código"
    date day PK "de São Paulo"
    int count "mais de zero"
  }
  NOTIFICATION {
    uuid id PK
    uuid appointment_id FK
    enum channel "whatsapp ou email"
    enum kind
    enum status
    timestamptz created_at
  }
```

O próprio banco impede a sobreposição de R5, com uma restrição de exclusão por barbeiro e intervalo que ignora os cancelados. O fim de um atendimento pode ser o começo do seguinte.

O banco também impede duas folgas sobrepostas do mesmo barbeiro (R87), com outra restrição de exclusão.

`APPOINTMENT_EVENT` guarda cada mudança de estado, com quem fez e quando.

`DEMO_STATE` é a marca de um banco preparado para a demo: nasce vazia e só o comando de preparo cria a linha (R112). `VISITOR_USAGE` conta o que cada visitante fez no dia, para o limite de R108. As duas não se ligam a nenhuma outra.

`USER` e a sessão seguem o formato do Better Auth, que pode dar outros nomes e colunas, e são só da equipe. `CUSTOMER_ACCOUNT`, `VERIFICATION_CODE` e `CUSTOMER_ACCESS` são tabelas próprias: a conta de cliente não é um usuário do Better Auth, que exige e-mail em todo usuário e guarda o token da sessão em claro. Com tabelas separadas, uma conta de cliente nunca chega à área interna (R44).

## 6. Pendências

| Pendência | Quando resolver |
|---|---|
| Confirmar na Anatel que a faixa (11) 90000-0000 a 90000-9999 não pertence a ninguém. A demo não envia nada a ela | Antes de qualquer envio real |
| Número que muda de dono: quem recebe o número antigo de alguém conseguiria entrar na conta dessa pessoa | Antes de qualquer uso real. Não afeta a demo |
| Por quanto tempo guardar os dados; conferir a LGPD em fonte oficial | Antes de qualquer uso real |
| Se o admin gera outra senha provisória no instante em que o barbeiro troca a dele, pode acabar valendo a senha escolhida pelo barbeiro, ou a provisória sem a troca obrigatória (`mustChangePassword = false`). Caminho seguro: desativar o barbeiro, gerar a senha e reativar | Antes de qualquer uso real |
| O log do próprio Postgres pode guardar a linha recusada por um CHECK, com nome e celular. Conferir a configuração do provedor | Antes de qualquer uso real |
