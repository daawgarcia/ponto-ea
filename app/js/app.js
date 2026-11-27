// Ponto EA — interface
(function () {
  const U = EA.util, C = EA.calc, I = EA.importers;
  const $ = (s, el) => (el || document).querySelector(s);
  const main = $('#main');
  let D = null; // dados
  const S = { page: 'inicio', funcId: '', soConferir: false, holerite: null, ultimoRelatorio: null, filtroSit: 'ativos' };

  // ---------- Utilidades da tela ----------
  function toast(msg, bad) {
    let box = $('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div');
    t.className = 'toast' + (bad ? ' bad' : '');
    t.textContent = msg;
    box.appendChild(t);
    setTimeout(() => t.remove(), bad ? 7000 : 3500);
  }

  function modal(html, onReady) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal">${html}</div>`;
    document.body.appendChild(bg);
    const close = () => bg.remove();
    bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
    if (onReady) onReady(bg.querySelector('.modal'), close);
    const first = bg.querySelector('input:not([type=checkbox]), select, textarea');
    if (first) first.focus();
    return close;
  }

  function confirmar(titulo, texto, botao) {
    return new Promise(resolve => {
      modal(`<h2>${U.esc(titulo)}</h2><p>${texto}</p>
        <div class="actions"><button data-x="nao">Cancelar</button><button class="primary" data-x="sim">${U.esc(botao || 'Confirmar')}</button></div>`,
      (m, close) => {
        m.querySelector('[data-x=nao]').onclick = () => { close(); resolve(false); };
        m.querySelector('[data-x=sim]').onclick = () => { close(); resolve(true); };
      });
    });
  }

  function pickFile(accept, title) {
    if (window.desktop) {
      const exts = accept.split(',').map(a => a.replace('.', '').trim());
      return window.desktop.openFile({ title, filters: [{ name: 'Arquivos', extensions: exts }] });
    }
    return new Promise(resolve => {
      const inp = $('#filePicker');
      inp.value = '';
      inp.accept = accept;
      inp.onchange = async () => {
        const f = inp.files[0];
        if (!f) return resolve(null);
        resolve({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
      };
      inp.click();
    });
  }

  async function saveBytes(defaultName, bytes, ext) {
    if (window.desktop) {
      return window.desktop.saveAs({ defaultName, data: bytes, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    }
    const blob = new Blob([bytes]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = defaultName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return defaultName;
  }

  function save() { EA.store.save(); updateBadges(); }

  const funcs = (incluirDesligados) => D.funcionarios
    .filter(f => incluirDesligados || f.situacao !== 'desligado')
    .slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const funcById = id => D.funcionarios.find(f => f.id === id);

  function durCell(min, kind) {
    if (!min) return '<span class="muted">—</span>';
    const cls = kind === 'neg' ? 'neg' : kind === 'pos' ? 'pos' : '';
    return `<span class="${cls}">${U.dur(min)}</span>`;
  }
  function saldoCell(min) {
    if (!min) return '<span class="muted">00:00</span>';
    return `<span class="${min < 0 ? 'neg' : 'pos'}">${U.dur(min, { plus: true })}</span>`;
  }
  const sitTag = s => s === 'ativo' ? '<span class="tag ok">Ativo</span>' : s === 'afastado' ? '<span class="tag warn">Afastado</span>' : '<span class="tag">Desligado</span>';
  const prodNome = { nenhuma: '—', operador: 'Operador', preparador: 'Preparador' };

  // ---------- Período ----------
  function periodo() {
    const p = D.config.periodo;
    if (p && p.de && p.ate) return p;
    const ult = D.importacoes[D.importacoes.length - 1];
    if (ult && ult.de && ult.ate) return { de: ult.de, ate: ult.ate, comp: ult.ate.slice(0, 7) };
    const t = U.today();
    return { de: t.slice(0, 8) + '01', ate: t, comp: t.slice(0, 7) };
  }

  function periodoBar(extra) {
    const p = periodo();
    return `<div class="row noprint" style="margin-bottom:16px">
      <label class="f">De<input type="date" data-chg="per" data-k="de" value="${p.de}"></label>
      <label class="f">Até<input type="date" data-chg="per" data-k="ate" value="${p.ate}"></label>
      <label class="f">Mês de competência<input type="month" data-chg="per" data-k="comp" value="${p.comp}"></label>
      ${extra || ''}
    </div>`;
  }

  function conferirLista() {
    const p = periodo();
    const out = [];
    for (const f of funcs()) {
      if (f.situacao === 'desligado' || f.semPonto) continue;
      const { dias } = C.periodo(D, f, p.de, p.ate);
      for (const d of dias) {
        const probs = d.pendencias.slice();
        if (d.falta) probs.unshift('Falta sem justificativa');
        if (probs.length) out.push({ f, d, probs });
      }
    }
    return out;
  }

  function updateBadges() {
    const el = $('#countConferir');
    if (!D.funcionarios.length) { el.hidden = true; return; }
    const n = conferirLista().length;
    el.hidden = !n;
    el.textContent = n;
  }

  // ---------- Páginas ----------
  const pages = {};

  pages.inicio = () => {
    const p = periodo();
    const ult = D.importacoes[D.importacoes.length - 1];
    const ativos = D.funcionarios.filter(f => f.situacao === 'ativo').length;
    const afast = D.funcionarios.filter(f => f.situacao === 'afastado').length;
    const conf = D.funcionarios.length ? conferirLista() : [];
    const faltas = conf.filter(c => c.d.falta).length;
    let html = `<h1>Início</h1><p class="sub">Ponto de ${U.br(p.de)} a ${U.br(p.ate)}.</p>`;
    if (!D.funcionarios.length) {
      html += `<div class="notice info"><b>Comece por aqui</b><ul>
        <li>Importe a planilha de fechamento atual. Ela traz os funcionários, salários, jornadas e a produtividade.</li>
        <li>Depois, importe o ponto do relógio (Excel ou AFD).</li></ul>
        <div class="row" style="margin-top:12px"><button class="primary" data-act="importPlanilha">Importar planilha atual</button><button data-act="importPonto">Importar ponto</button></div></div>`;
    }
    html += `<div class="grid g4">
      <div class="card"><h3>Funcionários ativos</h3><div class="big">${ativos}</div><p>${afast ? afast + ' afastado(s)' : 'Nenhum afastado'}</p></div>
      <div class="card"><h3>Último ponto importado</h3><div class="big">${ult ? U.br(ult.ate) : '—'}</div><p>${ult ? U.esc(ult.arquivo) : 'Nenhum arquivo ainda'}</p></div>
      <div class="card"><h3>Dias para conferir</h3><div class="big">${conf.length}</div><p><button class="link" data-act="go" data-page="conferir">Ver a lista</button></p></div>
      <div class="card"><h3>Faltas sem justificativa</h3><div class="big">${faltas}</div><p>No período</p></div>
    </div>`;
    const pv = D.config.pastaVigiada;
    html += `<h2>Próximos passos</h2><div class="grid g3">
      <div class="card"><h3>1. Importar o ponto</h3><p>Excel exportado do relógio ou arquivo AFD.</p><div class="row" style="margin-top:12px"><button class="primary" data-act="importPonto">Importar ponto</button></div></div>
      <div class="card"><h3>2. Conferir e ajustar</h3><p>Batidas faltando, faltas e atrasos longos aparecem em "Dias para conferir".</p><div class="row" style="margin-top:12px"><button data-act="go" data-page="conferir">Conferir</button></div></div>
      <div class="card"><h3>3. Fechar o mês</h3><p>Horas, produtividade e prêmios. Exporta em Excel para a contabilidade.</p><div class="row" style="margin-top:12px"><button data-act="go" data-page="fechamento">Fechamento</button></div></div>
    </div>
    <p class="muted" style="margin-top:18px">Importação automática: ${pv.enabled && pv.folder ? `ligada, lendo a pasta <b>${U.esc(pv.folder)}</b> a cada ${pv.minutes} minutos.` : 'desligada. Ligue em Configurações.'}</p>`;
    return html;
  };

  pages.importar = () => {
    let html = `<h1>Importar ponto</h1><p class="sub">Traga as batidas do relógio e a planilha de fechamento.</p>`;
    const r = S.ultimoRelatorio;
    if (r) {
      html += `<div class="notice ${r.avisos && r.avisos.length ? 'warn' : 'ok'}"><b>${U.esc(r.titulo)}</b><ul>${r.itens.map(i => `<li>${i}</li>`).join('')}</ul></div>`;
    }
    const temCadastro = D.funcionarios.length > 0;
    html += `<div class="grid ${temCadastro ? '' : 'g2'}">
      <div class="card"><h3>Ponto do relógio</h3>
        <p>Excel no formato de hoje (DATA, NOME, ENTRADA 1, SAÍDA 1...) ou arquivo AFD do relógio. Importar o mesmo período de novo atualiza as batidas, e os ajustes manuais continuam valendo.</p>
        <div class="row" style="margin-top:14px"><button class="primary" data-act="importPonto">Escolher arquivo</button></div></div>
      ${temCadastro ? '' : `<div class="card"><h3>Planilha de fechamento atual</h3>
        <p>Lê as abas SALÁRIOS (salários e prêmios), PONTO (jornada de cada um) e OPERADORES - PRÊMIO (produtividade). Só é preciso uma vez, para montar o cadastro.</p>
        <div class="row" style="margin-top:14px"><button data-act="importPlanilha">Escolher planilha</button></div></div>`}
    </div>
    ${temCadastro ? '<p class="muted" style="margin-top:12px">O cadastro já está montado. Mudanças de salário, prêmio ou jornada são feitas em Funcionários. Se precisar, dá para importar a planilha de fechamento de novo em Configurações.</p>' : ''}`;
    html += `<h2>Histórico</h2>`;
    if (!D.importacoes.length) html += `<div class="card empty"><b>Nenhuma importação ainda</b>Os arquivos importados aparecem aqui.</div>`;
    else {
      html += `<div class="tablewrap"><table><tr><th>Quando</th><th>Arquivo</th><th>Tipo</th><th>Período</th><th class="n">Linhas</th><th class="n">Batidas</th><th>Origem</th></tr>
      ${D.importacoes.slice().reverse().map(i => `<tr><td>${new Date(i.quando).toLocaleString('pt-BR')}</td><td>${U.esc(i.arquivo)}</td><td>${i.tipo}</td><td>${U.br(i.de)} a ${U.br(i.ate)}</td><td class="n">${i.linhas}</td><td class="n">${i.batidas}</td><td>${i.origem || 'Manual'}</td></tr>`).join('')}
      </table></div>`;
    }
    return html;
  };

  async function doImportPonto(file, origem) {
    const rep = await I.importArquivoPonto(D, file.data, file.name);
    D.importacoes.push({ quando: new Date().toISOString(), arquivo: file.name, tipo: rep.tipo, de: rep.de, ate: rep.ate, linhas: rep.linhas, batidas: rep.batidas, origem: origem || 'Manual' });
    if (rep.de && rep.ate) D.config.periodo = { de: rep.de, ate: rep.ate, comp: rep.ate.slice(0, 7) };
    const itens = [`Período: ${U.br(rep.de)} a ${U.br(rep.ate)}`, `${rep.linhas} linhas e ${rep.batidas} batidas lidas`];
    if (rep.ocorrencias) itens.push(`${rep.ocorrencias} ocorrência(s) escritas no arquivo (atestado, home office...) viraram ocorrências`);
    if (rep.criados.length) itens.push(`Funcionários novos no cadastro: ${rep.criados.map(U.esc).join(', ')}. Confira salário e situação em Funcionários.`);
    (rep.avisos || []).forEach(a => itens.push(U.esc(a)));
    S.ultimoRelatorio = { titulo: `Ponto importado: ${file.name}`, itens, avisos: rep.avisos };
    save();
    return rep;
  }

  // ---------- Espelho ----------
  pages.espelho = () => {
    const lista = funcs(true);
    if (!lista.length) return `<h1>Espelho de ponto</h1><div class="card empty"><b>Nenhum funcionário</b>Importe a planilha atual ou o ponto primeiro.</div>`;
    if (!S.funcId || !funcById(S.funcId)) S.funcId = (funcs()[0] || lista[0]).id;
    const f = funcById(S.funcId);
    const p = periodo();
    const { dias, tot } = C.periodo(D, f, p.de, p.ate);
    const sel = `<label class="f">Funcionário<select data-chg="funcId" style="min-width:280px">${lista.map(x => `<option value="${x.id}" ${x.id === f.id ? 'selected' : ''}>${U.esc(x.nome)}${x.situacao !== 'ativo' ? ' (' + x.situacao + ')' : ''}</option>`).join('')}</select></label>
      <label class="row" style="gap:6px;margin-top:18px"><input type="checkbox" data-chg="soConferir" ${S.soConferir ? 'checked' : ''}> Só dias para conferir</label>
      <span class="spacer"></span><button style="margin-top:18px" data-act="print">Imprimir</button>`;
    let html = `<h1>Espelho de ponto</h1><p class="sub">Batidas, ajustes e ocorrências de cada dia.</p>${periodoBar(sel)}`;
    const jor = f.jornada ? 'Jornada própria' : 'Jornada padrão';
    html += `<div class="printhead"><b>${U.esc(D.config.empresa)} · Espelho de ponto</b><br>${U.esc(f.nome)} · ${U.esc(f.setor || '')} · ${U.br(p.de)} a ${U.br(p.ate)}</div>`;
    const extras = tot.extraEntrada + tot.extraSaida + tot.extraSabado + tot.extraDomFeriado;
    html += `<div class="grid g4" style="margin-bottom:16px">
      <div class="card"><h3>Saldo do período</h3><div class="big">${saldoCell(tot.saldo)}</div><p>${sitTag(f.situacao)} · ${jor}</p></div>
      <div class="card"><h3>Extras</h3><div class="big">${U.dur(extras)}</div><p>Sáb. ${U.dur(tot.extraSabado)} · Dom./fer. ${U.dur(tot.extraDomFeriado)}</p></div>
      <div class="card"><h3>Atrasos e saídas antes</h3><div class="big">${U.dur(tot.atraso + tot.saidaAntecipada)}</div><p>Atrasos ${U.dur(tot.atraso)} · Saídas ${U.dur(tot.saidaAntecipada)}</p></div>
      <div class="card"><h3>Faltas</h3><div class="big">${tot.faltas}</div><p>${tot.ajustes} dia(s) com ajuste manual</p></div></div>`;
    const rows = dias.filter(d => !S.soConferir || d.falta || d.pendencias.length);
    html += `<div class="tablewrap"><table><tr><th>Data</th><th>Dia</th><th>Batidas</th><th>Jornada</th><th class="n">Atraso</th><th class="n">Saída antes</th><th class="n">Extra</th><th class="n">Saldo</th><th>Situação</th><th class="noprint"></th></tr>`;
    for (const d of rows) {
      const fds = !d.jornada;
      const bat = d.ajuste
        ? `<b class="mono">${d.batidas.join(' ') || '(sem batidas)'}</b><br><span class="mono strike" title="Original do relógio">${d.original.join(' ') || 'sem batidas'}</span> <span class="tag info" title="${U.esc(d.ajuste.motivo)}">ajustado</span>`
        : `<span class="mono">${d.batidas.join(' ')}</span>`;
      const extra = d.extraEntrada + d.extraSaida + d.extraSabado + d.extraDomFeriado;
      let sit = '';
      if (d.falta) sit += '<span class="tag bad">Falta</span> ';
      else if (d.ocorrencia) sit += `<span class="tag info" title="${U.esc(d.ocorrencia.obs || '')}">${U.esc(d.ocorrencia.nome)}</span> `;
      else if (d.feriado) sit += `<span class="tag">${U.esc(d.feriado.nome)}</span> `;
      else if (['Afastado', 'Desligado', 'Antes da admissão', 'Não bate ponto'].includes(d.status) && d.wd > 0 && d.wd < 6) sit += `<span class="tag">${d.status}</span> `;
      d.pendencias.forEach(pd => { sit += `<span class="tag warn">${U.esc(pd)}</span> `; });
      html += `<tr class="${fds ? 'fds' : ''}"><td>${U.br(d.date)}</td><td>${U.DIAS_CURTOS[d.wd]}</td><td>${bat}</td>
        <td class="mono muted nowrap">${f.semPonto ? '' : d.jornada ? U.hhmm(d.jornada.e) + '–' + U.hhmm(d.jornada.s) : ''}</td>
        <td class="n">${durCell(d.atraso, 'neg')}</td><td class="n">${durCell(d.saidaAntecipada, 'neg')}</td><td class="n">${durCell(extra, 'pos')}</td>
        <td class="n">${d.saldo ? saldoCell(d.saldo) : ''}</td><td>${sit}</td>
        <td class="noprint" style="white-space:nowrap"><button class="small" data-act="ajustar" data-f="${f.id}" data-d="${d.date}">Ajustar</button> <button class="small" data-act="ocorrencia" data-f="${f.id}" data-d="${d.date}">Ocorrência</button></td></tr>`;
    }
    html += `<tr class="total"><td colspan="4">Total do período</td><td class="n">${U.dur(tot.atraso)}</td><td class="n">${U.dur(tot.saidaAntecipada)}</td><td class="n">${U.dur(extras)}</td><td class="n">${saldoCell(tot.saldo)}</td><td colspan="2"></td></tr></table></div>`;
    const hist = D.historico.filter(h => h.funcId === f.id && h.data >= p.de && h.data <= p.ate);
    if (hist.length) {
      html += `<h2>Alterações manuais no período</h2><div class="tablewrap"><table><tr><th>Dia</th><th>O que mudou</th><th>Antes</th><th>Depois</th><th>Motivo</th><th>Quando</th></tr>
      ${hist.slice().reverse().map(h => `<tr><td>${U.br(h.data)}</td><td>${h.tipo}</td><td class="mono">${U.esc(h.antes)}</td><td class="mono">${U.esc(h.depois)}</td><td>${U.esc(h.motivo || '')}</td><td>${new Date(h.quando).toLocaleString('pt-BR')}</td></tr>`).join('')}</table></div>`;
    }
    return html;
  };

  function modalAjuste(fid, date) {
    const f = funcById(fid);
    const b = C.batidasDia(D, fid, date);
    const motivos = ['Esqueceu de bater', 'Trabalho externo', 'Erro do relógio', 'Saída autorizada', 'Batida duplicada', 'Outro'];
    modal(`<h2>Ajustar batidas · ${U.esc(f.nome)}</h2>
      <p class="muted">${U.DIAS[U.weekday(date)]}, ${U.br(date)}. Batida original do relógio: <b class="mono">${b.original.join(' ') || 'sem batidas'}</b>. O original nunca é apagado.</p>
      <label class="f">Batidas válidas do dia (separe por espaço)<input id="ajB" class="mono" value="${(b.ajuste ? b.ajuste.batidas : b.original).join(' ')}" placeholder="08:00 12:00 13:00 18:00"></label>
      <div class="grid g2" style="margin-top:12px">
        <label class="f">Motivo<select id="ajM">${motivos.map(m => `<option ${b.ajuste && b.ajuste.motivo.startsWith(m) ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <label class="f">Observação<input id="ajO" value="${b.ajuste ? U.esc(b.ajuste.obs || '') : ''}" placeholder="Opcional"></label>
      </div>
      <div class="actions">${b.ajuste ? '<button class="danger" data-x="del">Voltar ao original</button><span class="spacer"></span>' : ''}<button data-x="c">Cancelar</button><button class="primary" data-x="ok">Salvar ajuste</button></div>`,
    (m, close) => {
      m.querySelector('[data-x=c]').onclick = close;
      const del = m.querySelector('[data-x=del]');
      if (del) del.onclick = () => {
        D.historico.push({ funcId: fid, data: date, tipo: 'Ajuste desfeito', antes: b.ajuste.batidas.join(' '), depois: b.original.join(' '), motivo: '', quando: new Date().toISOString() });
        delete D.ajustes[fid][date];
        save(); close(); render();
      };
      m.querySelector('[data-x=ok]').onclick = () => {
        const raw = m.querySelector('#ajB').value.trim();
        const parts = raw ? raw.split(/[\s,;]+/) : [];
        const mins = parts.map(U.toMin);
        if (mins.some(x => x === null)) { toast('Use o formato 08:00, separando as batidas por espaço.', true); return; }
        const lista = mins.sort((a, b2) => a - b2).map(U.hhmm);
        const motivo = m.querySelector('#ajM').value;
        const obs = m.querySelector('#ajO').value.trim();
        const antes = (b.ajuste ? b.ajuste.batidas : b.original).join(' ');
        D.ajustes[fid] = D.ajustes[fid] || {};
        D.ajustes[fid][date] = { batidas: lista, motivo: motivo + (obs ? ' · ' + obs : ''), obs, quando: new Date().toISOString() };
        D.historico.push({ funcId: fid, data: date, tipo: 'Batidas', antes, depois: lista.join(' '), motivo: D.ajustes[fid][date].motivo, quando: new Date().toISOString() });
        save(); close(); render(); toast('Ajuste salvo.');
      };
    });
  }

  function modalOcorrencia(fid, date) {
    const f = funcById(fid);
    const cur = D.ocorrencias[fid] && D.ocorrencias[fid][date];
    modal(`<h2>Ocorrência · ${U.esc(f.nome)}</h2>
      <p class="muted">Atestado, férias, home office e as outras ocorrências que abonam não geram falta nem atraso.</p>
      <div class="grid g2">
        <label class="f">Tipo<select id="ocT"><option value="">Nenhuma</option>${D.config.tiposOcorrencia.map(t => `<option value="${t.id}" ${cur && cur.tipo === t.id ? 'selected' : ''}>${U.esc(t.nome)}${t.abona ? '' : ' (não abona)'}</option>`).join('')}</select></label>
        <label class="f">Observação<input id="ocO" value="${cur ? U.esc(cur.obs || '') : ''}"></label>
        <label class="f">De<input type="date" id="ocDe" value="${date}"></label>
        <label class="f">Até (para vários dias, como férias)<input type="date" id="ocAte" value="${date}"></label>
      </div>
      <div class="actions"><button data-x="c">Cancelar</button><button class="primary" data-x="ok">Salvar</button></div>`,
    (m, close) => {
      m.querySelector('[data-x=c]').onclick = close;
      m.querySelector('[data-x=ok]').onclick = () => {
        const tipo = m.querySelector('#ocT').value;
        const obs = m.querySelector('#ocO').value.trim();
        const de = m.querySelector('#ocDe').value, ate = m.querySelector('#ocAte').value || de;
        if (!de || ate < de) { toast('Confira as datas.', true); return; }
        D.ocorrencias[fid] = D.ocorrencias[fid] || {};
        for (const d of U.rangeDays(de, ate)) {
          const antes = D.ocorrencias[fid][d];
          if (tipo) D.ocorrencias[fid][d] = { tipo, obs, origem: 'manual' };
          else delete D.ocorrencias[fid][d];
          D.historico.push({ funcId: fid, data: d, tipo: 'Ocorrência', antes: antes ? C.tipoOc(D, antes.tipo).nome : '—', depois: tipo ? C.tipoOc(D, tipo).nome : '—', motivo: obs, quando: new Date().toISOString() });
        }
        save(); close(); render(); toast('Ocorrência salva.');
      };
    });
  }

  // ---------- Conferir ----------
  pages.conferir = () => {
    let html = `<h1>Dias para conferir</h1><p class="sub">Faltas sem justificativa, batidas faltando, intervalos curtos e atrasos ou saídas de mais de 1 hora. Ajuste ou lance a ocorrência antes de fechar o mês.</p>${periodoBar()}`;
    if (!D.funcionarios.length) return html + `<div class="card empty"><b>Nada por aqui</b>Importe o ponto primeiro.</div>`;
    const todos = conferirLista();
    if (!todos.length) return html + `<div class="card empty"><b>Tudo certo no período</b>Nenhum dia precisa de conferência.</div>`;
    const grupo = p => p.startsWith('Falta') ? 'Faltas' : p.startsWith('Batida') ? 'Batidas faltando' : p.startsWith('Intervalo') ? 'Intervalo curto' : 'Atrasos e saídas longos';
    const porFunc = {};
    todos.forEach(x => { porFunc[x.f.id] = (porFunc[x.f.id] || 0) + 1; });
    const lista = todos.filter(x => (!S.confFunc || x.f.id === S.confFunc) && (!S.confTipo || x.probs.some(p => grupo(p) === S.confTipo)));
    const tipos = ['Faltas', 'Batidas faltando', 'Intervalo curto', 'Atrasos e saídas longos'];
    html += `<div class="row noprint" style="margin-bottom:14px">
      <label class="f">Funcionário<select data-chg="confFunc" style="min-width:260px"><option value="">Todos (${todos.length})</option>${funcs().filter(f => porFunc[f.id]).map(f => `<option value="${f.id}" ${S.confFunc === f.id ? 'selected' : ''}>${U.esc(f.nome)} (${porFunc[f.id]})</option>`).join('')}</select></label>
      <label class="f">O que conferir<select data-chg="confTipo"><option value="">Tudo</option>${tipos.map(t => `<option ${S.confTipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>`;
    const semBatida = funcs().filter(f => f.situacao === 'ativo' && !f.semPonto && porFunc[f.id] >= 15 && !C.periodo(D, f, periodo().de, periodo().ate).tot.diasTrabalhados);
    if (semBatida.length && !S.confFunc) html += `<div class="notice info">Sem nenhuma batida no período: <b>${semBatida.map(f => U.esc(f.nome)).join(', ')}</b>. Se não trabalham mais, estão afastados ou não batem ponto, marque no cadastro em Funcionários e eles saem desta lista.</div>`;
    html += `<div class="tablewrap"><table><tr><th>Funcionário</th><th>Data</th><th>Dia</th><th>Batidas</th><th>O que conferir</th><th></th></tr>
      ${lista.map(({ f, d, probs }) => `<tr><td class="name"><button class="link" data-act="verEspelho" data-f="${f.id}">${U.esc(f.nome)}</button></td><td>${U.br(d.date)}</td><td>${U.DIAS_CURTOS[d.wd]}</td>
        <td class="mono">${d.batidas.join(' ') || '<span class="muted">sem batidas</span>'}</td><td>${probs.map(p => `<span class="tag ${p.startsWith('Falta') ? 'bad' : 'warn'}">${U.esc(p)}</span>`).join(' ')}</td>
        <td style="white-space:nowrap"><button class="small" data-act="ajustar" data-f="${f.id}" data-d="${d.date}">Ajustar</button> <button class="small" data-act="ocorrencia" data-f="${f.id}" data-d="${d.date}">Ocorrência</button></td></tr>`).join('')}
    </table></div>`;
    return html;
  };

  // ---------- Produtividade ----------
  pages.produtividade = () => {
    const p = periodo();
    const comp = p.comp;
    const mes = D.produtividade[comp] = D.produtividade[comp] || {};
    const duCalc = C.diasUteis(D, comp);
    const cfg = D.config.produtividade;
    const [ano, mm] = comp.split('-');
    let html = `<h1>Produtividade</h1><p class="sub">Prêmios de ${U.MESES[Number(mm) - 1]} de ${ano}. Digite os casos e as etapas do mês ou importe da planilha de fechamento.</p>`;
    const fim = new Date(Date.UTC(Number(ano), Number(mm), 0)).toISOString().slice(0, 10);
    const pdDe = S.painelDe && S.painelDe.slice(0, 7) === comp ? S.painelDe : `${comp}-01`;
    const pdAte = S.painelAte && S.painelAte.slice(0, 7) === comp ? S.painelAte : fim;
    html += `<div class="row noprint" style="margin-bottom:12px">
      <label class="f">Mês de competência<input type="month" data-chg="per" data-k="comp" value="${comp}"></label>
      <label class="f">Dias úteis no mês<input type="number" class="num" data-chg="prodMes" data-k="_diasUteis" value="${mes._diasUteis || ''}" placeholder="${duCalc}"></label>
      <span class="spacer"></span><button class="link" style="margin-top:18px" data-act="importProd">Importar da planilha de fechamento</button></div>
      <div class="card noprint" style="margin-bottom:8px"><h3>Painel de Produtividade</h3>
        <div class="row" style="margin-top:8px">
          <label class="f">De<input type="date" id="pdDe" value="${pdDe}"></label>
          <label class="f">Até<input type="date" id="pdAte" value="${pdAte}"></label>
          <button class="primary" style="margin-top:18px" data-act="buscarPainel">Buscar do painel</button>
          <span class="muted" style="margin-top:18px">${mes._painel ? `Última busca: ${U.br(mes._painel.de)} a ${U.br(mes._painel.ate)}, em ${new Date(mes._painel.quando).toLocaleString('pt-BR')}. Depois da busca, dá para corrigir qualquer número à mão.` : 'Busca casos e etapas do período e preenche as tabelas abaixo. Precisa de internet só nessa hora.'}</span>
        </div></div>`;
    const repetidos = (mes._painel && mes._painel.repetidos) || {};
    const repTag = fid => repetidos[fid] && repetidos[fid].length ? ` <span class="tag warn" title="${U.esc(repetidos[fid].join('\n'))}">${repetidos[fid].length} repetido(s) no painel</span>` : '';
    const inp = (fid, k, v, w) => `<input type="number" class="num" ${w ? `style="width:${w}px"` : ''} data-chg="prod" data-f="${fid}" data-k="${k}" value="${v === undefined || v === null ? '' : v}">`;
    const ops = funcs().filter(f => f.produtividade === 'operador');
    const preps = funcs().filter(f => f.produtividade === 'preparador');
    html += `<h2>Operadores <span class="muted" style="font-weight:400">· ${U.money(cfg.valorCaso)} por caso acima da meta de ${cfg.casosPorDia} casos por dia útil</span></h2>`;
    if (!ops.length) html += `<p class="muted">Nenhum operador. Marque em Funcionários.</p>`;
    else html += `<div class="tablewrap"><table><tr><th>Funcionário</th><th class="n">Casos</th><th class="n">Dias fora da meta</th><th class="n">Meta</th><th class="n">Prêmio</th></tr>
      ${ops.map(f => { const r = C.produtividade(D, f, comp); const m = mes[f.id] || {}; return `<tr><td>${U.esc(f.nome)}${repTag(f.id)}</td><td class="n">${inp(f.id, 'casos', m.casos)}</td><td class="n">${inp(f.id, 'descontoDias', m.descontoDias)}</td><td class="n">${r.meta}</td><td class="n"><b>${U.money(r.valor)}</b></td></tr>`; }).join('')}</table></div>`;
    html += `<h2>Preparadores <span class="muted" style="font-weight:400">· ${U.money(cfg.valorEtapa)} por etapa e ${U.money(cfg.valorAirMio)} por EA AIR ou EA MIO</span></h2>`;
    if (!preps.length) html += `<p class="muted">Nenhum preparador. Marque em Funcionários.</p>`;
    else html += `<div class="tablewrap"><table><tr><th>Funcionário</th><th class="n">Preparo</th><th class="n">Liberação</th><th class="n">Alteração</th><th class="n">Scanner</th><th class="n">EA AIR</th><th class="n">EA MIO</th><th class="n">Prêmio</th></tr>
      ${preps.map(f => { const r = C.produtividade(D, f, comp); const m = mes[f.id] || {}; return `<tr><td>${U.esc(f.nome)}${repTag(f.id)}</td>${['preparo', 'liberacao', 'alteracao', 'scanner', 'air', 'mio'].map(k => `<td class="n">${inp(f.id, k, m[k], 76)}</td>`).join('')}<td class="n"><b>${U.money(r.valor)}</b></td></tr>`; }).join('')}</table></div>`;
    const outros = funcs().filter(f => f.produtividade !== 'nenhuma' || f.premioFixo || f.premioCondicional || (mes[f.id] && (mes[f.id].fixo || mes[f.id].extra)));
    html += `<h2>Prêmios do mês</h2><p class="muted" style="margin-top:-4px">O prêmio fixo vem do cadastro; mude aqui só para este mês. O adicional só entra se estiver marcado.</p>
      <div class="tablewrap"><table><tr><th>Funcionário</th><th class="n">Produtividade</th><th class="n">Prêmio fixo</th><th>Adicional</th><th class="n">Outros</th><th class="n">Total de prêmios</th></tr>
      ${outros.map(f => { const r = C.produtividade(D, f, comp); const m = mes[f.id] || {}; return `<tr><td>${U.esc(f.nome)}</td><td class="n">${f.produtividade !== 'nenhuma' ? U.money(r.valor) : '—'}</td>
        <td class="n"><input type="number" class="num" data-chg="prod" data-f="${f.id}" data-k="fixo" value="${m.fixo !== undefined && m.fixo !== '' ? m.fixo : ''}" placeholder="${f.premioFixo || 0}"></td>
        <td>${f.premioCondicional ? `<label class="row" style="gap:6px"><input type="checkbox" data-chg="prodChk" data-f="${f.id}" ${m.aplicarCondicional ? 'checked' : ''}> ${U.money(f.premioCondicional)} <span class="muted">${U.esc(f.premioCondicionalRegra || '')}</span></label>` : '<span class="muted">—</span>'}</td>
        <td class="n">${inp(f.id, 'extra', m.extra)}</td><td class="n"><b>${U.money(r.total)}</b></td></tr>`; }).join('')}
      </table></div>`;
    return html;
  };

  // ---------- Fechamento ----------
  pages.fechamento = () => {
    const p = periodo();
    let html = `<h1>Fechamento do mês</h1><p class="sub">Resumo de horas e valores para conferir e mandar à contabilidade. A folha oficial continua sendo feita lá.</p>
      ${periodoBar('<span class="spacer"></span><button class="primary" style="margin-top:18px" data-act="exportar">Exportar para Excel</button>')}`;
    if (!D.funcionarios.length) return html + `<div class="card empty"><b>Nenhum funcionário</b>Importe a planilha atual primeiro.</div>`;
    const conf = conferirLista().length;
    if (conf) html += `<div class="notice warn">Ainda há <b>${conf}</b> dia(s) para conferir neste período. <button class="link" data-act="go" data-page="conferir">Ver a lista</button></div>`;
    const linhas = C.fechamento(D, p.de, p.ate, p.comp);
    const T = { sal: 0, prod: 0, prem: 0, tot: 0 };
    html += `<div class="tablewrap"><table class="compact"><tr><th>Funcionário</th><th>Setor</th><th class="n">Dias</th><th class="n">Faltas</th><th class="n">Atrasos</th><th class="n">Saídas antes</th><th class="n">Extras</th><th class="n">Extras sáb.</th><th class="n">Extras dom./fer.</th><th class="n">Saldo</th><th>Ocorrências</th><th class="n">Salário</th><th class="n">Produtividade</th><th class="n">Prêmios</th><th class="n">Total</th></tr>`;
    for (const l of linhas) {
      const t = l.tot, pr = l.prod;
      const premios = pr.fixo + pr.condicional + pr.extra;
      T.sal += l.salario; T.prod += pr.valor; T.prem += premios; T.tot += l.total;
      const oc = Object.entries(t.ocorrencias).map(([k, v]) => `${U.esc(k)} (${v})`).join(', ');
      html += `<tr class="click" data-act="verEspelho" data-f="${l.f.id}"><td class="name">${U.esc(l.f.nome)} ${l.f.situacao === 'afastado' ? '<span class="tag warn">Afastado</span>' : ''}</td><td class="muted">${U.esc(l.f.setor || '')}</td>
        <td class="n">${t.diasTrabalhados}</td><td class="n">${t.faltas ? `<span class="neg">${t.faltas}</span>` : 0}</td>
        <td class="n">${durCell(t.atraso, 'neg')}</td><td class="n">${durCell(t.saidaAntecipada, 'neg')}</td><td class="n">${durCell(t.extraEntrada + t.extraSaida, 'pos')}</td>
        <td class="n">${durCell(t.extraSabado, 'pos')}</td><td class="n">${durCell(t.extraDomFeriado, 'pos')}</td><td class="n">${saldoCell(t.saldo)}</td>
        <td class="muted" style="font-size:12.5px">${oc}</td><td class="n">${U.money(l.salario)}</td><td class="n">${pr.valor ? U.money(pr.valor) : '—'}</td><td class="n">${premios ? U.money(premios) : '—'}</td><td class="n"><b>${U.money(l.total)}</b></td></tr>`;
    }
    html += `<tr class="total"><td colspan="11">Total (${linhas.length} funcionários)</td><td class="n">${U.money(T.sal)}</td><td class="n">${U.money(T.prod)}</td><td class="n">${U.money(T.prem)}</td><td class="n">${U.money(T.tot)}</td></tr></table></div>
      <p class="muted">Clique em um funcionário para abrir o espelho de ponto. Saldo = extras − atrasos − saídas antes. Faltas são contadas à parte.</p>`;
    return html;
  };

  async function exportar() {
    const p = periodo();
    const linhas = C.fechamento(D, p.de, p.ate, p.comp);
    const h = s => ({ v: s, s: 1 });
    const money = v => ({ v: Math.round(v * 100) / 100, s: 2 });
    const [ano, mm] = p.comp.split('-');
    const resumo = [[{ v: `${D.config.empresa} · Fechamento de ${U.MESES[Number(mm) - 1]} de ${ano}`, s: 4 }], [`Ponto de ${U.br(p.de)} a ${U.br(p.ate)}`], [],
      ['Funcionário', 'Setor', 'Situação', 'Dias trabalhados', 'Faltas', 'Datas das faltas', 'Atrasos', 'Saídas antes', 'Extras (dia útil)', 'Extras sábado', 'Extras domingo/feriado', 'Saldo', 'Ocorrências', 'Salário', 'Produtividade', 'Prêmio fixo', 'Adicional', 'Outros', 'Total'].map(h)];
    const tot = { sal: 0, prod: 0, fixo: 0, cond: 0, extra: 0, total: 0 };
    for (const l of linhas) {
      const t = l.tot, pr = l.prod;
      resumo.push([l.f.nome, l.f.setor || '', l.f.situacao, t.diasTrabalhados, t.faltas, t.datasFalta.map(U.br).join(', '), U.dur(t.atraso), U.dur(t.saidaAntecipada),
        U.dur(t.extraEntrada + t.extraSaida), U.dur(t.extraSabado), U.dur(t.extraDomFeriado), U.dur(t.saldo, { plus: true }),
        Object.entries(t.ocorrencias).map(([k, v]) => `${k} (${v})`).join(', '), money(l.salario), money(pr.valor), money(pr.fixo), money(pr.condicional), money(pr.extra), money(l.total)]);
      tot.sal += l.salario; tot.prod += pr.valor; tot.fixo += pr.fixo; tot.cond += pr.condicional; tot.extra += pr.extra; tot.total += l.total;
    }
    resumo.push([]);
    resumo.push([h('Total'), '', '', '', '', '', '', '', '', '', '', '', '', { v: tot.sal, s: 3 }, { v: tot.prod, s: 3 }, { v: tot.fixo, s: 3 }, { v: tot.cond, s: 3 }, { v: tot.extra, s: 3 }, { v: Math.round(tot.total * 100) / 100, s: 3 }]);

    const dias = [['Funcionário', 'Data', 'Dia', 'Batidas', 'Original do relógio', 'Jornada', 'Atraso', 'Saída antes', 'Extra', 'Saldo', 'Situação', 'Para conferir'].map(h)];
    for (const l of linhas) {
      for (const d of C.periodo(D, l.f, p.de, p.ate).dias) {
        if (!d.batidas.length && !d.jornada) continue;
        dias.push([l.f.nome, U.br(d.date), U.DIAS_CURTOS[d.wd], d.batidas.join(' '), d.ajuste ? d.original.join(' ') : '',
          d.jornada ? U.hhmm(d.jornada.e) + '-' + U.hhmm(d.jornada.s) : '', U.dur(d.atraso, { blankZero: true }), U.dur(d.saidaAntecipada, { blankZero: true }),
          U.dur(d.extraEntrada + d.extraSaida + d.extraSabado + d.extraDomFeriado, { blankZero: true }), U.dur(d.saldo, { blankZero: true, plus: true }),
          d.falta ? 'Falta' : (d.ocorrencia ? d.ocorrencia.nome : (d.feriado ? d.feriado.nome : '')), d.pendencias.join(', ')]);
      }
    }
    const ajustes = [['Funcionário', 'Dia', 'O que mudou', 'Antes', 'Depois', 'Motivo', 'Quando'].map(h)];
    D.historico.filter(x => x.data >= p.de && x.data <= p.ate).forEach(x => {
      const f = funcById(x.funcId);
      ajustes.push([f ? f.nome : '', U.br(x.data), x.tipo, x.antes, x.depois, x.motivo || '', new Date(x.quando).toLocaleString('pt-BR')]);
    });
    const bytes = await EA.xlsx.writeWorkbook([
      { name: 'Resumo', rows: resumo, widths: [36, 20, 11, 10, 8, 22, 10, 11, 12, 11, 12, 10, 30, 13, 13, 12, 12, 11, 14] },
      { name: 'Dias', rows: dias, widths: [36, 11, 6, 26, 26, 12, 9, 10, 9, 9, 18, 30] },
      { name: 'Ajustes manuais', rows: ajustes, widths: [36, 11, 14, 26, 26, 34, 20] }
    ]);
    const nome = `Fechamento ${p.comp} - ${D.config.empresa}.xlsx`;
    const r = await saveBytes(nome, bytes, 'xlsx');
    if (r) toast('Fechamento exportado.');
  }

  // ---------- Holerites ----------
  pages.holerites = () => {
    const H = S.holerite;
    const cfg = D.config.holerites;
    let html = `<h1>Holerites</h1><p class="sub">Suba o PDF com todos os holerites do mês. O app separa um arquivo por funcionário e salva com o nome de cada um.</p>`;
    if (!H && !D.funcionarios.length) html += `<div class="notice warn">Cadastre os funcionários primeiro (importe a planilha atual). É pelo cadastro que o app reconhece cada holerite.</div>`;
    if (!H) {
      html += `<div class="card"><h3>1. PDF da contabilidade</h3><p>O app identifica cada página pelo CPF (se estiver no cadastro) ou pelo nome.</p>
        <div class="row" style="margin-top:14px"><button class="primary" data-act="holPdf">Escolher PDF</button></div></div>`;
    } else {
      const ok = H.paginas.filter(p => p.funcId).length;
      const opts = (sel) => `<option value="">— Não separar —</option>` + funcs(true).map(f => `<option value="${f.id}" ${f.id === sel ? 'selected' : ''}>${U.esc(f.nome)}</option>`).join('');
      html += `<div class="notice ${ok === H.paginas.length ? 'ok' : 'warn'}"><b>${U.esc(H.nome)}</b>: ${H.paginas.length} página(s), ${ok} identificada(s). Confira e corrija o funcionário de cada página se precisar.</div>
        <div class="row" style="margin-bottom:14px">
          <label class="f">Mês do holerite<input type="month" id="holComp" value="${H.comp}"></label>
          <label class="f">Organizar em pastas<select data-chg="holOrg"><option value="funcionario" ${cfg.organizar === 'funcionario' ? 'selected' : ''}>Uma pasta por funcionário</option><option value="mes" ${cfg.organizar === 'mes' ? 'selected' : ''}>Uma pasta por mês</option></select></label>
          <label class="f">Nome do arquivo<input data-chg="holPadrao" value="${U.esc(cfg.padrao)}" style="width:250px"></label>
          <span class="spacer"></span>
          <button style="margin-top:18px" data-act="holCancel">Outro PDF</button>
          <button class="primary" style="margin-top:18px" data-act="holSalvar">${window.desktop ? 'Separar e salvar' : 'Separar e baixar (.zip)'}</button></div>
        ${window.desktop ? `<p class="muted" style="margin-top:-6px">Pasta de destino: <b>${cfg.pasta ? U.esc(cfg.pasta) : 'ainda não escolhida'}</b> <button class="link" data-act="holPasta">${cfg.pasta ? 'Trocar' : 'Escolher'}</button></p>` : ''}
        <div class="tablewrap"><table><tr><th class="n">Página</th><th>Funcionário</th><th>Como identificou</th><th>Início do texto</th></tr>
        ${H.paginas.map((p, i) => `<tr><td class="n">${p.n}</td><td><select data-chg="holPag" data-i="${i}" style="min-width:260px">${opts(p.funcId)}</select></td>
          <td>${p.motivo ? `<span class="tag nowrap ${p.motivo.startsWith('Continua') || p.motivo === 'Nome parecido' ? 'warn' : 'ok'}">${U.esc(p.motivo)}</span>` : '<span class="tag bad nowrap">Não identificado</span>'}</td>
          <td class="muted" style="font-size:12.5px">${U.esc(p.texto.replace(/\s+/g, ' ').slice(0, 110))}</td></tr>`).join('')}</table></div>`;
      if (H.salvos) {
        html += `<h2>Arquivos salvos</h2><div class="tablewrap"><table><tr><th>Funcionário</th><th>Arquivo</th><th class="n">Páginas</th></tr>${H.salvos.map(s => `<tr><td>${U.esc(s.nome)}</td><td class="mono">${U.esc(s.caminho)}</td><td class="n">${s.paginas}</td></tr>`).join('')}</table></div>
          ${window.desktop && cfg.pasta ? `<div class="row" style="margin-top:12px"><button data-act="holAbrir">Abrir a pasta</button></div>` : ''}`;
      }
    }
    if (D.holerites.length) {
      html += `<h2>Já separados</h2><div class="tablewrap"><table><tr><th>Mês</th><th class="n">Arquivos</th><th>Quando</th><th>Origem</th></tr>
        ${D.holerites.slice().reverse().map(h => `<tr><td>${U.MESES[Number(h.comp.slice(5)) - 1]}/${h.comp.slice(0, 4)}</td><td class="n">${h.qtd}</td><td>${new Date(h.quando).toLocaleString('pt-BR')}</td><td>${U.esc(h.arquivo)}</td></tr>`).join('')}</table></div>`;
    }
    return html;
  };

  async function holSalvar() {
    const H = S.holerite;
    const comp = ($('#holComp') || {}).value || H.comp;
    if (!comp) { toast('Escolha o mês do holerite.', true); return; }
    if (!H.paginas.some(p => p.funcId)) { toast('Nenhuma página tem funcionário.', true); return; }
    const sem = H.paginas.filter(p => !p.funcId).length;
    if (sem && !(await confirmar('Páginas sem funcionário', `${sem} página(s) não têm funcionário e não serão salvas. Continuar?`, 'Continuar'))) return;
    H.comp = comp;
    const files = await EA.holerites.separar(D, H.bytes, H.paginas, comp);
    const salvos = [];
    if (window.desktop) {
      let pasta = D.config.holerites.pasta;
      if (!pasta) {
        pasta = await window.desktop.chooseFolder('Pasta onde salvar os holerites');
        if (!pasta) return;
        D.config.holerites.pasta = pasta;
      }
      for (const f of files) {
        const caminho = await window.desktop.saveFile({ folder: pasta, relPath: f.rel, data: f.bytes });
        salvos.push({ nome: f.f.nome, caminho, paginas: f.paginas.length });
      }
    } else {
      const zip = new JSZip();
      files.forEach(f => { zip.file(f.rel, f.bytes); salvos.push({ nome: f.f.nome, caminho: f.rel, paginas: f.paginas.length }); });
      await saveBytes(`Holerites ${comp}.zip`, await zip.generateAsync({ type: 'uint8array' }), 'zip');
    }
    H.salvos = salvos;
    D.holerites.push({ comp, qtd: salvos.length, quando: new Date().toISOString(), arquivo: H.nome });
    save(); render(); toast(`${salvos.length} holerite(s) salvos.`);
  }

  // ---------- Funcionários ----------
  pages.funcionarios = () => {
    const fil = S.filtroSit;
    const lista = funcs(true).filter(f => fil === 'todos' || (fil === 'ativos' ? f.situacao !== 'desligado' : f.situacao === fil));
    let html = `<h1>Funcionários</h1><p class="sub">Cadastro, jornada, salário e prêmios. Clique em um nome para editar.</p>
      <div class="row" style="margin-bottom:14px"><div class="tabs" style="margin:0;border:0">
        ${[['ativos', 'Ativos e afastados'], ['afastado', 'Afastados'], ['desligado', 'Desligados'], ['todos', 'Todos']].map(([k, n]) => `<button class="${fil === k ? 'active' : ''}" data-act="filtroSit" data-k="${k}">${n}</button>`).join('')}
      </div><span class="spacer"></span><button class="primary" data-act="novoFunc">Novo funcionário</button></div>`;
    if (!lista.length) return html + `<div class="card empty"><b>Nenhum funcionário aqui</b>Importe a planilha atual ou cadastre um novo.</div>`;
    const semCpf = lista.filter(f => !f.cpf).length;
    if (semCpf) html += `<div class="notice info">${semCpf} funcionário(s) sem CPF. Com o CPF, os holerites são identificados com mais segurança. Com o PIS ou CPF, o arquivo AFD do relógio também.</div>`;
    html += `<div class="tablewrap"><table><tr><th>Nome</th><th>Setor</th><th>Situação</th><th>Jornada</th><th>Produtividade</th><th class="n">Salário</th><th class="n">Prêmio fixo</th><th>CPF</th></tr>
      ${lista.map(f => { const j = f.jornada || D.config.jornadaPadrao; const s1 = j[1], s5 = j[5];
        return `<tr class="click" data-act="editFunc" data-f="${f.id}"><td><b>${U.esc(f.nome)}</b></td><td>${U.esc(f.setor || '')}</td><td>${sitTag(f.situacao)}${f.semPonto ? ' <span class="tag">Não bate ponto</span>' : ''}</td>
        <td class="mono muted nowrap">${s1 ? s1.e + '–' + s1.s : '—'}${s5 && s1 && s5.s !== s1.s ? ' · sex ' + s5.e + '–' + s5.s : ''}${f.jornada ? ' <span class="tag info">própria</span>' : ''}</td>
        <td>${prodNome[f.produtividade] || '—'}</td><td class="n">${f.salario ? U.money(f.salario) : '<span class="tag warn">sem salário</span>'}</td><td class="n">${f.premioFixo ? U.money(f.premioFixo) : '—'}</td><td class="mono">${U.esc(f.cpf || '')}</td></tr>`; }).join('')}
    </table></div>`;
    return html;
  };

  function modalFuncionario(f) {
    const novo = !f;
    f = f || I.newEmployee('');
    const j = f.jornada || D.config.jornadaPadrao;
    modal(`<h2>${novo ? 'Novo funcionário' : U.esc(f.nome)}</h2>
      <div class="grid g2">
        <label class="f" style="grid-column:span 2">Nome completo<input id="fNome" value="${U.esc(f.nome)}"></label>
        <label class="f">CPF<input id="fCpf" value="${U.esc(f.cpf || '')}" placeholder="000.000.000-00"></label>
        <label class="f">PIS ou matrícula no relógio<input id="fPis" value="${U.esc(f.pis || '')}"></label>
        <label class="f">Setor<input id="fSetor" value="${U.esc(f.setor || '')}"></label>
        <label class="f">Situação<select id="fSit">${['ativo', 'afastado', 'desligado'].map(s => `<option value="${s}" ${f.situacao === s ? 'selected' : ''}>${s.charAt(0).toUpperCase() + s.slice(1)}</option>`).join('')}</select></label>
        <label class="f">Admissão<input type="date" id="fAdm" value="${f.admissao || ''}"></label>
        <label class="row" style="gap:6px;margin-top:18px"><input type="checkbox" id="fSemPonto" ${f.semPonto ? 'checked' : ''}> Não bate ponto (sem cálculo de horas)</label>
        <label class="f">Salário (R$)<input type="number" step="0.01" id="fSal" value="${f.salario || ''}"></label>
        <label class="f">Produtividade<select id="fProd">${Object.entries(prodNome).map(([k, n]) => `<option value="${k}" ${f.produtividade === k ? 'selected' : ''}>${k === 'nenhuma' ? 'Não recebe' : n}</option>`).join('')}</select></label>
        <label class="f">Prêmio fixo mensal (R$)<input type="number" step="0.01" id="fFixo" value="${f.premioFixo || ''}"></label>
        <label class="f">Adicional condicional (R$)<input type="number" step="0.01" id="fCond" value="${f.premioCondicional || ''}"></label>
        <label class="f">Regra do adicional<input id="fCondR" value="${U.esc(f.premioCondicionalRegra || '')}" placeholder="Ex.: sem faltas no mês"></label>
        <label class="f">Nome no painel de Produtividade<input id="fPainel" value="${U.esc(f.nomePainel || '')}" placeholder="Só se for diferente do nome"></label>
        <span></span>
        <label class="f" style="grid-column:span 2">Outros nomes no relógio (separe por ponto e vírgula)<input id="fApel" value="${U.esc((f.apelidos || []).join('; '))}"></label>
        <label class="f" style="grid-column:span 2">Observações<input id="fObs" value="${U.esc(f.obs || '')}"></label>
      </div>
      <h2 style="font-size:15px;margin-top:20px">Jornada</h2>
      <label class="row" style="gap:6px;margin-bottom:8px"><input type="checkbox" id="fJp" ${f.jornada ? 'checked' : ''}> Jornada própria (sem marcar, usa a jornada padrão das Configurações)</label>
      <table class="jornada"><tr>${[1, 2, 3, 4, 5, 6, 0].map(w => `<th>${U.DIAS_CURTOS[w]}</th>`).join('')}</tr>
      <tr>${[1, 2, 3, 4, 5, 6, 0].map(w => `<td><input class="time mono" data-w="${w}" data-k="e" value="${j[w] ? j[w].e : ''}" placeholder="—"><br><input class="time mono" data-w="${w}" data-k="s" value="${j[w] ? j[w].s : ''}" placeholder="—"></td>`).join('')}</tr></table>
      <p class="muted" style="font-size:12.5px">Primeira linha: entrada. Segunda: saída. Deixe em branco os dias de folga.</p>
      <div class="actions"><button data-x="c">Cancelar</button><button class="primary" data-x="ok">Salvar</button></div>`,
    (m, close) => {
      m.querySelector('[data-x=c]').onclick = close;
      m.querySelector('[data-x=ok]').onclick = () => {
        const nome = m.querySelector('#fNome').value.trim();
        if (!nome) { toast('Preencha o nome.', true); return; }
        const jor = {};
        let bad = false;
        for (const w of [0, 1, 2, 3, 4, 5, 6]) {
          const e = m.querySelector(`[data-w="${w}"][data-k=e]`).value.trim();
          const s = m.querySelector(`[data-w="${w}"][data-k=s]`).value.trim();
          if (!e && !s) { jor[w] = null; continue; }
          if (U.toMin(e) === null || U.toMin(s) === null) bad = true;
          jor[w] = { e: U.hhmm(U.toMin(e)), s: U.hhmm(U.toMin(s)) };
        }
        if (m.querySelector('#fJp').checked && bad) { toast('Confira os horários da jornada (formato 08:00).', true); return; }
        Object.assign(f, {
          nome, cpf: m.querySelector('#fCpf').value.trim(), pis: m.querySelector('#fPis').value.trim(),
          setor: m.querySelector('#fSetor').value.trim(), situacao: m.querySelector('#fSit').value,
          admissao: m.querySelector('#fAdm').value, semPonto: m.querySelector('#fSemPonto').checked, salario: Number(m.querySelector('#fSal').value) || 0,
          produtividade: m.querySelector('#fProd').value, premioFixo: Number(m.querySelector('#fFixo').value) || 0,
          premioCondicional: Number(m.querySelector('#fCond').value) || 0, premioCondicionalRegra: m.querySelector('#fCondR').value.trim(),
          apelidos: m.querySelector('#fApel').value.split(';').map(s => s.trim()).filter(Boolean),
          obs: m.querySelector('#fObs').value.trim(), nomePainel: m.querySelector('#fPainel').value.trim(),
          jornada: m.querySelector('#fJp').checked ? jor : null
        });
        if (novo) D.funcionarios.push(f);
        save(); close(); render(); toast('Cadastro salvo.');
      };
    });
  }

  // ---------- Configurações ----------
  pages.config = () => {
    const c = D.config;
    const jp = c.jornadaPadrao;
    const pv = c.pastaVigiada, rl = c.relogio, pr = c.produtividade;
    return `<h1>Configurações</h1><p class="sub">Regras do cálculo, feriados, importação automática e dados.</p>
    <div class="grid g2">
      <div class="card"><h3>Regras do cálculo</h3>
        <div class="row" style="margin-top:10px">
          <label class="f">Tolerância (minutos)<input type="number" class="num" data-chg="cfg" data-k="toleranciaMin" value="${c.toleranciaMin}"></label>
          <label class="f">Intervalo mínimo (minutos)<input type="number" class="num" data-chg="cfg" data-k="intervaloMinimo" value="${c.intervaloMinimo}"></label>
        </div>
        <p>Diferenças de até ${c.toleranciaMin} minutos na entrada ou na saída não contam. Acima disso, conta a diferença inteira, como na planilha.</p>
        <h3 style="margin-top:16px">Jornada padrão</h3>
        <table class="jornada"><tr>${[1, 2, 3, 4, 5, 6, 0].map(w => `<th>${U.DIAS_CURTOS[w]}</th>`).join('')}</tr>
        <tr>${[1, 2, 3, 4, 5, 6, 0].map(w => `<td><input class="time mono" data-chg="jp" data-w="${w}" data-k="e" value="${jp[w] ? jp[w].e : ''}" placeholder="—"><br><input class="time mono" data-chg="jp" data-w="${w}" data-k="s" value="${jp[w] ? jp[w].s : ''}" placeholder="—"></td>`).join('')}</tr></table>
      </div>
      <div class="card"><h3>Produtividade</h3>
        <div class="grid g2" style="margin-top:10px">
          <label class="f">Meta de casos por dia útil<input type="number" class="num" data-chg="cfgProd" data-k="casosPorDia" value="${pr.casosPorDia}"></label>
          <label class="f">Valor por caso acima da meta (R$)<input type="number" step="0.01" class="num" data-chg="cfgProd" data-k="valorCaso" value="${pr.valorCaso}"></label>
          <label class="f">Valor por etapa (R$)<input type="number" step="0.01" class="num" data-chg="cfgProd" data-k="valorEtapa" value="${pr.valorEtapa}"></label>
          <label class="f">Valor por EA AIR ou EA MIO (R$)<input type="number" step="0.01" class="num" data-chg="cfgProd" data-k="valorAirMio" value="${pr.valorAirMio}"></label>
        </div>
        <h3 style="margin-top:16px">Painel de Produtividade</h3>
        <div class="grid g2" style="margin-top:8px">
          <label class="f">Endereço do painel<input data-chg="cfgPainel" data-k="painelUrl" value="${U.esc(pr.painelUrl || '')}"></label>
          <label class="f">Chave de acesso<input type="password" data-chg="cfgPainel" data-k="painelChave" value="${U.esc(pr.painelChave || '')}" placeholder="Fornecida pela Vercel"></label>
        </div></div>
      <div class="card"><h3>Importação automática do ponto</h3>
        <p>O programa do relógio salva o arquivo numa pasta. O app olha essa pasta e importa sozinho cada arquivo novo.</p>
        <div class="row" style="margin-top:10px"><label class="row" style="gap:6px"><input type="checkbox" data-chg="pv" data-k="enabled" ${pv.enabled ? 'checked' : ''} ${window.desktop ? '' : 'disabled'}> Ligada</label>
          <label class="f">A cada (minutos)<input type="number" class="num" data-chg="pv" data-k="minutes" value="${pv.minutes}"></label></div>
        <p>Pasta: <b>${pv.folder ? U.esc(pv.folder) : 'nenhuma'}</b></p>
        <div class="row" style="margin-top:10px"><button data-act="pvPasta" ${window.desktop ? '' : 'disabled'}>Escolher pasta</button><button data-act="pvAgora" ${window.desktop && pv.folder ? '' : 'disabled'}>Verificar agora</button></div></div>
      <div class="card"><h3>Relógio de ponto na rede</h3>
        <p>Com a marca e o modelo, o app passa a buscar as batidas direto do relógio.</p>
        <div class="grid g2" style="margin-top:10px">
          <label class="f">Marca<input data-chg="rl" data-k="marca" value="${U.esc(rl.marca)}"></label>
          <label class="f">Modelo<input data-chg="rl" data-k="modelo" value="${U.esc(rl.modelo)}"></label>
          <label class="f">IP do relógio<input data-chg="rl" data-k="ip" value="${U.esc(rl.ip)}" placeholder="192.168.0.50"></label>
          <label class="f">Porta<input type="number" class="num" data-chg="rl" data-k="porta" value="${rl.porta}"></label>
        </div>
        <div class="row" style="margin-top:10px"><button data-act="testarRelogio" ${window.desktop ? '' : 'disabled'}>Testar conexão</button></div></div>
      <div class="card"><h3>Feriados</h3>
        <div class="tablewrap" style="max-height:260px;margin-top:10px"><table>${c.feriados.slice().sort((a, b) => a.data.localeCompare(b.data)).map(f => `<tr><td>${U.br(f.data)}</td><td>${U.esc(f.nome)}</td><td class="n"><button class="small danger" data-act="delFeriado" data-d="${f.data}">Remover</button></td></tr>`).join('')}</table></div>
        <div class="row" style="margin-top:10px"><input type="date" id="ferD"><input id="ferN" placeholder="Nome do feriado" style="flex:1"><button data-act="addFeriado">Adicionar</button></div>
        <p>Carnaval e pontos facultativos não estão na lista. Adicione se a empresa fechar.</p></div>
      <div class="card"><h3>Tipos de ocorrência</h3>
        <table style="margin-top:10px">${c.tiposOcorrencia.map((t, i) => `<tr><td>${U.esc(t.nome)}</td><td><label class="row" style="gap:6px"><input type="checkbox" data-chg="tipoAbona" data-i="${i}" ${t.abona ? 'checked' : ''}> Abona falta e atraso</label></td></tr>`).join('')}</table>
        <div class="row" style="margin-top:10px"><input id="tipoN" placeholder="Novo tipo" style="flex:1"><button data-act="addTipo">Adicionar</button></div></div>
      <div class="card"><h3>Dados e cópia de segurança</h3>
        <p>Tudo fica guardado neste computador${window.desktop ? ', e o app faz uma cópia de segurança por dia' : ''}.</p>
        <p id="pathInfo" class="mono" style="font-size:12px"></p>
        <div class="row" style="margin-top:10px"><button data-act="backup">Salvar cópia dos dados</button><button data-act="restore">Restaurar cópia</button></div>
        <h3 style="margin-top:16px">Planilha de fechamento</h3>
        <p>Importa de novo salários, jornadas e produtividade da planilha antiga. Os dados que já estão no app são atualizados pelos da planilha.</p>
        <div class="row" style="margin-top:10px"><button data-act="importPlanilha">Importar planilha de novo</button></div></div>
    </div>`;
  };

  // ---------- Ações ----------
  const actions = {
    go: d => { S.page = d.page; render(); },
    print: () => window.print(),
    importPonto: async () => {
      const file = await pickFile('.xlsx,.txt,.afd', 'Arquivo de ponto');
      if (!file) return;
      try { await doImportPonto(file); S.page = 'importar'; render(); toast('Ponto importado.'); }
      catch (e) { toast(e.message, true); }
    },
    importPlanilha: async () => {
      const file = await pickFile('.xlsx', 'Planilha de fechamento');
      if (!file) return;
      try {
        toast('Lendo a planilha...');
        const rep = await I.importPlanilhaAtual(D, file.data);
        const itens = [`${rep.atualizados} funcionário(s) com salário e setor`, `${rep.jornadas} com jornada diferente da padrão`, `${rep.produtividade} lançamento(s) de produtividade de ${rep.competencia || '—'}`];
        if (rep.criados.length) itens.push(`Cadastrados agora: ${rep.criados.length}. Marque como desligado quem não trabalha mais.`);
        rep.avisos.forEach(a => itens.push(U.esc(a)));
        S.ultimoRelatorio = { titulo: `Planilha importada: ${file.name}`, itens, avisos: rep.avisos };
        save(); S.page = 'importar'; render();
      } catch (e) { toast(e.message, true); }
    },
    importProd: async () => {
      const file = await pickFile('.xlsx', 'Planilha de fechamento');
      if (!file) return;
      try {
        const rep = await I.importPlanilhaAtual(D, file.data, periodo().comp, { soProdutividade: true });
        save(); render(); toast(`${rep.produtividade} lançamento(s) de produtividade importados.`);
        rep.avisos.forEach(a => toast(a, true));
      } catch (e) { toast(e.message, true); }
    },
    buscarPainel: async () => {
      const de = $('#pdDe').value, ate = $('#pdAte').value;
      if (!de || !ate || de > ate) { toast('Confira as datas da busca.', true); return; }
      S.painelDe = de; S.painelAte = ate;
      if (!window.desktop) { toast('A busca no painel funciona no app instalado.', true); return; }
      const comp = periodo().comp;
      const mes = D.produtividade[comp] || {};
      const temNumeros = Object.keys(mes).some(k => !k.startsWith('_') && ['casos', 'preparo', 'liberacao', 'alteracao', 'scanner', 'air', 'mio'].some(c => mes[k][c] !== undefined && mes[k][c] !== ''));
      if (temNumeros && !(await confirmar('Buscar do painel', 'Os casos e etapas deste mês serão substituídos pelos números do painel. Prêmio fixo, adicional e "outros" não mudam. Continuar?', 'Buscar'))) return;
      const cfg = D.config.produtividade;
      toast('Buscando no painel...');
      const res = await window.desktop.buscarProdutividade({ url: cfg.painelUrl, token: cfg.painelChave, de, ate });
      if (!res.ok) { toast(res.msg, true); return; }
      const rep = I.aplicarPainel(D, comp, res, de, ate);
      save(); render();
      toast(`Números do painel aplicados para ${rep.atualizados.length} funcionário(s).`);
      if (rep.semCadastro.length) toast(`No painel, mas sem cadastro aqui: ${rep.semCadastro.join(', ')}. Preencha o "Nome no painel" em Funcionários.`, true);
    },
    ajustar: d => modalAjuste(d.f, d.d),
    ocorrencia: d => modalOcorrencia(d.f, d.d),
    verEspelho: d => { S.funcId = d.f; S.page = 'espelho'; render(); },
    exportar: () => exportar().catch(e => toast(e.message, true)),
    editFunc: d => modalFuncionario(funcById(d.f)),
    novoFunc: () => modalFuncionario(null),
    filtroSit: d => { S.filtroSit = d.k; render(); },
    holPdf: async () => {
      const file = await pickFile('.pdf', 'PDF dos holerites');
      if (!file) return;
      try {
        toast('Lendo o PDF...');
        const r = await EA.holerites.analisar(D, file.data);
        S.holerite = { nome: file.name, bytes: file.data, paginas: r.paginas, comp: r.competencia || periodo().comp };
        render();
      } catch (e) { toast('Não consegui ler este PDF: ' + e.message, true); }
    },
    holCancel: () => { S.holerite = null; render(); },
    holSalvar: () => holSalvar().catch(e => toast(e.message, true)),
    holPasta: async () => { const p = await window.desktop.chooseFolder('Pasta dos holerites'); if (p) { D.config.holerites.pasta = p; save(); render(); } },
    holAbrir: () => window.desktop.openPath(D.config.holerites.pasta),
    pvPasta: async () => { const p = await window.desktop.chooseFolder('Pasta onde o relógio salva o ponto'); if (p) { D.config.pastaVigiada.folder = p; save(); applyWatch(); render(); } },
    pvAgora: () => { window.desktop.scanNow(); toast('Verificando a pasta...'); },
    testarRelogio: async () => {
      const r = D.config.relogio;
      if (!r.ip) { toast('Preencha o IP do relógio.', true); return; }
      const res = await window.desktop.testarRelogio({ ip: r.ip, porta: r.porta });
      toast(res.msg, !res.ok);
    },
    addFeriado: () => {
      const d = $('#ferD').value, n = $('#ferN').value.trim();
      if (!d || !n) { toast('Preencha a data e o nome.', true); return; }
      D.config.feriados = D.config.feriados.filter(f => f.data !== d).concat([{ data: d, nome: n }]);
      save(); render();
    },
    delFeriado: d => { D.config.feriados = D.config.feriados.filter(f => f.data !== d.d); save(); render(); },
    addTipo: () => {
      const n = $('#tipoN').value.trim();
      if (!n) return;
      D.config.tiposOcorrencia.push({ id: U.uid('t'), nome: n, abona: true });
      save(); render();
    },
    backup: async () => {
      const bytes = new TextEncoder().encode(JSON.stringify(D, null, 1));
      const r = await saveBytes(`Ponto EA - copia ${U.today()}.json`, bytes, 'json');
      if (r) toast('Cópia salva.');
    },
    restore: async () => {
      const file = await pickFile('.json', 'Cópia dos dados');
      if (!file) return;
      let novo;
      try { novo = JSON.parse(new TextDecoder().decode(file.data)); } catch (e) { toast('Arquivo inválido.', true); return; }
      if (!novo.funcionarios || !novo.config) { toast('Este arquivo não é uma cópia do Ponto EA.', true); return; }
      if (!(await confirmar('Restaurar cópia', 'Os dados atuais serão substituídos pelos da cópia. Continuar?', 'Restaurar'))) return;
      EA.store.data = D = novo;
      await EA.store.saveNow(); render(); toast('Cópia restaurada.');
    }
  };

  const changes = {
    per: (el) => {
      const p = Object.assign({}, periodo());
      p[el.dataset.k] = el.value;
      if (p.de && p.ate && p.de > p.ate) { toast('A data inicial é depois da final.', true); return; }
      D.config.periodo = p; save(); render();
    },
    funcId: el => { S.funcId = el.value; render(); },
    confFunc: el => { S.confFunc = el.value; render(); },
    confTipo: el => { S.confTipo = el.value; render(); },
    soConferir: el => { S.soConferir = el.checked; render(); },
    prod: el => {
      const comp = periodo().comp;
      const mes = D.produtividade[comp] = D.produtividade[comp] || {};
      const p = mes[el.dataset.f] = mes[el.dataset.f] || {};
      p[el.dataset.k] = el.value === '' ? '' : Number(el.value);
      save(); render();
    },
    prodChk: el => {
      const comp = periodo().comp;
      const mes = D.produtividade[comp] = D.produtividade[comp] || {};
      (mes[el.dataset.f] = mes[el.dataset.f] || {}).aplicarCondicional = el.checked;
      save(); render();
    },
    prodMes: el => {
      const comp = periodo().comp;
      const mes = D.produtividade[comp] = D.produtividade[comp] || {};
      if (el.value === '') delete mes._diasUteis; else mes._diasUteis = Number(el.value);
      save(); render();
    },
    holPag: el => { const p = S.holerite.paginas[Number(el.dataset.i)]; p.funcId = el.value; p.motivo = el.value ? 'Escolhido à mão' : ''; render(); },
    holOrg: el => { D.config.holerites.organizar = el.value; save(); },
    holPadrao: el => { D.config.holerites.padrao = el.value || '{ANO}-{MES} - {NOME}.pdf'; save(); },
    cfg: el => { D.config[el.dataset.k] = Number(el.value) || 0; save(); render(); },
    cfgProd: el => { D.config.produtividade[el.dataset.k] = Number(el.value) || 0; save(); },
    cfgPainel: el => { D.config.produtividade[el.dataset.k] = el.value.trim(); save(); },
    jp: el => {
      const w = el.dataset.w, jp = D.config.jornadaPadrao;
      const e = $(`[data-chg=jp][data-w="${w}"][data-k=e]`).value.trim();
      const s = $(`[data-chg=jp][data-w="${w}"][data-k=s]`).value.trim();
      if (!e && !s) jp[w] = null;
      else if (U.toMin(e) !== null && U.toMin(s) !== null) jp[w] = { e: U.hhmm(U.toMin(e)), s: U.hhmm(U.toMin(s)) };
      else return;
      save();
    },
    pv: el => {
      const pv = D.config.pastaVigiada;
      if (el.dataset.k === 'enabled') {
        if (el.checked && !pv.folder) { toast('Escolha a pasta primeiro.', true); el.checked = false; return; }
        pv.enabled = el.checked;
      } else pv.minutes = Math.max(1, Number(el.value) || 10);
      save(); applyWatch(); render();
    },
    rl: el => { D.config.relogio[el.dataset.k] = el.dataset.k === 'porta' ? Number(el.value) || 80 : el.value.trim(); save(); },
    tipoAbona: el => { D.config.tiposOcorrencia[Number(el.dataset.i)].abona = el.checked; save(); }
  };

  document.addEventListener('click', e => {
    const nav = e.target.closest('aside button.nav');
    if (nav) { S.page = nav.dataset.page; render(); return; }
    const a = e.target.closest('[data-act]');
    if (a && main.contains(a) && actions[a.dataset.act]) {
      if (a.tagName === 'TR' && e.target.closest('button, input, select')) return;
      actions[a.dataset.act](a.dataset, a);
    }
  });
  main.addEventListener('change', e => {
    const el = e.target.closest('[data-chg]');
    if (el && changes[el.dataset.chg]) changes[el.dataset.chg](el);
  });

  function render() {
    document.querySelectorAll('aside button.nav').forEach(b => b.classList.toggle('active', b.dataset.page === S.page));
    const scroll = main.scrollTop;
    main.innerHTML = pages[S.page]();
    main.scrollTop = scroll;
    if (S.page === 'config' && window.desktop) window.desktop.paths().then(p => { const el = $('#pathInfo'); if (el) el.textContent = p.dados; });
  }

  function applyWatch() {
    if (!window.desktop) return;
    window.desktop.setWatch(D.config.pastaVigiada);
  }

  async function start() {
    D = await EA.store.load();
    if (window.desktop) {
      window.desktop.onWatchFile(async file => {
        try { const rep = await doImportPonto(file, 'Pasta vigiada'); toast(`Ponto importado sozinho: ${file.name} (${rep.batidas} batidas).`); render(); }
        catch (e) { toast(`Não consegui importar ${file.name}: ${e.message}`, true); }
      });
      applyWatch();
    }
    updateBadges();
    render();
  }

  window.addEventListener('beforeunload', () => { EA.store.saveNow(); });
  start().catch(e => { main.innerHTML = `<div class="notice warn">Erro ao abrir: ${U.esc(e.message)}</div>`; });
})();
