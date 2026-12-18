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
  },
  forbidden: {
    title: "Acesso negado",
    text: "Sua conta não tem acesso a esta área. Saia e entre com outra conta.",
  },
  errors: {
    invalid_input: "Confira os dados informados e tente de novo.",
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
