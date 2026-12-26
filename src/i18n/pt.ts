// Every visible or spoken text lives here, never inside a component.

const weekdays = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const months = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);
const list = new Intl.ListFormat("pt-BR");

// [2, 3, 4, 5, 6] -> "terça a sábado"; [1, 3] -> "segunda e quarta". 0 is Sunday, shown last
function workingDays(days: number[]) {
  const order = days.map((day) => (day + 6) % 7).sort((a, b) => a - b);
  const name = (position: number) => weekdays[(position + 1) % 7];
  const [first, last] = [order[0], order[order.length - 1]];
  if (order.length === 7) return "Todos os dias";
  const inARow = order.length > 2 && last - first === order.length - 1;
  return capitalize(inARow ? `${name(first)} a ${name(last)}` : list.format(order.map(name)));
}

// Dates arrive as "YYYY-MM-DD"
const monthOf = (date: string) => months[Number(date.slice(5, 7)) - 1];

// Dates start sentences with a capital letter, and lose it in the middle of one
const lowerFirst = (text: string) => `${text[0].toLowerCase()}${text.slice(1)}`;

// "Terça, 5 de janeiro"
const longDate = (weekday: number, date: string) =>
  `${capitalize(weekdays[weekday])}, ${Number(date.slice(8))} de ${monthOf(date)}`;

// "Janeiro de 2027", "Janeiro e fevereiro de 2027", "Dezembro de 2026 e janeiro de 2027"
function monthTitle(first: string, last: string) {
  const end = `${monthOf(last)} de ${last.slice(0, 4)}`;
  if (first.slice(0, 7) === last.slice(0, 7)) return capitalize(end);
  const year = first.slice(0, 4) === last.slice(0, 4) ? "" : ` de ${first.slice(0, 4)}`;
  return capitalize(`${monthOf(first)}${year} e ${end}`);
}

