# SAM Barber: área interna

Mesma identidade das telas já aprovadas, mais compacta. O `DESIGN.md` anexado manda em cores, fontes, formas e espaçamentos. A imagem anexada é uma tela aprovada.

- Objetivo: admin e barbeiro veem o dia e registram o que aconteceu.
- Público: o admin no computador, o barbeiro no celular entre um corte e outro.

## Em todas as telas

- Faixa no topo: "Site de demonstração. Esta barbearia não existe."
- Header: barber pole e "SAM Barber". À direita: "Vendo como admin" ou "Vendo como barbeiro" e o link "Sair".
- Sobrenome e celular sempre mascarados, como nos textos abaixo.
- Usar exatamente os textos abaixo. Não acrescentar textos, números, gráficos ou resumos.

## Dados do dia: "Terça, 5 de janeiro de 2027". São 11:00.

- **Caio:** 09:30, Sobrancelha, 15 min, "Ana S•••", Concluído. 10:15, Corte, 30 min, "Pessoa E•••", Aguardando resultado. 12:00, Corte e barba, 60 min, "Bruno L•••", Agendado. 15:00, Corte e barba, 60 min, "Davi M•••", Agendado.
- **Renato:** 09:00, Corte, 30 min, "Igor P•••", Falta. 11:30, Barba, 30 min, "Leo C•••", Agendado. 14:00, Corte, 30 min, "Rui T•••", Agendado.
- **Téo:** não atende na terça.

## Telas

1. **Agenda do admin, 1440px.** Menu horizontal: "Agenda" (atual), "Serviços", "Barbeiros", "Avisos". Título: "Agenda". Data com botões "Dia anterior" e "Próximo dia", e o link "Hoje". Botão cheio: "Novo agendamento". Três colunas, uma por barbeiro, com a escala de horas de 09:00 a 20:00 à esquerda. Cada agendamento é um bloco com altura proporcional à duração, com hora, serviço, cliente e status. Uma linha horizontal com o texto "Agora, 11:00". Coluna do Téo: "Não atende hoje".
2. **Agenda do barbeiro, 390px.** Título: "Minha agenda". Mesma data e botões. Lista do dia do Caio em ordem de hora, com hora em destaque, serviço, cliente e status. A linha "Agora, 11:00" fica entre 10:15 e 12:00. O item "Aguardando resultado" chama mais atenção. Botão cheio: "Novo agendamento".
3. **Detalhe do agendamento, 390px, visto pelo Caio.** Link "Voltar à agenda". Título: "Corte". Dados: "Terça, 5 de janeiro, 10:15 às 10:45", "Pessoa E•••", "(11) 9••••-••00", "R$ 50". Status: "Aguardando resultado". Botão cheio: "Marcar como concluído". Botões com borda: "Registrar falta" e "Cancelar agendamento".
4. **Cancelar com motivo, 390px.** Título: "Cancelar agendamento". Texto: "Corte, terça, 5 de janeiro, às 10:15. O cliente será avisado do cancelamento, mas não do motivo." Campo de texto grande: "Motivo". Botão cheio: "Cancelar agendamento". Botão com borda: "Voltar".

## Regras

- Botões, campos e itens clicáveis com pelo menos 48px de altura. Nenhum texto menor que 16px, nem dentro dos blocos da agenda.
- Bloco de 15 minutos: precisa ser legível. Se não couber em proporção, use altura mínima e mantenha a ordem.
- Status sempre com ícone e palavra, nunca só cor.
- Vermelho, azul e branco puro só dentro do barber pole.
- Sem cartões com sombra, degradês, fotos ou avatares.
