(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./equipe-core.js'));
  else root.BIEquipeBanco = factory(root.BIEquipeCore);
})(typeof window !== 'undefined' ? window : globalThis, function(C) {
  'use strict';
  const originOptions = ['Campus', 'Conteudista', 'CURADOR', 'NQ', 'VPA Aprendizagem Digital'];
  const statusLabels = {ativo:'Sim',desligado:'Não',externo:'Externo',agendado:'Desligamento agendado','nao-informado':'Não informado'};
  const sheetStatuses = new Map([['sim','ativo'],['nao','desligado'],['externo','externo']]);
  const noData = 'Não informado';
  const noRating = 'Sem dados de avaliação';
  const ratingFormat = new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:4});
  const notApplicable = 'Não se aplica';
  const filterFields = ['ies','origem','formacao','titulacao','semestre','uc','avaliacao','avaliacao_qualidade'];
  function filled(value) {
    return C.present(value) && !['—','–','-','#n/d','#n/a'].includes(C.norm(value));
  }
  function unique(values) {
    const options = new Map();
    for (const value of values.filter(filled)) {
      const label = C.text(value), key = C.norm(label);
      if (!options.has(key)) options.set(key, label);
    }
    return [...options.values()].sort((a,b)=>a.localeCompare(b,'pt-BR',{numeric:true}));
  }
  function unitNames(value) {
    return unique(String(value??'').split(/[|\r\n]+/));
  }
  function lattesLink(values) {
    const links = new Set(values.map(value=>{
      const safe = C.safeURL(value);
      if (!safe) return null;
      const url = new URL(safe);
      const id = url.pathname.match(/\b\d{16}\b/)?.[0];
      return id && /^(?:lattes|busca-cv-lattes)\.cnpq\.br$/i.test(url.hostname) ?
        'https://lattes.cnpq.br/'+id : safe;
    }).filter(Boolean));
    return links.size===1 ? links.values().next().value : '';
  }
  function status(row, reference) {
    if (row._catalog20261) return 'nao-informado';
    if (row._published) return sheetStatuses.get(row.vinculo_ref) || 'nao-informado';
    if (row.data_desligamento || row.vinculo_ativo === true) return C.state(row,reference);
    if (row.vinculo_ref === 'externo' || C.norm(row.ies)==='externo') return 'externo';
    if (row.vinculo_ativo === false || row.vinculo_ref === 'nao') return 'desligado';
    return row.vinculo_ref === 'sim' ? 'ativo' : 'nao-informado';
  }
  function ratingLabel(value) {
    if (!filled(value)) return '';
    const label = C.text(value);
    if (C.norm(label) === C.norm(notApplicable)) return notApplicable;
    if (C.norm(label) === C.norm(noRating)) return noRating;
    if (/^\d+(?:[.,]\d+)?$/.test(label)) {
      return ratingFormat.format(Number(label.replace(',','.')));
    }
    return label;
  }
  function ratingValues(row, field) {
    if (row._catalog20261) return [notApplicable];
    const values = unique([row[field], ...(row._reference?.[field]||[])].map(ratingLabel));
    const informed = values.filter(value=>value!==noRating && value!==notApplicable);
    if (informed.length) return informed;
    return values.length ? values : [row.semestre === '2026.1' ? notApplicable : noData];
  }
  function values(row, field) {
    if (field === 'avaliacao' || field === 'avaliacao_qualidade') return ratingValues(row,field);
    if (field === 'origem') return row.origens;
    if (field === 'formacao') return unique([row.formacao,...(row._reference?.formacao||[])]);
    if (field === 'titulacao') return unique([row.titulacao,...(row._reference?.titulacao||[])]);
    return filled(row[field]) ? [row[field]] : [];
  }
  const catalogOptions = {
    origem:originOptions,
    ies:['AGES','ANIMA HOLDING','Externo','FADERGS','FASEH','FPB','IBMR','SOCIESC','UAM','UNA','UNIBH','UNICURITIBA','UNIFACS','UNIFG (PE)','UNIRITTER','UNISOCIESC','UNISUL','UNP','USJT'],
    titulacao:['Doutorado','Doutorado em curso','Especialização','Graduação','Mestrado','Mestrado em andamento','Nível superior sem pós graduação','Pós-doutorado','Pós-doutorado em curso'],
    semestre:['2025.1','2025.2','2026.1','2026.2','2027.1'],
    avaliacao:['2,94','3,25','3,44','3,50','3,88','4,00','4,13','4,38','4,5625','4,63','4,75','4,88','5,00',notApplicable,noRating],
    avaliacao_qualidade:['1,00','3,00','4,00','5,00',notApplicable,noRating]
  };
  function options(rows, field) {
    const samples = [...(catalogOptions[field]||[]), ...rows.flatMap(row=>values(row,field))];
    if (rows.some(row=>!values(row,field).length)) samples.push(noData);
    return unique(samples);
  }
  function filter(rows, filters, reference = C.today()) {
    const query = C.norm(filters.search);
    return rows.filter(row=>{
      if (filters.status && status(row,reference)!==filters.status) return false;
      if (filters.tempo) {
        const days = C.elapsed(row,reference);
        if ((days===null?'sem-data':days>547?'acima':'ate')!==filters.tempo) return false;
      }
      if (!filterFields.every(field=>{
        if (!filters[field]) return true;
        const choices = values(row,field);
        return choices.length ? choices.some(value=>C.norm(value)===C.norm(filters[field])) : filters[field]===noData;
      })) return false;
      if (!query) return true;
      const searchable = [row.docente,row.email,row.ies,row.uc,row.semestre,row.formacao,row.titulacao,
        row._conteudista,...values(row,'formacao'),...row.origens];
      return C.norm(searchable.join(' ')).includes(query);
    });
  }
  const key = row => JSON.stringify([C.email(row.email),C.norm(row.docente),C.norm(row.ies),filled(row.uc)?C.norm(row.uc):'',C.text(row.semestre)]);
  function indexReference(rows) {
    const index = new Map();
    for (const row of rows) {
      const id = key(row);
      if (!index.has(id)) index.set(id,[]);
      index.get(id).push(row);
    }
    return index;
  }
  function expandRows(rows, index) {
    return rows.flatMap(row=>{
      const units = unitNames(row.uc);
      return (units.length ? units : ['']).map(uc=>{
        const result = {...row,uc,_sharedNote:units.length>1};
        const matches = index.get(key(result))||[];
        const extra = field => unique(matches.map(record=>record[field]));
        const statusValues = extra('vinculo_ref');
        const origins = extra('origem');
        const knownOrigins = Array.isArray(row.origens) ? row.origens : [row.origem];
        result.origens = unique([...knownOrigins,...origins]);
        if (!result.origens.length && row['É do NQ']==='Sim') result.origens = ['NQ'];
        result.vinculo_ref = statusValues.length===1 ? statusValues[0] : '';
        result._reference = Object.fromEntries(['formacao','avaliacao','avaliacao_qualidade','comentarios'].map(field=>[field,extra(field)]));
        if (!filled(row.titulacao)) result._reference.titulacao = extra('titulacao');
        result.lattes = C.safeURL(row.lattes)||lattesLink(matches.map(record=>record.lattes));
        return result;
      });
    });
  }
  function publishedRows(records, cadastro) {
    const grouped = indexReference(records);
    const registered = indexReference(cadastro);
    return [...grouped.entries()].map(([id, group])=>{
      const [base] = group;
      const matches = registered.get(id)||[];
      const previous = matches.length===1 ? matches[0] : {};
      const extra = field => unique(group.map(row=>row[field]));
      const statuses = extra('vinculo_ref');
      const dates = extra('data_desligamento');
      const degrees = extra('titulacao');
      const originalLinks = extra('lattes');
      return {
        ...previous,
        ...base,
        uc:filled(base.uc)?base.uc:'',
        vinculo_ref:statuses.length===1?statuses[0]:'',
        data_desligamento:dates.length>1?null:dates[0]||previous.data_desligamento,
        titulacao:degrees.length?'':previous.titulacao,
        lattes:originalLinks.length?lattesLink(originalLinks):previous.lattes,
        origens:extra('origem'),
        atuacoes:[],
        _published:true,
        _sourceCount:group.length,
        _reference:{...Object.fromEntries(['formacao','avaliacao','avaliacao_qualidade','comentarios'].map(field=>[field,extra(field)])),titulacao:degrees}
      };
    });
  }
  function bankStats(rows, reference) {
    const registered = rows.filter(row=>!row._catalog20261);
    const countPeople = set => new Set(set.map(row=>C.email(row.email)).filter(Boolean)).size;
    const links = registered.filter(row=>filled(row.uc)&&filled(row.semestre)).length;
    const sourceCount = registered.reduce((sum,row)=>sum+(row._sourceCount||1),0);
    return {
      people:countPeople(registered), links, missingUC:registered.length-links, sourceCount,
      active:countPeople(registered.filter(row=>status(row,reference)==='ativo')),
      departed:countPeople(registered.filter(row=>status(row,reference)==='desligado'))
    };
  }
  function csvMatrix(bytes) {
    let source;
    try { source = new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
    catch { source = new TextDecoder('windows-1252').decode(bytes); }
    const firstLine = source.split(/\r?\n/,1)[0];
    const separator = firstLine.split(';').length>firstLine.split(',').length ? ';' : ',';
    const matrix = [];
    let row = [], field = '', quoted = false;
    for (let i=0; i<source.length; i++) {
      const char = source[i];
      if (quoted) {
        if (char==='"' && source[i+1]==='"') {field+='"';i++;}
        else if (char==='"') quoted=false;
        else field+=char;
      } else if (char==='"' && !field) {
        quoted=true;
      } else if (char===separator || char==='\r' || char==='\n') {
        row.push(field);
        field='';
        if (char!==separator) {
          matrix.push(row);row=[];
          if (char==='\r' && source[i+1]==='\n') i++;
        }
      } else field+=char;
    }
    if (quoted) throw new Error('O CSV contém um campo com aspas sem fechar.');
    if (field || row.length) matrix.push([...row,field]);
    return matrix;
  }
  function parseReference(matrix,date1904=false) {
    const headers = {
      docente:'docente validador', email:'e-mail institucional', ies:'ies de vinculo',
      origem:'origem', vinculo_ref:'vinculo ativo', formacao:'area de formacao',
      uc:'unidade curricular', semestre:'semestre', avaliacao:'avaliacao nq',
      avaliacao_qualidade:'avaliacao qualidade em experiencia de aprendizagem digital', comentarios:'comentarios'
    };
    const header = matrix.slice(0,30).findIndex(row=>row.map(C.norm).includes(headers.docente));
    if (header<0) throw new Error('Cabeçalho DOCENTE VALIDADOR não encontrado no modelo Banco.');
    const columns = matrix[header].map(C.norm);
    const indexes = Object.entries(headers).map(([field,label])=>{
      const index = columns.indexOf(label);
      if (index<0 || index!==columns.lastIndexOf(label)) throw new Error('Confira a coluna '+label+' no modelo Banco.');
      return [field,index];
    });
    const optional = ['data de desligamento','titulacao maxima','lattes'].map(label=>{
      const index = columns.indexOf(label);
      if (index!==columns.lastIndexOf(label)) throw new Error('Coluna duplicada: '+label+'.');
      return index;
    });
    const [dateIndex, degreeIndex, lattesIndex] = optional;
    const records = [], skipped = [], invalidDates = [];
    matrix.slice(header+1).forEach((row, offset)=>{
      if (!row.some(C.present)) return;
      const record = Object.fromEntries(indexes.map(([field,i])=>[field,C.text(row[i])]));
      const rawEmail = C.email(record.email);
      const candidates = rawEmail.match(/[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/gi)||[];
      record.email = candidates.find(e=>/@(?:ulife|animaeducacao)\.com\.br$/i.test(e))||candidates[0]||rawEmail;
      record.vinculo_ref = C.norm(record.vinculo_ref);
      if (!filled(record.uc)) record.uc = '—';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email) || !record.docente || !record.ies || !/^\d{4}\.\d+$/.test(record.semestre)) {
        skipped.push(header+offset+2);
        return;
      }
      const rawDate = row[dateIndex];
      if (filled(rawDate)&&C.norm(rawDate)!=='externo') {
        try { record.data_desligamento = C.dateISO(rawDate,date1904); }
        catch { invalidDates.push(header+offset+2); }
      }
      if (filled(row[degreeIndex])) record.titulacao = C.text(row[degreeIndex]);
      const lattes = lattesLink([row[lattesIndex]]);
      if (lattes) record.lattes = lattes;
      records.push(record);
    });
    if (!records.length) throw new Error('Nenhuma linha da referência tem docente, e-mail, IES e semestre válidos.');
    if (records.length>10000) throw new Error('Limite de 10.000 linhas por referência.');
    return {rows:records,skipped,invalidDates};
  }
  // Filtros da tabela: usam os mesmos valores apresentados ao usuário.
  const tableFields=['docente','ies','origem','email','formacao','titulacao','uc','semestre','avaliacao','avaliacao_qualidade','data_desligamento'];
  const tableValue=(r,k)=>k==='origem'?(r.origem||(r['É do NQ']==='Sim'?'NQ':'')):r[k];
  const tableLabel=(r,k)=>filled(tableValue(r,k))?C.text(tableValue(r,k)):noData;
  function tableOptions(rows,k){return unique(rows.map(r=>tableLabel(r,k)));}
  function tableFilter(rows,f,reference=C.today()){
    const q=C.norm(f.search);
    return rows.filter(r=>{
      if(f.status&&status(r,reference)!==f.status)return false;
      if(f.tempo){const d=C.elapsed(r,reference),v=status(r,reference)==='externo'?'externo':d===null?'sem-data':d>547?'acima':'ate';if(v!==f.tempo)return false;}
      if(f.lattes&&Boolean(C.safeURL(r.lattes))!==(f.lattes==='com'))return false;
      if(f.comentarios){const c=C.norm(r.comentarios),v=!filled(c)?'sem':c==='nao se aplica'?'na':c==='sem dados de avaliacao'?'sem-dados':/^sem observacoes[.]?$/.test(c)?'sem-obs':'com';if(v!==f.comentarios)return false;}
      if(!tableFields.every(k=>!f[k]||C.norm(tableLabel(r,k))===C.norm(f[k])))return false;
      if(f.nq){const v=!r.vinculo_id||r._catalog20261?'desconhecido':r['É do NQ']==='Sim'?'sim':'nao';if(v!==f.nq)return false;}
      if(f.atuacao&&Boolean(r.atuacoes?.length)!==(f.atuacao==='com'))return false;
      return !q||C.norm([...tableFields.map(k=>tableValue(r,k)),r.comentarios,r.lattes,r._conteudista].join(' ')).includes(q);
    });
  }
  return {tableFields,tableOptions,tableFilter,statusLabels,filterFields,values,options,filter,indexReference,expandRows,publishedRows,bankStats,csvMatrix,parseReference,status,unique};
});
