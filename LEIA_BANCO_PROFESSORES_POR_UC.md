# Banco de Professores por UC

## Publicar a atualização

1. No site existente, publique a pasta `BI-Monday` do pacote. Se a primeira versão de Banco de Professores por UC já estiver publicada, substitua `index.html` e `js/dashboard.js` para atualizar o título. Se o site estiver na Priorização V6, substitua também `css/equipe.css` e `js/equipe.js` e acrescente `js/equipe-banco.js`, mantendo as pastas.
2. Para carregar os campos da planilha de referência, execute uma vez `docs/29_BANCO_PROFESSORES_REFERENCIA.sql` no SQL Editor do Supabase do BI. O script pressupõe que o cadastro institucional do SQL 26 já está instalado.
3. No BI, abra **Banco de Professores → Importar planilha → Referência do Banco de Validadores**. Selecione o CSV ou Excel no modelo Banco, confira o total de correspondências e clique em **Confirmar importação**.

## Como consultar

- A primeira coluna identifica o docente. A UC e o semestre vêm logo ao lado. Um docente com várias UCs no mesmo semestre aparece em várias linhas.
- Combine os filtros de IES, origem, vínculo ativo, tempo de desligamento, formação, titulação, semestre, UC, Avaliação NQ e avaliação de Qualidade em Experiência de Aprendizagem Digital.
- O tempo de desligamento usa dias corridos pela data de Brasília. O filtro distingue até 547 dias e acima de 547 dias. Vínculos sem indicação na fonte aparecem como **Não informado**.
- A referência usa docente, e-mail, IES, UC e semestre para localizar o vínculo cadastrado. A prévia indica o total compatível e informa as linhas com identificação inválida. A referência não cria vínculos. As origens diferentes para a mesma combinação ficam na mesma linha e podem ser filtradas individualmente.
- A Monday continua sendo a fonte da guia **Avaliação da Atuação na Validação**. As notas da referência aparecem nas colunas de avaliação do cadastro. Os registros do catálogo de 2026.1 aparecem como **Revisor não identificado** quando a UC não tem vínculo nominal no cadastro.
- Vínculos legados que guardavam várias UCs no mesmo ID continuam com uma nota manual por vínculo antigo. As linhas exibem esse campo como **Nota do vínculo agrupado**.

O CSV de referência é enviado pelo próprio BI autenticado. Ele não acompanha o pacote do site. A publicação substitui a última referência e mantém os registros do cadastro e as notas manuais no Supabase.
