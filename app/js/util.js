// Funções de apoio: horas, datas, nomes e formatação.
(function (G) {
  const EA = G.EA = G.EA || {};

  // "08:07" -> 487 (minutos). Aceita também fração de dia do Excel (0.3375).
  function toMin(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') {
      if (v >= 0 && v < 1.0001) return Math.round(v * 1440);
      return null;
    }
    const s = String(v).trim();
    const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }

  function hhmm(min) {
    if (min === null || min === undefined || isNaN(min)) return '';
    const h = Math.floor(min / 60), m = min % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }

  // Duração com sinal: -75 -> "-01:15"
  function dur(min, opts) {
    if (min === null || min === undefined || isNaN(min)) return '';
    if (min === 0 && opts && opts.blankZero) return '';
    const sign = min < 0 ? '-' : (opts && opts.plus && min > 0 ? '+' : '');
    const a = Math.abs(Math.round(min));
    return sign + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0');
  }

  // Datas guardadas como "AAAA-MM-DD"
  function parseDate(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') {
      // número de série do Excel
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return d.toISOString().slice(0, 10);
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{2})(\d{2})(\d{4})$/); // ddmmaaaa (AFD)
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return null;
  }

  function br(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  // 0 = domingo ... 6 = sábado
  function weekday(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }

  const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  function addDays(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }

  function rangeDays(from, to) {
    const out = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
    return out;
  }

  // Nome para comparação: sem acento, maiúsculo, espaços únicos.
  function normName(s) {
    return String(s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase().replace(/[^A-Z0-9 ]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  // "MARIANA VITERI SILVA" -> "Mariana Viteri Silva"
  function niceName(s) {
    const low = ['da', 'de', 'do', 'das', 'dos', 'e'];
    return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase().split(' ')
      .map((w, i) => /\d/.test(w) ? w.toUpperCase() : (i > 0 && low.includes(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  function onlyDigits(s) { return String(s || '').replace(/\D/g, ''); }

  function money(v) {
    if (v === null || v === undefined || isNaN(v)) return '';
    return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  EA.util = { toMin, hhmm, dur, parseDate, br, weekday, DIAS, DIAS_CURTOS, MESES, addDays, rangeDays, normName, niceName, onlyDigits, money, uid, esc, today };
})(typeof window !== 'undefined' ? window : globalThis);