export const pt = {
  meta: {
    title: "SAM Barber",
    description: "Agendamento online de uma barbearia fictícia. Site de demonstração.",
  },
  a11y: {
    skipToContent: "Pular para o conteúdo",
  },
  demo: {
    label: "Aviso",
    notice: "Site de demonstração. Esta barbearia não existe.",
  },
  home: {
    navLabel: "Seções",
    menu: "Menu",
    links: { services: "Serviços", barbers: "Barbeiros", place: "Onde fica" },
    mine: "Meus horários",
    book: "Agendar horário",
    // Two sentences, each in its own line (DESIGN.md)
    title: ["Escolha o horário.", "O resto é na cadeira."],
    support: "Marque seu corte em poucos passos, sem criar conta.",
    seeServices: "Ver serviços e preços",
    services: "Serviços e preços",
    noServices: "Nenhum serviço disponível no momento.",
    barbers: "Quem atende",
    days: workingDays, // the same words as /agendar
    how: "Como funciona",
    steps: [
      { title: "Escolha", text: "Serviço, barbeiro e horário." },
      { title: "Confirme", text: "Só nome e celular. Sem criar conta." },
      { title: "Receba o link", text: "Se precisar, cancele por ele até 2 horas antes." },
    ],
    place: "Horário e local",
    hours: "Terça a sexta, das 9h às 20h. Sábado, das 9h às 18h.",
    address: "Rua de exemplo, 100. Endereço fictício.",
    closing: "Agende seu horário",
    footer: "Projeto de portfólio. Nenhum agendamento é real.",
  },
  // R31: the entry of the visitor in the staff area, only in the demo
  demoEntry: {
    line: "Conheça a área da equipe, sem senha.",
    admin: "Ver como admin",
    barber: "Ver como barbeiro",
    failed: "Não foi possível entrar. Tente de novo.",
    ended: "Sua visita à área da equipe acabou. Entre de novo quando quiser.",
  },
  // The entrance of the customer with a code (R37) and what it opens
  customer: {
    entry: {
      metaTitle: "Ver meus horários: SAM Barber",
      title: "Ver meus horários",
      text: "Digite seu celular para receber um código.",
      phone: "Celular",
      phoneHint: "Use o celular do agendamento. Nesta demonstração, ele começa com (11) 90000.",
      send: "Receber código",
      sending: "Enviando…",
      codeTitle: "Digite o código",
      codeText: "Se o número estiver certo, o código chega pelo WhatsApp em instantes.",
      message: (code: string) => `Seu código da SAM Barber é ${code}. Ele vale por 5 minutos.`,
      code: "Código",
      enter: "Entrar",
      entering: "Entrando…",
      again: "Pedir outro código",
      againIn: "Pedir outro código em",
      wrong: "O código não confere ou já venceu. Confira os números ou peça outro.",
      wait: (n: number) =>
        `Aguarde ${n} ${n === 1 ? "segundo" : "segundos"} para pedir outro código.`,
      tooMany: "Você pediu códigos demais. Tente de novo mais tarde.",
      visitorLimit:
        "Você chegou ao limite de códigos de hoje nesta demonstração. Amanhã ele recomeça.",
      unavailable: "A entrada por código não está disponível no momento.",
      ended: "Seu acesso terminou. Peça outro código.",
      unknown: "A resposta não chegou. Confira a internet e tente de novo.",
      noScript: "Para ver seus horários, ative o JavaScript no navegador.",
      byEmail: "Entrar com e-mail",
      byPhone: "Entrar com celular",
      emailText: "Digite o e-mail confirmado da sua conta para receber um código.",
      email: "E-mail",
      emailHint: "Nesta demonstração, ele termina em @example.com.",
      emailCodeText: "Se o e-mail estiver certo, o código chega em instantes.",
      noAccount: "Nenhuma conta usa este e-mail confirmado. Entre com o celular.",
      deleted: "Conta excluída.",
      emailErrors: {
        required: "Digite o e-mail.",
        invalid: "Confira o e-mail. Ele deve ser como pessoa@example.com.",
        not_example: "Nesta demonstração, use um e-mail terminado em @example.com.",
      },
      phoneErrors: {
        required: "Digite o celular.",
        invalid: "Digite o celular com DDD, 11 números.",
        not_example: "Nesta demonstração, use um celular que começa com (11) 90000.",
      },
    },
    list: {
      metaTitle: "Meus horários: SAM Barber",
      title: "Meus horários",
      empty: "Nenhum horário marcado para este celular.",
      item: (service: string, barber: string) => `${service} com ${barber}`,
      when: (day: string, time: string) => `${day}, às ${time}`,
      see: "Ver agendamento",
      book: "Agendar horário",
      signOut: "Sair",
      keepTitle: "Quer guardar seus dados?",
      keepText: "Com uma conta, você vê o histórico e agenda sem digitar tudo de novo.",
      createAccount: "Criar conta",
      account: "Minha conta",
      created: "Conta criada.",
      tabsLabel: "Filtro",
      tabs: { upcoming: "Próximos", past: "Anteriores", canceled: "Cancelados" },
      emptyTabs: {
        upcoming: "Nenhum horário marcado.",
        past: "Nenhum atendimento anterior.",
        canceled: "Nenhum horário cancelado.",
      },
      noMore: "Não há mais horários nesta lista.",
      older: "Mais antigos",
      newest: "Voltar aos mais novos",
      // The upcoming ones go from the nearest to the farthest
      farther: "Mais adiante",
      nearest: "Voltar aos primeiros",
      statuses: {
        scheduled: "Agendado",
        completed: "Concluído",
        no_show: "Falta",
        canceled_by_customer: "Cancelado",
        canceled_by_shop: "Cancelado",
      },
    },
    create: {
      metaTitle: "Criar conta: SAM Barber",
      title: "Criar conta",
      phone: "Celular",
      submit: "Criar conta",
      pending: "Criando conta…",
    },
    account: {
      metaTitle: (title: string) => `${title}: SAM Barber`,
      title: "Minha conta",
      name: "Nome",
      phone: "Celular",
      email: "E-mail",
      edit: "Editar",
      changePhone: "Trocar número",
      confirmEmail: "Confirmar e-mail",
      changeEmail: "Trocar e-mail",
      addEmail: "Adicionar e-mail",
      noEmail: "Sem e-mail",
      unconfirmed: "Ainda não confirmado",
      recover: "Confirme o e-mail para recuperar a conta se perder o número.",
      back: "Voltar aos meus horários",
      backToAccount: "Voltar à minha conta",
      done: {
        nome: "Nome salvo.",
        email: "E-mail confirmado.",
        celular: "Número trocado. Os outros aparelhos foram desconectados.",
      },
      nameTitle: "Editar nome",
      save: "Salvar",
      saving: "Salvando…",
      sendCode: "Receber código",
      confirm: "Confirmar",
      confirming: "Confirmando…",
      emailTaken: "Este e-mail já está confirmado em outra conta.",
      newPhone: "Novo celular",
      where: "Onde confirmar a troca",
      whereOptions: { phone: "No celular atual", email: "No e-mail" },
      sendCodes: "Receber códigos",
      codesTitle: "Digite os dois códigos",
      newCode: "Código enviado ao número novo",
      proofCodes: {
        phone: "Código enviado ao celular atual",
        email: "Código enviado ao e-mail",
      },
      simulatedNew: "Mensagem simulada de WhatsApp para o número novo",
      simulatedProof: {
        phone: "Mensagem simulada de WhatsApp para o número atual",
        email: "Mensagem simulada de e-mail",
      },
      againBoth: "Pedir outros códigos",
      againBothIn: "Pedir outros códigos em",
      wrongCodes: "Os códigos não conferem ou já venceram. Confira os dois ou peça outros.",
      samePhone: "Este já é o número da conta.",
      phoneTaken: "Este número já tem uma conta.",
      noScript: "Para mudar a conta, ative o JavaScript no navegador.",
      remove: {
        open: "Excluir conta",
        title: "Excluir sua conta?",
        text: "Seus horários marcados continuam valendo, e você pode vê-los pelo link ou pelo celular. O histórico não volta, mesmo que você crie outra conta.",
        confirm: "Excluir conta",
        keep: "Manter conta",
        pending: "Excluindo conta…",
        unknown: "A resposta não chegou. Confira a internet e tente de novo.",
      },
    },
    details: {
      back: "Voltar aos meus horários",
      notFoundText: "Volte à lista e escolha de novo.",
    },
  },
  booking: {
    metaTitle: (title: string) => `${title} Agendar: SAM Barber`,
    backToSite: "Voltar ao site",
    back: "Voltar",
    next: "Continuar",
    progress: (current: number, total: number) => `Passo ${current} de ${total}`,
    titles: { 1: "Qual serviço?", 2: "Com quem?", 3: "Qual horário?", 4: "Seus dados" },
    minutes: (minutes: number) => `${minutes} min`,
    serviceLegend: "Serviços",
    chooseService: "Escolha um serviço para continuar.",
    serviceUnavailable: "O serviço escolhido não está disponível. Escolha outro.",
    noServices: "Nenhum serviço disponível no momento. Volte mais tarde.",
    barberLegend: "Barbeiros",
    chooseBarber: "Escolha um barbeiro para continuar.",
    barberUnavailable: "O barbeiro escolhido não está disponível. Escolha outro.",
    noBarbers: "Nenhum barbeiro disponível no momento. Volte mais tarde.",
    workingDays,
    summary: (service: string, barber: string, duration: string, price: string) =>
      `${service} com ${barber}, ${duration}, ${price}`,
    noTimes: (barber: string) =>
      `${barber} não tem horário livre para este serviço nos próximos 30 dias.`,
    otherBarber: "Escolher outro barbeiro",
    dayProblems: {
      invalid_day:
        "O dia escolhido não está disponível para agendar. Mostramos o primeiro dia com horário livre.",
      no_times: "Não há horário livre neste dia. Escolha outro dia ou outra semana.",
    },
    weeksLabel: "Semanas",
    previousWeek: "Semana anterior",
    nextWeek: "Próxima semana",
    months: monthTitle,
    weekdaysShort: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
    longDate,
    dayLegend: "Dias",
    dayWithoutTimes: "Sem horário",
    showTimes: "Ver horários",
    timeLegend: (date: string) => `Horários livres de ${date[0].toLowerCase()}${date.slice(1)}`,
    timesFound: (date: string, count: number) =>
      `${date}: ${count} ${count === 1 ? "horário livre" : "horários livres"}.`,
    dayParts: { morning: "Manhã", afternoon: "Tarde", evening: "Noite" },
    chooseTime: "Escolha um horário para continuar.",
    timeUnavailable: "O horário escolhido não está disponível. Escolha outro.",
    // "Corte com Caio. Terça, 5 de janeiro, às 10:15."
    fullSummary: (service: string, barber: string, day: string, time: string) =>
      `${service} com ${barber}. ${day}, às ${time}.`,
    example: { firstName: "Pessoa", lastName: "Exemplo" },
    customer: {
      exampleNotice: "Os campos já vêm com dados de exemplo. Não use dados reais.",
      fields: {
        firstName: "Nome",
        lastName: "Sobrenome",
        phone: "Celular",
        email: "E-mail (opcional)",
      },
      shortNotice:
        "Este horário começa em menos de 2 horas. Depois de confirmar, você não poderá cancelar pelo link.",
      submit: "Confirmar agendamento",
      pending: "Confirmando horário",
      unknown:
        "A resposta não chegou, e não sabemos se o horário foi marcado. Confira a internet e confirme de novo, sem mudar os dados: o mesmo pedido não marca duas vezes. Se o erro continuar, recarregue a página.",
      noScript: "Para confirmar, ative o JavaScript no navegador.",
    },
    fieldErrors: {
      firstName: {
        required: "Informe o nome.",
        too_long: "Use um nome com até 200 caracteres.",
        control_chars: "O nome tem um caractere que não é aceito. Digite de novo.",
      },
      lastName: {
        required: "Informe o sobrenome.",
        too_long: "Use um sobrenome com até 200 caracteres.",
        control_chars: "O sobrenome tem um caractere que não é aceito. Digite de novo.",
      },
      phone: {
        required: "Informe o celular.",
        invalid: "O celular precisa ter 11 números, como (11) 90000-0000.",
        not_example: "Use um celular de exemplo, de (11) 90000-0000 a (11) 90000-9999.",
      },
      email: {
        invalid: "Confira o e-mail. Ele deve ser como pessoa@example.com.",
        not_example: "Use um e-mail de exemplo, terminado em @example.com, ou deixe em branco.",
      },
    },
    visitorLimit:
      "Você chegou ao limite de agendamentos de hoje nesta demonstração. Amanhã ele recomeça.",
    tooMany: (phone: string) =>
      `Este celular já tem 2 agendamentos futuros, o limite para cada número. Nesta demonstração, você pode usar outro celular de exemplo, como ${phone}.`,
    lost: {
      service:
        "O serviço escolhido não está mais disponível. Escolha outro. Seus dados continuam salvos.",
      barber:
        "O barbeiro escolhido não está mais disponível. Escolha outro. Seus dados continuam salvos.",
      time: "Esse horário não está mais disponível. Escolha outro. Seus dados continuam salvos.",
      timeTaken:
        "Esse horário acabou de ser reservado. Escolha outro. Seus dados continuam salvos.",
    },
    serviceChanged: (price: string, duration: string) =>
      `O serviço mudou enquanto você preenchia: agora custa ${price} e dura ${duration}. Nada foi marcado. Se estiver de acordo, confirme de novo.`,
    shortNoticeNow:
      "Agora faltam menos de 2 horas para este horário. Nada foi marcado. Leia o aviso antes do botão e, se estiver de acordo, confirme de novo.",
    accountTooMany: "Sua conta já tem 2 agendamentos futuros, o limite para cada celular.",
    disconnected:
      "Sua conta foi desconectada. Entre de novo ou recarregue a página para agendar sem conta.",
    newCode:
      "Este horário não foi marcado. Esta página já foi usada em outro agendamento, que pode estar marcado ou cancelado. Se quiser marcar este, confirme de novo.",
    simulated: {
      whatsapp: "Mensagem simulada de WhatsApp",
      email: "Mensagem simulada de e-mail",
    },
    bookedMessage: (
      name: string,
      service: string,
      barber: string,
      day: string,
      time: string,
      cancelable: boolean,
    ) =>
      `${name}, seu horário está marcado: ${service} com ${barber}, ${lowerFirst(day)}, às ${time}. ${cancelable ? "Para ver ou cancelar, use o link." : "Para ver o agendamento, use o link."}`,
    confirmation: {
      metaTitle: "Horário marcado: SAM Barber",
      title: "Horário marcado",
      keepLink: "Guarde o link. Se você recarregar esta página, ele não aparece de novo.",
      open: "Ver agendamento",
      copy: "Copiar link",
      copied: "Link copiado.",
      failed: "Não foi possível copiar. Selecione o link na mensagem e copie.",
    },
  },
  appointment: {
    metaTitle: "Seu agendamento: SAM Barber",
    title: "Seu agendamento",
    service: "Serviço",
    barber: "Barbeiro",
    date: "Data",
    time: "Hora",
    price: "Preço",
    // The day only when it is not the one of the appointment, or not today
    cancelUntil: (time: string, day: string | null) =>
      `Você pode cancelar até ${time} ${day ? `de ${lowerFirst(day)}` : "do mesmo dia"}.`,
    cancelEnded: (time: string, day: string | null) =>
      `O prazo para cancelar pelo site terminou às ${time}${day ? ` de ${lowerFirst(day)}` : ""}. Fale com a barbearia.`,
    question: (service: string, barber: string, day: string, time: string) =>
      `${service} com ${barber}, ${lowerFirst(day)}, às ${time}. O horário volta a ficar livre para outras pessoas.`,
    canceled: "Horário cancelado.",
    canceledByShop: "A barbearia cancelou este horário.",
    details: {
      status: "Estado",
      cancel: "Cancelar agendamento",
      title: "Cancelar este horário?",
      keep: "Manter horário",
      pending: "Cancelando horário",
      unknown:
        "A resposta não chegou, e não sabemos se o horário foi cancelado. Confira a internet e tente de novo: repetir o pedido não causa problema.",
      noScript: "Para cancelar, ative o JavaScript no navegador.",
      bookAgain: "Agendar outro horário",
      phone: "(11) 90000-0001", // R71: only text
      phoneNote: "Número de exemplo.",
    },
    statuses: {
      scheduled: "Agendado",
      completed: "Concluído",
      no_show: "Falta",
      canceled_by_customer: "Cancelado",
      canceled_by_shop: "Cancelado",
    },
    notFoundMetaTitle: "Agendamento não encontrado: SAM Barber",
    notFoundTitle: "Agendamento não encontrado",
    notFoundText: "Confira se o link está completo e tente de novo.",
  },
  login: {
    metaTitle: "Entrar: SAM Barber",
    title: "Área da equipe",
    email: "E-mail",
    password: "Senha",
    submit: "Entrar",
    pending: "Entrando…",
    wrongCredentials: "E-mail ou senha incorretos. Confira os dois e tente de novo.",
    noScript: "Para entrar, ative o JavaScript no navegador.",
  },
  staff: {
    viewingAs: { admin: "Vendo como admin", barber: "Vendo como barbeiro" },
    menuLabel: "Menu",
    menu: { agenda: "Agenda", services: "Serviços", barbers: "Barbeiros", notices: "Avisos" },
    signOut: "Sair",
    signOutFailed: "Não foi possível sair. Tente de novo.",
    changePassword: "Trocar senha",
    readOnly: "Na demonstração, os cadastros são só para ver.",
    demoNote: "Os dados voltam ao exemplo toda madrugada.",
    view: "Ver",
  },
  agenda: {
    titles: { admin: "Agenda", barber: "Minha agenda" },
    metaTitle: (title: string, day: string) => `${title}, ${lowerFirst(day)}: SAM Barber`,
    // "Terça, 5 de janeiro de 2027"
    fullDate: (weekday: number, date: string) =>
      `${longDate(weekday, date)} de ${date.slice(0, 4)}`,
    invalidDay: "A data do endereço não é válida. Mostramos o dia de hoje.",
    daysLabel: "Dias",
    previousDay: "Dia anterior",
    nextDay: "Próximo dia",
    today: "Hoje",
    barbersLabel: "Barbeiros",
    noBarbers: "Nenhum barbeiro ativo.",
    notWorking: "Não atende neste dia",
    empty: "Nenhum agendamento neste dia.",
    timeOffAllDay: "Folga o dia todo",
    timeOffPart: (start: string, end: string) => `Folga, das ${start} às ${end}`,
    now: (time: string) => `Agora, ${time}`,
    awaiting: "Aguardando resultado",
    canceledTitle: "Cancelados neste dia",
    // Said by screen readers in place of the dots of the mask
    hiddenName: (firstWord: string, initial: string) => `${firstWord} ${initial}, sobrenome oculto`,
    hiddenLastName: "sobrenome oculto",
    hiddenPhone: (digits: string) => `Celular oculto, final ${digits.split("").join(" ")}`,
    period: (start: string, end: string) => `${start} às ${end}`,
    until: (end: string) => `às ${end}`,
    // R18: without the reason and without the link
    canceledMessage: (name: string, service: string, barber: string, day: string, time: string) =>
      `${name}, a barbearia precisou cancelar seu horário: ${service} com ${barber}, ${lowerFirst(day)}, às ${time}. Para remarcar, agende outro horário pelo site.`,
    details: {
      metaTitle: "Agendamento: SAM Barber",
      back: "Voltar à agenda",
      when: "Data e hora",
      customer: "Cliente",
      phone: "Celular",
      price: "Preço",
      barber: "Barbeiro",
      status: "Estado",
      notFoundText: "Ele não existe ou não está na sua agenda.",
      reason: "Motivo do cancelamento",
      // The day only when it is not today
      resultFrom: (time: string, day: string | null) =>
        `Você pode marcar o resultado a partir ${day ? `de ${lowerFirst(day)}, às` : "das"} ${time}.`,
      askAdmin: "Se foi engano, peça ao admin para corrigir.",
      complete: "Marcar como concluído",
      noShow: "Registrar falta",
      cancel: "Cancelar agendamento",
      correctTo: { completed: "Corrigir para concluído", no_show: "Corrigir para falta" },
      completed: "Marcado como concluído.",
      noShowRecorded: "Falta registrada.",
      corrected: "Resultado corrigido.",
      changed: "Este agendamento mudou em outra tela. Veja o estado atual.",
      tooEarly: "Ainda não é hora de marcar o resultado. Nada mudou.",
      pending: "Gravando…",
      unknown:
        "A resposta não chegou, e não sabemos se o resultado foi gravado. Confira a internet e tente de novo: repetir o pedido não causa problema.",
      noScript: "Para mudar o agendamento, ative o JavaScript no navegador.",
    },
    cancel: {
      metaTitle: "Cancelar agendamento: SAM Barber",
      title: "Cancelar agendamento",
      text: (service: string, day: string, time: string) =>
        `${service}, ${lowerFirst(day)}, às ${time}. O cliente será avisado do cancelamento, mas não do motivo.`,
      reason: "Motivo",
      reasonHint: "Só a equipe vê. Não escreva dados pessoais.",
      submit: "Cancelar agendamento",
      pending: "Cancelando agendamento",
      back: "Voltar",
      done: "Agendamento cancelado.",
      unknown:
        "A resposta não chegou, e não sabemos se o agendamento foi cancelado. Confira a internet e tente de novo: repetir o pedido não causa problema.",
      noScript: "Para cancelar, ative o JavaScript no navegador.",
      errors: {
        required: "Digite o motivo do cancelamento.",
        too_long: "O motivo pode ter no máximo 500 caracteres.",
        control_chars: "O motivo tem um caractere que não é aceito. Digite de novo.",
      },
    },
    // The words that change when the staff books. The others are the ones of "booking"
    booking: {
      lost: {
        service:
          "O serviço escolhido não está mais disponível. Escolha outro. Os dados do cliente continuam salvos.",
        barber:
          "O barbeiro escolhido não está mais disponível. Escolha outro. Os dados do cliente continuam salvos.",
        time: "Esse horário não está mais disponível. Escolha outro. Os dados do cliente continuam salvos.",
        timeTaken:
          "Esse horário acabou de ser reservado. Escolha outro. Os dados do cliente continuam salvos.",
      },
      serviceChanged: (price: string, duration: string) =>
        `O serviço mudou enquanto você preenchia: agora custa ${price} e dura ${duration}. Nada foi marcado. Se o cliente estiver de acordo, confirme de novo.`,
      shortNoticeNow:
        "Agora faltam menos de 2 horas para este horário. Nada foi marcado. Leia o aviso antes do botão, avise o cliente e confirme de novo.",
      noHours: "Seu expediente ainda não foi cadastrado. Fale com o admin.",
      metaTitle: (title: string) => `${title}: SAM Barber`,
      titles: {
        1: "Novo agendamento: serviço",
        2: "Novo agendamento: barbeiro",
        3: "Novo agendamento: horário",
        4: "Novo agendamento: cliente",
      },
      shortNotice:
        "Este horário começa em menos de 2 horas. O cliente não poderá cancelar pelo link.",
      noServices: {
        admin: "Nenhum serviço ativo. Cadastre ou reative um em “Serviços”.",
        barber: "Nenhum serviço ativo. Fale com o admin.",
      },
      noBarbers: "Nenhum barbeiro ativo com expediente. Cadastre o expediente em “Barbeiros”.",
      noOwnTimes: "Você não tem horário livre para este serviço nos próximos 30 dias.",
      otherService: "Escolher outro serviço",
      confirmation: {
        metaTitle: "Agendamento marcado: SAM Barber",
        title: "Agendamento marcado",
        linkNote: "O link vai só na mensagem do cliente.",
        openAgenda: "Ver na agenda",
        another: "Novo agendamento",
      },
    },
    newBooking: "Novo agendamento",
  },
  notices: {
    metaTitle: "Avisos: SAM Barber",
    title: "Avisos",
    simulatedNote: "Nesta demonstração, os avisos são simulados. Nada é enviado.",
    tabsLabel: "Filtro",
    all: "Todos",
    failed: "Com falha",
    older: "Mais antigos",
    newest: "Voltar aos mais novos",
    empty: "Nenhum aviso ainda.",
    emptyFailed: "Nenhum aviso com falha.",
    noOlder: "Nenhum aviso mais antigo.",
    kinds: { booked: "Agendamento marcado", canceled: "Agendamento cancelado" },
    channels: { whatsapp: "WhatsApp", email: "E-mail" },
    statuses: { simulated: "Simulado", sent: "Enviado", failed: "Falhou" },
    appointment: (service: string, barber: string, day: string, time: string) =>
      `${service} com ${barber}, ${lowerFirst(day)}, às ${time}`,
  },
  services: {
    metaTitle: "Serviços: SAM Barber",
    newMetaTitle: "Novo serviço: SAM Barber",
    editMetaTitle: "Editar serviço: SAM Barber",
    viewTitle: "Serviço",
    saved: "Serviço salvo.",
    viewMetaTitle: "Serviço: SAM Barber",
    notFoundMetaTitle: "Serviço não encontrado: SAM Barber",
    title: "Serviços",
    newTitle: "Novo serviço",
    editTitle: "Editar serviço",
    newButton: "Novo serviço",
    edit: "Editar",
    minutes: "min",
    active: "Ativo",
    inactive: "Desativado",
    empty: "Nenhum serviço cadastrado ainda.",
    emptyHint: "Use o botão “Novo serviço” para cadastrar o primeiro.",
    backToList: "Voltar para a lista de serviços",
    deactivate: "Desativar",
    reactivate: "Reativar",
    inactiveNote:
      "Este serviço está desativado. Ele continua cadastrado, e o nome dele não pode ser usado por outro serviço.",
    notFoundTitle: "Serviço não encontrado",
    notFoundText:
      "O endereço pode estar antigo ou com algum erro. Volte à lista e escolha de novo.",
    form: {
      name: "Nome",
      duration: "Duração (em minutos)",
      durationHint: "Use múltiplos de 15, como 15, 30 ou 45.",
      price: "Preço (em reais)",
      priceHint: "Por exemplo: 50 ou 50,90.",
      submit: "Salvar",
      pending: "Salvando…",
      errors: {
        name: {
          required: "Digite o nome do serviço.",
          too_long: "O nome pode ter no máximo 200 caracteres.",
          control_chars: "O nome não pode ter tabulação nem quebra de linha.",
          duplicate: "Já existe um serviço com esse nome, mesmo desativado. Escolha outro nome.",
          rejected: "Este nome não foi aceito. Confira e tente de novo.",
        },
        duration: {
          required: "Digite a duração em minutos.",
          not_number: "Use só números inteiros, como 30 ou 45.",
          not_positive: "A duração precisa ser maior que zero.",
          not_multiple_of_15: "A duração precisa ser múltiplo de 15, como 15, 30 ou 45.",
          too_large: "A duração pode ser de no máximo 8 horas (480 minutos).",
          rejected: "Esta duração não foi aceita. Confira e tente de novo.",
        },
        price: {
          required: "Digite o preço.",
          invalid: "Use só números, com vírgula para os centavos, como 50 ou 50,90.",
          too_large: "Este valor é grande demais. O máximo é 21.474.836,47.",
          rejected: "Este preço não foi aceito. Confira e tente de novo.",
        },
      },
    },
  },
  password: {
    metaTitle: "Trocar senha: SAM Barber",
    title: "Trocar senha",
    provisional: "Sua senha é provisória. Crie uma senha nova para usar a área interna.",
    back: "Voltar à agenda",
    form: {
      current: "Senha atual",
      next: "Senha nova",
      nextHint: "Pelo menos 12 caracteres, diferente da atual.",
      submit: "Salvar senha",
      pending: "Salvando…",
      currentRequired: "Digite a senha atual.",
      noScript: "Para trocar a senha, ative o JavaScript no navegador.",
    },
  },
  timeOff: {
    title: "Folgas",
    empty: "Nenhuma folga cadastrada.",
    add: "Cadastrar folga",
    // The dates come with the year: a time off may be almost a year ahead
    wholeDay: (day: string) => `${day}, o dia todo`,
    wholeDays: (first: string, last: string) => `De ${lowerFirst(first)} a ${lowerFirst(last)}`,
    partOfDay: (day: string, start: string, end: string) => `${day}, das ${start} às ${end}`,
    remove: "Remover",
    removeText: "Os horários voltam a ser oferecidos. Os agendamentos cancelados não voltam.",
    removeConfirm: "Remover folga",
    keep: "Voltar",
    removing: "Removendo…",
    removed: "Folga removida.",
    started: "Esta folga já começou e não pode ser removida.",
    gone: "Esta folga já tinha sido removida.",
    unknown:
      "A resposta não chegou, e não sabemos se o pedido foi feito. Confira a internet e tente de novo: repetir o pedido não causa problema.",
    noScript: "Para mudar as folgas, ative o JavaScript no navegador.",
    created: (n: number) =>
      n === 0
        ? "Folga cadastrada. Nenhum agendamento cancelado."
        : n === 1
          ? "Folga cadastrada. 1 agendamento cancelado."
          : `Folga cadastrada. ${n} agendamentos cancelados.`,
    form: {
      metaTitle: "Cadastrar folga: SAM Barber",
      title: "Cadastrar folga",
      back: "Voltar ao barbeiro",
      kind: "Tipo de folga",
      days: "Dias inteiros",
      part: "Parte de um dia",
      firstDay: "Primeiro dia",
      lastDay: "Último dia",
      day: "Dia",
      start: "Início",
      end: "Fim",
      hint: (day: string) =>
        `A folga começa a partir de ${lowerFirst(day)}. Para imprevistos antes disso, cancele cada agendamento pela agenda.`,
      next: "Continuar",
      checking: "Conferindo…",
      checkTitle: "Confira a folga",
      none: "Nenhum agendamento neste período.",
      willCancel: (n: number) =>
        n === 1
          ? "1 agendamento será cancelado, e o cliente, avisado."
          : `${n} agendamentos serão cancelados, e os clientes, avisados.`,
      submit: (n: number) =>
        n === 0
          ? "Cadastrar folga"
          : n === 1
            ? "Cadastrar folga e cancelar 1 agendamento"
            : `Cadastrar folga e cancelar ${n} agendamentos`,
      edit: "Voltar",
      saving: "Gravando…",
      changed: "Um agendamento novo entrou neste período. Confira a lista e confirme de novo.",
      overlaps: "Já existe uma folga deste barbeiro que pega parte deste período.",
      unavailable: "Este barbeiro não está ativo. Volte à lista de barbeiros.",
      errors: {
        kind: "Escolha o tipo de folga.",
        required: "Preencha este campo.",
        invalid: {
          date: "Digite uma data que existe.",
          time: "Use horários de 15 em 15 minutos, de 00:00 a 23:45.",
        },
        before_first: "O último dia não pode ser antes do primeiro.",
        too_long: "A folga pode ter no máximo 90 dias.",
        end_not_after_start: "O fim precisa ser depois do início.",
        too_soon: (day: string) => `A folga começa a partir de ${lowerFirst(day)}.`,
        too_far: (day: string) => `A folga pode começar até ${lowerFirst(day)}.`,
      },
    },
  },
  outsideHours: {
    title: "Fora do expediente",
    text: "Estes agendamentos continuam marcados.",
    saved: (n: number) =>
      n === 1
        ? "Expediente salvo. 1 agendamento ficou fora do novo horário. Ele continua marcado."
        : `Expediente salvo. ${n} agendamentos ficaram fora do novo horário. Eles continuam marcados.`,
  },
  barbers: {
    metaTitle: "Barbeiros: SAM Barber",
    newMetaTitle: "Novo barbeiro: SAM Barber",
    editMetaTitle: "Editar barbeiro: SAM Barber",
    viewTitle: "Barbeiro",
    viewMetaTitle: "Barbeiro: SAM Barber",
    dayOff: "Não atende",
    notFoundMetaTitle: "Barbeiro não encontrado: SAM Barber",
    title: "Barbeiros",
    newTitle: "Novo barbeiro",
    editTitle: "Editar barbeiro",
    newButton: "Novo barbeiro",
    edit: "Editar",
    active: "Ativo",
    inactive: "Desativado",
    access: {
      none: "Sem acesso",
      active: "Com acesso",
      provisional: "Senha provisória",
      demo: "Acesso da demonstração",
    },
    weekdaysShort: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
    noDays: "Não atende em nenhum dia",
    empty: "Nenhum barbeiro cadastrado ainda.",
    emptyHint: "Use o botão “Novo barbeiro” para cadastrar o primeiro.",
    backToList: "Voltar para a lista de barbeiros",
    deactivate: "Desativar",
    reactivate: "Reativar",
    deactivateNote: "Ao desativar, o barbeiro perde o acesso na hora.",
    activeErrors: {
      has_appointments:
        "Este barbeiro tem agendamentos futuros e não pode ser desativado. Isso só é possível depois que eles acontecerem ou forem cancelados.",
    },
    inactiveNote:
      "Este barbeiro está desativado e sem acesso. Ele continua cadastrado, e o nome dele não pode ser usado por outro.",
    notFoundTitle: "Barbeiro não encontrado",
    notFoundText:
      "O endereço pode estar antigo ou com algum erro. Volte à lista e escolha de novo.",
    form: {
      name: "Nome",
      hoursTitle: "Expediente",
      hoursHint:
        "Marque os dias que têm o mesmo horário. Para um dia diferente, adicione outra jornada.",
      shift: "Jornada",
      days: "Dias",
      weekdays: ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"],
      weekdaysShort: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
      start: "Entrada",
      end: "Saída",
      hasBreak: "Tem intervalo",
      breakStart: "Início do intervalo",
      breakEnd: "Fim do intervalo",
      addShift: "Adicionar jornada",
      removeShift: "Remover jornada",
      movedTo: "passou para a jornada", // "Sábado passou para a jornada 2."
      daysOff: "Não atende:",
      submit: "Salvar",
      pending: "Salvando…",
      malformed: "O expediente chegou incompleto. Recarregue a página e tente de novo.",
      errors: {
        name: {
          required: "Digite o nome do barbeiro.",
          too_long: "O nome pode ter no máximo 200 caracteres.",
          control_chars: "O nome não pode ter tabulação nem quebra de linha.",
          duplicate: "Já existe um barbeiro com esse nome, mesmo desativado. Escolha outro nome.",
          rejected: "Este nome não foi aceito. Confira e tente de novo.",
        },
        shifts: {
          no_days: "Marque pelo menos um dia para este horário.",
          repeated_day: "Um destes dias já está em outra jornada. Deixe cada dia em uma só.",
          incomplete: {
            start: "Digite a entrada.",
            end: "Digite a saída.",
            breakStart: "Digite o início do intervalo ou desmarque “Tem intervalo”.",
            breakEnd: "Digite o fim do intervalo ou desmarque “Tem intervalo”.",
          },
          invalid_time: "Use horários de 15 em 15 minutos, de 00:00 a 23:45.",
          end_not_after_start: "A saída precisa ser depois da entrada.",
          break_inverted: "O fim do intervalo não pode ser antes do início.",
          break_outside: "O intervalo precisa ficar dentro da jornada, entre a entrada e a saída.",
        },
      },
    },
    accessSection: {
      title: "Acesso",
      none: "Este barbeiro ainda não tem acesso à área interna.",
      provisional: "Acesso criado. A senha provisória ainda não foi trocada.",
      demo: "Acesso da demonstração: entra sem senha e sem e-mail para trocar.",
      active: "Este barbeiro tem acesso à área interna.",
      inactive: "Este barbeiro está desativado: só consegue entrar depois de reativado.",
      email: "E-mail",
      create: "Criar acesso",
      changeEmail: "Corrigir e-mail",
      newPassword: "Gerar nova senha",
      endsSessions: "Corrigir o e-mail ou gerar outra senha encerra as sessões do barbeiro.",
      emailSaved: "E-mail corrigido. As sessões do barbeiro foram encerradas.",
      passwordTitle: "Senha provisória",
      passwordReady: "Senha provisória criada. Copie agora.",
      passwordWarning: "Anote ou copie agora. Ela não aparece de novo.",
      copy: "Copiar senha",
      copied: "Senha copiada.",
      copyFailed: "Não foi possível copiar. Selecione a senha e copie.",
      pending: "Aguarde…",
      errors: {
        required: "Digite o e-mail do barbeiro.",
        invalid: "Confira o e-mail, como nome@exemplo.com.",
        taken: "Este e-mail já é usado por outra conta. Use outro.",
        stale: "O acesso mudou em outra tela. Recarregue a página.",
      },
    },
  },
  forbidden: {
    title: "Acesso negado",
    text: "Sua conta não tem acesso a esta área. Saia e entre com outra conta.",
  },
  errors: {
    invalid_input: "Confira os dados informados e tente de novo.",
    wrong_password: "A senha atual está incorreta. Confira e tente de novo.",
    password_too_short: "A senha nova precisa ter pelo menos 12 caracteres.",
    password_unchanged: "A senha nova precisa ser diferente da atual.",
    unauthorized: "Acesso não autorizado.",
    not_found: "Não encontramos o que você pediu.",
    too_many_requests: "Muitas tentativas. Espere alguns segundos e tente de novo.",
    unexpected: "Algo deu errado do nosso lado. Tente de novo em instantes.",
    title: "Algo deu errado",
    retry: "Tentar de novo",
    code: "Código do erro:",
  },
  notFound: {
    metaTitle: "Página não encontrada: SAM Barber",
    title: "Esta página não existe.",
    text: "O endereço pode estar antigo ou com algum erro.",
    home: "Voltar ao início",
  },
};

// The base language defines the shape: a missing key in another language breaks the build
export type Dictionary = typeof pt;
