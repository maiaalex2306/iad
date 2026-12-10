/* LH: preparação comercial determinística, sem inventar fatos. */
(function(root){const api=(function factory(){
  const str=v=>String(v==null?'':v).trim();
  const knownDate=v=>{const t=str(v);if(!t)return '';if(/^\d{4}-\d{2}-\d{2}$/.test(t))return t;const n=Date.parse(t);return Number.isFinite(n)&&/^\d{4}-\d{2}-\d{2}[T ]/.test(t)?new Date(n).toISOString():t;};
  const fold=v=>str(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
  function mergeMessages(...lists){
    const out=[], seen=new Set();
    for(const list of lists)for(const m of Array.isArray(list)?list:[]){
      if(!m||!str(m.texto))continue;
      const x={...m,de:str(m.de),texto:str(m.texto),quando:knownDate(m.quando)};
      const key=JSON.stringify([fold(x.de),x.nosso===true?'sdr':x.cliente===true?'cliente':x.nosso===false?'externo':'?',x.quando,x.texto.replace(/\s+/g,' ')]);
      if(!seen.has(key)){seen.add(key);out.push(x);}
    }
    return out.sort((a,b)=>a.quando.localeCompare(b.quando));
  }
  function history(raw,lead,sdr){
    const fields=['fullmessaginghistory','campaignmessaginghistory'], messages=[], opaque=[];
    function walk(v,depth=0){
      if(depth>15||v==null)return false;
      if(typeof v==='string'){
        try{const p=JSON.parse(v);if(p&&typeof p==='object')return walk(p,depth+1);}catch{}
        return false;
      }
      if(Array.isArray(v)){let complete=true;for(const x of v)if(!walk(x,depth+1))complete=false;return complete;}
      if(typeof v!=='object')return false;
      const flat={};for(const [k,x] of Object.entries(v))flat[k.toLowerCase().replace(/[^a-z0-9]/g,'')]=x;
      const value=flat.text||flat.messagetext||flat.texto||flat.body||flat.message;
      let from=flat.from||flat.sender||flat.author||flat.de||flat.sendername;
      if(from&&typeof from==='object')from=from.name||from.full_name||from.fullName||'';
      if(typeof value==='string'&&str(value)){
        const own=!!(sdr&&fold(from)===fold(sdr)), client=!!(lead&&fold(from)===fold(lead));
        messages.push({de:str(from),texto:value,quando:str(flat.sendatiso||flat.sendat||flat.sentat||flat.timestamp||flat.date||flat.quando),nosso:own?true:client?false:null,cliente:client});
        return true;
      }
      const children=Object.values(v).filter(x=>x&&typeof x==='object');
      if(!children.length)return false;
      let complete=true;for(const x of children)if(!walk(x,depth+1))complete=false;
      return complete;
    }
    for(const k of fields){const v=raw[k];if(v!=null&&v!==''&&!walk(v))opaque.push({campo:k,valor:typeof v==='string'?v:JSON.stringify(v)});}
    return {messages:mergeMessages(messages),opaque};
  }
  function classify(l,marked){
    const messages=(l.conversa||[]).filter(m=>m.cliente===true||(m.cliente===undefined&&m.nosso===false&&fold(m.de)===fold(l.nome)&&fold(l.nome)));
    const last=messages[messages.length-1];
    const reply=fold(last?last.texto:l.resposta);
    const all=fold(messages.map(m=>m.texto).join(' '));
    const blocked=l.bloqueioLH===true||/\b(?:nao me (?:contat(?:e|em)|contact(?:e|em)|envi(?:e|em)|procur(?:e|em))|nao (?:quero|desejo) (?:mais )?receber|nao quero (?:ser )?contatado|(?:remova|retire|tire)(?:-me| me)?[^.!?]{0,26}(?:lista|mailing|mensagens)|(?:me |meu |quero me |solicito o )descadastr\w*|parem? de (?:enviar|contatar)|unsubscribe)\b/i.test(all+' '+reply);
    const signals=[...(l.sinaisDaIA||[]),...(l.sinaisLocais||[])].filter(s=>s&&str(s.evidence)&&reply.includes(fold(s.evidence)));
    let priority='P3',reason='Resposta a qualificar',days=1;
    if(blocked){priority='P7';reason='Solicitação de não contato';days=0;}
    else if(l.saiuEm||!l.empresa||/(?:nao (?:tenho|tem) relacao|nao (?:trabalho|estou) mais|nao e minha (?:area|funcao)|minha funcao nao)/.test(reply)){priority='P6';reason='Vínculo ou interlocutor a confirmar';days=7;}
    else if(/(?:sem orcamento|nao temos orcamento|proximo ciclo|ano que vem)/.test(reply)){priority='P4';reason='Momento ou orçamento futuro';days=90;}
    else if(!reply){priority='P5';reason='Sem resposta do prospect';days=15;}
    else if(l.respostaDaIA==='negativa'||/(?:nao (?:tenho|temos) interesse|nao interessa)/.test(reply)){priority='P5';reason='Recusa ou baixa aderência';days=90;}
    else if(signals.some(s=>['pedido_proposta','reuniao'].includes(s.type))){priority='P1';reason='Solicitação comercial explícita a validar';days=0;}
    else if(signals.some(s=>['modernizacao_ete','consumo_agua','reuso','expansao','problema','custos','interesse_solucoes'].includes(s.type))){priority='P2';reason='Sinal comercial específico a validar';days=0;}
    else if(/^(?:sim|positivo|correto|pode)[!. ]*$/.test(reply)){priority='P3';reason='Resposta afirmativa — recuperar a pergunta original';days=1;}
    else if(l.respostaDaIA==='neutra'||/^(?:obrigad[oa]|valeu|ok|agradeco|otimo|tudo bem)[!. ]*$/.test(reply)){priority='P4';reason='Cortesia ou interesse indefinido';days=7;}
    const nurture=blocked||marked===false;
    if(blocked)signals.length=0;
    return {priority,reason,days:nurture?Math.max(days,blocked?0:7):days,nurture,blocked,signals};
  }
  /* Divide a transcrição sem eliminar caracteres. Histórico opaco não
     atribui autoria; mensagens confirmadas continuam identificadas. */
  function historyParts(lead,limite=4800){
    if(!Number.isInteger(limite)||limite<256)throw Error('Limite de trecho inválido.');
    const linhas=[];
    for(const h of lead.historicoBruto||[])linhas.push({texto:'Histórico bruto ('+String(h.campo||'origem')+'; autoria não confirmada):\n'+String(h.valor||'')+'\n',cliente:false});
    for(const m of mergeMessages(lead.conversa||[])){
      const cliente=m.cliente===true||(m.cliente===undefined&&m.nosso===false&&fold(m.de)===fold(lead.contato||lead.nome)&&!!fold(m.de));
      linhas.push({texto:(m.nosso===true?'SDR':cliente?'Prospect':'Autor não identificado')+' ['+(m.quando||'data não informada')+']: '+m.texto+'\n',cliente,original:m.texto});
    }
    const partes=[];let parte={texto:'',falas:[]};
    function flush(){if(parte.texto){partes.push(parte);parte={texto:'',falas:[]};}}
    for(const l of linhas){
      if(l.texto.length<=limite&&parte.texto.length+l.texto.length>limite)flush();
      if(l.texto.length<=limite){parte.texto+=l.texto;if(l.cliente)parte.falas.push(l.original);continue;}
      flush();
      for(let i=0;i<l.texto.length;){let fim=Math.min(l.texto.length,i+limite);if(fim<l.texto.length&&/[\uD800-\uDBFF]/.test(l.texto[fim-1]))fim--;const t=l.texto.slice(i,fim);parte.texto=t;if(l.cliente)parte.falas.push(t);flush();i=fim;}
    }
    flush();return partes.length?partes:[{texto:'',falas:[]}];
  }
  function briefing(l,c,op,policy){
    const full=mergeMessages(l.conversa||[]);
    const last=full.filter(m=>m.cliente===true||(m.cliente===undefined&&m.nosso===false&&fold(m.de)===fold(l.nome)&&fold(l.nome))).pop();
    const previous=last?full.slice(0,full.indexOf(last)).filter(m=>m.nosso===true).pop():null;
    const name=str(c.nome||l.nome).split(/\s+/)[0]||'Olá';
    const hasContext=!!(last&&previous&&last.quando&&previous.quando&&previous.quando<=last.quando);
    const ai=l.briefingIA||{};
    const approach=policy.blocked?'Não abordar; registrar a preferência do contato.':policy.priority==='P6'?'Confirmar vínculo e identificar o responsável correto, sem presumir a empresa atual.':!hasContext?'Recuperar a mensagem original e confirmar o assunto antes de propor solução.':policy.nurture?'Retomar apenas no prazo e pelo canal adequado; verificar aderência e momento.':'Dar continuidade ao assunto da SDR, confirmar necessidade e combinar o próximo passo.';
    const message=policy.blocked?'Não enviar.':policy.priority==='P6'?'Você poderia indicar qual área é responsável pelo assunto que abordamos?':policy.nurture&&policy.priority==='P5'?'Não insistir agora. Revisar aderência antes de qualquer nova abordagem.':hasContext&&str(l.pergunta)?str(l.pergunta):`${name}, tudo bem? Estou dando continuidade ao contato anterior. Podemos confirmar o assunto e entender se faz sentido conversar neste momento?`;
    return [
      `INTELIGÊNCIA COMERCIAL — ${policy.priority} | ${policy.reason}`,
      `Destino: ${policy.nurture?'Nutrição do contato':'Pipeline'}${policy.blocked?' — NÃO CONTATAR':''}`,
      `Empresa informada: ${l.empresa||'Não identificada'} | Segmento: ${l.segmentoSugerido||'Não informado'} | Unidade/local: ${l.empresaCidade||'Não informado'}`,
      `Contato: ${c.nome||l.nome||'Não informado'} | Cargo: ${c.cargo||l.cargo||'Não informado'} | Papel sugerido: ${c.papel||l.papelSugerido||'Não informado'}`,
      `Perfil e responsabilidades: ${l.headline||'Não informado'} | ${l.oQueFazLa||'Não informado'}`,
      l.resumo?`Resumo profissional: ${l.resumo}`:'',l.competencias?`Competências informadas: ${l.competencias}`:'',
      l.empresaDescricao?`Descrição da empresa: ${l.empresaDescricao}`:'',
      `E-mail: ${c.email||l.email||'Não informado'} | E-mail pessoal: ${c.emailPessoal||'Não informado'} | Telefone: ${c.telefone||l.telefone||'Não informado'} | Telefone comercial: ${c.telefoneComercial||'Não informado'} | LinkedIn: ${c.linkedin||l.linkedin||'Não informado'}`,
      `Campanha: ${l.campanha||'Não informada'} | SDR: ${l.operador||'Não identificada'} | Última resposta: ${l.respostaEm||'Não informada'}`,
      l.saiuEm?`Atenção: desligamento indicado em ${l.saiuEm}; confirmar vínculo antes de abordar.`:'',
      `Resumo factual: ${last?'Prospect declarou: '+last.texto:'Não há resposta atribuída com segurança.'}${previous?' | Mensagem anterior da SDR: '+previous.texto:' | Mensagem anterior da SDR não identificada.'}`,
      `Sinais com citação: ${policy.signals.map(s=>`${s.type}: "${s.evidence}"`).join('; ')||'Nenhum sinal específico confirmado.'}`,
      `Hipótese/reenquadramento (validar, não é necessidade comprovada): ${l.insight||'Investigar aderência conforme cargo, segmento e contexto.'}`,
      (hasContext||l.historicoBruto&&l.historicoBruto.length)&&ai.analise?`Leitura da IA (interpretação a validar): ${ai.analise}`:'',
      l.limiteAnaliseLH||'',
      ...(Array.isArray(l.analiseTrechosLH)?l.analiseTrechosLH.map(t=>'Análise do trecho '+t.numero+'/'+t.total+' (interpretação a validar): '+t.resumo):[]),
      hasContext&&ai.hipoteses?`Hipóteses da IA (não confirmadas): ${ai.hipoteses}`:'',
      `Contexto CRM: ${op.titulo||''} | Etapa: ${op.etapa||''}${op.proximoCompromisso&&op.proximoCompromisso.data?' | Compromisso existente: '+op.proximoCompromisso.data:''}. Preservar compromissos e histórico existentes.`,
      `Próxima ação: ${approach}${!policy.blocked&&hasContext&&ai.acao?' Sugestão IA (validar): '+ai.acao:''}`,
      `LinkedIn (rascunho): ${message}`,
      `E-mail (rascunho): ${policy.blocked?'Não enviar.':hasContext&&ai.email&&!policy.nurture?ai.email:'Assunto: Continuidade do contato — '+(l.empresa||'qualificação')+'\n'+message}`,
      `Telefonema (roteiro): ${policy.blocked?'Não ligar.':hasContext&&ai.telefone&&!policy.nurture?ai.telefone:`${name}, estou dando continuidade ao contato de ${l.operador||'nossa equipe'}. ${approach} Confirme se é um bom momento para conversar.`}`,
      `Perguntas: ${policy.blocked?'Não abordar.':hasContext&&ai.perguntas&&!policy.nurture?ai.perguntas:'Qual é a sua responsabilidade no tema? Existe necessidade ou projeto em avaliação? Quem mais participa? Qual o próximo passo adequado?'}`,
      `Prazo sugerido: ${policy.blocked?'Sem contato automático':policy.days===0?'Hoje':policy.days+' dia(s)'}`,
      `Histórico de mensagens recebidas na importação (${full.length}):\n${full.map(m=>`${m.quando||'Data não informada'} | ${m.de||'Autor não identificado'}: ${m.texto}`).join('\n')||'Não recebido.'}`,
      ...(l.historicoBruto||[]).map(h=>`Histórico original não estruturado (${h.campo}; autoria não inferida):\n${h.valor}`),
      'Informações ausentes devem ser verificadas. Nenhum e-mail, telefonema ou compromisso foi realizado por esta análise.'
    ].filter(Boolean).join('\n\n');
  }
  function appendNotes(old,block){old=String(old==null?'':old);return old.includes(block)?old:[old,block].filter(Boolean).join('\n\n────────────────────\n\n');}
  return {mergeMessages,history,historyParts,classify,briefing,appendNotes};
})();if(typeof module==='object'&&module.exports)module.exports=api;else root.IADLHBriefing=api;})(typeof window!=='undefined'?window:globalThis);
