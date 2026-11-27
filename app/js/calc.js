// Cálculo do ponto, seguindo as regras da planilha de fechamento.
(function (G) {
  const EA = G.EA = G.EA || {};
  const U = EA.util;

  function jornadaDe(data, f, wd) {
    const j = (f.jornada || data.config.jornadaPadrao)[wd];
    return j && j.e && j.s ? { e: U.toMin(j.e), s: U.toMin(j.s) } : null;
  }

  function feriadoDe(data, date) {
    return data.config.feriados.find(x => x.data === date) || null;
  }

  function tipoOc(data, id) {
    return data.config.tiposOcorrencia.find(t => t.id === id) || { id, nome: id, abona: false };
  }

  // Batidas válidas do dia: o ajuste manual, se houver; senão, o original do relógio.
  function batidasDia(data, fid, date) {
    const aj = data.ajustes[fid] && data.ajustes[fid][date];
    const orig = (data.batidas[fid] && data.batidas[fid][date]) || [];
    return { lista: aj ? aj.batidas : orig, original: orig, ajuste: aj || null };
  }

  // Calcula um dia de um funcionário.
  function dia(data, f, date) {
    const tol = Number(data.config.toleranciaMin) || 0;
    const wd = U.weekday(date);
    const fer = feriadoDe(data, date);
    const jor = fer ? null : jornadaDe(data, f, wd);
    const { lista, original, ajuste } = batidasDia(data, f.id, date);
    const mins = lista.map(U.toMin).filter(m => m !== null).sort((a, b) => a - b);
    const ocR = data.ocorrencias[f.id] && data.ocorrencias[f.id][date];
    const oc = ocR ? Object.assign({ nome: tipoOc(data, ocR.tipo).nome, abona: tipoOc(data, ocR.tipo).abona }, ocR) : null;

    const r = {
      date, wd, feriado: fer, jornada: jor, batidas: lista, original, ajuste, ocorrencia: oc,
      trabalhado: 0, atraso: 0, saidaAntecipada: 0, extraEntrada: 0, extraSaida: 0,
      extraSabado: 0, extraDomFeriado: 0, saldo: 0, falta: false, pendencias: [], status: ''
    };

    for (let i = 0; i + 1 < mins.length; i += 2) r.trabalhado += mins[i + 1] - mins[i];
    if (mins.length % 2 === 1) r.pendencias.push('Batida faltando');
    if (mins.length >= 4 && data.config.intervaloMinimo) {
      const intervalo = mins[2] - mins[1];
      if (intervalo < data.config.intervaloMinimo - tol) r.pendencias.push(`Intervalo de ${U.dur(intervalo)}`);
    }

    if (f.semPonto) {
      r.pendencias = [];
      r.status = 'Não bate ponto';
    } else if (!jor) {
      // Sábado, domingo ou feriado: tudo o que foi trabalhado é extra
      if (r.trabalhado > 0) {
        if (wd === 6 && !fer) r.extraSabado = r.trabalhado; else r.extraDomFeriado = r.trabalhado;
      }
      r.status = fer ? 'Feriado' : (wd === 6 ? 'Sábado' : 'Domingo');
    } else if (!mins.length) {
      if (oc && oc.abona) r.status = oc.nome;
      else if (f.situacao === 'afastado') r.status = 'Afastado';
      else if (f.situacao === 'desligado') r.status = 'Desligado';
      else if (f.admissao && date < f.admissao) r.status = 'Antes da admissão';
      else { r.falta = true; r.status = oc ? oc.nome : 'Falta'; }
    } else {
      const ent = mins[0];
      // Com batida faltando, a última só conta como saída se estiver perto do fim da jornada
      let sai = mins.length >= 2 ? mins[mins.length - 1] : null;
      if (mins.length % 2 === 1 && sai !== null && sai < jor.s - 180) sai = null;
      if (sai === null && mins.length > 1) r.pendencias[r.pendencias.indexOf('Batida faltando')] = 'Batida faltando (sem saída)';
      const dEnt = ent - jor.e;
      if (dEnt > tol) r.atraso = dEnt;
      else if (-dEnt > tol) r.extraEntrada = -dEnt;
      if (sai !== null) {
        const dSai = sai - jor.s;
        if (-dSai > tol) r.saidaAntecipada = -dSai;
        else if (dSai > tol) r.extraSaida = dSai;
      }
      if (oc && oc.abona) { r.atraso = 0; r.saidaAntecipada = 0; }
      if (r.atraso >= 60) r.pendencias.push('Atraso de mais de 1 hora');
      if (r.saidaAntecipada >= 60) r.pendencias.push('Saída mais de 1 hora antes');
      r.status = oc ? oc.nome : 'Normal';
    }
    if (f.semPonto) { r.extraSabado = 0; r.extraDomFeriado = 0; }
    r.saldo = r.extraEntrada + r.extraSaida + r.extraSabado + r.extraDomFeriado - r.atraso - r.saidaAntecipada;
    return r;
  }

  function periodo(data, f, de, ate) {
    const dias = U.rangeDays(de, ate).map(d => dia(data, f, d));
    const tot = {
      diasTrabalhados: 0, faltas: 0, datasFalta: [], atraso: 0, saidaAntecipada: 0, extraEntrada: 0, extraSaida: 0,
      extraSabado: 0, extraDomFeriado: 0, saldo: 0, pendencias: 0, ajustes: 0, ocorrencias: {}
    };
    for (const d of dias) {
      if (d.batidas.length) tot.diasTrabalhados++;
      if (d.falta) { tot.faltas++; tot.datasFalta.push(d.date); }
      for (const k of ['atraso', 'saidaAntecipada', 'extraEntrada', 'extraSaida', 'extraSabado', 'extraDomFeriado', 'saldo']) tot[k] += d[k];
      if (d.pendencias.length) tot.pendencias++;
      if (d.ajuste) tot.ajustes++;
      if (d.ocorrencia && (d.jornada || d.batidas.length)) tot.ocorrencias[d.ocorrencia.nome] = (tot.ocorrencias[d.ocorrencia.nome] || 0) + 1;
    }
    return { dias, tot };
  }

  // Dias úteis do mês (segunda a sexta, sem feriados)
  function diasUteis(data, comp) {
    const [y, m] = comp.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let n = 0;
    for (let d = 1; d <= last; d++) {
      const iso = `${comp}-${String(d).padStart(2, '0')}`;
      const wd = U.weekday(iso);
      if (wd >= 1 && wd <= 5 && !feriadoDe(data, iso)) n++;
    }
    return n;
  }

  // Prêmio de produtividade do mês
  function produtividade(data, f, comp) {
    const cfg = data.config.produtividade;
    const mes = data.produtividade[comp] || {};
    const p = mes[f.id] || {};
    const du = mes._diasUteis || diasUteis(data, comp);
    const out = { tipo: f.produtividade, valor: 0, detalhe: '', fixo: 0, condicional: 0 };
    if (f.produtividade === 'operador') {
      const meta = cfg.casosPorDia * (du - (Number(p.descontoDias) || 0));
      const casos = Number(p.casos) || 0;
      out.meta = meta; out.casos = casos;
      out.valor = Math.max(0, (casos - meta) * cfg.valorCaso);
      out.detalhe = `${casos} casos, meta ${meta}`;
    } else if (f.produtividade === 'preparador') {
      const etapas = ['preparo', 'liberacao', 'alteracao', 'scanner'].reduce((s, k) => s + (Number(p[k]) || 0), 0);
      const airMio = (Number(p.air) || 0) + (Number(p.mio) || 0);
      out.etapas = etapas; out.airMio = airMio;
      out.valor = etapas * cfg.valorEtapa + airMio * cfg.valorAirMio;
      out.detalhe = `${etapas} etapas, ${airMio} EA AIR/EA MIO`;
    }
    out.fixo = (p.fixo !== undefined && p.fixo !== null && p.fixo !== '') ? Number(p.fixo) : (Number(f.premioFixo) || 0);
    if (f.premioCondicional) out.condicional = p.aplicarCondicional ? Number(f.premioCondicional) : 0;
    out.extra = Number(p.extra) || 0;
    out.total = out.valor + out.fixo + out.condicional + out.extra;
    out.diasUteis = du;
    return out;
  }

  function fechamento(data, de, ate, comp) {
    const linhas = [];
    for (const f of data.funcionarios) {
      if (f.situacao === 'desligado') continue;
      const { tot } = periodo(data, f, de, ate);
      const prod = produtividade(data, f, comp);
      linhas.push({ f, tot, prod, salario: Number(f.salario) || 0, total: (Number(f.salario) || 0) + prod.total });
    }
    linhas.sort((a, b) => a.f.nome.localeCompare(b.f.nome, 'pt-BR'));
    return linhas;
  }

  EA.calc = { dia, periodo, fechamento, produtividade, diasUteis, jornadaDe, feriadoDe, batidasDia, tipoOc };
})(typeof window !== 'undefined' ? window : globalThis);
