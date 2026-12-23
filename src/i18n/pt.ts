// Every visible or spoken text lives here, never inside a component.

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
    title: "SAM Barber",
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
    metaTitle: "Equipe: SAM Barber",
    title: "Área da equipe",
    signedInAs: "Você entrou como",
    roles: { admin: "Administrador", barber: "Barbeiro", customer: "Cliente" },
    signOut: "Sair",
    signOutFailed: "Não foi possível sair. Tente de novo.",
    servicesLink: "Serviços",
  },
  services: {
    metaTitle: "Serviços: SAM Barber",
    newMetaTitle: "Novo serviço: SAM Barber",
    editMetaTitle: "Editar serviço: SAM Barber",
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
    backToStaff: "Voltar para a área da equipe",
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
