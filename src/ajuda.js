/* Ajuda de contexto para qualquer elemento da tela.

   Em vez de escrever um balão dentro de cada botão — que dá certo hoje e é
   esquecido no próximo botão —, aqui há um balão só, flutuante, e qualquer
   elemento pede ajuda declarando data-ajuda. Um lugar para consertar, e
   impossível de esquecer: quem não declara simplesmente não tem balão.

   A posição é calculada na hora — sem regras de CSS por posição — e obedece a
   uma regra acima de qualquer outra: o balão NUNCA cobre o elemento que ele
   explica. Ajuda que tapa o botão impede o clique, e some quando a pessoa tira
   o mouse para enxergar. */
(function (global) {
  'use strict';

  const MARGEM = 8;
  let balao = null;
  let alvoAtual = null, ligado = false, fecharTimer = 0, suprimido = null;
  const ID = 'iad-ajuda-contextual';
  const cancelarFechar = () => { if (fecharTimer) global.clearTimeout(fecharTimer); fecharTimer = 0; };

  function criar() {
    if (balao) return balao;
    balao = document.createElement('div');
    balao.className = 'balao-ajuda';
    balao.setAttribute('role', 'tooltip');
    balao.id = ID;
    balao.setAttribute('aria-hidden','true');
    document.body.appendChild(balao);
    // O balão é transparente a cliques. A permanência sob o mouse é
    // controlada pela sua geometria, sem bloquear controles vizinhos.
    return balao;
  }

  function esconder() {
    cancelarFechar();
    if (alvoAtual) {
      const ids=(alvoAtual.getAttribute('aria-describedby')||'').split(/\s+/).filter(x=>x&&x!==ID);
      if(ids.length)alvoAtual.setAttribute('aria-describedby',ids.join(' '));else alvoAtual.removeAttribute('aria-describedby');
    }
    alvoAtual = null;
    if (balao) {balao.classList.remove('visivel');balao.setAttribute('aria-hidden','true');}
  }
  function agendarFechar(){
    cancelarFechar();fecharTimer=global.setTimeout(()=>{fecharTimer=0;if(alvoAtual?.matches(':focus-within'))return;esconder();},180);
  }

  function mostrar(el) {
    const texto = el.getAttribute('data-ajuda');
    if (!texto || !el.isConnected || el===suprimido) return;
    if (alvoAtual!==el) esconder();else cancelarFechar();
    alvoAtual = el;

    const b = criar();
    // Native modal dialogs have their own top layer; keep help inside the
    // currently open dialog when required, otherwise attach to the body.
    const dialog=el.closest('dialog[open]');const parent=dialog||document.body;
    if(b.parentNode!==parent)parent.appendChild(b);
    const esc = function(value){const n=document.createElement('span');n.textContent=String(value??'');return n.innerHTML;};
    const descritos=new Set((el.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));descritos.add(ID);el.setAttribute('aria-describedby',[...descritos].join(' '));
    const titulo = el.getAttribute('data-ajuda-titulo');

    /* Havia dois balões no app: este, flutuante, e um segundo escrito dentro
       de cada botão, com rótulo e linhas. Dois desenhos para a mesma coisa é
       a pessoa aprendendo duas vezes — e o segundo só existia porque este não
       sabia mostrar linha com rótulo. Agora sabe, e o outro deixou de existir.

       O formato é JSON no atributo: [rótulo, texto, destaque?]. Atributo com
       texto livre separado por algum caractere quebra no dia em que o texto
       contiver o caractere, e esse dia sempre chega. */
    let linhas = [];
    const bruto = el.getAttribute('data-ajuda-linhas');
    if (bruto) { try { const parsed=JSON.parse(bruto);linhas=Array.isArray(parsed)?parsed.filter(l=>Array.isArray(l)):[]; } catch (e) { linhas = []; } }

    const alerta = el.getAttribute('data-ajuda-alerta');

    b.innerHTML = (titulo ? '<strong>' + esc(titulo) + '</strong>' : '') +
      '<span>' + esc(texto) + '</span>' +
      linhas.map(function (l) {
        return '<b class="rot">' + esc(l[0]) + '</b>' +
          '<span class="linha' + (l[2] ? ' agora' : '') + '">' + esc(l[1]) + '</span>';
      }).join('') +
      (alerta ? '<span class="alerta">' + esc(alerta) + '</span>' : '');

    /* Medir antes de posicionar: só assim dá para saber se cabe. */
    b.style.left = '0px';
    b.style.top = '0px';
    b.style.maxHeight = '';
    b.style.overflowY = '';
    b.style.maxWidth = '';
    b.classList.add('visivel');
    b.setAttribute('aria-hidden','false');

    const r = el.getBoundingClientRect();
    const cx = b.offsetWidth, cy = b.offsetHeight;
    const largura = document.documentElement.clientWidth;
    const altura = document.documentElement.clientHeight;

    /* O BALÃO NUNCA PODE COBRIR O QUE ELE EXPLICA.

       Antes ele tentava embaixo e, se não coubesse, em cima — com um
       `Math.max(MARGEM, ...)` no fim. Esse Math.max era a armadilha: quando o
       balão era mais alto que o espaço acima do elemento, ele não ia para
       cima, ia para o TOPO DA TELA, em cima do próprio botão e de todos os
       vizinhos. A ajuda mais longa do app, num botão da barra do alto da
       página, caía exatamente nesse caso — e a ajuda do botão tapava o botão,
       junto com os quatro ao lado. Ajuda que impede o clique é pior do que
       ajuda nenhuma: a pessoa some o mouse para ler e o balão some junto.

       Agora são quatro tentativas, e a primeira que couber INTEIRA ganha:
       embaixo, em cima, à direita, à esquerda. Os lados nunca sobrepõem, então
       em tela baixa — notebook, janela pela metade — ele ainda tem para onde
       ir. Se nenhuma couber, vale a de maior folga e o balão ganha ROLAGEM em
       vez de invadir o elemento: ajuda rolável se lê, ajuda por cima do botão
       não se clica. */
    const vaos = [
      { eixo: 'y', onde: 'baixo', cabe: altura - r.bottom - 2 * MARGEM },
      { eixo: 'y', onde: 'cima', cabe: r.top - 2 * MARGEM },
      { eixo: 'x', onde: 'direita', cabe: largura - r.right - 2 * MARGEM },
      { eixo: 'x', onde: 'esquerda', cabe: r.left - 2 * MARGEM }
    ];
    // No menu lateral, priorizar os lados evita cobrir as opções vizinhas.
    if (el.closest('nav.tabs')) vaos.sort(function (a,b) { return Number(b.eixo==='x')-Number(a.eixo==='x'); });
    const precisa = function (v) { return v.eixo === 'y' ? cy : cx; };

    let vao = vaos.filter(function (v) { return precisa(v) <= v.cabe; })[0];
    if (!vao) {
      /* Nenhum cabe. Fica o de maior sobra — e, entre dois quase iguais, o de
         cima ou de baixo, porque o balão é estreito e alto: cortar altura
         custa menos leitura do que espremer largura. */
      vao = vaos.slice().sort(function (a, b2) {
        return (b2.cabe - precisa(b2)) - (a.cabe - precisa(a));
      })[0];
    }

    /* Altura máxima: o vão escolhido, quando a escolha é vertical; a tela
       inteira menos as margens, quando é lateral. Em qualquer dos casos o
       balão passa a CABER onde foi posto, e o encosto abaixo não tem como
       trazê-lo de volta por cima do elemento. */
    if(vao.eixo==='x'&&cx>vao.cabe)b.style.maxWidth=Math.max(1,vao.cabe)+'px';
    const teto = vao.eixo === 'y' ? vao.cabe : altura - 2 * MARGEM;
    if (b.offsetHeight > teto) {
      b.style.maxHeight = Math.max(1, teto) + 'px';
      b.style.overflowY = 'auto';
    }

    const ch = b.offsetHeight, cw = b.offsetWidth;
    let x, y;
    if (vao.onde === 'baixo') { x = r.left; y = r.bottom + MARGEM; }
    else if (vao.onde === 'cima') { x = r.left; y = r.top - ch - MARGEM; }
    else if (vao.onde === 'direita') { x = r.right + MARGEM; y = r.top; }
    else { x = r.left - cw - MARGEM; y = r.top; }

    /* Encostar na borda sem sair dela. O eixo da escolha fica de fora: é ele
       que garante o não-sobrepor, e encostá-lo desfaria a garantia. */
    const presoX = function (v) { return Math.min(Math.max(MARGEM, v), Math.max(MARGEM, largura - cw - MARGEM)); };
    const presoY = function (v) { return Math.min(Math.max(MARGEM, v), Math.max(MARGEM, altura - ch - MARGEM)); };
    if (vao.eixo === 'y') { x = presoX(x); } else { y = presoY(y); }

    b.style.left = Math.round(x) + 'px';
    b.style.top = Math.round(y) + 'px';
  }

  function ligar() {
    if(ligado)return;ligado=true;
    const alvo=n=>n?.closest?.('[data-ajuda]')||null;
    const sobreBalao=e=>{if(!balao?.classList.contains('visivel'))return false;const r=balao.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;};
    document.addEventListener('pointerover', function(e){
      if(sobreBalao(e)){cancelarFechar();return;}
      const el=alvo(e.target);
      if(suprimido&&el!==suprimido)suprimido=null;
      if(el===alvoAtual){cancelarFechar();return;}
      if(el)mostrar(el);else if(alvoAtual)agendarFechar();
    });
    document.addEventListener('pointerout',function(e){
      if(!alvoAtual||!alvoAtual.contains(e.target)||alvoAtual.contains(e.relatedTarget)||sobreBalao(e))return;
      if(suprimido===alvoAtual)suprimido=null;agendarFechar();
    });
    document.addEventListener('pointermove',function(e){
      if(sobreBalao(e)){cancelarFechar();return;}
      if(!alvoAtual)return;
      if(!alvoAtual.isConnected){esconder();return;}
      const el=alvo(e.target);
      if(el===alvoAtual){cancelarFechar();return;}
      if(el&&el!==suprimido)mostrar(el);else if(!fecharTimer)agendarFechar();
    });
    // Se a explicação for maior que a janela, o wheel sobre a área do balão
    // rola apenas a ajuda, sem tornar o balão um obstáculo a cliques.
    document.addEventListener('wheel',function(e){
      if(!sobreBalao(e)||balao.scrollHeight<=balao.clientHeight)return;
      balao.scrollTop+=e.deltaY;e.preventDefault();
    },{passive:false});
    document.addEventListener('pointerdown',function(){if(alvoAtual){suprimido=alvoAtual;esconder();}},true);
    document.addEventListener('focusin', function(e){const el=alvo(e.target);if(el){suprimido=null;mostrar(el);}else if(!balao?.contains(e.target))esconder();});
    document.addEventListener('focusout',function(e){if(alvoAtual?.contains(e.target)&&!alvoAtual.contains(e.relatedTarget)&&!balao?.contains(e.relatedTarget))esconder();});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&alvoAtual){suprimido=alvoAtual;esconder();}});
    document.addEventListener('click',function(e){if(balao?.contains(e.target))return;suprimido=alvoAtual;esconder();});
    document.addEventListener('scroll',function(e){if(balao?.contains(e.target))return;if(alvoAtual){if(alvoAtual.isConnected)mostrar(alvoAtual);else esconder();}},true);
    global.addEventListener('resize',()=>{if(alvoAtual?.isConnected)mostrar(alvoAtual);else esconder();});
  }

  global.IADAjuda = { ligar: ligar, esconder: esconder };
})(window);
