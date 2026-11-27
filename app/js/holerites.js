// Separação de holerites: um PDF com todos -> um PDF por funcionário.
(function (G) {
  const EA = G.EA = G.EA || {};
  const U = EA.util;

  let pdfjsPromise = null;
  function pdfjs() {
    if (!pdfjsPromise) {
      const base = new URL('vendor/', G.location.href).href;
      pdfjsPromise = import(base + 'pdf.min.mjs').then(m => {
        m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
        return m;
      });
    }
    return pdfjsPromise;
  }

  async function textoDasPaginas(bytes) {
    const lib = await pdfjs();
    const doc = await lib.getDocument({ data: bytes.slice() }).promise;
    const out = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      out.push(tc.items.map(it => it.str).join(' '));
    }
    return out;
  }

  function competenciaDoTexto(text) {
    const n = U.normName(text);
    const meses = U.MESES.map(m => U.normName(m));
    const re = new RegExp('(' + meses.join('|') + ')\\s*(?:DE\\s*)?(20\\d{2})');
    const m = n.match(re);
    if (m) return `${m[2]}-${String(meses.indexOf(m[1]) + 1).padStart(2, '0')}`;
    const m2 = text.match(/\b(0[1-9]|1[0-2])\/(20\d{2})\b/);
    if (m2) return `${m2[2]}-${m2[1]}`;
    return null;
  }

  function identificar(data, text) {
    const cpfs = (text.match(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g) || []).map(U.onlyDigits);
    for (const c of cpfs) {
      const f = data.funcionarios.find(x => x.cpf && U.onlyDigits(x.cpf) === c);
      if (f) return { f, motivo: 'CPF' };
    }
    const nt = ' ' + U.normName(text) + ' ';
    let best = null;
    for (const f of data.funcionarios) {
      for (const nome of [f.nome, ...(f.apelidos || [])]) {
        const nn = U.normName(nome);
        if (nn && nt.includes(' ' + nn + ' ') && (!best || nn.length > best.len)) best = { f, len: nn.length };
      }
    }
    if (best) return { f: best.f, motivo: 'Nome' };
    // Nome abreviado no holerite: primeiro e último nome iguais e a maior parte do resto
    const words = new Set(nt.trim().split(' '));
    const cands = data.funcionarios.filter(f => {
      const t = U.normName(f.nome).split(' ').filter(w => w.length > 2);
      if (t.length < 2 || !words.has(t[0]) || !words.has(t[t.length - 1])) return false;
      return t.filter(w => words.has(w)).length / t.length >= 0.6;
    });
    if (cands.length === 1) return { f: cands[0], motivo: 'Nome parecido' };
    return null;
  }

  async function analisar(data, bytes) {
    const textos = await textoDasPaginas(bytes);
    let comp = null;
    const paginas = textos.map((t, i) => {
      comp = comp || competenciaDoTexto(t);
      const id = identificar(data, t);
      return { n: i + 1, texto: t, funcId: id ? id.f.id : '', motivo: id ? id.motivo : '' };
    });
    // Página sem nome logo depois de um holerite: provavelmente é a continuação dele
    // Se a página começa igual às páginas de holerite (mesmo cabeçalho), é de outra pessoa, não continuação.
    const inicio = t => U.normName(t).slice(0, 30);
    for (let i = 1; i < paginas.length; i++) {
      const novoHolerite = inicio(paginas[i].texto) && inicio(paginas[i].texto) === inicio(paginas[i - 1].texto);
      if (!paginas[i].funcId && paginas[i - 1].funcId && paginas[i].texto.trim().length > 0 && !novoHolerite) {
        paginas[i].funcId = paginas[i - 1].funcId;
        paginas[i].motivo = 'Continuação (conferir)';
      }
    }
    return { paginas, competencia: comp };
  }

  function nomeArquivo(data, f, comp) {
    const [ano, mes] = comp.split('-');
    const padrao = data.config.holerites.padrao || '{ANO}-{MES} - {NOME}.pdf';
    let nome = padrao.replace(/\{ANO\}/g, ano).replace(/\{MES\}/g, mes)
      .replace(/\{MES_NOME\}/g, U.MESES[Number(mes) - 1]).replace(/\{NOME\}/g, f.nome);
    if (!/\.pdf$/i.test(nome)) nome += '.pdf';
    nome = nome.replace(/[<>:"/\\|?*]/g, '-');
    const pasta = data.config.holerites.organizar === 'mes' ? `${ano}-${mes}` : f.nome;
    return { pasta, nome, rel: pasta + '/' + nome };
  }

  async function separar(data, bytes, paginas, comp) {
    const { PDFDocument } = G.PDFLib;
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const grupos = {};
    for (const p of paginas) if (p.funcId) (grupos[p.funcId] = grupos[p.funcId] || []).push(p.n - 1);
    const out = [];
    for (const [fid, idx] of Object.entries(grupos)) {
      const f = data.funcionarios.find(x => x.id === fid);
      if (!f) continue;
      const doc = await PDFDocument.create();
      const pages = await doc.copyPages(src, idx);
      pages.forEach(pg => doc.addPage(pg));
      doc.setTitle(`Holerite ${U.MESES[Number(comp.slice(5)) - 1]}/${comp.slice(0, 4)} - ${f.nome}`);
      const pdf = await doc.save();
      out.push(Object.assign({ f, paginas: idx.map(i => i + 1), bytes: pdf }, nomeArquivo(data, f, comp)));
    }
    out.sort((a, b) => a.f.nome.localeCompare(b.f.nome, 'pt-BR'));
    return out;
  }

  EA.holerites = { analisar, separar, identificar, competenciaDoTexto, nomeArquivo };
})(typeof window !== 'undefined' ? window : globalThis);
