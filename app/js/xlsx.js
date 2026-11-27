// Leitura e gravação simples de arquivos .xlsx (usa JSZip, sem internet).
(function (G) {
  const EA = G.EA = G.EA || {};

  function decode(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
      .replace(/&amp;/g, '&');
  }
  function encode(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  }

  function colIndex(ref) {
    const letters = ref.match(/^[A-Z]+/)[0];
    let n = 0;
    for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }
  function colName(i) {
    let s = '';
    i += 1;
    while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }

  function textOf(xml) {
    let out = '';
    const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g;
    let m;
    while ((m = re.exec(xml))) out += m[1] ? decode(m[1]) : '';
    return out;
  }

  async function readWorkbook(data) {
    const JSZip = G.JSZip;
    const zip = await JSZip.loadAsync(data);
    const wbXml = await zip.file('xl/workbook.xml').async('string');
    const relsXml = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const rels = {};
    relsXml.replace(/<Relationship\b([^>]*)\/?>/g, (_, attrs) => {
      const id = (attrs.match(/\bId="([^"]+)"/) || [])[1];
      const target = (attrs.match(/\bTarget="([^"]+)"/) || [])[1];
      if (id && target) rels[id] = target.replace(/^\/?xl\//, '').replace(/^\//, '');
      return '';
    });
    const sheets = [];
    wbXml.replace(/<sheet\b([^>]*)\/?>/g, (_, attrs) => {
      const name = decode((attrs.match(/\bname="([^"]*)"/) || [])[1] || '');
      const rid = (attrs.match(/\br:id="([^"]+)"/) || attrs.match(/\bid="([^"]+)"/) || [])[1];
      sheets.push({ name, path: 'xl/' + rels[rid] });
      return '';
    });

    let shared = null;
    async function sharedStrings() {
      if (shared) return shared;
      shared = [];
      const f = zip.file('xl/sharedStrings.xml');
      if (!f) return shared;
      const xml = await f.async('string');
      const re = /<si>([\s\S]*?)<\/si>|<si\/>/g;
      let m;
      while ((m = re.exec(xml))) shared.push(m[1] ? textOf(m[1]) : '');
      return shared;
    }

    async function rows(name) {
      const sh = sheets.find(s => s.name === name);
      if (!sh) return null;
      const f = zip.file(sh.path);
      if (!f) return null;
      const xml = await f.async('string');
      const ss = await sharedStrings();
      const out = [];
      const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g;
      let rm;
      while ((rm = rowRe.exec(xml))) {
        const attrs = rm[1] || rm[3] || '';
        const rIdx = Number((attrs.match(/\br="(\d+)"/) || [])[1] || out.length + 1) - 1;
        const row = [];
        const body = rm[2] || '';
        const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
        let cm, ci = 0;
        while ((cm = cRe.exec(body))) {
          const ca = cm[1];
          const ref = (ca.match(/\br="([A-Z]+\d+)"/) || [])[1];
          const idx = ref ? colIndex(ref) : ci;
          ci = idx + 1;
          const t = (ca.match(/\bt="([^"]+)"/) || [])[1];
          const inner = cm[2] || '';
          const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
          let val = null;
          if (t === 's') val = vm ? ss[Number(vm[1])] : '';
          else if (t === 'inlineStr') val = textOf(inner);
          else if (t === 'str' || t === 'e') val = vm ? decode(vm[1]) : '';
          else if (t === 'b') val = vm ? vm[1] === '1' : null;
          else val = vm ? Number(vm[1]) : null;
          row[idx] = val;
        }
        out[rIdx] = row;
      }
      for (let i = 0; i < out.length; i++) if (!out[i]) out[i] = [];
      return out;
    }

    return { sheetNames: sheets.map(s => s.name), rows };
  }

  // sheets: [{ name, rows: [[valor | {v, s}]], widths: [n] }]
  // estilos: 0 normal, 1 negrito, 2 moeda, 3 negrito moeda, 4 título
  async function writeWorkbook(sheets) {
    const JSZip = G.JSZip;
    const zip = new JSZip();
    zip.file('[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
      '</Types>');
    zip.file('_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>');
    zip.file('xl/workbook.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map((s, i) => `<sheet name="${encode(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      '</sheets></workbook>');
    zip.file('xl/_rels/workbook.xml.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      '</Relationships>');
    zip.file('xl/styles.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/></numFmts>' +
      '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF4"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="5">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');

    sheets.forEach((s, i) => {
      let xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
      if (s.widths && s.widths.length) {
        xml += '<cols>' + s.widths.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>';
      }
      xml += '<sheetData>';
      s.rows.forEach((row, r) => {
        xml += `<row r="${r + 1}">`;
        (row || []).forEach((cell, c) => {
          if (cell === null || cell === undefined || cell === '') return;
          const obj = (typeof cell === 'object') ? cell : { v: cell };
          if (obj.v === null || obj.v === undefined || obj.v === '') return;
          const ref = colName(c) + (r + 1);
          const st = obj.s ? ` s="${obj.s}"` : '';
          if (typeof obj.v === 'number' && isFinite(obj.v)) xml += `<c r="${ref}"${st}><v>${obj.v}</v></c>`;
          else xml += `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${encode(obj.v)}</t></is></c>`;
        });
        xml += '</row>';
      });
      xml += '</sheetData></worksheet>';
      zip.file(`xl/worksheets/sheet${i + 1}.xml`, xml);
    });
    return zip.generateAsync({ type: 'uint8array' });
  }

  EA.xlsx = { readWorkbook, writeWorkbook };
})(typeof window !== 'undefined' ? window : globalThis);
