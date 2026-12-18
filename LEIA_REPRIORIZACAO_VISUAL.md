# BI-Monday — V25.46.78-R2 · Repriorização visual

Atualização de interface de 18/12/2026, baseada na pasta BI-Monday recebida (V25.46.77), com o modelo "Repriorização visual do dia — NQ" como referência.

## Instalação

1. Descompacte o ZIP.
2. Abra a pasta BI-Monday e copie apenas `index.html`, `css/priorizacao.css` e `js/priorizacao.js` para os mesmos caminhos do seu repositório GitHub. Os demais arquivos da pasta foram mantidos para facilitar a conferência; os dois documentos de versão podem ser copiados também.
3. Faça o commit e o push normalmente. Não substitua nem apague a sua pasta .git.
4. Aguarde a publicação do GitHub Pages e pressione Ctrl + F5. O identificador no menu deve ser v25.46.78-R2 · Repriorização visual. CSS e JS da aba usam o identificador de cache 20261218rv2.

## Uso

A abertura apresenta diretamente o quadro de cartões à esquerda e a fila resultante à direita, conforme o protótipo NQ. Os indicadores ficam abaixo do quadro; as quatro cotas e os filtros ficam em uma seção recolhível, aberta por “Configurar cotas e filtros”. A fila aparece quando um rascunho real é gerado pelo motor.

- A aba "Priorização diária", modo "Integrada — UA e BDQ", usa as opções reais retornadas pela RPC de opções dinâmicas. Preferência inicial pelas matrizes E2A RADIAL e E2A LATO SENSU quando disponíveis; cotas inicialmente zeradas.
- Escolha matrizes, lotes, quatro cotas e status. Nenhum lote marcado equivale a todos da matriz.
- Arraste os cartões pela alça, ou use as setas. Alt + ↑/↓ funciona por teclado.
- "Voltar à automática" envia ordem_cartoes = null; a lista exibida sem ordem personalizada é somente uma lista de lotes disponíveis, não uma promessa de ordem global do motor.
- "Salvar prioridade de hoje" salva os pares matriz/lote e respectivas posições na RPC nq_priorizacao_salvar_configuracao. O servidor precisa confirmar a mesma ordem antes da consulta do rascunho real. Nenhuma publicação automática.
- A fila resultante é retornada pelo motor, não simulada nem reordenada no navegador para decidir a seleção. O painel apresenta ordem por revisor, ordem automática e variação quando esses campos são retornados. Uma alteração de filtro, cota ou ordem invalida o rascunho e bloqueia a publicação até a nova geração.
- O botão "Publicar prioridades" permanece separado, sujeito às permissões e confirmação existentes. O payload conserva os registros “Prioridade” retornados pelo motor, inclusive as pendências anteriores elegíveis e transferidas. Não filtra o rascunho publicado pela visualização dos cartões.
- A configuração salva pode ser recuperada pelo ID. Quando a sessão e o navegador permitem, o último ID salvo para o usuário e a data é lembrado localmente. O conteúdo continua no Supabase e a RPC autoriza seu acesso. Mudanças não salvas não são persistidas.
- Os totais nos cartões são demanda potencial fornecida pela RPC de opções, não quantidade elegível final. O resultado final vem exclusivamente do motor.

## Preservação

Nenhuma migração SQL ou Edge Function foi modificada. As etapas 2.3.3 e 2.3.4 permanecem no banco. Modo tradicional, histórico, indicadores, conferência, metas, filtros, exportação e outras abas foram conservados. Nenhuma conexão real com Monday ou Supabase foi executada na preparação desse pacote. A homologação de autoria 2.3.4.9.9 continua pendente.

## Verificação

Sintaxe JavaScript validada e execução dos manipuladores da interface em DOM simulado, com RPCs simuladas: seleção de cinco cartões, quatro cotas, alteração da ordem, lista de pendências fora do filtro, variação, fila, teclado, invalidação, retorno à automática, recuperação do ID, bloqueio de ordem divergente, payload de publicação simulado e perfil sem autorização. A verificação visual em navegador real e a homologação com os dados autenticados do BI permanecem necessárias; o executável de navegador local não estava disponível.
