/**
 * PressCraft EPUB Studio - Document Importer & Smart Chapter Splitting Engine
 * Parses Word (.docx), Markdown (.md), and Text (.txt) with zero server requirement.
 */

const _PRESSCRAFT_IMPORTER_SCRIPT_URL = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src)
  ? document.currentScript.src
  : (typeof window !== 'undefined' ? new URL('js/importer.js', window.location.href).href : '');

const PressCraftImporter = {
  _pdfjsPromise: null,

  async getPdfjs() {
    if (!this._pdfjsPromise) {
      const pdfLibUrl = new URL('../libs/pdf.min.mjs', _PRESSCRAFT_IMPORTER_SCRIPT_URL).href;
      const pdfWorkerUrl = new URL('../libs/pdf.worker.min.mjs', _PRESSCRAFT_IMPORTER_SCRIPT_URL).href;
      this._pdfjsPromise = import(pdfLibUrl).then((lib) => {
        lib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        return lib;
      }).catch((err) => {
        this._pdfjsPromise = null;
        throw err;
      });
    }
    return this._pdfjsPromise;
  },

  // Support importing single or multiple files (.docx, .pdf, .png, .jpg, .webp, .md, .txt)
  importFiles(fileList, options = { splitChapters: true, append: false }, callback, onError) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    // Check if the user selected one or more images (PNG/JPG/WEBP/GIF)
    const imageFiles = files.filter(f => /\.(png|jpe?g|webp|gif|svg)$/i.test(f.name));
    if (imageFiles.length === files.length) {
      this.importImagesAsPages(imageFiles, options, (res) => {
        if (callback) callback({ ...res, sourceFileName: imageFiles[0].name });
      }, onError);
      return;
    }

    // Single or primary file
    const first = files[0];
    this.importFile(first, options, (res) => {
      if (callback) callback({ ...res, sourceFileName: first.name });
    }, onError);
  },

  // Main import entry point
  importFile(file, options = { splitChapters: true, append: false }, callback, onError) {
    const fileName = file.name.toLowerCase();

    if (fileName.endsWith('.docx')) {
      this.importDocx(file, options, callback, onError);
    } else if (fileName.endsWith('.pdf')) {
      this.importPdf(file, options, callback, onError);
    } else if (/\.(png|jpe?g|webp|gif|svg)$/i.test(fileName)) {
      this.importImagesAsPages([file], options, callback, onError);
    } else if (fileName.endsWith('.md') || fileName.endsWith('.markdown')) {
      this.importMarkdown(file, options, callback, onError);
    } else if (fileName.endsWith('.txt') || fileName.endsWith('.html') || fileName.endsWith('.htm')) {
      if (fileName.endsWith('.html') || fileName.endsWith('.htm')) {
        const reader = new FileReader();
        reader.onload = (e) => {
          const rawHtml = String(e.target.result || '');
          const bodyMatch = rawHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
          const cleanHtml = bodyMatch ? bodyMatch[1] : rawHtml;
          const sections = this.splitHtmlIntoSections(cleanHtml, file.name, options);
          const titleMeta = this.extractTitlePageMeta(sections);
          if (callback) callback({ sections, rawHtml: cleanHtml, fileType: 'html', detectedTitle: titleMeta.title, detectedSubtitle: titleMeta.subtitle });
        };
        reader.readAsText(file);
      } else {
        this.importPlainText(file, options, callback);
      }
    } else {
      const msg = 'Unsupported file type. Please upload Word (.docx), PDF (.pdf), Images (.png/.jpg), Markdown (.md), HTML (.html), or Text (.txt).';
      if (onError) onError(new Error(msg));
      else alert(msg);
    }
  },

  // Import Images (.png / .jpg / .webp) as visual book pages
  async importImagesAsPages(files, options, callback) {
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const sections = [];

    for (let i = 0; i < sorted.length; i++) {
      const f = sorted[i];
      const dataUrl = await new Promise((resolve) => {
        const r = new FileReader();
        r.onload = (e) => resolve(e.target.result);
        r.readAsDataURL(f);
      });
      const baseTitle = f.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim() || `Page ${i + 1}`;
      sections.push({
        id: 'sec_img_' + Date.now() + '_' + i,
        title: sorted.length > 1 ? `Page ${i + 1}: ${baseTitle}` : baseTitle,
        subtitle: '',
        chapterNumber: '',
        type: 'chapter',
        subType: 'chapter',
        hasDropCap: false,
        includeInToc: true,
        pageBreakBefore: true,
        showHeader: false,
        content: `<figure class="book-figure img-size-full"><img src="${dataUrl}" alt="${baseTitle}"/></figure>`
      });
    }

    if (callback) callback({ sections, rawHtml: sections.map(s => s.content).join('\n'), fileType: 'images' });
  },

  // Import PDF (.pdf) — renders each page as a crisp high-res plate + extracts text if needed
  async importPdf(file, options, callback, onError) {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdfjs = await this.getPdfjs();
      const doc = await pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
      const sections = [];
      const plainBookName = file.name.replace(/\.[^/.]+$/, '');

      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const vp1 = page.getViewport({ scale: 1 });
        const scale = Math.min(2.0, 1400 / vp1.width);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        const pageDataUrl = canvas.toDataURL('image/jpeg', 0.88);

        sections.push({
          id: 'sec_pdf_' + Date.now() + '_' + i,
          title: `${plainBookName} — Page ${i}`,
          subtitle: '',
          chapterNumber: `Page ${i}`,
          type: 'chapter',
          subType: 'chapter',
          hasDropCap: false,
          includeInToc: true,
          pageBreakBefore: true,
          showHeader: false,
          content: `<figure class="book-figure img-size-full"><img src="${pageDataUrl}" alt="Page ${i}"/></figure>`
        });
      }

      doc.destroy();
      if (callback) callback({ sections, rawHtml: '', fileType: 'pdf' });
    } catch (err) {
      console.error('PDF import error:', err);
      if (onError) onError(err);
      else alert('Failed to import PDF: ' + err.message);
    }
  },

  // Downscale a large embedded Word image to max 1600px (JPEG unless it has transparency).
  // Images are processed in a serial queue so big books don't decode dozens of photos at once.
  shrinkDocxImage(image) {
    const MAX_SIDE = 1600;
    const SMALL_ENOUGH = 450 * 1024; // leave images under ~450 KB untouched
    const run = () => image.read('base64').then((b64) => {
      const type = image.contentType || 'image/png';
      const original = `data:${type};base64,${b64}`;
      const bytes = Math.floor(b64.length * 3 / 4);
      if (bytes <= SMALL_ENOUGH || !/^image\/(png|jpe?g|gif|webp|bmp)$/i.test(type) || typeof document === 'undefined') {
        return { src: original };
      }
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
            const w = Math.max(1, Math.round(img.naturalWidth * scale));
            const h = Math.max(1, Math.round(img.naturalHeight * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            let hasAlpha = false;
            if (/png|gif|webp/i.test(type)) {
              const data = ctx.getImageData(0, 0, w, h).data;
              const step = 4 * 7; // sample every 7th pixel
              for (let i = 3; i < data.length; i += step) {
                if (data[i] < 250) { hasAlpha = true; break; }
              }
            }
            const out = hasAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.85);
            canvas.width = canvas.height = 0;
            resolve({ src: out.length < original.length ? out : original });
          } catch (err) {
            console.warn('PressCraft image shrink skipped:', err);
            resolve({ src: original });
          } finally {
            img.src = '';
          }
        };
        img.onerror = () => resolve({ src: original });
        img.src = original;
      });
    });
    this._imageQueue = (this._imageQueue || Promise.resolve()).then(run, run);
    return this._imageQueue;
  },

  // Turn Word image paragraphs into Studio <figure> blocks:
  //  - <p><img></p>                            -> <figure class="book-figure img-size-medium"><img></figure>
  //  - <p>[PHOTO: name]<img></p> (placeholder)  -> the same figure; the bracketed marker is dropped because the image replaced it
  //  - a short, fully italic paragraph right after a figure (Word-style caption) -> <figcaption> inside that figure
  // Clean Google Docs / Word leftovers: empty bookmark headings, "LABEL:" callout paragraphs, box-character checklists, stray *markdown*
  normalizeDocxContent(html) {
    let out = String(html || '');

    // 1. Empty headings (Google Docs exports blank Heading paragraphs holding only a bookmark anchor) -> remove
    out = out.replace(/<h([1-6])\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>|<a\b[^>]*>\s*<\/a>|<(?:strong|em|b|i|span)\b[^>]*>\s*<\/(?:strong|em|b|i|span)>)*<\/h\1>/gi, '');

    // 2. "FIELD NOTE: ..." / "PRO TIP: ..." / "WARNING: ..." paragraphs -> styled callouts
    const calloutType = (label) => {
      if (/WARN|CAUTION|DANGER|AVOID|RED FLAG|MISTAKE|IMPORTANT/.test(label)) return 'warning';
      if (/TIP|HACK|TRICK|SHORTCUT/.test(label)) return 'tip';
      if (/TAKEAWAY|KEY|REMEMBER|BOTTOM LINE|SUMMARY|RULE/.test(label)) return 'takeaway';
      return 'note';
    };
    out = out.replace(/<p>\s*(?:<strong>)?\s*([A-Z][A-Z'’& -]{1,28}?)\s*(?:<\/strong>)?\s*:\s*(?:<\/strong>)?\s*([\s\S]*?)<\/p>/g, (m, label, body) => {
      const lbl = label.trim();
      const words = lbl.split(/\s+/);
      const bodyText = body.replace(/<[^>]+>/g, '').trim();
      if (words.length > 3 || lbl.replace(/[^A-Z]/g, '').length < 3) return m;
      if (bodyText.length < 20 || bodyText.length > 900) return m;
      const pretty = words.map(w => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
      return `<div class="callout ${calloutType(lbl)}"><span class="callout-title">${pretty}</span><p>${body.trim()}</p></div>`;
    });

    // 3. Lists / paragraph runs whose items start with a box character -> task-list checkboxes (no double bullet + box)
    const boxStart = /^\s*(?:<p>)?\s*([□☐☑✓✔✅])\s*/;
    const toTask = (inner) => {
      const m = inner.match(boxStart);
      const checked = m && /[☑✓✔✅]/.test(m[1]) ? ' checked="checked"' : '';
      return `<li class="task-list-item"><input type="checkbox" class="task-checkbox" disabled="disabled"${checked}/> ${inner.replace(boxStart, '')}</li>`;
    };
    out = out.replace(/<ul>((?:\s*<li>(?:(?!<\/?[uo]l\b)[\s\S])*?<\/li>)+)\s*<\/ul>/g, (m, inner) => {
      const items = inner.match(/<li>[\s\S]*?<\/li>/g) || [];
      const bodies = items.map(li => li.replace(/^<li>/, '').replace(/<\/li>$/, ''));
      if (!bodies.length || !bodies.every(b => boxStart.test(b))) return m;
      return `<ul class="task-list">${bodies.map(toTask).join('')}</ul>`;
    });
    out = out.replace(/(?:<p>\s*[□☐☑✓✔✅](?:(?!<\/p>)[\s\S])*<\/p>\s*){2,}/g, (run) => {
      const paras = run.match(/<p>[\s\S]*?<\/p>/g) || [];
      return `<ul class="task-list">${paras.map(pp => toTask(pp.replace(/^<p>/, '').replace(/<\/p>$/, ''))).join('')}</ul>`;
    });

    // 4. Markdown emphasis typed as literal asterisks (*like this*) -> real italics / bold
    out = out.replace(/(^|[\s(>"“‘])\*\*([^*<>\n]{1,200}?)\*\*(?=[\s).,;:!?<"”’]|$)/g, '$1<strong>$2</strong>');
    out = out.replace(/(^|[\s(>"“‘])\*([^*\s<>](?:[^*<>\n]{0,200}?[^*\s<>])?)\*(?=[\s).,;:!?<"”’]|$)/g, '$1<em>$2</em>');

    return out;
  },

  normalizeDocxFigures(html) {
    let out = String(html || '');
    const placeholderRe = /\[\s*(?:photo|image|img|figure|fig|picture|plate|illustration|diagram)?\s*:[^\]]*\]/gi;

    out = out.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (m, inner) => {
      if (!/<img\b/i.test(inner)) return m;
      const imgs = inner.match(/<img\b[^>]*>/gi) || [];
      // Word often splits a "[PHOTO: name]" marker around the inline image run, so strip images first, then markers
      const residual = inner
        .replace(/<img\b[^>]*>/gi, '')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;|&#160;/gi, ' ')
        .replace(placeholderRe, '')
        .replace(/^[\s\[\]]+|[\s\[\]]+$/g, '')
        .trim();
      if (residual) return m; // real prose shares the paragraph with the image: leave it untouched
      return imgs.map(img => `<figure class="book-figure img-size-medium">${img}</figure>`).join('\n');
    });

    out = out.replace(
      /(<figure class="book-figure[^"]*">\s*<img\b[^>]*>)\s*<\/figure>\s*<p\b[^>]*>\s*<em>([\s\S]*?)<\/em>\s*<\/p>/gi,
      (m, figOpen, cap) => {
        if (/<\/em>/i.test(cap)) return m; // mixed italic/plain paragraph, not a caption
        const plain = cap.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        if (!plain || plain.length > 320) return m;
        return `${figOpen}<figcaption>${cap.trim()}</figcaption></figure>`;
      }
    );
    return out;
  },

  // Word exports sometimes mark every row as a repeating header, so Mammoth puts the whole table in <thead>.
  // Keep only the first row as the header and move the rest into <tbody> so tables can split across pages.
  normalizeDocxTables(html) {
    return String(html || '').replace(/<thead>([\s\S]*?)<\/thead>(?!\s*<tbody)/gi, (m, inner) => {
      if (/<table\b/i.test(inner)) return m; // nested table: leave as-is
      const rows = inner.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
      if (rows.length < 2) return m;
      const bodyRows = rows.slice(1).map(r => r.replace(/<th\b/gi, '<td').replace(/<\/th>/gi, '</td>')).join('');
      return `<thead>${rows[0]}</thead><tbody>${bodyRows}</tbody>`;
    });
  },

  // Read the book title & subtitle from an imported leading Title Page (the short centered lines before any heading)
  // and rebuild that page with Studio title classes so Book Metadata and the page stay in sync.
  extractTitlePageMeta(sections) {
    const empty = { title: '', subtitle: '' };
    const sec = Array.isArray(sections) ? sections[0] : null;
    if (!sec || sec.subType !== 'title_page' || typeof document === 'undefined') return empty;
    if (/book-main-title/i.test(sec.content || '')) return empty;

    const tmp = document.createElement('div');
    tmp.innerHTML = sec.content || '';
    const lines = Array.from(tmp.querySelectorAll('p, h1, h2, h3, h4, div'))
      .filter(el => !el.querySelector('p, h1, h2, h3, h4, div'))
      .map(el => (el.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (!lines.length || lines[0].length > 140) return empty;

    // Drop dangling punctuation left when a title line leads into the subtitle ("Title:" / "Title —")
    const title = this.normalizeShoutingTitle(lines[0]).replace(/\s*[:;,–—-]+\s*$/, '');
    const second = lines[1] || '';
    const subtitle = (second && second.length <= 160 && !/^(?:by\s+|copyright\b|©)/i.test(second)) ? second : '';
    const rest = lines.slice(subtitle ? 2 : 1).filter(l => l.length <= 160);
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    sec.title = 'Title Page';
    sec.content = [
      '<div class="frontmatter-title-page">',
      `  <h1 class="book-main-title">${esc(title)}</h1>`,
      subtitle ? `  <div class="book-main-subtitle">${esc(subtitle)}</div>` : '',
      ...rest.map(l => `  <p>${esc(l)}</p>`),
      '</div>'
    ].filter(Boolean).join('\n');
    return { title, subtitle };
  },

  // "THE BIG BOOK OF STUFF" -> "The Big Book of Stuff" (only applied when a title is written entirely in capitals)
  normalizeShoutingTitle(text) {
    const t = String(text || '').trim();
    const letters = t.replace(/[^A-Za-z]/g, '');
    if (letters.length < 4 || letters !== letters.toUpperCase()) return t;
    const small = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'of', 'on', 'in', 'at', 'to', 'by', 'up', 'as', 'vs', 'via', 'from', 'with', 'into', 'onto', 'over', 'than', 'per']);
    const tokens = t.toLowerCase().split(/(\s+)/);
    const wordPositions = tokens.map((w, i) => (w && !/^\s+$/.test(w)) ? i : -1).filter(i => i >= 0);
    const firstIdx = wordPositions[0];
    const lastIdx = wordPositions[wordPositions.length - 1];
    return tokens.map((w, i) => {
      if (!w || /^\s+$/.test(w)) return w;
      if (i !== firstIdx && i !== lastIdx && small.has(w.replace(/[^a-z]/g, ''))) return w;
      return w.replace(/^([^a-z]*)([a-z])/, (m, pre, c) => pre + c.toUpperCase());
    }).join('');
  },

  // 1. Word (.docx) Import via Mammoth.js
  importDocx(file, options, callback, onError) {
    if (typeof mammoth === 'undefined') {
      const err = new Error('Mammoth.js library is not loaded. Cannot parse Word .docx.');
      if (onError) onError(err);
      else alert(err.message);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const arrayBuffer = e.target.result;
      mammoth.convertToHtml({
        arrayBuffer: arrayBuffer,
        styleMap: [
          "p[style-name='Title'] => h1:fresh",
          "p[style-name='Book Title'] => h1.font-cinzel:fresh",
          "p[style-name='Subtitle'] => p.subtitle-lead:fresh",
          "p[style-name='Quote'] => blockquote > p:fresh",
          "p[style-name='Intense Quote'] => blockquote > p:fresh"
        ]
      }, {
        // Shrink oversized embedded images (one at a time) so large manuscripts don't crash the studio
        convertImage: mammoth.images.imgElement((image) => this.shrinkDocxImage(image))
      })
        .then((result) => {
          // Wrap Word image paragraphs in responsive book figures (drops "[PHOTO: name]" placeholders, keeps italic captions)
          const rawHtml = this.normalizeDocxContent(this.normalizeDocxTables(this.normalizeDocxFigures(result.value || '')));
          const messages = result.messages; // Any conversion warnings
          if (messages && messages.length > 0) {
            console.log('Mammoth conversion notes:', messages);
          }
          const sections = this.splitHtmlIntoSections(rawHtml, file.name, options);
          const titleMeta = this.extractTitlePageMeta(sections);
          if (callback) callback({ sections, rawHtml, fileType: 'docx', detectedTitle: titleMeta.title, detectedSubtitle: titleMeta.subtitle });
        })
        .catch((err) => {
          console.error('Docx parsing error:', err);
          if (onError) onError(err);
          else alert('Failed to parse Word document: ' + err.message);
        });
    };
    reader.readAsArrayBuffer(file);
  },

  // 2. Markdown (.md) Import (also detects embedded license & book title headers)
  importMarkdown(file, options, callback, onError) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const result = this.parseMarkdownText(String(e.target.result || ''), file.name, options);
        if (callback) callback(result);
      } catch (err) {
        console.error('Markdown import error:', err);
        if (onError) onError(err);
        else alert('Failed to parse Markdown document: ' + err.message);
      }
    };
    reader.onerror = (err) => {
      if (onError) onError(err);
    };
    reader.readAsText(file);
  },

  // Parse raw Markdown manuscript text directly into structured sections (fence-aware H1 splitting + full GFM HTML)
  parseMarkdownText(rawText, sourceName = 'Imported Manuscript.md', options = {}) {
    let text = String(rawText || '').replace(/^\uFEFF/, '');
    let detectedLicense = '';
    let detectedTitle = '';
    let detectedSubtitle = '';
    let detectedAuthor = '';
    let detectedPublisher = '';
    let detectedDescription = '';

    const unwrapYamlScalar = (rawVal) => {
      let s = String(rawVal || '').trim();
      if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
        const quote = s[0];
        s = s.slice(1, -1);
        if (quote === '"') {
          s = s.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        }
      }
      return s.trim();
    };

    const extractCommentMeta = (keyName) => {
      const re = new RegExp(`<!--\\s*(?:PRESSCRAFT|FLIPBOOKS|NICHECRAFT)_${keyName}:\\s*(.*?)\\s*-->`, 'i');
      const m = text.match(re);
      if (!m) return '';
      text = text.replace(m[0], '');
      return m[1].trim();
    };

    const commentLic = extractCommentMeta('LICENSE');
    if (commentLic) detectedLicense = commentLic.toLowerCase();
    const commentTitle = extractCommentMeta('TITLE');
    if (commentTitle) detectedTitle = commentTitle;
    const commentSub = extractCommentMeta('SUBTITLE');
    if (commentSub) detectedSubtitle = commentSub;
    const commentAuthor = extractCommentMeta('AUTHOR');
    if (commentAuthor) detectedAuthor = commentAuthor;
    const commentPub = extractCommentMeta('PUBLISHER');
    if (commentPub) detectedPublisher = commentPub;
    const commentDesc = extractCommentMeta('DESCRIPTION');
    if (commentDesc) detectedDescription = commentDesc;

    // Optional YAML frontmatter block at very top of file (---\ntitle: ...\n---)
    const yamlMatch = text.match(/^(?:\s*\r?\n)*---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (yamlMatch) {
      const yamlBody = yamlMatch[1];
      const readYamlField = (fieldName) => {
        const ym = yamlBody.match(new RegExp(`^\\s*${fieldName}\\s*:\\s*(.+?)\\s*$`, 'im'));
        return ym ? unwrapYamlScalar(ym[1]) : '';
      };
      if (!detectedTitle) detectedTitle = readYamlField('title');
      if (!detectedSubtitle) detectedSubtitle = readYamlField('subtitle');
      if (!detectedAuthor) detectedAuthor = readYamlField('author');
      if (!detectedPublisher) detectedPublisher = readYamlField('publisher');
      if (!detectedDescription) detectedDescription = readYamlField('description');
      if (!detectedLicense) {
        const yl = readYamlField('license');
        if (yl) detectedLicense = yl.toLowerCase();
      }
      text = text.slice(yamlMatch[0].length);
    }

    const sections = this.splitMarkdownIntoSections(text, sourceName, options);
    const rawHtml = sections.map(s => s.content || '').join('\n');
    return {
      sections,
      rawHtml,
      fileType: 'markdown',
      detectedLicense,
      detectedTitle: (detectedTitle || '').trim(),
      detectedSubtitle: (detectedSubtitle || '').trim(),
      detectedAuthor: (detectedAuthor || '').trim(),
      detectedPublisher: (detectedPublisher || '').trim(),
      detectedDescription: (detectedDescription || '').trim()
    };
  },

  // 3. Plain Text (.txt) Import
  importPlainText(file, options, callback) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target.result;
      const sections = this.splitPlainTextIntoSections(text, file.name, options);
      if (callback) callback({ sections, rawHtml: text, fileType: 'txt' });
    };
    reader.readAsText(file);
  },

  // Create a single unsplit section preserving all internal headings & layout
  createSingleSectionFromHtml(html, sourceName = 'Imported Section') {
    const trimmedHtml = (html || '').trim() || '<p></p>';
    const leadingHeadingMatch = trimmedHtml.match(/^\s*<h([12])\b[^>]*>([\s\S]*?)<\/h\1>/i);
    const leadingHeadingText = leadingHeadingMatch
      ? leadingHeadingMatch[2].replace(/<[^>]+>/g, '').trim()
      : '';

    const rawFileTitle = (sourceName || 'Imported Section').replace(/\.[^/.]+$/, '').replace(/^pre[-_\s]+/i, '').trim() || 'Part I';
    const cleanTitle = (leadingHeadingText && leadingHeadingText.length <= 75)
      ? leadingHeadingText
      : rawFileTitle;

    this.classifySectionTitle(cleanTitle, 1);
    return [{
      id: 'sec_' + Math.random().toString(36).substring(2, 9),
      title: cleanTitle,
      subtitle: '',
      chapterNumber: '',
      type: 'chapter',
      subType: 'chapter',
      hasDropCap: false,
      includeInToc: true,
      pageBreakBefore: true,
      showHeader: !leadingHeadingMatch,
      content: trimmedHtml
    }];
  },

  // Extract clean single-line heading text without concatenating words across <br> tags
  extractElementPlainText(el) {
    if (!el) return '';
    const inner = String(el.innerHTML || '');
    if (!/<br\b/i.test(inner)) {
      return String(el.textContent || '').replace(/\s+/g, ' ').trim();
    }
    const tag = (el.tagName || '').toLowerCase();
    const parts = inner
      .split(/<br\s*\/?>/i)
      .map(part => part
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;|&#160;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim()
      )
      .filter(Boolean);
    if (parts.length >= 2 && (/^h[1-6]$/.test(tag) || /^(?:chapter|chap\.?|ch\.?|part|book|act)\s+[0-9ivxlcdm]+$/i.test(parts[0]))) {
      if (!/[:\-–—.]$/.test(parts[0])) {
        return `${parts[0]}: ${parts.slice(1).join(' ')}`;
      }
    }
    return parts.join(' ');
  },

  // Heading Candidate Evaluator (respects detection mode: 'none' | 'chapters_only' | 'h1_only' | 'all_caps' | 'markdown' | 'custom' | 'smart')
  isHeadingCandidate(rawText, tagName = 'p', el = null, customKeyword = '', mode = 'chapters_only') {
    if (mode === 'none' || mode === 'off') return false;
    if (!rawText) return false;
    const text = rawText.trim();
    if (text.length === 0 || text.length > 115) return false;

    const isExplicitToc = /^(?:table\s+of\s+contents|contents)\s*[:\-–—.]?\s*$/i.test(text);

    // 1. Custom keyword ONLY mode
    if (mode === 'custom') {
      if (!customKeyword || !customKeyword.trim()) return false;
      const kw = customKeyword.trim().toLowerCase();
      return text.toLowerCase().startsWith(kw);
    }

    // Optional custom keyword override
    if (customKeyword && customKeyword.trim()) {
      const kw = customKeyword.trim().toLowerCase();
      if (text.toLowerCase().startsWith(kw)) return true;
    }

    // 2. Top-level H1 Only mode
    if (mode === 'h1_only') {
      return isExplicitToc || tagName === 'h1' || /^#\s+\S+/.test(text);
    }

    // 3. Markdown Headings Only mode
    if (mode === 'markdown') {
      return isExplicitToc || tagName === 'h1' || tagName === 'h2' || /^#{1,2}\s+\S+/.test(text);
    }

    // 4. ALL-CAPS Lines Only mode
    const alphaOnly = text.replace(/[^a-zA-Z]/g, '');
    const isAllCapsHeading = alphaOnly.length >= 4 && alphaOnly.length <= 55 && alphaOnly === alphaOnly.toUpperCase() && !/[.,;:?!]$/.test(text);
    if (mode === 'all_caps') {
      return isExplicitToc || isAllCapsHeading;
    }

    // Explicit Chapter / Part / Front & Back Matter regexes
    const numWords = '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|twenty-[a-z]+|thirty|thirty-[a-z]+|forty|fifty|first|second|third|fourth|fifth|[0-9ivxlcdm]+)(?![a-z])';
    const isExplicitChapter = new RegExp(`^(?:chapter|chap\\.?|ch\\.?)\\s*(${numWords}|[:\\-–—.]|$)`, 'i').test(text);
    const isExplicitPart = new RegExp(`^(?:part|book|act)\\s+(${numWords}|[:\\-–—.]|$)`, 'i').test(text);
    const matterWords = '(?:preface|foreword|prologue|epilogue|introduction|conclusion|afterword|epigraph|dedication|acknowledgments?|about\\s+the\\s+author|before\\s+you\\s+begin|how\\s+to\\s+use\\s+this\\s+(?:book|guide)|bibliography|references|sources|notes|glossary|further\\s+reading|appendi(?:x|ces))';
    const isExplicitMatter = new RegExp(`^${matterWords}(?:[\\s:\\-–—.]|$)`, 'i').test(text) && text.length <= 75;

    // Never split chapters on H3-H6 subheadings
    if (/^h[3-6]$/i.test(tagName)) return false;

    // 5. Strict Chapters Only mode (ignores subheadings H2/H3/H4, bold callouts, lists, and ALL-CAPS layout labels!)
    if (mode === 'chapters_only') {
      if (tagName === 'h1') return true;
      return isExplicitToc || isExplicitChapter || isExplicitPart || isExplicitMatter;
    }

    // 6. Smart mode (H1 + Explicit Chapters/Parts/Matter/TOC + Standalone Roman + ALL-CAPS headings; NEVER H3/H4/lists/bold-paragraphs)
    if (isExplicitToc) return true;
    if (tagName === 'h1') return true;
    if (/^#\s+\S+/.test(text)) return true;
    if (isExplicitChapter || isExplicitPart || isExplicitMatter) return true;
    if (/^[IVXLCDM]{1,5}$/.test(text)) return true;
    if (isAllCapsHeading) return true;

    return false;
  },

  // Smart Section Splitter for HTML
  splitHtmlIntoSections(html, sourceName = 'Imported Manuscript', options = {}) {
    const mode = options.mode || (options.splitChapters === false ? 'none' : 'chapters_only');
    if (mode === 'none' || mode === 'off' || options.splitChapters === false) {
      return this.createSingleSectionFromHtml(html, sourceName);
    }

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;

    // If html consists of plain text or few elements with breaks
    let childElements = Array.from(tempDiv.children);
    if (childElements.length <= 1) {
      const rawText = tempDiv.textContent || tempDiv.innerText || html;
      return this.splitPlainTextIntoSections(rawText, sourceName, options);
    }

    const h1Count = childElements.filter(el => (el.tagName || '').toLowerCase() === 'h1').length;
    const h2Count = childElements.filter(el => (el.tagName || '').toLowerCase() === 'h2').length;
    const hasMultiH1Sections = h1Count >= 2;
    const h1ExplicitChapterCount = childElements.filter(
      el => (el.tagName || '').toLowerCase() === 'h1' && this.isExplicitChapterTitle(this.extractElementPlainText(el))
    ).length;
    const h2ExplicitChapterCount = childElements.filter(
      el => (el.tagName || '').toLowerCase() === 'h2' && this.isExplicitChapterTitle(this.extractElementPlainText(el))
    ).length;
    const hasNestedH2Chapters = hasMultiH1Sections && h1ExplicitChapterCount === 0 && h2ExplicitChapterCount >= 2;
    const explicitChRegex = /^(?:chapter|chap\.?|ch\.?|part|book|act)\s+(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|[0-9ivxlcdm]+)\b/i;
    const hasExplicitChapters = hasNestedH2Chapters || childElements.some(el => {
      const t = (el.tagName || '').toLowerCase();
      if (hasMultiH1Sections && /^h[2-6]$/i.test(t) && mode !== 'markdown') return false;
      return explicitChRegex.test(this.extractElementPlainText(el));
    });
    const hasExplicitH2Chapters = childElements.some(el => (el.tagName || '').toLowerCase() === 'h2' && explicitChRegex.test(this.extractElementPlainText(el)));

    const sections = [];
    const defaultLeadTitle = sourceName ? sourceName.replace(/\.[^/.]+$/, '').replace(/\s*\(\d+\)\s*$/, '').replace(/[_-]+/g, ' ').trim() || 'Introduction' : 'Introduction';
    let currentTitle = defaultLeadTitle;
    let isPreHeadingLead = true;
    let seenFirstExplicitChapter = false;
    let currentContentNodes = [];
    let chapterIndex = 1;
    const customKeyword = options.customKeyword || '';

    const flushCurrentSection = () => {
      const cleanTitle = currentTitle.replace(/^#+\s*/, '').replace(/<[^>]*>/g, '').trim();
      // Opening text with no heading borrows the FILE NAME as its title; never classify that name
      // (e.g. "Part One - My Book.docx" must not turn the title page into a Part divider)
      const titleFromFileName = isPreHeadingLead && currentTitle === defaultLeadTitle;
      let classification = titleFromFileName
        ? { type: 'chapter', subType: 'chapter', chapterNumber: '' }
        : this.classifySectionTitle(cleanTitle, chapterIndex);
      const isPartDivider = classification.subType === 'part_divider';

      const rawSectionHtml = currentContentNodes.map(n => n.outerHTML || n.textContent).join('\n').trim();
      if (!isPartDivider && (currentContentNodes.length === 0 || !rawSectionHtml)) {
        currentContentNodes = [];
        return;
      }

      if (!titleFromFileName && explicitChRegex.test(cleanTitle)) {
        seenFirstExplicitChapter = true;
      } else if (hasExplicitChapters && !seenFirstExplicitChapter && classification.type === 'chapter') {
        // Content appearing before Chapter 1 in a chaptered manuscript is Front Matter (only short unheaded lead becomes Title Page)
        const plainWords = rawSectionHtml.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
        const hasStructuredBlocks = /<(?:table|pre|ul|ol|h[2-6])\b/i.test(rawSectionHtml);
        const treatAsTitlePage = (isPreHeadingLead || sections.length === 0) && plainWords <= 55 && !hasStructuredBlocks;
        classification = {
          type: 'frontmatter',
          subType: treatAsTitlePage ? 'title_page' : 'introduction',
          chapterNumber: ''
        };
      } else if (hasExplicitChapters && seenFirstExplicitChapter && classification.type === 'chapter' && !explicitChRegex.test(cleanTitle)) {
        classification = {
          type: 'backmatter',
          subType: 'appendix',
          chapterNumber: ''
        };
      }

      if (classification.type === 'chapter' && !isPartDivider) chapterIndex++;

      const isTitlePage = classification.subType === 'title_page' || cleanTitle.toLowerCase().includes('title page');
      const isToc = classification.subType === 'toc';
      const isFrontMatterSpecial = ['title_page', 'copyright', 'dedication', 'epigraph', 'toc'].includes(classification.subType);
      const formattedTitle = isPartDivider ? this.formatPartDividerTitle(cleanTitle) : cleanTitle;
      const sectionHtml = isPartDivider
        ? this.buildPartDividerHtml(cleanTitle, rawSectionHtml)
        : rawSectionHtml;

      sections.push({
        id: 'sec_' + Math.random().toString(36).substring(2, 9),
        title: isToc ? 'Table of Contents' : (isPreHeadingLead && isTitlePage ? 'Title Page' : formattedTitle),
        subtitle: '',
        chapterNumber: classification.chapterNumber || '',
        type: classification.type,
        subType: classification.subType || '',
        hasDropCap: classification.type === 'chapter' && !isToc && !isPartDivider,
        includeInToc: !isFrontMatterSpecial,
        pageBreakBefore: true,
        showHeader: !isTitlePage && !isToc && !isPartDivider,
        content: sectionHtml
      });
      currentContentNodes = [];
      isPreHeadingLead = false;
    };

    let awaitingPostTocTitle = false;

    const shouldSplitHtmlChild = (text, tagName, child, inTocSection = false, inReferenceSection = false) => {
      // When manuscript uses H1 for Parts/Sections and explicit H2 ("Chapter 1...") for chapters, split on those explicit H2 chapters too
      if (
        hasNestedH2Chapters &&
        tagName === 'h2' &&
        !inTocSection &&
        !inReferenceSection &&
        mode !== 'h1_only' &&
        mode !== 'custom' &&
        mode !== 'all_caps' &&
        this.isExplicitChapterTitle(text)
      ) {
        return true;
      }
      // When document has multiple H1 sections, subheadings H2-H6 inside sections (e.g. "## Chapter 3" inside Sources) must NEVER split!
      if (hasMultiH1Sections && /^h[2-6]$/i.test(tagName) && mode !== 'markdown' && mode !== 'custom') {
        return false;
      }
      // When the document has multiple real H1 headings (Word "Heading 1"), ordinary paragraphs never split,
      // even if they start with words like "Chapter 5 covers..." or "Appendix B has..."
      if (hasMultiH1Sections && tagName !== 'h1' && mode !== 'markdown' && mode !== 'custom' && mode !== 'all_caps') {
        return false;
      }
      // In Word docs with 1 top H1 (Book Title) and H2 chapters, treat H2 as top-level in h1_only mode too
      if (mode === 'h1_only' && !hasMultiH1Sections && h2Count >= 2 && tagName === 'h2') {
        return true;
      }
      // When a doc uses H2 for explicit chapters, don't split on stray body paragraphs mentioning "Chapter 5..."
      if (!hasMultiH1Sections && hasExplicitH2Chapters && tagName === 'p' && mode !== 'custom' && mode !== 'all_caps') {
        return false;
      }
      return this.isHeadingCandidate(text, tagName, child, customKeyword, mode);
    };

    childElements.forEach((child) => {
      const tagName = child.tagName.toLowerCase();
      const text = this.extractElementPlainText(child);
      const childInner = String(child.innerHTML || '');
      const inTocSection = /^(?:table\s+of\s+contents|contents)\s*[:\-–—.]?\s*$/i.test(currentTitle);
      const inReferenceSection = this.isReferenceLikeSectionTitle(currentTitle);
      const isBookmarkTargetOnly = !text && /<a\b[^>]*\b(?:id|name)\s*=/i.test(childInner);

      if (awaitingPostTocTitle && text) {
        awaitingPostTocTitle = false;
        const isShortTitleBlock = text.length <= 105 && !/[.!?]\s+[A-Z]/.test(text) && (
          tagName === 'h1' || tagName === 'h2' || tagName === 'h3' ||
          (/^\s*<(?:strong|b)\b[\s\S]*<\/(?:strong|b)>\s*$/i.test(childInner) && !/[.]$/.test(text))
        );
        if (isShortTitleBlock && !shouldSplitHtmlChild(text, tagName, child, inTocSection, inReferenceSection)) {
          currentTitle = text;
          return;
        }
      }

      if (h1Count === 1 && tagName === 'h1' && sections.length === 0 && currentContentNodes.length === 0) {
        currentTitle = text || currentTitle;
        const h1Node = document.createElement('h1');
        h1Node.className = 'book-main-title';
        h1Node.textContent = text;
        currentContentNodes.push(h1Node);
        isPreHeadingLead = true;
        awaitingPostTocTitle = false;
      } else if (shouldSplitHtmlChild(text, tagName, child, inTocSection, inReferenceSection)) {
        flushCurrentSection();
        currentTitle = text;
        isPreHeadingLead = false;
        awaitingPostTocTitle = false;
      } else if (inTocSection && currentContentNodes.length >= 3 && isBookmarkTargetOnly) {
        // An internal anchor target (<a id="..."></a>) after TOC rows marks the exact start of body content
        flushCurrentSection();
        currentTitle = 'Introduction';
        isPreHeadingLead = false;
        awaitingPostTocTitle = true;
        currentContentNodes.push(child);
      } else if (inTocSection && currentContentNodes.length >= 2 && (tagName === 'h1' || tagName === 'h2') && text.length > 0 && text.length <= 120) {
        // Non-"Chapter" H1/H2 immediately following a Table of Contents ends the TOC cleanly
        flushCurrentSection();
        currentTitle = text;
        isPreHeadingLead = false;
      } else if (
        inTocSection &&
        currentContentNodes.length >= 2 &&
        text.length > 180 &&
        /[.!?]\s+[A-Z“"']/.test(text) &&
        !/^(?:■|▪|●|•|🖼️|🖼|📝|📋|chapter\b|part\b|module\b|worksheet\b|study\s+plate\b|\d+[.)]\s)/iu.test(text)
      ) {
        // If the immediately preceding node was an unlinked bold sub-title for this prose section, pop it to become the section title!
        let rescuedTitle = 'Introduction';
        const lastNode = currentContentNodes[currentContentNodes.length - 1];
        if (lastNode) {
          const lastTxt = this.extractElementPlainText(lastNode);
          const lastHtml = String(lastNode.innerHTML || '');
          if (
            lastTxt &&
            lastTxt.length <= 105 &&
            !/<a\b[^>]*href\s*=/i.test(lastHtml) &&
            !/^(?:■|▪|●|•|🖼️|🖼|📝|📋|chapter\b|part\b|epilogue\b|worksheet\b|study\s+plate\b)/iu.test(lastTxt)
          ) {
            currentContentNodes.pop();
            rescuedTitle = lastTxt;
          }
        }
        flushCurrentSection();
        currentTitle = rescuedTitle;
        isPreHeadingLead = false;
        currentContentNodes.push(child);
      } else {
        currentContentNodes.push(child);
      }
    });

    flushCurrentSection();

    // Fallback if no headings were detected
    if (sections.length === 0) {
      return this.createSingleSectionFromHtml(html, sourceName);
    }

    // Format & hyperlink any imported Table of Contents section immediately
    if (typeof PressCraftState !== 'undefined' && typeof PressCraftState.formatAndLinkImportedToc === 'function') {
      sections.forEach(sec => {
        if (sec && sec.subType === 'toc') {
          PressCraftState.formatAndLinkImportedToc(sec, sections);
        }
      });
    }

    return sections;
  },

  // Split plain text by common chapter markers
  splitPlainTextIntoSections(text, sourceName = 'Manuscript', options = {}) {
    const mode = options.mode || (options.splitChapters === false ? 'none' : 'chapters_only');
    if (mode === 'none' || mode === 'off' || options.splitChapters === false) {
      const paragraphs = (text || '')
        .split(/\r?\n\s*\r?\n/)
        .map(b => b.trim())
        .filter(Boolean)
        .map(b => `<p>${b.replace(/\r?\n/g, '<br/>')}</p>`)
        .join('\n');
      return this.createSingleSectionFromHtml(paragraphs, sourceName);
    }

    const lines = text.split(/\r?\n/);
    const explicitChRegex = /^(?:chapter|chap\.?|ch\.?|part|book|act)\s+(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|[0-9ivxlcdm]+)\b/i;
    const hasExplicitChapters = lines.some(l => explicitChRegex.test(l.trim()));

    const sections = [];
    let currentTitle = sourceName ? sourceName.replace(/\.[^/.]+$/, '').replace(/\s*\(\d+\)\s*$/, '').replace(/[_-]+/g, ' ').trim() || 'Introduction' : 'Introduction';
    let isPreHeadingLead = true;
    let seenFirstExplicitChapter = false;
    let currentParagraphs = [];
    let buffer = [];
    let chapterIndex = 1;
    const customKeyword = options.customKeyword || '';

    const flushBufferToParagraph = () => {
      if (buffer.length > 0) {
        currentParagraphs.push(`<p>${buffer.join(' ').trim()}</p>`);
        buffer = [];
      }
    };

    const flushSection = () => {
      flushBufferToParagraph();
      if (currentParagraphs.length === 0) return;

      const cleanTitle = currentTitle.replace(/^#+\s*/, '').trim();
      let classification = this.classifySectionTitle(cleanTitle, chapterIndex);

      if (explicitChRegex.test(cleanTitle)) {
        seenFirstExplicitChapter = true;
      } else if (hasExplicitChapters && !seenFirstExplicitChapter && classification.type === 'chapter') {
        classification = {
          type: 'frontmatter',
          subType: isPreHeadingLead ? 'title_page' : 'introduction',
          chapterNumber: ''
        };
      }

      if (classification.type === 'chapter') chapterIndex++;

      const isTitlePage = classification.subType === 'title_page' || cleanTitle.toLowerCase().includes('title page');
      const isToc = classification.subType === 'toc';
      const isFrontMatterSpecial = ['title_page', 'copyright', 'dedication', 'epigraph', 'toc'].includes(classification.subType);

      sections.push({
        id: 'sec_' + Math.random().toString(36).substring(2, 9),
        title: isToc ? 'Table of Contents' : (isPreHeadingLead && isTitlePage ? 'Title Page' : cleanTitle),
        subtitle: '',
        chapterNumber: classification.chapterNumber || '',
        type: classification.type,
        subType: classification.subType || '',
        hasDropCap: classification.type === 'chapter' && !isToc,
        includeInToc: !isFrontMatterSpecial,
        pageBreakBefore: true,
        showHeader: !isTitlePage && !isToc,
        content: currentParagraphs.join('\n')
      });
      currentParagraphs = [];
      isPreHeadingLead = false;
    };

    lines.forEach(line => {
      const trimmed = line.trim();
      const inTocSection = /^(?:table\s+of\s+contents|contents)\s*[:\-–—.]?\s*$/i.test(currentTitle);

      if (!trimmed) {
        flushBufferToParagraph();
      } else if (this.isHeadingCandidate(trimmed, 'p', null, customKeyword, mode)) {
        flushSection();
        currentTitle = trimmed;
        isPreHeadingLead = false;
      } else if (
        inTocSection &&
        currentParagraphs.length >= 2 &&
        trimmed.length > 180 &&
        /[.!?]\s+[A-Z“"']/.test(trimmed) &&
        !/^(?:■|▪|●|•|🖼️|🖼|📝|📋|chapter\b|part\b|module\b|worksheet\b|study\s+plate\b|\d+[.)]\s)/iu.test(trimmed)
      ) {
        flushSection();
        currentTitle = 'Introduction';
        isPreHeadingLead = false;
        buffer.push(trimmed);
      } else {
        // In a plain-text TOC, each non-empty TOC line should stay its own <p> rather than merging into 1 giant paragraph
        if (inTocSection) {
          flushBufferToParagraph();
          currentParagraphs.push(`<p>${trimmed}</p>`);
        } else {
          buffer.push(trimmed);
        }
      }
    });

    flushSection();

    if (typeof PressCraftState !== 'undefined' && typeof PressCraftState.formatAndLinkImportedToc === 'function') {
      sections.forEach(sec => {
        if (sec && sec.subType === 'toc') {
          PressCraftState.formatAndLinkImportedToc(sec, sections);
        }
      });
    }

    return sections;
  },

  // Classify section title into Front Matter, Body, Back Matter
  classifySectionTitle(title, chapterIndex = 1) {
    const trimmed = (title || '').trim();
    const lower = trimmed.toLowerCase();

    // 0. Table of Contents
    if (/^(?:table\s+of\s+contents|contents)\s*[:\-–—.]?\s*$/i.test(trimmed)) {
      return { type: 'frontmatter', subType: 'toc', chapterNumber: '' };
    }

    // 1. Front Matter Keywords
    if (
      lower.includes('title page') ||
      lower.includes('copyright') ||
      lower.includes('dedication') ||
      lower.includes('epigraph') ||
      lower.startsWith('introduction') ||
      lower.startsWith('preface') ||
      lower.startsWith('foreword') ||
      lower.startsWith('prologue') ||
      lower.includes('methodology') ||
      lower.includes('executive summary') ||
      lower.includes('abstract') ||
      lower.startsWith("author's note")
    ) {
      let subType = 'frontmatter';
      if (lower.includes('title page')) subType = 'title_page';
      else if (lower.includes('copyright')) subType = 'copyright';
      else if (lower.includes('dedication')) subType = 'dedication';
      else if (lower.includes('epigraph')) subType = 'epigraph';
      else if (lower.startsWith('foreword')) subType = 'foreword';
      else if (lower.startsWith('preface') || lower.startsWith("author's note")) subType = 'preface';
      else if (lower.startsWith('prologue')) subType = 'prologue';
      else if (lower.startsWith('introduction') || lower === 'intro' || lower.startsWith('intro:')) subType = 'introduction';
      return { type: 'frontmatter', subType: subType, chapterNumber: '' };
    }

    // 2. Back Matter Keywords
    if (
      lower.includes('about the author') ||
      lower.includes('about author') ||
      lower.includes('acknowledgment') ||
      lower.includes('also by') ||
      lower.startsWith('epilogue') ||
      lower.startsWith('afterword') ||
      lower.startsWith('conclusion') ||
      lower.startsWith('synthesis') ||
      lower.includes('dossier') ||
      lower.includes('evidentiary finding') ||
      lower.includes('appendix') ||
      lower.includes('appendices') ||
      lower.includes('bibliography') ||
      lower.includes('references') ||
      lower.includes('sources') ||
      lower.startsWith('notes') ||
      lower.startsWith('glossary') ||
      lower.includes('further reading')
    ) {
      let subType = 'backmatter';
      if (lower.includes('about')) subType = 'about_author';
      else if (lower.includes('acknowledgment')) subType = 'acknowledgments';
      else if (lower.includes('also by')) subType = 'also_by';
      else if (lower.startsWith('epilogue')) subType = 'epilogue';
      else if (lower.startsWith('afterword')) subType = 'afterword';
      else if (lower.includes('conclusion')) subType = 'conclusion';
      else if (lower.includes('appendix') || lower.includes('appendices') || lower.startsWith('glossary')) subType = 'appendix';
      else if (lower.includes('bibliography') || lower.includes('references') || lower.includes('sources') || lower.startsWith('notes') || lower.includes('further reading')) subType = 'bibliography';
      return { type: 'backmatter', subType: subType, chapterNumber: '' };
    }

    // 2b. Part / Book Divider
    if (/^(?:part|book)\s+(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|[0-9ivxlcdm]+)\b/i.test(trimmed)) {
      return {
        type: 'chapter',
        subType: 'part_divider',
        chapterNumber: ''
      };
    }

    // 3. Body Chapter:
    // If the title already begins with "Chapter 0", "Chapter 1", "Chapter I", etc.,
    // leave chapterNumber blank so it never prints a duplicate or contradictory label!
    if (/^chapter\s+(?:zero|[0-9ivxlcdm]+)/i.test(trimmed)) {
      return {
        type: 'chapter',
        subType: 'chapter',
        chapterNumber: ''
      };
    }

    // Standard Chapter without explicit "Chapter X" in title
    const formattedNumber = (typeof PressCraftState !== 'undefined' && PressCraftState.formatChapterLabel)
      ? PressCraftState.formatChapterLabel(chapterIndex - 1)
      : `Chapter ${chapterIndex}`;

    return {
      type: 'chapter',
      subType: 'chapter',
      chapterNumber: formattedNumber
    };
  },

  isExplicitChapterTitle(text) {
    const trimmed = String(text || '').replace(/^#+\s*/, '').replace(/<[^>]*>/g, '').trim();
    return /^(?:chapter|chap\.?|ch\.?)\s+(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|[0-9ivxlcdm]+)\b/i.test(trimmed);
  },

  isReferenceLikeSectionTitle(title) {
    const trimmed = String(title || '').replace(/^#+\s*/, '').replace(/<[^>]*>/g, '').trim();
    return /^(?:bibliography|references|sources|notes|endnotes|further\s+reading|index)\b/i.test(trimmed);
  },

  formatPartDividerTitle(cleanTitle) {
    const trimmed = String(cleanTitle || '').replace(/^#+\s*/, '').replace(/<[^>]*>/g, '').trim();
    const match = trimmed.match(/^(part|book)\s+(zero|one|two|three|four|five|six|seven|eight|nine|ten|[ivxlcdm]+|\d+)(?:\s*[:\-–—]\s*(.+))?$/i);
    if (!match) return trimmed;

    const labelWord = match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
    const rawNum = match[2];
    let numDisplay = rawNum;
    if (/^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten)$/i.test(rawNum)) {
      numDisplay = rawNum.charAt(0).toUpperCase() + rawNum.slice(1).toLowerCase();
    } else if (/^[ivxlcdm]+$/i.test(rawNum)) {
      numDisplay = rawNum.toUpperCase();
    }

    const subtitleRaw = (match[3] || '').trim();
    if (!subtitleRaw) return `${labelWord} ${numDisplay}`;
    const subtitle = typeof this.normalizeShoutingTitle === 'function'
      ? this.normalizeShoutingTitle(subtitleRaw)
      : subtitleRaw;
    return `${labelWord} ${numDisplay}: ${subtitle}`;
  },

  buildPartDividerHtml(cleanTitle, extraBodyHtml = '') {
    const escapeHtml = (str) => String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    const normalized = this.formatPartDividerTitle(cleanTitle);
    const match = normalized.match(/^((?:Part|Book)\s+\S+)(?:\s*[:\-–—]\s*(.+))?$/i);
    const partLabel = match ? match[1] : normalized;
    const partSubtitle = match && match[2] ? match[2].trim() : '';

    const cleanedExtra = String(extraBodyHtml || '')
      .replace(/<div\s+class=["']scene-break["'][^>]*>[\s\S]*?<\/div>/gi, '')
      .replace(/<hr\b[^>]*\/?>/gi, '')
      .replace(/<p\b[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>)*<\/p>/gi, '')
      .trim();

    const headerHtml = partSubtitle
      ? `<div class="part-label" style="text-transform: uppercase; letter-spacing: 0.16em; font-size: 0.85em; opacity: 0.72; margin-bottom: 0.6rem;">${escapeHtml(partLabel)}</div>\n  <h1 class="part-title" style="text-align: center; margin-top: 0;">${escapeHtml(partSubtitle)}</h1>`
      : `<h1 class="part-title" style="text-align: center; margin-top: 0;">${escapeHtml(partLabel)}</h1>`;

    return `<div class="part-divider-page">\n  ${headerHtml}${cleanedExtra ? `\n  ${cleanedExtra}` : ''}\n</div>`;
  },

  // Strip inline Markdown syntax from a heading title for clean section headers & TOC entries
  cleanMarkdownHeadingTitle(rawHeading) {
    return String(rawHeading || '')
      .replace(/\s+#+\s*$/, '')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  },

  // Trim leading/trailing blank lines and chapter-boundary horizontal rules (--- / *** / ___) outside code fences
  trimSectionMarkdownEdges(lines) {
    const arr = Array.isArray(lines) ? lines.slice() : String(lines || '').split(/\r?\n/);
    const isEdgeSkip = (line) => {
      const t = String(line || '').trim();
      return !t || /^(?:-{3,}|\*{3,}|_{3,})$/.test(t);
    };
    let start = 0;
    let end = arr.length - 1;
    while (start <= end && isEdgeSkip(arr[start])) start++;
    while (end >= start && isEdgeSkip(arr[end])) end--;
    return arr.slice(start, end + 1).join('\n');
  },

  // Fence-aware Markdown Section Splitter:
  // - Never parses or splits inside ``` or ~~~ code fences
  // - Splits chapters strictly on level-1 headings (^# ) when H1s exist (never turning ## subheadings into fake chapters)
  // - Makes every H1 (including pre-Chapter 1 guides and post-Chapter Sources/Notes) its own distinct section
  splitMarkdownIntoSections(mdText, sourceName = 'Imported Manuscript.md', options = {}) {
    const mode = options.mode || (options.splitChapters === false ? 'none' : 'chapters_only');
    const rawLines = String(mdText || '').split(/\r?\n/);

    if (mode === 'none' || mode === 'off' || options.splitChapters === false) {
      const fullHtml = this.markdownToHtml(this.trimSectionMarkdownEdges(rawLines));
      return this.createSingleSectionFromHtml(fullHtml, sourceName);
    }

    // Pass 1: Detect whether top-level H1 (# ) and nested explicit H2 (## Chapter N) headings exist outside fenced code blocks
    let hasTopLevelH1 = false;
    let h1ExplicitChapterCount = 0;
    let h2ExplicitChapterCount = 0;
    {
      let inFence = false;
      let fenceChar = '';
      let fenceLen = 0;
      for (const line of rawLines) {
        const fm = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (fm) {
          const ch = fm[1][0];
          const len = fm[1].length;
          if (!inFence) {
            inFence = true; fenceChar = ch; fenceLen = len;
          } else if (ch === fenceChar && len >= fenceLen && fm[2].trim() === '') {
            inFence = false; fenceChar = ''; fenceLen = 0;
          }
          continue;
        }
        if (!inFence) {
          const m1 = line.match(/^ {0,3}#\s+(.+?)\s*$/);
          if (m1) {
            hasTopLevelH1 = true;
            if (this.isExplicitChapterTitle(this.cleanMarkdownHeadingTitle(m1[1]))) {
              h1ExplicitChapterCount++;
            }
            continue;
          }
          const m2 = line.match(/^ {0,3}##\s+(.+?)\s*$/);
          if (m2 && this.isExplicitChapterTitle(this.cleanMarkdownHeadingTitle(m2[1]))) {
            h2ExplicitChapterCount++;
          }
        }
      }
    }
    const hasNestedH2Chapters = hasTopLevelH1 && h1ExplicitChapterCount === 0 && h2ExplicitChapterCount >= 2;

    const customKeyword = (options.customKeyword || '').trim().toLowerCase();
    const matchSectionSplitLine = (line, currentChunkTitle = '') => {
      if (mode === 'custom') {
        if (!customKeyword) return null;
        const clean = line.replace(/^ {0,3}#{1,6}\s+/, '').trim();
        return clean.toLowerCase().startsWith(customKeyword) ? this.cleanMarkdownHeadingTitle(clean) : null;
      }
      if (mode === 'all_caps') {
        const clean = line.replace(/^ {0,3}#{1,6}\s+/, '').trim();
        return this.isHeadingCandidate(clean, 'p', null, '', 'all_caps') ? this.cleanMarkdownHeadingTitle(clean) : null;
      }
      if (mode === 'markdown') {
        const m12 = line.match(/^ {0,3}(#{1,2})\s+(.+?)\s*$/);
        return m12 ? this.cleanMarkdownHeadingTitle(m12[2]) : null;
      }

      // Default ('chapters_only', 'h1_only', 'smart'):
      // When the manuscript uses level-1 headings (# ), split on ^# outside code fences,
      // plus explicit ## Chapter headings when H1s are Part/Section wrappers and no H1 is a chapter.
      if (hasTopLevelH1) {
        const m1 = line.match(/^ {0,3}#\s+(.+?)\s*$/);
        if (m1) return this.cleanMarkdownHeadingTitle(m1[1]);
        if (hasNestedH2Chapters && mode !== 'h1_only') {
          const m2 = line.match(/^ {0,3}##\s+(.+?)\s*$/);
          if (m2) {
            const cand = this.cleanMarkdownHeadingTitle(m2[1]);
            const inToc = /^(?:table\s+of\s+contents|contents)\s*[:\-–—.]?\s*$/i.test(currentChunkTitle);
            if (!inToc && !this.isReferenceLikeSectionTitle(currentChunkTitle) && this.isExplicitChapterTitle(cand)) {
              return cand;
            }
          }
        }
        if (customKeyword && line.trim().toLowerCase().startsWith(customKeyword)) {
          return this.cleanMarkdownHeadingTitle(line);
        }
        return null;
      }

      // Fallback ONLY when a Markdown file has zero H1s at all (e.g., authored solely with ## Chapter 1)
      if (mode === 'h1_only') return null;
      const m2 = line.match(/^ {0,3}##\s+(.+?)\s*$/);
      if (m2) {
        const cand = this.cleanMarkdownHeadingTitle(m2[1]);
        if (this.isHeadingCandidate(cand, 'h2', null, options.customKeyword || '', mode)) {
          return cand;
        }
      }
      return null;
    };

    // Pass 2: Collect raw chunks separated only at valid non-fenced split headings
    const rawChunks = [];
    const defaultLeadTitle = sourceName
      ? sourceName.replace(/\.[^/.]+$/, '').replace(/\s*\(\d+\)\s*$/, '').replace(/[_-]+/g, ' ').trim() || 'Introduction'
      : 'Introduction';

    let currentChunk = { title: defaultLeadTitle, isLead: true, lines: [] };
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;

    for (const line of rawLines) {
      const fm = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (fm) {
        const ch = fm[1][0];
        const len = fm[1].length;
        if (!inFence) {
          inFence = true; fenceChar = ch; fenceLen = len;
        } else if (ch === fenceChar && len >= fenceLen && fm[2].trim() === '') {
          inFence = false; fenceChar = ''; fenceLen = 0;
        }
        currentChunk.lines.push(line);
        continue;
      }

      if (!inFence) {
        const splitTitle = matchSectionSplitLine(line, currentChunk.title);
        if (splitTitle) {
          rawChunks.push(currentChunk);
          currentChunk = { title: splitTitle, isLead: false, lines: [] };
          continue;
        }
      }

      currentChunk.lines.push(line);
    }
    rawChunks.push(currentChunk);

    const explicitChRegex = /^(?:chapter|chap\.?|ch\.?|part|book|act)\s+(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|[0-9ivxlcdm]+)\b/i;
    const hasExplicitChapters = rawChunks.some(ch => !ch.isLead && explicitChRegex.test(ch.title));

    const sections = [];
    let seenFirstExplicitChapter = false;
    let chapterIndex = 1;

    for (const chunk of rawChunks) {
      const cleanedMd = this.trimSectionMarkdownEdges(chunk.lines);
      if (chunk.isLead && !cleanedMd) {
        continue;
      }

      const rawSectionHtml = cleanedMd ? this.markdownToHtml(cleanedMd) : '';
      const cleanTitle = (chunk.title || defaultLeadTitle).trim();
      let classification = this.classifySectionTitle(cleanTitle, chapterIndex);
      const plainSectionHtml = rawSectionHtml || '<p></p>';

      if (explicitChRegex.test(cleanTitle)) {
        seenFirstExplicitChapter = true;
      } else if (hasExplicitChapters && !seenFirstExplicitChapter && classification.type === 'chapter') {
        // Explicit H1s before Chapter 1 (e.g. "# The 14-Day Plan") get their own Front Matter section and TOC entry!
        // Only short unheaded pre-H1 text (chunk.isLead) becomes a Title Page.
        const plainWords = plainSectionHtml.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
        const hasStructuredBlocks = /<(?:table|pre|ul|ol|h[2-6])\b/i.test(plainSectionHtml);
        const treatAsTitlePage = chunk.isLead && plainWords <= 45 && !hasStructuredBlocks;
        classification = {
          type: 'frontmatter',
          subType: treatAsTitlePage ? 'title_page' : 'introduction',
          chapterNumber: ''
        };
      } else if (hasExplicitChapters && seenFirstExplicitChapter && classification.type === 'chapter' && !explicitChRegex.test(cleanTitle)) {
        // Non-chapter H1s after the final explicit chapter become Back Matter (never misnumbered as an extra Chapter N+1)
        classification = {
          type: 'backmatter',
          subType: 'appendix',
          chapterNumber: ''
        };
      }

      const isPartDivider = classification.subType === 'part_divider';
      if (classification.type === 'chapter' && !isPartDivider) chapterIndex++;

      const isTitlePage = classification.subType === 'title_page' || cleanTitle.toLowerCase().includes('title page');
      const isToc = classification.subType === 'toc';
      const isFrontMatterSpecial = ['title_page', 'copyright', 'dedication', 'epigraph', 'toc'].includes(classification.subType);
      const formattedTitle = isPartDivider ? this.formatPartDividerTitle(cleanTitle) : cleanTitle;
      const sectionHtml = isPartDivider
        ? this.buildPartDividerHtml(cleanTitle, rawSectionHtml)
        : plainSectionHtml;

      sections.push({
        id: 'sec_' + Math.random().toString(36).substring(2, 9),
        title: isToc ? 'Table of Contents' : (chunk.isLead && isTitlePage ? 'Title Page' : formattedTitle),
        subtitle: '',
        chapterNumber: classification.chapterNumber || '',
        type: classification.type,
        subType: classification.subType || '',
        hasDropCap: classification.type === 'chapter' && !isToc && !isPartDivider,
        includeInToc: !isFrontMatterSpecial,
        pageBreakBefore: true,
        showHeader: !isTitlePage && !isToc && !isPartDivider,
        content: sectionHtml
      });
    }

    if (sections.length === 0) {
      const fullHtml = this.markdownToHtml(this.trimSectionMarkdownEdges(rawLines));
      return this.createSingleSectionFromHtml(fullHtml, sourceName);
    }

    if (typeof PressCraftState !== 'undefined' && typeof PressCraftState.formatAndLinkImportedToc === 'function') {
      sections.forEach(sec => {
        if (sec && sec.subType === 'toc') {
          PressCraftState.formatAndLinkImportedToc(sec, sections);
        }
      });
    }

    return sections;
  },

  _markedParser: null,

  getMarkedParser() {
    if (this._markedParser) return this._markedParser;

    let markedLib = null;
    if (typeof window !== 'undefined' && window.marked) {
      markedLib = window.marked;
    } else if (typeof globalThis !== 'undefined' && globalThis.marked) {
      markedLib = globalThis.marked;
    } else if (typeof require === 'function') {
      try {
        markedLib = require('../libs/marked.min.js');
      } catch (_) {
        try { markedLib = require('marked'); } catch (__) {}
      }
    }

    if (markedLib) {
      if (typeof markedLib.Marked === 'function') {
        const inst = new markedLib.Marked({ gfm: true, breaks: false });
        this._markedParser = (src) => inst.parse(src);
      } else if (typeof markedLib.parse === 'function') {
        this._markedParser = (src) => markedLib.parse(src, { gfm: true, breaks: false });
      } else if (typeof markedLib === 'function') {
        this._markedParser = (src) => markedLib(src, { gfm: true, breaks: false });
      }
    }
    return this._markedParser;
  },

  // Full GFM Markdown -> Studio/Reader/EPUB-ready HTML converter
  markdownToHtml(md) {
    const src = String(md || '').trim();
    if (!src) return '';

    const parser = this.getMarkedParser();
    let html = parser ? parser(src) : this._fallbackMarkdownToHtml(src);

    // 1. Convert standalone <p><img ...></p> into Studio responsive <figure> blocks
    html = html.replace(/<p>\s*<img\b([^>]*?)>\s*<\/p>/gi, (m, rawAttrs) => {
      const attrs = rawAttrs.replace(/\/\s*$/, '').trim();
      const srcMatch = attrs.match(/\bsrc="([^"]*)"/i);
      const altMatch = attrs.match(/\balt="([^"]*)"/i);
      const titleMatch = attrs.match(/\btitle="([^"]*)"/i);
      const imgSrc = srcMatch ? srcMatch[1] : '';
      const imgAlt = altMatch ? altMatch[1] : '';
      const capHtml = (titleMatch && titleMatch[1]) ? `<figcaption>${titleMatch[1]}</figcaption>` : '';
      return `<figure class="book-figure img-size-medium"><img src="${imgSrc}" alt="${imgAlt}"/>${capHtml}</figure>`;
    });

    // 2. Style <pre><code ...> blocks with clean classes & optional language metadata
    html = html.replace(/<pre><code(?:\s+class="language-([^"]+)")?>/gi, (m, lang) => {
      if (lang) {
        const safeLang = lang.replace(/"/g, '&quot;');
        return `<pre class="code-block" data-lang="${safeLang}"><code class="language-${safeLang}">`;
      }
      return '<pre class="code-block"><code>';
    });

    // 3. Normalize GFM task list checkboxes (- [ ] / - [x]) into valid XHTML + styled .task-list classes
    html = html.replace(/<li>(\s*(?:<p>)?\s*)<input\b([^>]*?\btype="checkbox"[^>]*?)>\s*/gi, (m, leadTags, inputAttrs) => {
      const isChecked = /\bchecked\b/i.test(inputAttrs);
      const checkedAttr = isChecked ? ' checked="checked"' : '';
      return `<li class="task-list-item">${leadTags}<input type="checkbox" class="task-checkbox" disabled="disabled"${checkedAttr}/> `;
    });
    html = html.replace(/<ul>(\s*<li class="task-list-item">)/gi, '<ul class="task-list">$1');

    // 4. Convert mid-section <hr> rules into Studio scene breaks & self-close void elements for EPUB 3 XML validity
    html = html
      .replace(/<hr\s*\/?>/gi, '<div class="scene-break">✦ ✦ ✦</div>')
      .replace(/<br\s*\/?>/gi, '<br/>')
      .replace(/<img\b([^>]*?)(?:\s*\/)?>/gi, '<img$1/>');

    return html.trim();
  },

  // Backwards-compatible alias
  simpleMarkdownToHtml(md) {
    return this.markdownToHtml(md);
  },

  // Minimal fallback only if libs/marked.min.js is unavailable
  _fallbackMarkdownToHtml(md) {
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const inline = (s) => {
      const codes = [];
      let out = String(s || '').replace(/`([^`]+)`/g, (_, c) => {
        codes.push(`<code>${esc(c)}</code>`);
        return `@@MDCODE_${codes.length - 1}@@`;
      });
      out = out
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>');
      return out.replace(/@@MDCODE_(\d+)@@/g, (_, idx) => codes[Number(idx)] || '');
    };
    const blocks = [];
    const lines = String(md || '').split(/\r?\n/);
    let i = 0;
    while (i < lines.length) {
      const fm = lines[i].match(/^ {0,3}(`{3,}|~{3,})\s*([^\s`~]*)/);
      if (fm) {
        const ch = fm[1][0];
        const len = fm[1].length;
        const lang = fm[2] || '';
        const buf = [];
        i++;
        while (i < lines.length) {
          const cm = lines[i].match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
          if (cm && cm[1][0] === ch && cm[1].length >= len && cm[2].trim() === '') { i++; break; }
          buf.push(esc(lines[i]));
          i++;
        }
        blocks.push(`<pre><code${lang ? ` class="language-${esc(lang)}"` : ''}>${buf.join('\n')}</code></pre>`);
        continue;
      }
      if (!lines[i].trim()) { i++; continue; }
      const hm = lines[i].match(/^ {0,3}(#{1,4})\s+(.+)$/);
      if (hm) {
        const lvl = hm[1].length;
        blocks.push(`<h${lvl}>${inline(hm[2].trim())}</h${lvl}>`);
        i++;
        continue;
      }
      blocks.push(`<p>${inline(lines[i].trim())}</p>`);
      i++;
    }
    return blocks.join('\n');
  }
};
