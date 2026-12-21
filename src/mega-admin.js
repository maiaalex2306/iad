/* Gestão integrada sob demanda: nenhum segredo devolvido ao navegador. */
(function(g){'use strict';
 const N=g.IADNuvem,A=g.IADAuth,U=g.IADUI;
 const rpc=(n,p)=>N.gestaoRPC(n,p);
 function contexto(){const s=N.sessao(),u=A.atual();return s?.user?.id&&u&&A.ehGestor()?s.user.id+'|'+(u.tenantId||'')+'|'+u.papel:'';}
 const campo=(id,rotulo,tipo='text')=>({id,rotulo,tipo});
 const opc=(id,rotulo,arr)=>({id,rotulo,tipo:'select',opcoes:arr.map(x=>typeof x==='string'?{valor:x,rotulo:x}:x)});
 const list=(arr)=>arr.map(x=>({valor:x.id,rotulo:x.nome}));
 const status=()=>opc('ativo','Situação',['true','false']);
 async function copiarWebhook(call,r,valid){const x=await call('iad_lh_webhook',{p_conexao:r.id});if(!valid())return;if(x?.estado!=='ok')throw Error('Webhook automático indisponível para esta conexão.');try{await navigator.clipboard.writeText(x.url);if(valid())alert('Webhook copiado. No LinkedHelper: campanha → Workflow → Send person to webhook → Webhook URL. Cole e teste antes de iniciar a campanha.');}catch{if(valid())prompt('Copie o webhook e cole somente no LinkedHelper:',x.url);}}
 const guiaLH="<div class=\"card\"><h3>Como conectar o LinkedHelper</h3><p>1. Copie o webhook da conexão correta. Para as SDRs, utilize a ponte do gestor responsável, não a corporativa.</p><p>2. No LinkedHelper, abra a campanha, entre no Workflow e adicione a ação Send person to webhook. Cole o endereço no campo Webhook URL. Se a campanha deve enviar somente respostas, use a opção Send replied to webhook na ação de mensagens.</p><p>3. Nas configurações do webhook, habilite o histórico da conversa e use Send test data para uma entrega de teste. No IaD, consulte Recebimentos LH e confirme a entrega na carteira correta. Não importe o perfil de demonstração como oportunidade real.</p><p class=\"small muted\">Credencial gerada não significa conexão homologada. Não divulgue a URL fora do LinkedHelper nem altere campanhas legadas.</p><a href=\"https://support.linkedhelper.com/hc/en-us/articles/360016687659-Send-person-to-webhook\" target=\"_blank\" rel=\"noopener noreferrer\">Manual oficial do LinkedHelper</a></div>";
 const mensagem=r=>{if(r?.estado!=='ok')throw Error(r?.estado==='conta_sem_acesso'?'O responsável não tem acesso a esta conta.':r?.estado==='email_em_uso'?'E-mail já vinculado a outro acesso.':'Operação não confirmada: '+(r?.estado||'erro'));return r;};
 function pintarMinhas(el){
  const identity=()=>{const u=A.atual(),s=N.sessao();return u?.papel==='usuario'&&u.tenantId&&s?.user?.id?{tenant:u.tenantId,id:s.user.id}:null;};
  const who=identity();if(!who)return;const stamp={};el.__mega=stamp;
  const valid=()=>{const x=identity();return el===document.getElementById('mega-admin')&&el.__mega===stamp&&x?.tenant===who.tenant&&x.id===who.id;};
  const call=(n,p={})=>rpc(n,{p_tenant:who.tenant,...p}),e=U.esc;
  el.textContent='Carregando minhas conexões…';
  call('iad_conexoes').then(rows=>{if(!valid())return;const own=rows.filter(r=>r.escopo==='usuario'&&r.responsavel===who.id);
   el.innerHTML=guiaLH+'<p class="small">Sua ponte LH individual é independente da ponte das SDRs do gestor. Os canais pessoais não ficam disponíveis a outros vendedores.</p><button class="btn mini" data-new>+ Minha conexão</button><div class="tabela-rolagem"><table><thead><tr><th>Conexão</th><th>Canal</th><th>Situação</th><th>Ações</th></tr></thead><tbody>'+own.map((r,i)=>'<tr><td>'+e(r.nome)+'</td><td>'+e(r.canal)+'</td><td>'+e(r.ativo?(r.tem_segredo?'Cadastrada; validar':'Sem credencial'):'Inativa')+'</td><td><button class="btn mini ghost" data-edit="'+i+'">Editar</button>'+(r.canal==='lh'&&r.ativo&&r.tem_segredo?'<button class="btn mini" data-receive="'+i+'">Receber LH</button><button class="btn mini ghost" data-webhook="'+i+'">Copiar webhook</button>':'')+'</td></tr>').join('')+'</tbody></table></div><p data-status role="status"></p>';
   const status=el.querySelector('[data-status]'),fail=x=>{if(valid())status.textContent=x.message;};
   function edit(r){if(!valid())return;const fields=r?[]:[opc('canal','Canal',['lh','email','whatsapp'])];fields.push(campo('nome','Nome da conexão'),campo('identificador','Identificador externo'),campo('endereco','Endereço sem credencial'),campo('observacao','Observação','textarea'),campo('segredo','Credencial (somente e-mail/WhatsApp; LH automática)','password'),opc('ativo','Situação',['true','false']));U.formulario(r?'Editar minha conexão':'Minha conexão',fields,{...r?.configuracao,nome:r?.nome||'',ativo:String(r?.ativo??true)},x=>{if(!valid())return;call('iad_conexao_salvar',{p_id:r?.id||null,p_escopo:'usuario',p_responsavel:who.id,p_canal:r?.canal||x.canal,p_nome:x.nome,p_config:{identificador:x.identificador,endereco:x.endereco,observacao:x.observacao},p_segredo:(r?.canal||x.canal)==='lh'?null:x.segredo||null,p_ativo:x.ativo==='true'}).then(mensagem).then(()=>{if(valid())pintarMinhas(el);}).catch(fail);});}
   el.querySelector('[data-new]').onclick=()=>edit(null);el.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(own[Number(b.dataset.edit)]));
   el.querySelectorAll('[data-webhook]').forEach(b=>b.onclick=()=>copiarWebhook(call,own[Number(b.dataset.webhook)],valid).catch(fail));
   el.querySelectorAll('[data-receive]').forEach(b=>b.onclick=async()=>{if(!valid()||b.disabled)return;b.disabled=true;status.textContent='Recebendo da ponte…';try{const r=await N.chamarFuncao('lh-conexao',{conexao:own[Number(b.dataset.receive)].id});if(r?.recebimento?.estado!=='ok'||!Number.isInteger(r.recebimento.confirmados))throw Error('Recebimento não confirmado.');if(valid())status.textContent='Recebimento confirmado: '+r.recebimento.confirmados+' entrega(s). Revise em Pipeline → Recebimentos LH.';}catch(x){fail(x);}finally{if(valid())b.disabled=false;}});
  }).catch(x=>{if(valid())el.textContent=x.message;});
 }
 function pintar(){
  const el=document.getElementById('mega-admin');if(el?.dataset.modo==='minhas'&&!A.ehGestor()){pintarMinhas(el);return;}
  const ctx=contexto();if(!el||!ctx)return;
  const token={};el.__mega=token;const ok=()=>el===document.getElementById('mega-admin')&&el.__mega===token&&contexto()===ctx;
  const esc=U.esc;el.textContent='Carregando…';
  N.empresasParaFinders().then(empresas=>{
   if(!ok())return;if(!empresas.length){el.textContent='Nenhuma empresa ativa.';return;}
   el.innerHTML='<div class="row"><label>Empresa <select data-empresa>'+empresas.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.nome)+'</option>').join('')+'</select></label><label>Área <select data-area><option value="equipe">Equipe interna</option><option value="acessos">Acessos Finder</option><option value="fila">Entradas dos Finders</option><option value="conexoes">Conexões</option><option value="whatsapp">Titulares WhatsApp</option><option value="campanhas">Pesquisas e campanhas LH</option><option value="lh">Recebimentos LH</option><option value="ia">IA por empresa</option><option value="indicadores">Indicadores comerciais</option></select></label></div><div data-painel></div>';
   const emp=el.querySelector('[data-empresa]'),area=el.querySelector('[data-area]'),out=el.querySelector('[data-painel]');
   const permitidas={equipe:['equipe'],acessos:['acessos'],integracoes:['conexoes','campanhas','whatsapp'],whatsapp:['whatsapp'],ia:['ia'],operacao:['lh','fila','indicadores'],lh:['lh'],fila:['fila'],indicadores:['indicadores']}[el.dataset.modo];if(permitidas){Array.from(area.options).forEach(o=>{if(!permitidas.includes(o.value))o.remove();});area.value=permitidas[0];if(permitidas.length===1)area.closest('label').hidden=true;}const preferida=A.ehAdmin()&&A.filtros?.().tenant!=='todas'?A.filtros?.().tenant:A.atual()?.tenantId;if(empresas.some(t=>t.id===preferida))emp.value=preferida;
   let seq=0;
   async function abrir(offset=0){
    const tenant=emp.value,tab=area.value,versao=++seq;const valid=()=>ok()&&seq===versao&&emp.value===tenant&&area.value===tab;
    const falha=e=>{if(valid())alert(e.message);};
    const gravar=(prom)=>Promise.resolve(prom).then(mensagem).then(()=>{if(valid())abrir(offset);}).catch(falha);
    const call=(name,p={})=>rpc(name,Object.assign({p_tenant:tenant},p));
    const tabela=(heads,rows)=>'<div class="card" style="padding:0"><div class="tabela-rolagem"><table><thead><tr>'+heads.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div></div>';
    const cel=(x)=>'<td>'+esc(x??'')+'</td>';
    const btn=(i,rot)=>'<td><button class="btn ghost mini" data-item="'+i+'">'+esc(rot)+'</button></td>';
    const acao=(f)=>out.querySelectorAll('[data-item]').forEach(b=>b.onclick=()=>{if(valid())f(Number(b.dataset.item));});
    const novo=(f)=>{const b=out.querySelector('[data-novo]');if(b)b.onclick=()=>{if(valid())f();};};
    async function todosFinders(){let all=[];for(let off=0;;off+=500){const p=await N.findersParaGestao(tenant,off);all=all.concat(p);if(p.length<500)return all;}}
    out.textContent='Carregando…';
    try{
     if(tab==='equipe'){
      const [equipe,convites]=await Promise.all([N.equipeComercial(tenant),call('iad_gestor_convites_vendedores')]);if(!valid())return;
      out.innerHTML='<p>Gestores reservam acessos de vendedores da própria empresa. A administração de gestores e administradores continua restrita ao administrador geral.</p><button class="btn alt mini" data-novo>+ Reservar vendedor</button>'+tabela(['Nome','Papel','Situação',''],equipe.map((m,i)=>'<tr>'+cel(m.nome)+cel(m.papel)+cel(m.ativo?'Ativo':'Bloqueado')+(m.papel==='usuario'?btn(i,m.ativo?'Bloquear':'Reativar'):'<td></td>')+'</tr>'))+'<h3>Convites pendentes</h3>'+tabela(['Nome','E-mail'],convites.map(m=>'<tr>'+cel(m.nome)+cel(m.email)+'</tr>'));
      novo(()=>U.formulario('Reservar vendedor',[campo('nome','Nome'),campo('email','E-mail','email'),campo('whatsapp','WhatsApp')],{},d=>{if(valid())call('iad_gestor_reservar_vendedor',{p_email:d.email,p_nome:d.nome,p_whatsapp:d.whatsapp||''}).then(mensagem).then(()=>{if(valid()){alert('Acesso reservado. Oriente o vendedor a criar a conta com o e-mail cadastrado no IaD CRM.');abrir();}}).catch(falha);}));
      acao(i=>{const m=equipe[i];if(m.papel==='usuario'&&confirm((m.ativo?'Bloquear':'Reativar')+' '+m.nome+'?'))gravar(call('iad_gestor_bloquear_vendedor',{p_usuario:m.id,p_ativo:!m.ativo}));});
     }else if(tab==='acessos'){
      const [finders,membros]=await Promise.all([todosFinders(),call('iad_finder_membros')]);if(!valid())return;
      out.innerHTML='<p>Reserve um e-mail para o parceiro criar a própria conta no Portal Finder. A reserva expira em 7 dias. Nenhum e-mail é enviado automaticamente.</p><p><a href="finder.html" target="_blank" rel="noopener">Abrir Portal Finder</a></p><button class="btn alt mini" data-novo>+ Reservar acesso</button>'+tabela(['Representante','Finder','E-mail','Acesso',''],membros.map((m,i)=>'<tr>'+cel(m.nome)+cel(finders.find(f=>f.id===m.finder_id)?.nome||'')+cel(m.email)+cel(m.ativo?'Ativo':'Bloqueado')+btn(i,m.ativo?'Bloquear':'Reativar')+'</tr>'));
      novo(()=>{const ativos=finders.filter(f=>f.ativo);if(!ativos.length)return alert('Cadastre um Finder ativo.');U.formulario('Reservar acesso Finder',[opc('finder','Finder',list(ativos)),campo('nome','Nome do representante'),campo('email','E-mail','email')],{},d=>{if(valid())call('iad_reservar_finder',{p_finder:d.finder,p_email:d.email,p_nome:d.nome}).then(mensagem).then(()=>{if(valid()){alert('Acesso reservado. Envie ao parceiro o endereço '+new URL('finder.html',location.href).href+' e oriente-o a criar a conta com este e-mail.');abrir();}}).catch(falha);});});
      acao(i=>{const m=membros[i];if(confirm((m.ativo?'Bloquear':'Reativar')+' o acesso de '+m.nome+'?'))gravar(call('iad_finder_bloquear',{p_usuario:m.usuario_id,p_ativo:!m.ativo}));});
     }else if(tab==='fila'){
      const [rows,equipe]=await Promise.all([call('iad_finder_fila',{p_offset:offset}),N.equipeComercial(tenant)]);if(!valid())return;const page=rows.slice(0,100);
      out.innerHTML=tabela(['Finder','Negócio','Empresa','Contato','Situação',''],page.map((r,i)=>'<tr>'+cel(r.finder_nome)+cel(r.titulo)+cel(r.empresa)+cel(r.contato)+cel(r.estado)+btn(i,r.estado==='aceita'?'Detalhes':'Analisar / aceitar')+'</tr>'))+'<div class="row"><button class="btn mini" data-prev'+(offset===0?' disabled':'')+'>Anterior</button><button class="btn mini" data-next'+(rows.length<=100?' disabled':'')+'>Próxima</button></div>';
      out.querySelector('[data-prev]').onclick=()=>abrir(Math.max(0,offset-100));out.querySelector('[data-next]').onclick=()=>abrir(offset+100);
      acao(i=>{const r=page[i],info=[r.titulo,r.empresa,r.contato,r.email,r.telefone,r.notas].filter(Boolean).join(' — ');if(r.estado==='aceita')return alert(info+' | Oportunidade: '+r.oportunidade_id);
       U.formulario('Vincular conta existente',[{tipo:'aviso',rotulo:info},campo('busca','Nome da conta (busca)')],{busca:r.empresa},d=>{
        if(!valid())return;N.contasParaGestao(tenant,d.busca,0).then(contas=>{if(!valid())return;if(!contas.length)return alert('Cadastre ou localize a conta em Cadastros → Contas antes de aceitar.');const dest=equipe.filter(x=>x.ativo&&['usuario','gestor'].includes(x.papel));if(!dest.length)return alert('Nenhum responsável ativo.');U.formulario('Aceitar oportunidade',[opc('conta','Conta',list(contas.slice(0,100))),opc('dono','Responsável',list(dest))],{},x=>{if(valid())gravar(call('iad_finder_aceitar',{p_id:r.id,p_conta:x.conta,p_dono:x.dono}));});}).catch(falha);
       });
      });
     }else if(tab==='indicadores'){
      const rows=await call('iad_indicadores_carteira');if(!valid())return;
      const moeda=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
      const grupo=(d,title)=>'<h3>'+esc(title)+'</h3>'+tabela(['Nome','Total','Abertas','Em nutrição','Ganhas','Outros encerramentos','Valor aberto','Valor ganho informado','Ganhas sem valor'],rows.filter(r=>r.dimensao===d).map(r=>'<tr>'+cel(r.nome)+cel(r.total)+cel(r.abertas)+cel(r.nutricao)+cel(r.ganhas)+cel(r.encerradas_outras)+cel(moeda(r.valor_aberto))+cel(moeda(r.valor_ganho))+cel(r.ganhas_sem_valor)+'</tr>'));
      out.innerHTML='<p>Carteira atual. Origem e responsável são visões diferentes do mesmo negócio; não some os totais entre elas. Valor ganho usa somente o valor final registrado.</p>'+grupo('empresa','Empresa')+grupo('responsavel','Por responsável atual')+grupo('finder','Por origem Finder');
     }else if(tab==='conexoes'){
      const rows=await call('iad_conexoes');if(!valid())return;
      out.innerHTML=guiaLH+'<p>Cadastro de conexões e credenciais cifradas. A conexão só transporta dados após homologação do executor correspondente.</p><button class="btn alt mini" data-novo>+ Conexão</button>'+tabela(['Nome','Canal','Escopo','Credencial','Situação','Edição','Webhook'],rows.map((r,i)=>'<tr>'+cel(r.nome)+cel(r.canal)+cel(r.escopo)+cel(r.tem_segredo?'Protegida':'Não cadastrada')+cel(r.ativo?'Ativa':'Inativa')+btn(i,'Editar')+(r.canal==='lh'&&r.ativo?'<td><button class="btn mini ghost" data-webhook="'+i+'">Copiar webhook</button></td>':'<td></td>')+'</tr>'));
      out.querySelectorAll('[data-webhook]').forEach(b=>b.onclick=()=>copiarWebhook(call,rows[Number(b.dataset.webhook)],valid).catch(falha));
      const editor=async r=>{const [equipe,finders]=r?[[],[]]:await Promise.all([N.equipeComercial(tenant),todosFinders()]);if(!valid())return;const owners=[{valor:'empresa:',rotulo:'Empresa — campanhas corporativas'}].concat(equipe.filter(x=>x.ativo).map(x=>({valor:'usuario:'+x.id,rotulo:(x.papel==='gestor'?'Gestor: ':'Usuário: ')+x.nome})),finders.filter(x=>x.ativo).map(x=>({valor:'finder:'+x.id,rotulo:'Finder: '+x.nome})));
       const campos=r?[]:[opc('owner','Escopo',owners),opc('canal','Canal',['lh','email','whatsapp'])];
       campos.push(campo('nome','Nome da conexão'),campo('identificador','Identificador externo'),campo('endereco','Endereço sem credencial'),campo('observacao','Observação','textarea'),campo('segredo','Credencial (somente e-mail/WhatsApp; LH automática)','password'),status());
       U.formulario(r?'Editar conexão':'Nova conexão',campos,{...r?.configuracao,nome:r?.nome||'',ativo:String(r?.ativo??true)},d=>{
        if(!valid())return;const [scope,owner]=r?[r.escopo,r.responsavel]:(d.owner||'empresa:').split(':');gravar(call('iad_conexao_salvar',{p_id:r?.id||null,p_escopo:scope,p_responsavel:owner||null,p_canal:r?.canal||d.canal,p_nome:d.nome,p_config:{identificador:d.identificador,endereco:d.endereco,observacao:d.observacao},p_segredo:(r?.canal||d.canal)==='lh'?null:d.segredo||null,p_ativo:d.ativo==='true'}));
       });
      };novo(()=>editor(null).catch(falha));acao(i=>editor(rows[i]).catch(falha));
     }else if(tab==='whatsapp'){
      const rows=await call('iad_whatsapp_titulares');if(!valid())return;
      out.innerHTML='<p>Somente números já registrados pela administração após comprovação Meta. Atribuir altera o acesso ao histórico existente. Não autentica a Meta.</p>'+(rows.length?tabela(['Número','Nome','Situação','Titular',''],rows.map((r,i)=>'<tr>'+cel(r.numero)+cel(r.nome)+cel(r.ativo?'Ativo':'Inativo')+cel(r.finder_id?'Finder':r.dono_id?'Gestor / vendedor':'Corporativo')+(r.ativo?btn(i,'Atribuir titular'):'<td></td>')+'</tr>')):'<p>Nenhum número registrado. A administração técnica deve validar o número e WABA na Meta antes de cadastrar.</p>');
      acao(async i=>{try{const r=rows[i],[equipe,finders]=await Promise.all([N.equipeComercial(tenant),todosFinders()]);if(!valid())return;const owners=[{valor:'empresa:',rotulo:'Corporativo'}].concat(equipe.filter(x=>x.ativo).map(x=>({valor:'usuario:'+x.id,rotulo:x.nome})),finders.filter(x=>x.ativo).map(x=>({valor:'finder:'+x.id,rotulo:'Finder: '+x.nome})));
       U.formulario('Atribuir número '+r.numero,[opc('titular','Titular',owners)],{titular:r.finder_id?'finder:'+r.finder_id:r.dono_id?'usuario:'+r.dono_id:'empresa:'},x=>{if(!valid()||!confirm('A atribuição altera a visibilidade do histórico deste número. Confirmar?'))return;const [tipo,id]=x.titular.split(':');gravar(call('iad_whatsapp_titular_salvar',{p_numero:r.phone_number_id,p_dono_anterior:r.dono_id,p_finder_anterior:r.finder_id,p_dono:tipo==='usuario'?id:null,p_finder:tipo==='finder'?id:null}));});
      }catch(e){falha(e);}});
     }else if(tab==='lh'){
      const [connections,equipe]=await Promise.all([call('iad_conexoes'),N.equipeComercial(tenant)]);if(!valid())return;
      const conns=connections.filter(x=>x.canal==='lh'&&x.ativo&&x.tem_segredo);
      out.innerHTML='<p>Recebimentos persistidos por conexão. Campanhas corporativas chegam à gestão. Todas as SDRs de um gestor usam a mesma conexão LH, cujo responsável é o gestor. Distribua para si, outro gestor ou vendedor da empresa. Distribuir não cria oportunidade nem dá baixa na ponte.</p><form class="row"><select name="conexao">'+conns.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.nome)+' — '+esc(x.escopo)+'</option>').join('')+'</select><button class="btn mini" type="submit"'+(conns.length?'':' disabled')+'>Receber da ponte</button><button class="btn mini" type="button" data-fila'+(conns.length?'':' disabled')+'>Consultar fila</button></form><div data-lh></div>';
      const form=out.querySelector('form'),dest=out.querySelector('[data-lh]');let consulta=0;
      async function listar(receber,off=0){const id=form.elements.conexao.value,seq=++consulta,ok=()=>valid()&&seq===consulta&&form.elements.conexao.value===id;if(!id)return;dest.textContent='Consultando…';
       try{
        await g.IADCarregarOpcional('IADLHBriefing','lh-briefing.js');if(!ok())return;
        if(receber)await N.chamarFuncao('lh-conexao',{conexao:id});if(!ok())return;
        const result=await call('iad_lh_fila',{p_conexao:id,p_offset:off});if(!ok())return;
        const rows=result.slice(0,100).map(r=>({r,l:g.IADIntegracoes.normalizar(r.dados)})),finder=conns.find(x=>x.id===id)?.escopo==='finder';
        dest.innerHTML='<p>'+rows.length+' entrega(s) nesta página. Nenhuma baixa efetuada.</p>'+tabela(['Contato','Empresa','Campanha','Resposta','Prioridade','Responsável',''],rows.map(({r,l},i)=>'<tr>'+cel(l.nome)+cel(l.empresa)+cel(l.campanha)+cel(l.resposta)+cel(g.IADLHBriefing.classify(l,true).priority)+cel(finder?'Carteira Finder':equipe.find(p=>p.id===r.destino)?.nome||'Não distribuída')+(finder?cel('Encaminhamento pelo Finder'):btn(i,'Distribuir'))+'</tr>'))+'<div class="row"><button class="btn mini" data-prev'+(off===0?' disabled':'')+'>Anterior</button><button class="btn mini" data-next'+(result.length<=100?' disabled':'')+'>Próxima</button></div>';
        dest.querySelector('[data-prev]').onclick=()=>listar(false,Math.max(0,off-100));dest.querySelector('[data-next]').onclick=()=>listar(false,off+100);
        dest.querySelectorAll('[data-item]').forEach(b=>b.onclick=()=>{if(!ok())return;const {r,l}=rows[Number(b.dataset.item)],ativos=equipe.filter(p=>p.ativo&&['gestor','usuario'].includes(p.papel));if(!ativos.length)return alert('Nenhum responsável ativo.');
          U.formulario('Distribuir recebimento LH',[{tipo:'aviso',rotulo:l.nome+' — '+l.empresa},opc('destino','Responsável',list(ativos))],{destino:r.destino},d=>{if(ok())call('iad_lh_distribuir',{p_conexao:id,p_entrega:r.entrega_id,p_anterior:r.destino,p_destino:d.destino}).then(mensagem).then(()=>{if(ok())listar(false,off);}).catch(e=>{if(ok())alert(e.message);});});
        });
       }catch(e){if(ok())dest.textContent=e.message;}
      }
      form.onsubmit=ev=>{ev.preventDefault();listar(true);};form.querySelector('[data-fila]').onclick=()=>listar(false);form.elements.conexao.onchange=()=>listar(false);
     }else if(tab==='campanhas'){
      const [rows,conns]=await Promise.all([call('iad_campanhas'),call('iad_conexoes')]);if(!valid())return;const lh=conns.filter(x=>x.canal==='lh'&&x.ativo);
      out.innerHTML='<p>Planejamento de ICP, pesquisa e cadência. Configure a campanha no Linked Helper após validar a conexão; este cadastro não executa automação externa.</p><button class="btn alt mini" data-novo>+ Campanha</button>'+tabela(['Campanha','Conexão','Situação',''],rows.map((r,i)=>'<tr>'+cel(r.nome)+cel(conns.find(c=>c.id===r.conexao_id)?.nome||'')+cel(r.ativo?'Ativa':'Inativa')+btn(i,'Editar')+'</tr>'));
      const editor=r=>{if(!r&&!lh.length)return alert('Cadastre uma conexão LH ativa.');const keys=[['regiao','Região'],['segmento','Segmento'],['icp','ICP'],['personas','Personas'],['palavras','Palavras-chave'],['mensagens','Mensagens'],['cadencia','Cadência'],['destino','Destino desejado'],['criterios','Critérios de qualificação']];
       U.formulario(r?'Editar campanha':'Nova campanha',(r?[]:[opc('conexao','Conexão LH',list(lh))]).concat([campo('nome','Campanha')],keys.map(k=>campo(k[0],k[1],'textarea')),[status()]),{...r?.planejamento,nome:r?.nome||'',ativo:String(r?.ativo??true)},d=>{if(valid())gravar(call('iad_campanha_salvar',{p_id:r?.id||null,p_conexao:r?.conexao_id||d.conexao,p_nome:d.nome,p_planejamento:Object.fromEntries(keys.map(k=>[k[0],d[k[0]]||''])),p_ativo:d.ativo==='true'}));});
      };novo(()=>editor(null));acao(i=>editor(rows[i]));
     }else{
      const [c,provas]=await Promise.all([call('iad_ia_config'),call('iad_ia_teste_status')]);if(!valid())return;
      out.innerHTML='<p>Configuração da IA desta empresa. Somente a chave própria da empresa (BYOK) pode ser usada. Sem chave ou com IA desativada, as funções manuais continuam disponíveis. A chave nunca é exibida.</p>'+tabela(['Modo','Provedor','Modelo','Chave'],['<tr>'+cel(c.modo)+cel(c.provedor)+cel(c.modelo)+cel(c.tem_segredo?'Protegida':'Não cadastrada')+'</tr>'])+'<button class="btn alt mini" data-novo>Configurar IA</button>'+(c.modo==='byok'&&c.tem_segredo?'<button class="btn mini" data-test-ia="true">Testar modelo rápido</button><button class="btn mini" data-test-ia="false">Testar modelo principal</button><p class="small muted">Cada teste faz uma geração curta e pode consumir créditos do provedor. Intervalo mínimo de 30 segundos.</p>':'')+tabela(['Modelo','Provedor','Situação','Tokens entrada','Tokens saída'],provas.map(r=>'<tr>'+cel(r.modelo)+cel(r.provedor)+cel(r.estado)+cel(r.input_tokens??'—')+cel(r.output_tokens??'—')+'</tr>'))+'<p data-ia-status role="status"></p>';
      out.querySelectorAll('[data-test-ia]').forEach(b=>b.onclick=async()=>{if(!valid()||b.disabled||!confirm('Executar teste curto com a chave desta empresa? Pode consumir créditos.'))return;out.querySelectorAll('[data-test-ia]').forEach(x=>x.disabled=true);const st=out.querySelector('[data-ia-status]');st.textContent='Testando o provedor…';try{const r=await N.chamarFuncao('assistente',{tipo:'teste_empresa',tenant_id:tenant,rapido:b.dataset.testIa==='true'});if(!valid())return;if(r?.erro)throw Error(r.erro);await abrir();}catch(e){if(valid())st.textContent=e.message;}finally{if(valid())out.querySelectorAll('[data-test-ia]').forEach(x=>x.disabled=false);}});
      novo(()=>U.formulario('IA por empresa',[opc('modo','Modo',[{valor:'byok',rotulo:'BYOK — chave própria'},{valor:'desativado',rotulo:'Desativado — sem IA'}]),opc('provedor','Provedor',['anthropic','openai','groq']),campo('modelo','Modelo principal'),campo('modelo_rapido','Modelo rápido'),{...campo('chave','Chave de API (em branco mantém)','password'),autocomplete:'new-password'}],c,d=>{if(valid())call('iad_ia_config_salvar',{p_modo:d.modo,p_provedor:d.provedor,p_modelo:d.modelo,p_modelo_rapido:d.modelo_rapido,p_chave:d.chave||null}).then(()=>{if(valid())abrir();}).catch(falha);}));
     }
    }catch(e){if(valid())out.textContent='Não foi possível carregar: '+e.message;}
   }
   emp.onchange=()=>abrir();area.onchange=()=>abrir();abrir();
  }).catch(e=>{if(ok())el.textContent=e.message;});
 }
 g.IADMegaAdmin={pintar};
})(window);
