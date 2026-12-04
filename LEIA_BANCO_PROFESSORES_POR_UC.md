# Banco de Professores por UC

## Publicar a atualização

1. Publique a pasta `BI-Monday` no site. Se a V4 já estiver publicada, atualize `index.html`, `js/equipe-banco.js` e `js/equipe.js`, mantendo os caminhos. Recarregue o site para abrir a nova versão.
2. Execute `docs/31_BANCO_PROFESSORES_FORMACAO.sql` no SQL Editor do Supabase. Esse script inclui o suporte à data de desligamento, à titulação máxima e ao Lattes. Em instalações novas, execute primeiro os scripts 26 e 29.
3. Para publicar uma planilha, abra **Banco de Professores → Importar planilha → Referência do Banco de Validadores**. Selecione o CSV ou Excel, confira os totais na prévia e clique em **Confirmar importação**.

## Como consultar

- O seletor **Base do banco** permite consultar a última **Planilha publicada** ou o **Cadastro do BI**. A planilha publicada abre por padrão quando disponível. Os filtros, os cartões e a tabela acompanham a base selecionada.
- Na planilha publicada, cada combinação de docente, e-mail, IES, UC e semestre aparece em uma linha. Origens diferentes na mesma combinação ficam juntas e podem ser filtradas individualmente. O total de docentes usa e-mails distintos. O total de vínculos exige UC e semestre preenchidos. Registros sem UC continuam visíveis na tabela.
- Combine os filtros de IES, origem, vínculo ativo, tempo de desligamento, formação, titulação, semestre, UC, Avaliação NQ e avaliação de Qualidade em Experiência de Aprendizagem Digital.
- Na planilha publicada, o status usa o campo **Vínculo ativo**. Valores em branco aparecem como **Não informado**. A data de desligamento, a área de formação, a titulação máxima e o Lattes vêm da planilha republicada. Quando faltar alguma informação e houver correspondência única, o BI pode usar a informação do cadastro associado. As notas manuais também vêm dessa correspondência.
- A coluna **Tempo de desligamento** mostra anos, meses e dias de calendário, pela data de Brasília. O total em dias corridos aparece ao passar o mouse sobre o valor e alimenta o filtro de 547 dias. Datas futuras aparecem como **Agendado**.
- A guia **Avaliação da Atuação na Validação** usa os registros da Monday. As avaliações da planilha aparecem nas colunas da tabela principal. Ao selecionar **Cadastro do BI**, o catálogo Monday também mostra as UCs de 2026.1 com **Revisor não identificado**.
- Vínculos legados que guardavam várias UCs no mesmo ID continuam com uma nota manual por vínculo antigo. As linhas exibem esse campo como **Nota do vínculo agrupado**.

O CSV de referência é enviado pelo próprio BI autenticado. Ele não acompanha o pacote do site. A publicação substitui a última referência e mantém os registros do cadastro e as notas manuais no Supabase.
