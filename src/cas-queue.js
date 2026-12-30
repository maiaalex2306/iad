/* PERF-03D: journal local de operações CAS, isolado por identidade.
 * O módulo não assume sucesso antes do ACK do servidor e não executa upsert
 * como fallback. A integração no fluxo legado exige cobertura das demais
 * colunas e dos inserts/deletes antes de habilitar em produção. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  if(root) root.IADCASQueue=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* P0 CAS: uma trava por storage e identidade, compartilhada por todas
     as instancias criadas na mesma aba. Sem isso duas chamadas a create()
     podem enviar o mesmo operationId em paralelo e disputar o ACK local. */
  const voosPorStorage = new WeakMap();
  function create(storage,identity,send){
    if(!storage||!identity||typeof send!=='function') throw Error('Dependências CAS obrigatórias');
    const user=String(identity.userId||''),tenant=String(identity.tenantId||'');
    if(!user||!tenant) throw Error('Identidade incompleta');
    const key='iad-crm:cas:v273:'+encodeURIComponent(tenant)+':'+encodeURIComponent(user);
    function load(){
      const raw=storage.getItem(key);
      if(!raw) return [];
      const parsed=JSON.parse(raw);
      if(!Array.isArray(parsed)) throw Error('Fila CAS inválida; não sobrescrever');
      for(const x of parsed) if(!x||x.userId!==user||x.tenantId!==tenant||!x.operationId) throw Error('Fila de outra sessão');
      return parsed;
    }
    function save(queue){storage.setItem(key,JSON.stringify(queue));}
    /* ACK duravel antes de remover a operacao original: se cair a aba
       durante a reconciliacao, a proxima sessao recupera o recibo. */
    const receiptKey=key+':ack-v1';
    function receipts(){
      const raw=storage.getItem(receiptKey);
      if(!raw)return [];
      const found=JSON.parse(raw);
      if(!Array.isArray(found))throw Error('Recibos CAS invalidos; nao sobrescrever');
      for(const a of found) if(!a||!a.operation||a.operation.userId!==user||
        a.operation.tenantId!==tenant||!a.operation.operationId)
        throw Error('Recibos CAS de outra sessao');
      return found;
    }
    function persistReceipt(op,revision){
      const a=receipts();
      const found=a.find(x=>x.operation.operationId===op.operationId);
      if(found){
        if(JSON.stringify(found.operation)!==JSON.stringify(op))
          throw Error('Recibo CAS divergente');
        return;
      }
      a.push({operation:JSON.parse(JSON.stringify(op)),revisaoAtual:revision});
      storage.setItem(receiptKey,JSON.stringify(a));
    }
    function confirmReceipt(id){
      const a=receipts();
      const next=a.filter(x=>x.operation.operationId!==id);
      if(next.length!==a.length)storage.setItem(receiptKey,JSON.stringify(next));
      return next.length;
    }
    /* P0: só reconhecer uma edição como satisfeita quando o estado
       remoto comprova TODOS os campos do patch, a identidade/tenant
       coincidem e a revisão remota avançou. Nunca sobrescrever servidor. */
    function satisfazRemoto(op,remote,provaNoOp){
      if(!op||!remote||op.table!=='oportunidades'||
        String(remote.id)!==String(op.recordId)||
        String(remote.tenant_id)!==tenant||
        remote.revisao==null||op.expectedRevision==null||
        !Number.isSafeInteger(Number(remote.revisao))||
        !Number.isSafeInteger(Number(op.expectedRevision))||
        Number(remote.revisao)<Number(op.expectedRevision)||
        (!provaNoOp&&Number(remote.revisao)===Number(op.expectedRevision))||
        !op.patch||typeof op.patch!=='object'||Array.isArray(op.patch))return false;
      const keys=Object.keys(op.patch);
      if(!keys.length)return false;
      function igual(a,b){
        if(Object.is(a,b))return true;
        if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
        if(Array.isArray(a)!==Array.isArray(b))return false;
        if(Array.isArray(a))return a.length===b.length&&
          a.every(function(x,i){return igual(x,b[i]);});
        const ka=Object.keys(a),kb=Object.keys(b);
        return ka.length===kb.length&&
          ka.every(function(k){return Object.prototype.hasOwnProperty.call(b,k)&&igual(a[k],b[k]);});
      }
      return keys.every(function(k){
        return !['id','tenant_id','dono_id','revisao','criado_em','atualizado_em'].includes(k)&&
          Object.prototype.hasOwnProperty.call(remote,k)&&
          (igual(op.patch[k],remote[k])||
           (provaNoOp&&op.patch[k]===null&&((k==='orientacao'&&remote[k]!==null&&typeof remote[k]==='object'&&!Array.isArray(remote[k]))||(k==='historico_nutricao'&&Array.isArray(remote[k])))));
      });
    }
    /* Legacy import initialized blank commercial fields alongside conversation
       evidence. Only the exact initial-import shape qualifies. A null in
       ordinary edits remains a real edit, never a wildcard. */
    function importacaoLegada(op){
      if(!op||op.table!=='oportunidades'||op.expectedRevision!==0||
        typeof op.operationId!=='string'||!/^cas-[a-f0-9]+-/.test(op.operationId))return false;
      const p=op.patch, vazios=['gate_liberado_por','proximo_compromisso','desfecho','nutricao','historico_nutricao','orientacao','quadro'];
      if(!p||Object.keys(p).length!==10||!vazios.every(k=>Object.prototype.hasOwnProperty.call(p,k)&&p[k]===null))return false;
      const dims=['problema','prioridade','impacto','criterios','stakeholders','consenso','risco','processo'];
      if(!p.dims||Object.keys(p.dims).length!==dims.length||!dims.every(k=>p.dims[k]===0))return false;
      if(!Array.isArray(p.eventos)||p.eventos.length!==3||!p.eventos.every(x=>x&&typeof x.id==='string')||
        new Set(p.eventos.map(x=>x.id)).size!==3||
        !p.eventos.some(x=>x.tipo==='sistema'&&x.titulo==='Insight comercial: formulado')||
        !p.eventos.some(x=>x.tipo==='decision'&&x.canal==='LinkedIn')||
        !p.eventos.some(x=>x.tipo==='sistema'&&typeof x.titulo==='string'&&x.titulo.startsWith('Conversa no LinkedIn com ')))return false;
      return Array.isArray(p.snapshots)&&p.snapshots.length===1&&p.snapshots[0]&&p.snapshots[0].iad===0&&
        p.snapshots[0].dims&&Object.keys(p.snapshots[0].dims).length===dims.length&&dims.every(k=>p.snapshots[0].dims[k]===0);
    }
    function provaImportacaoLegada(op,remote,aceitarCamposPosteriores){
      if(!importacaoLegada(op)||!remote||String(remote.id)!==String(op.recordId)||
         String(remote.tenant_id)!==tenant||op.userId!==user||op.tenantId!==tenant||
         remote.revisao==null||!Number.isSafeInteger(Number(remote.revisao))||Number(remote.revisao)<0)return false;
      const p=op.patch;
      function igual(a,b){
        if(Object.is(a,b))return true;
        if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
        const keys=Object.keys(a);
        return keys.length===Object.keys(b).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(b,k)&&igual(a[k],b[k]));
      }
      if(!igual(p.dims,remote.dims)||!Array.isArray(remote.eventos)||!Array.isArray(remote.snapshots)||
        !p.eventos.every(e=>remote.eventos.filter(r=>r&&r.id===e.id).length===1&&remote.eventos.some(r=>igual(r,e)))||
        !p.snapshots.every(e=>remote.snapshots.some(r=>igual(r,e)))||
        !Array.isArray(remote.historico_nutricao)||!remote.orientacao||typeof remote.orientacao!=='object'||Array.isArray(remote.orientacao))return false;
      const campos=['gate_liberado_por','proximo_compromisso','desfecho','nutricao','quadro'];
      return campos.every(k=>Object.prototype.hasOwnProperty.call(remote,k)&&
        (remote[k]===null||(aceitarCamposPosteriores===true&&Number(remote.revisao)>0)));
    }
    /* Explicit read-only recovery archives the exact old operation before
       removing it. Never invent a receipt or send a stale patch to the DB. */
    function arquivarImportacaoComprovada(operationId,remote,aceitarCamposPosteriores){
      if(voos().has(key))throw Error('Fila CAS ocupada: aguarde a transmissão.');
      const op=load()[0];
      if(!op||op.operationId!==operationId||!provaImportacaoLegada(op,remote,aceitarCamposPosteriores))
        throw Error('Importação sem prova integral; edição preservada.');
      const history=archived(),anterior=history.find(x=>x.operation.operationId===operationId);
      if(anterior){
        if(JSON.stringify(anterior.operation)!==JSON.stringify(op)||anterior.motivo!=='importacao_legada_comprovada')
          throw Error('Histórico divergente; edição preservada.');
      }else{
        history.push({operation:JSON.parse(JSON.stringify(op)),revisaoRemota:Number(remote.revisao),
          motivo:'importacao_legada_comprovada',camposPosterioresPreservados:aceitarCamposPosteriores===true,
          arquivadaEm:new Date().toISOString()});
        storage.setItem(archiveKey,JSON.stringify(history));
      }
      const current=load();
      if(!current.length||JSON.stringify(current[0])!==JSON.stringify(op))throw Error('Fila alterada; recuperação interrompida.');
      current.shift();save(current);
      return {arquivada:true,revisao:Number(remote.revisao)};
    }
    /* Prova sem recibo: aceitar revisão igual apenas com igualdade de
       todos os campos, inclusive NULL explícito. */
    function provaExata(op,remote){
      return !!(op&&remote&&op.userId===user&&op.tenantId===tenant&&
        satisfazRemoto(op,remote,true)&&Object.keys(op.patch).every(k=>
          !(op.patch[k]===null&&remote[k]!==null)));
    }
    function arquivarComprovadaIndependente(operationId,remote,permitirLegado){
      if(voos().has(key))throw Error('Fila CAS ocupada; edição preservada.');
      const q=load(),i=q.findIndex(x=>x.operationId===operationId),op=q[i];
      if(!op||q.slice(0,i).some(x=>x.table===op.table&&x.recordId===op.recordId))
        throw Error('Há edição anterior do mesmo registro; fila preservada.');
      const exata=provaExata(op,remote);
      const legado=provaImportacaoLegada(op,remote,permitirLegado===true);
      if(!exata&&!legado)throw Error('Edição sem prova integral; preservada.');
      const motivo=exata?'edicao_comprovada_independente':'importacao_legada_comprovada';
      const h=archived(),anterior=h.find(x=>x.operation.operationId===operationId);
      if(anterior){
        if(JSON.stringify(anterior.operation)!==JSON.stringify(op)||
          !['edicao_comprovada_independente','importacao_legada_comprovada'].includes(anterior.motivo))
          throw Error('Arquivo divergente; operação preservada.');
      }else{
        h.push({operation:JSON.parse(JSON.stringify(op)),revisaoRemota:Number(remote.revisao),
          motivo,arquivadaEm:new Date().toISOString()});
        storage.setItem(archiveKey,JSON.stringify(h));
      }
      const atual=load(),j=atual.findIndex(x=>x.operationId===operationId);
      if(j<0||JSON.stringify(atual[j])!==JSON.stringify(op)||
        atual.slice(0,j).some(x=>x.table===op.table&&x.recordId===op.recordId))
        throw Error('Fila alterada; original arquivado, recuperação interrompida.');
      atual.splice(j,1);save(atual);
      return {arquivada:true,revisao:Number(remote.revisao)};
    }
    function reconhecerAplicada(operationId,remote){
      if(voos().has(key))throw Error('Fila CAS ocupada: aguarde a transmissão.');
      const q=load(),op=q[0];
      if(!op||op.operationId!==operationId)throw Error('Só a primeira edição pendente pode ser conciliada.');
      if(!satisfazRemoto(op,remote))throw Error('Campos divergentes: edição local preservada.');
      persistReceipt(op,Number(remote.revisao));
      const atual=load();
      if(!atual.length||atual[0].operationId!==operationId)
        throw Error('Fila CAS alterada: edição preservada.');
      atual.shift();
      save(atual);
      return {reconhecida:true,revisao:Number(remote.revisao)};
    }
    /* P0: escolha explicita do usuario por manter o servidor.
       Arquivar integralmente a edicao antes de retirar a cabeca da fila.
       Nao faz chamadas de rede nem altera o registro remoto. */
    const archiveKey=key+':resolved-v1';
    function archived(){
      const raw=storage.getItem(archiveKey);
      if(!raw)return [];
      const items=JSON.parse(raw);
      if(!Array.isArray(items)||items.some(function(item) {
        return !item||!item.operation||item.operation.userId!==user||
          item.operation.tenantId!==tenant||!item.operation.operationId;
      }))throw Error('Arquivo CAS invalido; operacoes preservadas.');
      return items;
    }
    function manterServidor(operationId,remote,expectedRemoteRevision){
      if(voos().has(key))throw Error('Fila CAS ocupada.');
      const op=load()[0];
      if(!op||op.operationId!==operationId)
        throw Error('Somente a primeira edicao pode ser resolvida.');
      if(!remote||String(remote.id)!==String(op.recordId)||
        String(remote.tenant_id)!==tenant||
        !Number.isSafeInteger(remote.revisao)||
        !Number.isSafeInteger(op.expectedRevision)||
        remote.revisao<=op.expectedRevision||
        remote.revisao!==expectedRemoteRevision||
        satisfazRemoto(op,remote))
        throw Error('Revisao remota mudou ou edicao sem conflito: fila preservada.');
      const history=archived();
      const anterior=history.find(function(x){
        return x.operation.operationId===operationId;
      });
      if(anterior) {
        /* Queda entre salvar historico e retirar a fila: retomada
           idempotente, sem perder o registro ou exigir um novo descarte. */
        if(JSON.stringify(anterior.operation)!==JSON.stringify(op)||
          anterior.revisaoRemota!==remote.revisao||
          anterior.motivo!=='usuario_optou_servidor')
          throw Error('Historico CAS divergente; fila preservada.');
      } else {
        history.push({operation:JSON.parse(JSON.stringify(op)),
          revisaoRemota:remote.revisao,motivo:'usuario_optou_servidor',
          arquivadaEm:new Date().toISOString()});
        storage.setItem(archiveKey,JSON.stringify(history));
      }
      const current=load();
      if(!current.length||current[0].operationId!==operationId)
        throw Error('Fila alterada; recuperacao interrompida.');
      current.shift();
      save(current);
      return {arquivada:true};
    }
    /* CAS P0: escolha EXPLICITA de reaplicar somente campos selecionados.
       Guarda a operação antiga no histórico ANTES de substituí-la por uma
       operação nova com revisão atual. Sem GET comprovando identidade/revisão,
       sem palavra de confirmação da interface e sem sucesso do CAS remoto
       não há confirmação de gravação. A revisão pode mudar novamente; a RPC
       então conserva a nova operação pendente, nunca faz força bruta. */
    function reaplicarLocal(operationId,remote,revisaoVista,campos,novoId) {
      if(voos().has(key))throw Error('Fila CAS ocupada: tente novamente.');
      const q=load(),op=q[0];
      if(!op||op.operationId!==operationId)
        throw Error('A edição mudou: somente a primeira pendência pode ser resolvida.');
      if(!remote||String(remote.id)!==String(op.recordId)||
        String(remote.tenant_id)!==tenant||
        !Number.isSafeInteger(remote.revisao)||
        !Number.isSafeInteger(op.expectedRevision)||
        remote.revisao<=op.expectedRevision||
        remote.revisao!==revisaoVista||
        satisfazRemoto(op,remote))
        throw Error('A revisão ou identidade mudou; edição local preservada.');
      if(!Array.isArray(campos)||!campos.length||
        campos.some(x=>typeof x!=='string'||!Object.prototype.hasOwnProperty.call(op.patch,x))||
        new Set(campos).size!==campos.length)
        throw Error('Seleção de campos inválida; edição preservada.');
      const bloqueados=['id','tenant_id','tenantId','dono_id','revisao','criado_em','atualizado_em'];
      if(campos.some(x=>!/^[a-z][a-z0-9_]*$/.test(x)||bloqueados.includes(x)))
        throw Error('Campo reservado no CAS; edição preservada.');
      const patch={};
      const iguais=function(a,b) {
        if(Object.is(a,b))return true;
        try{return JSON.stringify(a)===JSON.stringify(b);}catch(e){return false;}
      };
      for(const campo of campos){
        if(!Object.prototype.hasOwnProperty.call(remote,campo))
          throw Error('O campo selecionado não veio do servidor; edição preservada.');
        if(!iguais(op.patch[campo],remote[campo]))
          patch[campo]=JSON.parse(JSON.stringify(op.patch[campo]));
      }
      const history=archived();
      const anterior=history.find(x=>x.operation.operationId===operationId);
      if(anterior) {
        if(JSON.stringify(anterior.operation)!==JSON.stringify(op)||
          anterior.revisaoRemota!==remote.revisao||
          anterior.motivo!=='usuario_reaplicou_local'||
          JSON.stringify(anterior.camposSelecionados)!==JSON.stringify(campos))
          throw Error('Recuperação previamente preparada é diferente; edição preservada.');
        novoId=anterior.novaOperacaoId;
      } else {
        if(Object.keys(patch).length&&
          (typeof novoId!=='string'||novoId.length<8||novoId.length>180||
           novoId===operationId||
           q.some(x=>x.operationId===novoId)||
           receipts().some(x=>x.operation.operationId===novoId)||
           history.some(x=>x.operation.operationId===novoId)))
          throw Error('Novo identificador de operação inválido; edição preservada.');
        if(!Object.keys(patch).length)novoId='';
        history.push({operation:JSON.parse(JSON.stringify(op)),
          revisaoRemota:remote.revisao,motivo:'usuario_reaplicou_local',
          novaOperacaoId:novoId,camposSelecionados:campos.slice(),
          arquivadaEm:new Date().toISOString()});
        storage.setItem(archiveKey,JSON.stringify(history));
      }
      const atual=load();
      if(!atual.length||atual[0].operationId!==operationId)
        throw Error('Fila mudou durante a recuperação: preservada.');
      if(Object.keys(patch).length){
        if(!novoId)throw Error('Operação nova ausente no histórico; fila preservada.');
        atual[0]=Object.assign({},op,{
          operationId:novoId,expectedRevision:remote.revisao,patch:patch
        });
      } else atual.shift();
      save(atual);
      return {arquivada:true,enfileirada:!!Object.keys(patch).length,
        camposReaplicados:Object.keys(patch).length};
    }
    function voos() {
      let mapa=voosPorStorage.get(storage);
      if(!mapa){mapa=new Map();voosPorStorage.set(storage,mapa);}
      return mapa;
    }
    function enqueue(op){
      if(!op||op.userId!==user||op.tenantId!==tenant||!op.operationId) throw Error('Operação CAS de outra sessão');
      const q=load();
      const previous=q.find(x=>x.operationId===op.operationId)||
        receipts().find(x=>x.operation.operationId===op.operationId)?.operation||
        archived().find(x=>['importacao_legada_comprovada','edicao_comprovada_independente'].includes(x.motivo)&&x.operation.operationId===op.operationId)?.operation;
      if(previous){
        if(JSON.stringify(previous)!==JSON.stringify(op)) throw Error('Idempotência divergente');
        return q.length;
      }
      q.push(JSON.parse(JSON.stringify(op)));save(q);return q.length;
    }
    function flush(){
      /* Reentrada compartilha o ACK da tentativa corrente. Não declarar
         busy como conflito nem criar um segundo envio para a mesma fila. */
      const mapa=voos();
      if(mapa.has(key)) return mapa.get(key);
      const tentativa=(async function(){
      let sent=0;
      const acks=[];
      try{
        let q=load();
        while(q.length){
          const op=q[0];
          const prior=receipts().find(x=>x.operation.operationId===op.operationId);
          const res=prior?{estado:'ok',revisao_atual:prior.revisaoAtual}:await send(op);
          if(!res||res.estado!=='ok') return {sent,blocked:true,reason:res&&res.estado||'sem_confirmacao',acks};
          const latest=load();
          if(!latest.length||latest[0].operationId!==op.operationId) throw Error('Fila alterada durante o envio');
          persistReceipt(op,res.revisao_atual);
          latest.shift();save(latest);sent++;acks.push({operationId:op.operationId,revisaoAtual:res.revisao_atual});
          q=latest;
        }
        return {sent,blocked:false,acks};
      } finally { /* limpeza de inflight no encerramento da promessa */ }
      })();
      const compartilhada=tentativa.finally(function(){
        if(mapa.get(key)===compartilhada) mapa.delete(key);
      });
      mapa.set(key,compartilhada);
      return compartilhada;
    }
    /* P0 CAS v286.111 — drenagem segura por REGISTRO.
       Uma operação com conflito de revisão não impede alterações de outras
       oportunidades. A ordem original de um MESMO registro é inviolável.
       Falha de rede/timeout não é conflito comprovado: interromper tudo.
       Recibos ACK são persistidos ANTES da remoção, sem sobrescrever remoto.
       Compatibilidade: flush() mantém o comportamento antigo para consumidores
       e testes legados até o fluxo de migração ser homologado. */
    function flushIndependentes() {
      const mapa=voos();
      if(mapa.has(key)) return mapa.get(key);
      const tentativa=(async function(){
        let sent=0;
        const acks=[],bloqueados=new Set();
        for(;;) {
          const fila=load();
          const op=fila.find(function(x) {
            if(!x.table||!x.recordId)throw Error('Operação CAS sem identidade do registro; fila preservada.');
            return !bloqueados.has(String(x.table)+'|'+String(x.recordId));
          });
          if(!op)break;
          const grupo=String(op.table)+'|'+String(op.recordId);
          const prior=receipts().find(function(x) {
            return x.operation.operationId===op.operationId;
          });
          /* Uma falha HTTP, timeout ou token vencido deve interromper:
             nunca transformar erro de comunicação em conflito de revisão. */
          const res=prior&&Number(prior.revisaoAtual)>Number(op.expectedRevision)?{estado:'ok',revisao_atual:prior.revisaoAtual}:await send(op);
          if(!res||res.estado!=='ok') {
            if(res&&res.estado==='conflito') {
              bloqueados.add(grupo);
              continue;
            }
            return {sent,blocked:true,reason:res&&res.estado||'sem_confirmacao',
              acks,gruposBloqueados:bloqueados.size};
          }
          /* A palavra ok sem uma revisão MONOTÔNICA não é prova de
             gravação. Manter a operação pendente, inclusive se a resposta
             HTTP veio incompleta ou o recibo antigo está corrompido. */
          const novaRevisao=res.revisao_atual==null?NaN:Number(res.revisao_atual);
          if(!Number.isSafeInteger(novaRevisao)||
             !Number.isSafeInteger(Number(op.expectedRevision))||
             novaRevisao<Number(op.expectedRevision)||
             (novaRevisao===Number(op.expectedRevision)&&
               (!res.provaRemota||Number(res.provaRemota.revisao)!==novaRevisao||!satisfazRemoto(op,res.provaRemota,true))))
            throw Error('CAS ACK sem revisão válida; operação preservada.');
          const latest=load();
          const indice=latest.findIndex(function(x) {return x.operationId===op.operationId;});
          if(indice<0||JSON.stringify(latest[indice])!==JSON.stringify(op))
            throw Error('Fila alterada durante envio CAS; preservar operação e recibo.');
          /* Comprovadamente é a primeira operação ainda pendente do registro.
             Nunca permitir que duas alterações do mesmo registro troquem de ordem. */
          if(latest.slice(0,indice).some(function(x) {
            return x.table===op.table&&x.recordId===op.recordId;
          }))throw Error('Ordem do registro CAS alterada; operação preservada.');
          persistReceipt(op,novaRevisao);
          latest.splice(indice,1);
          save(latest);
          sent++;
          acks.push({operationId:op.operationId,revisaoAtual:novaRevisao});
        }
        return {sent,blocked:bloqueados.size>0,
          reason:bloqueados.size?'conflito':'',
          acks,gruposBloqueados:bloqueados.size};
      })();
      const compartilhada=tentativa.finally(function(){
        if(mapa.get(key)===compartilhada)mapa.delete(key);
      });
      mapa.set(key,compartilhada);
      return compartilhada;
    }
    return Object.freeze({enqueue,flush,flushIndependentes,
      pending:()=>load().map(x=>JSON.parse(JSON.stringify(x))),
      pendingAcks:()=>receipts().map(x=>JSON.parse(JSON.stringify(x))),
      confirmAck:confirmReceipt,
      satisfazRemoto:satisfazRemoto,
      importacaoLegada,provaImportacaoLegada,arquivarImportacaoComprovada,provaExata,arquivarComprovadaIndependente,
      reconhecerAplicada:reconhecerAplicada,
      manterServidor:manterServidor,
      reaplicarLocal:reaplicarLocal,
      archived:()=>archived().map(function(x){return JSON.parse(JSON.stringify(x));})});
  }
  return Object.freeze({create});
});