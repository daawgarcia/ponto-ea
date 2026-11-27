// Dados do app: tudo fica guardado neste computador.
(function (G) {
  const EA = G.EA = G.EA || {};

  function feriados() {
    const f = (data, nome) => ({ data, nome });
    return [
      f('2026-01-01', 'Confraternização Universal'), f('2026-04-03', 'Sexta-feira Santa'),
      f('2026-04-08', 'Aniversário de Santo André'), f('2026-04-21', 'Tiradentes'),
      f('2026-05-01', 'Dia do Trabalho'), f('2026-06-04', 'Corpus Christi'),
      f('2026-09-07', 'Independência do Brasil'), f('2026-10-12', 'Nossa Senhora Aparecida'),
      f('2026-11-02', 'Finados'), f('2026-11-15', 'Proclamação da República'),
      f('2026-11-20', 'Dia da Consciência Negra'), f('2026-12-25', 'Natal'),
      f('2027-01-01', 'Confraternização Universal'), f('2027-03-26', 'Sexta-feira Santa'),
      f('2027-04-08', 'Aniversário de Santo André'), f('2027-04-21', 'Tiradentes'),
      f('2027-05-01', 'Dia do Trabalho'), f('2027-05-27', 'Corpus Christi'),
      f('2027-09-07', 'Independência do Brasil'), f('2027-10-12', 'Nossa Senhora Aparecida'),
      f('2027-11-02', 'Finados'), f('2027-11-15', 'Proclamação da República'),
      f('2027-11-20', 'Dia da Consciência Negra'), f('2027-12-25', 'Natal')
    ];
  }

  function defaults() {
    return {
      versao: 1,
      config: {
        empresa: 'Esthetic Aligner',
        toleranciaMin: 10,
        // 0 = domingo ... 6 = sábado; null = não trabalha
        jornadaPadrao: { 0: null, 1: { e: '08:00', s: '18:00' }, 2: { e: '08:00', s: '18:00' }, 3: { e: '08:00', s: '18:00' }, 4: { e: '08:00', s: '18:00' }, 5: { e: '08:00', s: '17:00' }, 6: null },
        intervaloMinimo: 60,
        feriados: feriados(),
        tiposOcorrencia: [
          { id: 'atestado', nome: 'Atestado', abona: true },
          { id: 'home', nome: 'Home office', abona: true },
          { id: 'ferias', nome: 'Férias', abona: true },
          { id: 'maternidade', nome: 'Licença-maternidade', abona: true },
          { id: 'afastamento', nome: 'Afastamento', abona: true },
          { id: 'curso', nome: 'Curso', abona: true },
          { id: 'externo', nome: 'Trabalho externo', abona: true },
          { id: 'folga', nome: 'Folga compensada', abona: true },
          { id: 'abono', nome: 'Abono', abona: true },
          { id: 'falta', nome: 'Falta', abona: false },
          { id: 'outro', nome: 'Outro', abona: false }
        ],
        produtividade: { casosPorDia: 8, valorCaso: 15, valorEtapa: 1, valorAirMio: 2, painelUrl: 'https://produtividade-jade.vercel.app', painelChave: '' },
        holerites: { pasta: '', organizar: 'funcionario', padrao: '{ANO}-{MES} - {NOME}.pdf' },
        pastaVigiada: { enabled: false, folder: '', minutes: 10 },
        relogio: { marca: '', modelo: '', ip: '', porta: 80 }
      },
      funcionarios: [],
      batidas: {},      // original do relógio: { funcId: { data: ['08:00', ...] } }
      ajustes: {},      // correções manuais: { funcId: { data: { batidas, motivo, quando } } }
      historico: [],    // todas as alterações manuais, para auditoria
      ocorrencias: {},  // { funcId: { data: { tipo, obs, origem } } }
      importacoes: [],
      produtividade: {},
      holerites: []
    };
  }

  let data = null;
  let saveTimer = null;
  const KEY = 'ponto-ea-dados';

  function migrate(d) {
    const base = defaults();
    for (const k of Object.keys(base)) if (d[k] === undefined) d[k] = base[k];
    for (const k of Object.keys(base.config)) if (d.config[k] === undefined) d.config[k] = base.config[k];
    for (const k of Object.keys(base.config.produtividade)) if (d.config.produtividade[k] === undefined) d.config.produtividade[k] = base.config.produtividade[k];
    return d;
  }

  async function load() {
    let txt = null;
    if (G.desktop) txt = await G.desktop.loadDb();
    else { try { txt = G.localStorage.getItem(KEY); } catch (e) { txt = null; } }
    data = txt ? migrate(JSON.parse(txt)) : defaults();
    return data;
  }

  async function saveNow() {
    const txt = JSON.stringify(data);
    if (G.desktop) await G.desktop.saveDb(txt);
    else { try { G.localStorage.setItem(KEY, txt); } catch (e) { console.warn('Não foi possível salvar', e); } }
  }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }

  EA.store = { load, save, saveNow, defaults, get data() { return data; }, set data(v) { data = v; } };
})(typeof window !== 'undefined' ? window : globalThis);
