// Importação: ponto em Excel, arquivo AFD do relógio e a planilha atual de salários.
(function (G) {
  const EA = G.EA = G.EA || {};
  const U = EA.util;

  // ---------- Encontrar funcionário pelo nome ----------
  function tokens(s) { return U.normName(s).split(' ').filter(t => t && !['DA', 'DE', 'DO', 'DAS', 'DOS', 'E'].includes(t)); }

  // Compara nomes aceitando abreviações ("M" = "MORENO", "FERREIR" = "FERREIRA").
  function nameScore(a, b) {
    const ta = tokens(a), tb = tokens(b);
    if (!ta.length || !tb.length) return 0;
    if (ta[0] !== tb[0]) return 0;
    const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
    let hits = 0, j = 0;
    for (const t of short) {
      while (j < long.length && !(long[j] === t || long[j].startsWith(t) || t.startsWith(long[j]))) j++;
      if (j < long.length) { hits++; j++; }
    }
    return hits / short.length;
  }

  function findEmployee(data, name) {
    const n = U.normName(name);
    if (!n) return null;
    const list = data.funcionarios;
    let f = list.find(x => U.normName(x.nome) === n || (x.apelidos || []).some(a => U.normName(a) === n));
    if (f) return f;
    const cands = list.map(x => ({ x, s: Math.max(nameScore(x.nome, name), ...(x.apelidos || []).map(a => nameScore(a, name))) }))
      .filter(c => c.s >= 0.99 && tokens(name).length >= 2);
    if (cands.length === 1) return cands[0].x;
    return null;
  }

  function newEmployee(nome) {
    return {
      id: U.uid('f'), nome: U.niceName(nome), apelidos: [], cpf: '', pis: '', matricula: '',
      setor: '', situacao: 'ativo', admissao: '', salario: 0, premioFixo: 0,
      premioCondicional: 0, premioCondicionalRegra: '', produtividade: 'nenhuma', jornada: null, semPonto: false, obs: ''
    };
  }

  function ensureEmployee(data, nome, report) {
    let f = findEmployee(data, nome);
    if (!f) {
      f = newEmployee(nome);
      data.funcionarios.push(f);
      if (report) report.criados.push(f.nome);
    } else if (U.normName(f.nome) !== U.normName(nome)) {
      f.apelidos = f.apelidos || [];
      if (!f.apelidos.some(a => U.normName(a) === U.normName(nome))) f.apelidos.push(nome);
    }
    return f;
  }

  // ---------- Ocorrências escritas no lugar das batidas ----------
  function ocorrenciaFromText(data, text) {
    const n = U.normName(text);
    const tipos = data.config.tiposOcorrencia;
    const map = [
      ['ATESTADO', 'atestado'], ['HOME OFFICE', 'home'], ['MATERNIDADE', 'maternidade'],
      ['CURSO', 'curso'], ['AFASTAD', 'afastamento'], ['FERIAS', 'ferias'], ['FOLGA', 'folga'],
      ['ABONO', 'abono'], ['ABONAD', 'abono'], ['FALTA', 'falta'], ['EXTERNO', 'externo']
    ];
    for (const [k, id] of map) if (n.includes(k) && tipos.some(t => t.id === id)) return { tipo: id, obs: text };
    return { tipo: 'outro', obs: text };
  }

  function setBatidas(data, funcId, date, list) {
    data.batidas[funcId] = data.batidas[funcId] || {};
    if (list.length) data.batidas[funcId][date] = list;
    else delete data.batidas[funcId][date];
  }

  function setOcorrenciaRelogio(data, funcId, date, oc) {
    data.ocorrencias[funcId] = data.ocorrencias[funcId] || {};
    const cur = data.ocorrencias[funcId][date];
    if (cur && cur.origem === 'manual') return; // não sobrescreve o que foi lançado à mão
    data.ocorrencias[funcId][date] = { tipo: oc.tipo, obs: oc.obs, origem: 'arquivo' };
  }

  // ---------- Excel no formato de hoje (DATA, NOME, ENTRADA 1, SAÍDA 1...) ----------
  async function importPontoExcel(data, bytes, fileName) {
    const wb = await EA.xlsx.readWorkbook(bytes);
    let rows = null, sheetUsed = null, header = -1;
    for (const name of wb.sheetNames) {
      const r = await wb.rows(name);
      if (!r) continue;
      const h = r.findIndex(row => row && U.normName(row[0]) === 'DATA' && U.normName(row[1]) === 'NOME');
      if (h >= 0) { rows = r; sheetUsed = name; header = h; break; }
    }
    if (!rows) throw new Error('Não achei as colunas DATA e NOME neste arquivo. Ele precisa estar no mesmo formato do ponto exportado (DATA, NOME, ENTRADA 1, SAÍDA 1...).');

    // Colunas de batida: as que começam com ENTRADA ou SAÍDA
    const head = rows[header].map(h => U.normName(h));
    const punchCols = [];
    head.forEach((h, i) => { if (i > 1 && /^(ENTRADA|SAIDA)/.test(h)) punchCols.push(i); });
    const lastPunch = punchCols.length ? punchCols[punchCols.length - 1] : 7;

    const report = { arquivo: fileName, tipo: 'Excel', criados: [], linhas: 0, batidas: 0, ocorrencias: 0, de: null, ate: null, naoEncontrados: [], avisos: [] };

    // Período informado no topo ("DE 25/09/2026 ATÉ 26/10/2026")
    for (let i = 0; i < header; i++) {
      const t = String((rows[i] || [])[0] || '');
      const m = t.match(/(\d{2}\/\d{2}\/\d{4}).*?(\d{2}\/\d{2}\/\d{4})/);
      if (m) { report.de = U.parseDate(m[1]); report.ate = U.parseDate(m[2]); }
    }

    let minD = null, maxD = null;
    for (let i = header + 1; i < rows.length; i++) {
      const row = rows[i] || [];
      const date = U.parseDate(row[0]);
      const nome = row[1];
      if (!date || !nome || typeof nome !== 'string') continue;
      const f = ensureEmployee(data, nome, report);
      const list = [];
      const textos = [];
      for (let c = 2; c <= Math.max(lastPunch, 7); c++) {
        const v = row[c];
        if (v === null || v === undefined || v === '') continue;
        const m = U.toMin(v);
        if (m !== null) list.push(U.hhmm(m));
        else if (String(v).trim()) textos.push(String(v).trim());
      }
      list.sort();
      setBatidas(data, f.id, date, list);
      report.batidas += list.length;
      if (textos.length) {
        setOcorrenciaRelogio(data, f.id, date, ocorrenciaFromText(data, textos.join(' / ')));
        report.ocorrencias++;
      }
      report.linhas++;
      if (!minD || date < minD) minD = date;
      if (!maxD || date > maxD) maxD = date;
    }
    report.de = report.de || minD;
    report.ate = report.ate || maxD;
    report.aba = sheetUsed;
    return report;
  }

  // ---------- AFD (Portaria 1510 e Portaria 671) ----------
  function importAFD(data, text, fileName) {
    const report = { arquivo: fileName, tipo: 'AFD', criados: [], linhas: 0, batidas: 0, ocorrencias: 0, de: null, ate: null, naoEncontrados: [], avisos: [] };
    const byKey = {};
    const lines = text.split(/\r?\n/);
    const unknown = new Set();
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');
      if (line.length < 34 || line[9] !== '3') continue;
      let date, time, ident;
      const rest = line.slice(10);
      let m = rest.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      if (m) { // Portaria 671: data e hora ISO + CPF
        date = `${m[1]}-${m[2]}-${m[3]}`; time = `${m[4]}:${m[5]}`;
        ident = U.onlyDigits(rest.slice(24, 36));
      } else { // Portaria 1510: ddmmaaaa hhmm PIS
        m = rest.match(/^(\d{2})(\d{2})(\d{4})(\d{2})(\d{2})(\d{12})/);
        if (!m) continue;
        date = `${m[3]}-${m[2]}-${m[1]}`; time = `${m[4]}:${m[5]}`; ident = m[6];
      }
      const id = ident.replace(/^0+/, '');
      const f = data.funcionarios.find(x => [x.pis, x.cpf, x.matricula].some(v => v && U.onlyDigits(v).replace(/^0+/, '') === id));
      if (!f) { unknown.add(id); continue; }
      const k = f.id + '|' + date;
      (byKey[k] = byKey[k] || []).push(time);
      report.linhas++;
      if (!report.de || date < report.de) report.de = date;
      if (!report.ate || date > report.ate) report.ate = date;
    }
    for (const k of Object.keys(byKey)) {
      const [fid, date] = k.split('|');
      const list = Array.from(new Set(byKey[k])).sort();
      setBatidas(data, fid, date, list);
      report.batidas += list.length;
    }
    report.naoEncontrados = Array.from(unknown);
    if (report.naoEncontrados.length) report.avisos.push(`${report.naoEncontrados.length} número(s) de PIS/CPF do relógio não estão no cadastro. Preencha o PIS ou CPF no cadastro do funcionário e importe de novo.`);
    if (!report.linhas && !report.naoEncontrados.length) throw new Error('Não encontrei marcações neste arquivo AFD.');
    return report;
  }

  async function importArquivoPonto(data, bytes, fileName) {
    if (/\.xlsx$/i.test(fileName)) return importPontoExcel(data, bytes, fileName);
    const text = new TextDecoder('latin1').decode(bytes);
    return importAFD(data, text, fileName);
  }

  // ---------- Planilha atual (abas SALÁRIOS, PONTO e OPERADORES - PRÊMIO) ----------
  async function importPlanilhaAtual(data, bytes, competencia, opts) {
    opts = opts || {};
    const wb = await EA.xlsx.readWorkbook(bytes);
    const report = { criados: [], atualizados: 0, jornadas: 0, produtividade: 0, avisos: [] };
    const sal = await wb.rows('SALÁRIOS');
    if (!sal && !opts.soProdutividade) throw new Error('Não encontrei a aba SALÁRIOS nesta planilha.');

    const premioPlanilha = {};
    for (let i = 0; !opts.soProdutividade && i < sal.length; i++) {
      const r = sal[i] || [];
      const nome = r[1];
      if (typeof nome !== 'string' || !nome.trim() || U.normName(nome) === 'FUNCIONARIO') continue;
      if (typeof r[4] !== 'number' && typeof r[3] !== 'number') continue;
      const f = ensureEmployee(data, nome, report);
      f.setor = U.niceName(String(r[2] || '')).replace('Gerende', 'Gerente');
      f.area = r[0];
      f.salario = Math.round((typeof r[4] === 'number' ? r[4] : r[3]) * 100) / 100;
      if (typeof r[5] === 'number') premioPlanilha[f.id] = r[5];
      const nota = [r[7], r[8]].filter(x => typeof x === 'string' && x.trim()).join(' · ');
      if (nota) f.obs = nota;
      report.atualizados++;
    }

    // Jornada de cada um, pela coluna HORÁRIO ENTRADA / SAÍDA da aba PONTO
    const ponto = opts.soProdutividade ? null : await wb.rows('PONTO');
    if (ponto) {
      const h = ponto.findIndex(r => r && U.normName(r[0]) === 'DATA');
      const acc = {};
      for (let i = h + 1; i < ponto.length; i++) {
        const r = ponto[i] || [];
        const date = U.parseDate(r[0]);
        if (!date || !r[1]) continue;
        const e = U.toMin(r[8]), s = U.toMin(r[9]);
        if (e === null || s === null) continue;
        const wd = U.weekday(date);
        if (wd === 0 || wd === 6) continue;
        const f = findEmployee(data, r[1]);
        if (!f) continue;
        const k = f.id + '|' + wd + '|' + e + '|' + s;
        acc[k] = (acc[k] || 0) + 1;
      }
      const best = {};
      for (const [k, n] of Object.entries(acc)) {
        const [fid, wd, e, s] = k.split('|');
        const key = fid + '|' + wd;
        if (!best[key] || best[key].n < n) best[key] = { n, e: Number(e), s: Number(s) };
      }
      const touched = new Set();
      for (const [key, v] of Object.entries(best)) {
        const [fid, wd] = key.split('|');
        const f = data.funcionarios.find(x => x.id === fid);
        if (!f) continue;
        f.jornada = f.jornada || JSON.parse(JSON.stringify(data.config.jornadaPadrao));
        f.jornada[wd] = { e: U.hhmm(v.e), s: U.hhmm(v.s) };
        touched.add(fid);
      }
      // Jornada igual à padrão não precisa ficar gravada
      for (const fid of touched) {
        const f = data.funcionarios.find(x => x.id === fid);
        if (JSON.stringify(f.jornada) === JSON.stringify(data.config.jornadaPadrao)) f.jornada = null;
        else report.jornadas++;
      }
    }

    // Produtividade do mês (aba OPERADORES - PRÊMIO)
    const op = await wb.rows('OPERADORES - PRÊMIO');
    if (!op && opts.soProdutividade) throw new Error('Não encontrei a aba OPERADORES - PRÊMIO nesta planilha.');
    if (op) {
      let comp = competencia;
      const ref = (op.find(r => r && U.normName(r[0]) === 'REF') || [])[1];
      if (!comp && typeof ref === 'number') comp = U.parseDate(ref).slice(0, 7);
      comp = comp || U.today().slice(0, 7);
      const mes = data.produtividade[comp] = data.produtividade[comp] || {};
      const diasRow = op.find(r => r && U.normName(r[0]) === 'REF');
      if (diasRow && typeof diasRow[8] === 'number') mes._diasUteis = diasRow[8];
      let modo = null;
      for (const r of op) {
        if (!r) continue;
        const a = U.normName(r[0]);
        if (a === 'OPERADOR') { modo = 'operador'; continue; }
        if (a === 'PREPARADOR') { modo = 'preparador'; continue; }
        if (a.startsWith('TOTAL')) { modo = null; continue; }
        if (!modo || typeof r[0] !== 'string' || !a) continue;
        const f = findEmployee(data, r[0]);
        if (!f) { report.avisos.push(`Produtividade: não achei "${r[0]}" no cadastro.`); continue; }
        f.produtividade = modo;
        const p = mes[f.id] = mes[f.id] || {};
        if (modo === 'operador') {
          p.casos = Number(r[1]) || 0;
          const meta = Number(r[6]) || 0;
          const dias = mes._diasUteis || 0;
          const porDia = data.config.produtividade.casosPorDia;
          if (dias && porDia) p.descontoDias = Math.max(0, Math.round(dias - meta / porDia));
          // O que passa do prêmio calculado é o adicional fixo (ex.: R$ 1.408)
          const calc = Number(r[9]) || 0;
          const pl = premioPlanilha[f.id];
          if (!opts.soProdutividade && typeof pl === 'number' && pl - calc > 1) {
            f.premioCondicional = Math.round((pl - calc) * 100) / 100;
            f.premioCondicionalRegra = f.premioCondicionalRegra || 'Verificar o ponto antes de aplicar (regra a confirmar)';
            p.aplicarCondicional = true;
          }
        } else {
          p.preparo = Number(r[2]) || 0; p.liberacao = Number(r[3]) || 0;
          p.alteracao = Number(r[4]) || 0; p.scanner = Number(r[5]) || 0;
          p.air = Number(r[6]) || 0; p.mio = Number(r[7]) || 0;
        }
        report.produtividade++;
      }
      report.competencia = comp;
    }

    // Prêmio fixo de quem não tem produtividade (suporte etc.)
    for (const [fid, v] of Object.entries(premioPlanilha)) {
      const f = data.funcionarios.find(x => x.id === fid);
      if (f && f.produtividade === 'nenhuma') f.premioFixo = Math.round(v * 100) / 100;
    }
    return report;
  }

  // ---------- Painel de Produtividade ----------
  function funcDoPainel(data, nomePainel) {
    const n = U.normName(nomePainel);
    const lista = data.funcionarios.filter(f => f.situacao !== 'desligado');
    const porCampo = lista.find(f => f.nomePainel && U.normName(f.nomePainel) === n);
    if (porCampo) return porCampo;
    const exato = lista.find(f => U.normName(f.nome) === n);
    if (exato) return exato;
    const comProd = lista.filter(f => f.produtividade !== 'nenhuma' && nameScore(f.nome, nomePainel) >= 0.99);
    if (comProd.length === 1) return comProd[0];
    const todos = lista.filter(f => nameScore(f.nome, nomePainel) >= 0.99);
    return todos.length === 1 ? todos[0] : null;
  }

  function aplicarPainel(data, comp, res, de, ate) {
    const mes = data.produtividade[comp] = data.produtividade[comp] || {};
    const rep = { atualizados: [], semCadastro: [], semProdutividade: [], repetidos: {} };
    const ligar = (nome) => {
      const f = funcDoPainel(data, nome);
      if (!f) { rep.semCadastro.push(nome); return null; }
      if (f.produtividade === 'nenhuma') { rep.semProdutividade.push(f.nome); return null; }
      return f;
    };
    for (const m of (res.movimentadores.movimentadores || [])) {
      const f = ligar(m.movimentador);
      if (!f) continue;
      const p = mes[f.id] = mes[f.id] || {};
      if (f.produtividade === 'operador') p.casos = Number(m.movimentacoes) || 0;
      rep.atualizados.push(f.nome);
    }
    const nomePorPainel = {};
    for (const o of (res.operadores.operators || [])) {
      const f = ligar(o.operator);
      if (!f) continue;
      nomePorPainel[U.normName(o.operator)] = f;
      const p = mes[f.id] = mes[f.id] || {};
      if (f.produtividade === 'preparador') {
        p.preparo = Number(o.preparo) || 0; p.liberacao = Number(o.liberacao) || 0;
        p.alteracao = Number(o.alteracao) || 0; p.scanner = Number(o.scanner) || 0;
        p.air = Number(o.air) || 0; p.mio = Number(o.mio) || 0;
      }
      rep.atualizados.push(f.nome);
    }
    const nomesMetrica = { preparo: 'preparo', liberacao: 'liberação', alteracao: 'alteração', scanner: 'scanner', air: 'EA AIR', mio: 'EA MIO', liberacaoImpressao: 'liberação impressão' };
    for (const d of (res.operadores.duplicates || [])) {
      const f = nomePorPainel[U.normName(d.duplicateOperator)];
      if (!f) continue;
      (rep.repetidos[f.id] = rep.repetidos[f.id] || []).push(`Caso ${d.caseId} (${nomesMetrica[d.metric] || d.metric}), já lançado por ${d.firstOperator}`);
    }
    mes._painel = { quando: new Date().toISOString(), de, ate, repetidos: rep.repetidos };
    rep.atualizados = Array.from(new Set(rep.atualizados));
    rep.semCadastro = Array.from(new Set(rep.semCadastro));
    rep.semProdutividade = Array.from(new Set(rep.semProdutividade));
    return rep;
  }

  EA.importers = { funcDoPainel, aplicarPainel, findEmployee, ensureEmployee, nameScore, newEmployee, importPontoExcel, importAFD, importArquivoPonto, importPlanilhaAtual, ocorrenciaFromText };
})(typeof window !== 'undefined' ? window : globalThis);
