/* A caixa de saída: o que ainda não chegou ao servidor.
   =====================================================
   Desde a v180 o servidor é a única verdade e a memória é a única cópia
   local — de propósito, porque foi o `localStorage` mandando que produziu
   carteira de uma empresa no aparelho de outra.

   Só que "a memória é a única cópia" tem um preço que ninguém tinha pago
   ainda: quando o envio falha, o que foi feito existe SÓ na aba aberta. Basta
   fechar, recarregar, o telefone matar a aba para economizar memória — e
   dezessete oportunidades importadas do Linked Helper somem sem nunca terem
   existido em lugar nenhum. Foi exatamente isso que aconteceu.

   Isto aqui não desfaz a regra: não é uma segunda verdade que compete com o
   servidor, e nada lê daqui para montar a tela. É uma FILA DE ENVIO — o que
   já foi feito e ainda não chegou lá. Fica gravada antes de cada tentativa e
   só é apagada quando o servidor confirma.

   Fica em IndexedDB e não em localStorage por dois motivos: a carteira inteira
   não cabe nos 5 MB do localStorage, e é onde os anexos já moram.

   Guarda o dono junto. Fila de um login não é resgatada por outro: seria o
   mesmo vazamento entre empresas que a v180 existe para impedir. */
(function (global) {
  'use strict';

  const BANCO = 'iad-crm-pendencias';
  const VERSAO = 1;
  const LOJA = 'fila';
  const CHAVE = 'unica';

  let bancoAberto = null;
  const ultimos=new Map(), serial=new Map(), ramificacoes=new Map();
  function chave(dono,tenant){return 'v2|'+encodeURIComponent(tenant)+'|'+encodeURIComponent(dono);}
  function token(){return global.crypto&&global.crypto.randomUUID?global.crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}
  function sequenciar(k,fn){
    const atual=(serial.get(k)||Promise.resolve()).catch(function(){}).then(fn);
    serial.set(k,atual);
    return atual.finally(function(){if(serial.get(k)===atual)serial.delete(k);});
  }
  function recibo(r){return {id:r.id,geracao:r.geracao||r.quando};}
  function igual(a,b){return !!(a&&b&&a.id===b.id&&a.geracao===b.geracao);}
  function legadoCompativel(r,dono,tenant){
    if(!r||!r.estado||r.donoId!==dono)return false;
    let provados=0;
    for(const lista of Object.values(r.estado).concat([r.basesCAS||[]])){
      if(!Array.isArray(lista))continue;
      for(const item of lista){
        if(!item||typeof item!=='object')continue;
        const t=item.tenantId||item.tenant_id;
        if(t&&t!==tenant)return false;
        if(t===tenant)provados++;
      }
    }
    return provados>0;
  }

  function disponivel() { return !!global.indexedDB; }

  function abrir() {
    if (bancoAberto) return Promise.resolve(bancoAberto);
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) return reject(new Error('Este navegador não guarda a fila de envio.'));
      const req = indexedDB.open(BANCO, VERSAO);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(LOJA)) db.createObjectStore(LOJA, { keyPath: 'id' });
      };
      req.onsuccess = function () { bancoAberto = req.result; resolve(bancoAberto); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function promessa(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  /* Quanta coisa tem aqui dentro, em linguagem de gente. É o que a faixa
     mostra: "17 oportunidades" diz muito mais do que "1 pendência". */
  const CONTADAS = [
    ['contas', 'empresa', 'empresas'],
    ['contatos', 'contato', 'contatos'],
    ['oportunidades', 'oportunidade', 'oportunidades'],
    ['tarefas', 'tarefa', 'tarefas'],
    ['notas', 'nota', 'notas']
  ];

  function resumir(estado) {
    if (!estado) return '';
    const partes = [];
    CONTADAS.forEach(function (c) {
      const n = (estado[c[0]] || []).length;
      if (n) partes.push(n + ' ' + (n === 1 ? c[1] : c[2]));
    });
    return partes.join(', ');
  }

  /* P0 PERF-42: escopo por usuário e empresa; limpeza condicionada ao
     recibo exato. Outra aba preserva uma ramificação, sem substituir a fila. */
  function guardar(estado,donoId,basesCAS,tenantId){
    if(!disponivel()||!estado||!donoId||!tenantId)return Promise.resolve(false);
    const k=chave(donoId,tenantId);
    /* Capturar antes da primeira espera: a UI pode editar ou trocar de
       identidade enquanto outra transação IndexedDB estiver em andamento. */
    let snapshot,bases;
    try{
      const clonar=global.structuredClone||function(x){return JSON.parse(JSON.stringify(x));};
      snapshot=clonar(estado);
      bases=clonar(Array.isArray(basesCAS)?basesCAS:[]);
    }catch(e){return Promise.reject(Error('Não foi possível capturar alterações offline.'));}
    return sequenciar(k,()=>abrir().then(db=>new Promise((resolve,reject)=>{
      const tx=db.transaction([LOJA],'readwrite'),loja=tx.objectStore(LOJA);
      const req=loja.get(k);let novo,conflito=false;
      req.onsuccess=function(){
        const atual=req.result;
        conflito=ramificacoes.has(k)||!!(atual&&!igual(recibo(atual),ultimos.get(k)));
        if(conflito&&!ramificacoes.has(k))ramificacoes.set(k,k+'|conflito|'+token());
        novo={id:conflito?ramificacoes.get(k):k,geracao:token(),quando:new Date().toISOString(),
          donoId,tenantId,versao:(global.IADVersao||{}).numero||'',estado:snapshot,basesCAS:bases};
        loja.put(novo);
        if(conflito)loja.put({id:k+'|bloqueio',donoId,tenantId});
      };
      tx.oncomplete=function(){
        if(conflito){reject(Error('Outra aba tem alterações offline; ambas preservadas para conciliação.'));return;}
        if(!novo){reject(Error('Snapshot não confirmado.'));return;}
        const r=recibo(novo);ultimos.set(k,r);resolve(r);
      };
      tx.onerror=tx.onabort=function(){reject(tx.error||Error('Falha ao gravar fila offline.'));};
    })));
  }
  function ler(donoId,tenantId){
    if(!donoId)return Promise.resolve(null);
    if(!disponivel()||!tenantId)return Promise.reject(Error('Não foi possível validar a identidade da fila offline.'));
    const k=chave(donoId,tenantId);
    return sequenciar(k,()=>abrir().then(db=>{
      const loja=db.transaction([LOJA],'readonly').objectStore(LOJA);
      return Promise.all([promessa(loja.get(k)),promessa(loja.get(CHAVE)),promessa(loja.get(k+'|bloqueio'))]);
    }).then(([atual,legado,bloqueio])=>{
      if(bloqueio)throw Error('Cópias offline concorrentes; recuperação automática bloqueada.');
      if(atual&&(atual.donoId!==donoId||atual.tenantId!==tenantId||!atual.estado))throw Error('Identidade da fila divergente.');
      const compativel=legadoCompativel(legado,donoId,tenantId);
      if(atual&&compativel)throw Error('Cópia legada e atual preservadas para conciliação.');
      if(!atual&&!compativel&&legado&&legado.donoId===donoId)
        throw Error('Cópia legada sem prova de tenant; preservada para conciliação.');
      const r=atual||(compativel?legado:null);
      if(r)ultimos.set(k,recibo(r));
      return r;
    }));
  }
  function limpar(donoId,tenantId,esperado){
    if(!disponivel()||!donoId||!tenantId||!esperado)return Promise.resolve(false);
    const k=chave(donoId,tenantId);
    if(esperado.id!==k&&esperado.id!==CHAVE)return Promise.resolve(false);
    return sequenciar(k,()=>abrir().then(db=>new Promise((resolve,reject)=>{
      const tx=db.transaction([LOJA],'readwrite'),loja=tx.objectStore(LOJA);
      const lock=loja.get(k+'|bloqueio');let ok=false;
      lock.onsuccess=function(){
        if(lock.result)return;
        const req=loja.get(esperado.id);
        req.onsuccess=function(){
          const r=req.result;
          if(!r){ok=true;return;}
          const autorizado=esperado.id===CHAVE?legadoCompativel(r,donoId,tenantId):
            r.donoId===donoId&&r.tenantId===tenantId;
          if(autorizado&&igual(recibo(r),esperado)){loja.delete(r.id);ok=true;}
        };
      };
      tx.oncomplete=function(){if(ok&&igual(ultimos.get(k),esperado))ultimos.delete(k);resolve(ok);};
      tx.onerror=tx.onabort=function(){reject(tx.error||Error('Falha ao limpar fila offline.'));};
    })));
  }

  global.IADPendencias = { disponivel, guardar, ler, limpar, resumir };
})(window);
