/* FND Agenda — site de agendamento. Só usa a CHAVE PÚBLICA e só chama as funções públicas do Supabase:
   agenda_info, agenda_dias, agenda_horarios e agenda_criar. Nenhum dado de outros clientes chega aqui. */
(function () {
  'use strict';
  var C = window.FND_AGENDA || {};
  var $ = function (id) { return document.getElementById(id); };
  var estado = { info: null, servico: null, dia: null, hora: null, enviando: false };
  var cacheDias = {}, cacheHoras = {};

  // ---------- conversa com o Supabase (ou com o programa, na pré-visualização) ----------
  function chamar(fn, args) {
    var url, opc;
    if (C.previa) {
      url = '/previa/' + fn + (C.modelo && /^[a-z]{2,20}$/.test(C.modelo) ? '?modelo=' + C.modelo : '');
      opc = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) };
    } else {
      url = String(C.url || '').replace(/\/$/, '') + '/rest/v1/rpc/' + fn;
      var h = { 'Content-Type': 'application/json', apikey: C.chave };
      if (/^eyJ/.test(C.chave || '')) h.Authorization = 'Bearer ' + C.chave;
      opc = { method: 'POST', headers: h, body: JSON.stringify(args || {}), cache: 'no-store' };
    }
    return fetch(url, opc).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok) throw new Error((j && j.message) || 'erro ' + r.status);
        return j;
      });
    });
  }

  // ---------- utilidades ----------
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function dinheiro(c) { return (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function duracao(m) { if (m < 60) return m + ' min'; var h = Math.floor(m / 60), r = m % 60; return h + 'h' + (r ? (r < 10 ? '0' : '') + r : ''); }
  function dataD(iso) { return new Date(iso + 'T12:00:00Z'); }
  function diaSemana(iso) { return dataD(iso).toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', ''); }
  function diaLongo(iso) { return dataD(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'UTC' }); }
  function horaBonita(h) { return h.replace(':00', 'h').replace(':', 'h'); }
  function luminancia(hex) {
    var n = parseInt(hex.slice(1), 16), rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }
  // contraste (WCAG) e ajuste de cor para o texto colorido continuar legível em cima do cartão
  function hexRgb(h) { var n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgbHex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join(''); }
  function contraste(a, b) { var x = luminancia(a), y = luminancia(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function legivel(cor, fundo) {
    var alvo = luminancia(fundo) < 0.4 ? [255, 255, 255] : [0, 0, 0], c = hexRgb(cor), i = 0;
    while (contraste(rgbHex(c), fundo) < 4.5 && i++ < 20) c = c.map(function (v, k) { return v + (alvo[k] - v) * 0.15; });
    return rgbHex(c);
  }
  function imagemOk(u) { return /^https:\/\//.test(u || '') || /^data:image\/(png|jpeg|webp);base64,/.test(u || '') || (C.previa && /^\//.test(u || '')); }
  function mostrar(id, sim) { $(id).hidden = !sim; }

  // ---------- marca ----------
  var HEX = /^#[0-9a-f]{6}$/i;
  var DIRECAO = { baixo: 'to bottom', lado: 'to right', diagonal: '135deg' };
  // letra que dá para ler em cima das DUAS cores (degradê): escolhe a que tiver o pior contraste maior
  function letraSobre(a, b) {
    var claro = '#ffffff', escuro = '#16181d';
    var c1 = Math.min(contraste(claro, a), contraste(claro, b || a)), c2 = Math.min(contraste(escuro, a), contraste(escuro, b || a));
    return c1 >= c2 ? claro : escuro;
  }
  function misturar(a, b, t) { var x = hexRgb(a), y = hexRgb(b); return rgbHex(x.map(function (v, k) { return v + (y[k] - v) * t; })); }
  function aplicarMarca(i) {
    var b = document.body, r = document.documentElement.style, bs = b.style;
    var e = i.estilo && typeof i.estilo === 'object' ? i.estilo : {};
    var cor = HEX.test(i.cor_principal) ? i.cor_principal : '#7c3aed';
    var fundo = HEX.test(i.cor_fundo) ? i.cor_fundo : '#ffffff';
    var dir = DIRECAO[e.degrade_dir] || DIRECAO.baixo;
    var fundo2 = e.fundo_modo === 'degrade' && HEX.test(e.fundo_cor2) ? e.fundo_cor2 : null;
    // layout Escuro pede fundo escuro: se o fundo escolhido for claro (e sem degradê), usa um escuro neutro
    if (i.layout === 'escuro' && !fundo2 && luminancia(fundo) > 0.18) fundo = '#121318';
    var fundoMedio = fundo2 ? misturar(fundo, fundo2, 0.5) : fundo;
    var escuro = i.layout === 'escuro' || luminancia(fundoMedio) < 0.18;
    var cartaoAuto = escuro ? '#1b1d24' : (i.layout === 'minimalista' ? fundo : '#ffffff');
    var painel = HEX.test(e.painel_cor) ? e.painel_cor : null;
    var cartao = painel || cartaoAuto;
    var item = HEX.test(e.cartao_cor) ? e.cartao_cor : null;
    // ---- variáveis no BODY (vencem as dos layouts) só quando ela escolheu; senão o layout decide ----
    ['--cartao', '--item', '--txt', '--sub', '--borda', '--topo-bg', '--topo-txt', '--fundo-bg'].forEach(function (v) { bs.removeProperty(v); });
    if (painel) {
      bs.setProperty('--cartao', painel);
      var txtP = HEX.test(e.texto_cor) ? e.texto_cor : (luminancia(painel) < 0.4 ? '#eef0f5' : '#1f2430');
      bs.setProperty('--txt', legivel(txtP, painel));
      bs.setProperty('--sub', misturar(legivel(txtP, painel), painel, 0.32));
      bs.setProperty('--borda', misturar(painel, luminancia(painel) < 0.4 ? '#ffffff' : '#000000', 0.12));
    } else if (HEX.test(e.texto_cor)) {
      bs.setProperty('--txt', legivel(e.texto_cor, cartao)); bs.setProperty('--sub', misturar(legivel(e.texto_cor, cartao), cartao, 0.32));
    }
    if (item) bs.setProperty('--item', item);
    r.setProperty('--cor', cor);
    r.setProperty('--cor-texto', legivel(cor, item || cartao));
    r.setProperty('--cor-topo', legivel(cor, fundo));
    r.setProperty('--fundo', fundo);
    if (fundo2) bs.setProperty('--fundo-bg', 'linear-gradient(' + dir + ', ' + fundo + ', ' + fundo2 + ')');
    r.setProperty('--sobre-cor', luminancia(cor) > 0.45 ? '#141414' : '#ffffff');
    // topo: automático (do layout), uma cor ou degradê
    var topoCor = HEX.test(e.topo_cor) ? e.topo_cor : cor;
    var topoCor2 = HEX.test(e.topo_cor2) ? e.topo_cor2 : null;
    var topoCustom = e.topo_modo === 'cor' || (e.topo_modo === 'degrade' && topoCor2);
    if (topoCustom) {
      bs.setProperty('--topo-bg', e.topo_modo === 'degrade' ? 'linear-gradient(' + dir + ', ' + topoCor + ', ' + topoCor2 + ')' : topoCor);
      bs.setProperty('--topo-txt', letraSobre(topoCor, e.topo_modo === 'degrade' ? topoCor2 : null));
    }
    b.className = 'layout-' + (i.layout || 'classico') + ' fonte-' + (i.fonte || 'moderna') + (luminancia(fundoMedio) < 0.18 && i.layout !== 'escuro' && !painel ? ' escuro-auto' : '')
      + (topoCustom ? ' topo-custom' : '') + (fundo2 ? ' fundo-degrade' : '') + (painel ? ' painel-custom' : '');
    document.title = (i.nome || 'Agenda') + ' — Agendamento online';
    var tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.setAttribute('content', topoCustom ? topoCor : cor);
    $('nome').textContent = i.nome || 'Agendamento online';
    $('profissao').textContent = i.profissao || '';
    $('boasVindas').textContent = i.boas_vindas || '';
    if (imagemOk(i.logo_url)) { $('logo').src = i.logo_url; $('logo').alt = i.nome || ''; mostrar('logo', true); } else mostrar('logo', false);
    if (imagemOk(i.capa_url)) { $('capa').style.backgroundImage = 'url("' + i.capa_url.replace(/["\\)]/g, '') + '")'; mostrar('capa', true); } else mostrar('capa', false);
    $('endereco').textContent = i.endereco || '';
    if (i.whatsapp) { $('linkWhats').href = 'https://wa.me/' + String(i.whatsapp).replace(/\D/g, ''); mostrar('linkWhats', true); } else mostrar('linkWhats', false);
    mostrar('campoEndereco', !!i.pedir_endereco);
  }

  // ---------- passos ----------
  function montarServicos() {
    var box = $('servicos'); box.textContent = '';
    estado.info.servicos.forEach(function (s) {
      var b = el('button', 'servico'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      var esq = el('span'); esq.appendChild(el('b', null, s.nome));
      var det = [];
      if (estado.info.mostrar_duracao) det.push(duracao(s.duracao_min));
      if (s.descricao) det.push(s.descricao);
      if (det.length) esq.appendChild(el('small', null, det.join(' · ')));
      b.appendChild(esq);
      if (estado.info.mostrar_preco && s.preco_centavos != null) b.appendChild(el('span', 'preco', s.preco_centavos ? dinheiro(s.preco_centavos) : 'Grátis'));
      b.onclick = function () { escolherServico(s, b); };
      box.appendChild(b);
    });
    if (estado.info.servicos.length === 1) box.firstChild.click();
  }
  function marcar(container, botao, attr) { Array.prototype.forEach.call($(container).children, function (x) { x.setAttribute(attr, x === botao ? 'true' : 'false'); }); }

  function escolherServico(s, botao) {
    estado.servico = s; estado.dia = null; estado.hora = null;
    marcar('servicos', botao, 'aria-pressed');
    mostrar('passoHora', false); mostrar('passoDados', false);
    mostrar('passoDia', true); $('dias').textContent = ''; mostrar('semDias', false);
    $('dias').appendChild(el('span', 'vazio', 'Procurando dias livres…'));
    var p = cacheDias[s.id] || (cacheDias[s.id] = chamar('agenda_dias', { p_servico: s.id }));
    p.then(function (dias) {
      if (estado.servico !== s) return;
      $('dias').textContent = '';
      if (!dias || !dias.length) { mostrar('semDias', true); return; }
      dias.forEach(function (d) {
        var b = el('button', 'dia'); b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', 'false');
        b.appendChild(el('small', null, diaSemana(d)));
        b.appendChild(el('b', null, d.slice(8, 10)));
        b.appendChild(el('small', null, dataD(d).toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '')));
        b.onclick = function () { escolherDia(d, b); };
        $('dias').appendChild(b);
      });
      $('passoDia').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function () { delete cacheDias[s.id]; $('dias').textContent = 'Não consegui carregar os dias. Confira a internet e toque no serviço de novo.'; });
  }

  function escolherDia(d, botao) {
    estado.dia = d; estado.hora = null;
    marcar('dias', botao, 'aria-selected');
    mostrar('passoDados', false); mostrar('passoHora', true); mostrar('semHoras', false);
    $('horas').textContent = ''; $('horas').appendChild(el('span', 'vazio', 'Carregando horários…'));
    var chave = estado.servico.id + '|' + d;
    var p = cacheHoras[chave] || (cacheHoras[chave] = chamar('agenda_horarios', { p_servico: estado.servico.id, p_data: d }));
    p.then(function (horas) {
      if (estado.dia !== d) return;
      $('horas').textContent = '';
      if (!horas || !horas.length) { mostrar('semHoras', true); return; }
      horas.forEach(function (h) {
        var b = el('button', 'hora', h); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
        b.onclick = function () { escolherHora(h, b); };
        $('horas').appendChild(b);
      });
      $('passoHora').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function () { delete cacheHoras[chave]; $('horas').textContent = 'Não consegui carregar os horários. Toque no dia de novo.'; });
  }

  function escolherHora(h, botao) {
    estado.hora = h;
    marcar('horas', botao, 'aria-pressed');
    $('resumo').textContent = estado.servico.nome + ' — ' + diaLongo(estado.dia) + ' às ' + horaBonita(h);
    mostrar('passoDados', true); $('erro').textContent = '';
    $('passoDados').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(function () { if (!$('cNome').value) $('cNome').focus({ preventScroll: true }); }, 350);
  }

  // máscara simples do WhatsApp
  $('cTel').addEventListener('input', function () {
    var d = this.value.replace(/\D/g, '').slice(0, 13);
    if (d.length > 11) { this.value = '+' + d; return; }
    this.value = d.length > 6 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, d.length - 4) + '-' + d.slice(-4) : d.length > 2 ? '(' + d.slice(0, 2) + ') ' + d.slice(2) : d;
  });

  $('form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (estado.enviando) return;
    var nome = $('cNome').value.trim(), tel = $('cTel').value.replace(/\D/g, '');
    if (nome.length < 2) { $('erro').textContent = 'Digite o seu nome.'; $('cNome').focus(); return; }
    if (tel.length < 10) { $('erro').textContent = 'Digite o seu WhatsApp com DDD.'; $('cTel').focus(); return; }
    if (estado.info.pedir_endereco && $('cEnd').value.trim().length < 5) { $('erro').textContent = 'Digite o endereço do atendimento.'; $('cEnd').focus(); return; }
    estado.enviando = true; $('btnAgendar').disabled = true; $('btnAgendar').textContent = 'Agendando…'; $('erro').textContent = '';
    chamar('agenda_criar', { p_servico: estado.servico.id, p_data: estado.dia, p_hora: estado.hora, p_nome: nome, p_whatsapp: tel,
      p_endereco: $('cEnd').value.trim(), p_obs: $('cObs').value.trim(), p_site: $('cSite').value })
      .then(function (r) {
        if (!r || !r.ok) {
          $('erro').textContent = (r && r.erro) || 'Não deu certo. Tente de novo.';
          if (r && /ocupado|disponível/.test(r.erro || '')) { cacheHoras = {}; cacheDias = {}; }
          return;
        }
        concluir(nome);
      })
      .catch(function () { $('erro').textContent = 'Sem conexão. Confira a internet e toque em Agendar de novo.'; })
      .then(function () { estado.enviando = false; $('btnAgendar').disabled = false; $('btnAgendar').textContent = 'Agendar'; });
  });

  function concluir(nome) {
    var i = estado.info, dia = diaLongo(estado.dia), hora = horaBonita(estado.hora);
    ['passoServico', 'passoDia', 'passoHora', 'passoDados'].forEach(function (p) { mostrar(p, false); });
    $('prontoTexto').textContent = 'Seu horário de ' + estado.servico.nome + ' em ' + dia + ' às ' + hora + ' foi reservado. Aguardando confirmação.';
    if (i.whatsapp) {
      var msg = (i.msg_aviso || 'Olá! Acabei de agendar [servico] para [dia] às [hora]. Meu nome é [nome].')
        .replace(/\[nome\]/gi, nome.split(' ')[0]).replace(/\[servi[cç]o\]/gi, estado.servico.nome).replace(/\[dia\]/gi, dia).replace(/\[hora\]/gi, hora)
        .replace(/\[profissional\]/gi, i.nome || '');
      $('btnAvisar').href = 'https://wa.me/' + String(i.whatsapp).replace(/\D/g, '') + '?text=' + encodeURIComponent(msg);
      mostrar('btnAvisar', true);
    }
    // sem o WhatsApp dela cadastrado não tem botão, então a frase também some
    mostrar('prontoAvisar', !!i.whatsapp);
    mostrar('pronto', true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    cacheDias = {}; cacheHoras = {};
  }

  $('btnNovo').onclick = function () {
    mostrar('pronto', false); mostrar('passoServico', true); mostrar('btnAvisar', false); mostrar('prontoAvisar', false);
    estado.servico = estado.dia = estado.hora = null; $('cObs').value = '';
    montarServicos(); mostrar('passoDia', false); mostrar('passoHora', false); mostrar('passoDados', false);
  };

  // ---------- pré-visualização no programa: aplica na hora o que ela está mexendo (ainda sem salvar) ----------
  var CAMPOS_PREVIA = ['nome', 'profissao', 'boas_vindas', 'whatsapp', 'endereco', 'layout', 'fonte', 'cor_principal', 'cor_fundo', 'estilo', 'mostrar_preco', 'mostrar_duracao', 'pedir_endereco'];
  if (C.previa) {
    window.addEventListener('message', function (ev) {
      if (ev.origin !== location.origin || !ev.data || ev.data.tipo !== 'fnd-previa' || !estado.info) return;
      var m = ev.data.marca || {};
      CAMPOS_PREVIA.forEach(function (k) { if (k in m) estado.info[k] = m[k]; });
      aplicarMarca(estado.info);
      if (estado.info.ativo && estado.info.servicos.length && !$('passoServico').hidden) {
        montarServicos(); mostrar('passoDia', false); mostrar('passoHora', false); mostrar('passoDados', false);
      }
    });
  }

  // ---------- início ----------
  function iniciar() {
    if (!C.previa && (!C.url || !C.chave)) { $('carregando').textContent = 'Este site ainda não foi configurado (falta o config.js).'; return; }
    chamar('agenda_info').then(function (i) {
      estado.info = i || {}; estado.info.servicos = estado.info.servicos || [];
      aplicarMarca(estado.info);
      document.body.classList.remove('carregando');
      mostrar('carregando', false);
      if (!estado.info.ativo) {
        $('indisponivel').textContent = 'O agendamento online está indisponível no momento.' + (estado.info.whatsapp ? ' Chame no WhatsApp.' : '');
        mostrar('indisponivel', true); return;
      }
      if (!estado.info.servicos.length) { $('indisponivel').textContent = 'Ainda não tem serviços disponíveis para agendar.'; mostrar('indisponivel', true); return; }
      mostrar('passoServico', true);
      montarServicos();
    }).catch(function () {
      $('carregando').textContent = 'Não consegui abrir a agenda agora. Confira a internet e atualize a página.';
    });
  }
  iniciar();
})();
