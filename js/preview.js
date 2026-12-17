/**
 * PressCraft EPUB Studio - Live Device Previewer & Multi-Device Renderer
 * Real-time Kindle Paperwhite, iPad, and Smartphone e-reader simulation.
 */

const PressCraftPreview = {
  iframeEl: null,
  containerEl: null,
  showingCover: false,
  cachedBookCss: '',

  async init() {
    this.iframeEl = document.getElementById('deviceIframe');
    this.containerEl = document.getElementById('deviceContainer');

    // Fetch and cache book stylesheet for guaranteed instantaneous styling in iframe
    try {
      const resp = await fetch('css/epub-book.css');
      if (resp.ok) {
        this.cachedBookCss = await resp.text();
      }
    } catch (e) {
      console.warn('Could not pre-fetch epub-book.css:', e);
    }

    // Device switch buttons
    document.querySelectorAll('[data-device]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-device]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const device = btn.getAttribute('data-device');
        this.setDevice(device);
      });
    });

    // Theme selector
    const themeSelect = document.getElementById('previewThemeSelect');
    if (themeSelect) {
      themeSelect.value = PressCraftState.activeTheme || 'theme-bookerly';
      themeSelect.addEventListener('change', (e) => {
        PressCraftState.activeTheme = e.target.value;
        PressCraftState.saveToStorage();
        if (typeof PressCraftEditor !== 'undefined' && PressCraftEditor.syncEditorTheme) {
          PressCraftEditor.syncEditorTheme();
        }
        this.update();
      });
    }

    // Color mode buttons
    const activeColorMode = PressCraftState.activeColorMode || 'mode-warm';
    document.querySelectorAll('.color-mode-btn').forEach(btn => {
      const mode = btn.getAttribute('data-mode');
      btn.classList.toggle('active', mode === activeColorMode);

      btn.addEventListener('click', () => {
        document.querySelectorAll('.color-mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        PressCraftState.activeColorMode = btn.getAttribute('data-mode');
        PressCraftState.saveToStorage();
        this.update();
      });
    });

    // Paragraph style switch
    const paraSelect = document.getElementById('previewParaSelect');
    if (paraSelect) {
      paraSelect.value = PressCraftState.activeParagraphStyle || 'style-indented';
      paraSelect.addEventListener('change', (e) => {
        PressCraftState.activeParagraphStyle = e.target.value;
        PressCraftState.saveToStorage();
        this.update();
      });
    }

    // View Cover button toggle
    const viewCoverBtn = document.getElementById('previewCoverToggle');
    if (viewCoverBtn) {
      viewCoverBtn.addEventListener('click', () => {
        this.showingCover = !this.showingCover;
        viewCoverBtn.classList.toggle('active', this.showingCover);
        this.update();
      });
    }

    // Initial render
    this.update();
  },

  setDevice(device) {
    PressCraftState.activeDevice = device;
    if (!this.containerEl) return;

    this.containerEl.className = '';
    const deviceNameEl = document.getElementById('mockupDeviceName');

    if (device === 'ipad') {
      this.containerEl.className = 'device-mockup-ipad';
      if (deviceNameEl) deviceNameEl.textContent = 'iPad';
    } else if (device === 'phone') {
      this.containerEl.className = 'device-mockup-phone';
      if (deviceNameEl) deviceNameEl.textContent = 'iPhone · Mobile';
    } else {
      this.containerEl.className = 'device-mockup-kindle';
      if (deviceNameEl) deviceNameEl.textContent = 'Kindle Paperwhite';
    }
  },

  // Update iframe with current section or cover
  update() {
    if (!this.iframeEl) return;
    const doc = this.iframeEl.contentDocument || this.iframeEl.contentWindow.document;
    if (!doc) return;

    try {
      const book = PressCraftState.currentBook;
      const sec = PressCraftState.getActiveSection();
      const themeClass = PressCraftState.activeTheme || 'theme-bookerly';
      const colorModeClass = PressCraftState.activeColorMode || 'mode-warm';
      const paraStyleClass = PressCraftState.activeParagraphStyle || 'style-indented';

      // 1. If showing Cover
      if (this.showingCover) {
        doc.open();
        if (book.coverImage) {
          doc.write(`
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset="utf-8"/>
              <style>
                html, body { margin: 0; padding: 0; height: 100%; background: #000; display: flex; align-items: center; justify-content: center; overflow: hidden; }
                img { max-width: 100%; max-height: 100%; object-fit: contain; box-shadow: 0 4px 18px rgba(0,0,0,0.6); }
              </style>
            </head>
            <body>
              <img src="${book.coverImage}" alt="Book Cover"/>
            </body>
            </html>
          `);
        } else {
          doc.write(`
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset="utf-8"/>
              <style>
                html, body { margin: 0; padding: 0; height: 100%; background: #1a1e28; color: #8e9bb0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; font-family: -apple-system, sans-serif; padding: 2rem; box-sizing: border-box; }
                .cover-mock-box { border: 2px dashed #3a4459; border-radius: 8px; padding: 2.5rem 1.5rem; max-width: 260px; width: 100%; }
                h3 { color: #f0f3f8; margin: 0 0 0.5rem 0; font-size: 1.1rem; }
                p { font-size: 0.82rem; margin: 0; line-height: 1.5; }
              </style>
            </head>
            <body>
              <div class="cover-mock-box">
                <div style="font-size: 2.5rem; margin-bottom: 0.8rem;">🎨</div>
                <h3>No Cover Set</h3>
                <p>Click the Cover Thumbnail in the left sidebar to generate or upload a 1600 × 2400 cover.</p>
              </div>
            </body>
            </html>
          `);
        }
        doc.close();
        this.updateFooterMeta('Cover Page', '100%');
        return;
      }

      if (!sec) return;

      if (PressCraftState.isTocSection(sec) && book) {
        PressCraftState.syncBookTocSection(book);
      }

      // 2. Prepare Chapter Body
      let bodyHtml = sec.content || '<p></p>';

      // Strip toxic inline colors and backgrounds (from Word/Docs pastes) that cause invisible text or white boxes
      bodyHtml = this.sanitizeManuscriptHtml(bodyHtml);

      // Strip editor-only active figure highlight class so device preview looks like a real Kindle/iPad
      bodyHtml = bodyHtml.replace(/\bselected-figure\b/g, '');

      // Determine if section has its own embedded header or special layout
      const hasSpecialLayout = ['title_page', 'copyright', 'license', 'toc', 'dedication', 'epigraph', 'part_divider'].includes(sec.subType) ||
        /<div\s+class="[^"]*(frontmatter-title-page|copyright-page|license-certificate-page|book-toc-page|dedication-page|about-author-page|acknowledgments-page|part-divider-page)/i.test(bodyHtml);

      if (sec.subType === 'title_page' && !bodyHtml.includes('frontmatter-title-page')) {
        bodyHtml = `<div class="frontmatter-title-page">${bodyHtml}</div>`;
      }

      const showHeader = sec.showHeader !== false;

      if (sec.subType === 'title_page') {
        const secTitle = (sec.title || '').trim();
        const bookTitle = (PressCraftState.currentBook?.title || '').trim();
        const resolvedTitle = (secTitle && !/^title\s*page$/i.test(secTitle)) ? secTitle : (bookTitle || secTitle);
        const stripHtml = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/gi, ' ').trim();
        const esc = (s) => typeof PressCraftEpubGenerator !== 'undefined' && PressCraftEpubGenerator.escapeXml
          ? PressCraftEpubGenerator.escapeXml(s)
          : String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const titleMatch = bodyHtml.match(/<(?:h1|div)\b[^>]*class="[^"]*book-main-title[^"]*"[^>]*>([\s\S]*?)<\/(?:h1|div)>/i) ||
          bodyHtml.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
        const hasTitleHeading = !!(titleMatch && stripHtml(titleMatch[1]).length > 0);
        if (resolvedTitle && !hasTitleHeading) {
          bodyHtml = bodyHtml.replace(/<(?:h1|div)\b[^>]*class="[^"]*book-main-title[^"]*"[^>]*>[\s\S]*?<\/(?:h1|div)>/gi, '');
          bodyHtml = bodyHtml.replace(
            /(<div\b[^>]*class="[^"]*frontmatter-title-page[^"]*"[^>]*>)/i,
            `$1<h1 class="book-main-title">${esc(resolvedTitle)}</h1>`
          );
        }
        const rawAuth = String(PressCraftState.currentBook?.author || '').trim();
        const cleanAuth = /^(author(\s+name)?|unknown\s+author)$/i.test(rawAuth) ? '' : rawAuth;
        const authRe = /<(div|p)\b([^>]*class="[^"]*book-main-author[^"]*"[^>]*)>([\s\S]*?)<\/\1>/i;
        const authMatch = bodyHtml.match(authRe);
        if (authMatch) {
          const curAuth = stripHtml(authMatch[3]);
          if (/^(author(\s+name)?|unknown\s+author)$/i.test(curAuth) || (cleanAuth && !curAuth)) {
            bodyHtml = bodyHtml.replace(authRe, `<$1$2>${esc(cleanAuth)}</$1>`);
          }
        } else if (cleanAuth) {
          bodyHtml = bodyHtml.replace(/<\/div>\s*$/i, `<div class="book-main-author">${esc(cleanAuth)}</div></div>`);
        }
      }

      // For chapter sections, normalize leading headings so they match other chapters and never duplicate
      if (sec.type === 'chapter' && sec.subType !== 'part_divider') {
        bodyHtml = this.normalizeChapterHeading(bodyHtml, sec.title, showHeader, sec.chapterNumber);
      }

      if (sec.hasDropCap) {
        bodyHtml = PressCraftEpubGenerator.applyDropCapMarkup(bodyHtml);
      }

      let headerMarkup = '';
      if (showHeader && !hasSpecialLayout) {
        const title = (sec.title || '').trim();
        const rawNum = (sec.chapterNumber || '').trim();
        const numWords = '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|[0-9ivxlcdm]+)';
        const titleAlreadyNumbered = new RegExp(`^(?:chapter|chap\\.?|ch\\.?|part)\\s*(${numWords}|[:\\-–—.]|$)`, 'i').test(title);
        const shouldShowNumber = rawNum && !titleAlreadyNumbered;

        headerMarkup = `
          <div class="chapter-header">
            ${shouldShowNumber ? `<span class="chapter-number">${rawNum}</span>` : ''}
            <h1 class="chapter-title">${title}</h1>
            ${sec.subtitle ? `<div class="chapter-subtitle">${sec.subtitle}</div>` : ''}
          </div>
        `;
      }

      // Write complete document with local epub-book.css and embedded style fallback
      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8"/>
          <link rel="stylesheet" href="css/epub-book.css"/>
          ${this.cachedBookCss ? `<style id="injectedBookCss">${this.cachedBookCss}</style>` : ''}
          <link rel="preconnect" href="https://fonts.googleapis.com"/>
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin=""/>
          <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=EB+Garamond:ital,wght@0,400;0,600;1,400&family=Inter:wght@400;600;700&family=Merriweather:ital,wght@0,400;0,700;1,300&display=swap" rel="stylesheet"/>
          <style>
            /* Subtle smooth scrolling in preview */
            html { scroll-behavior: smooth; }
            body { -webkit-font-smoothing: antialiased; }
          </style>
        </head>
        <body class="${themeClass} ${colorModeClass} ${paraStyleClass}">
          <div class="chapter-container">
            ${headerMarkup}
            ${bodyHtml}
          </div>
        </body>
        </html>
      `);
      doc.close();

      // Enable interactive Table of Contents links inside Live Device Preview
      doc.addEventListener('click', (e) => {
        const link = e.target.closest && e.target.closest('a.toc-page-link, a[data-toc-sec-id], a[href^="#sec_"]');
        if (!link) return;
        const targetId = link.getAttribute('data-toc-sec-id') || (link.getAttribute('href') || '').replace(/^#/, '');
        const findQuery = link.getAttribute('data-toc-find') || '';
        if (targetId && book?.sections?.some(s => s.id === targetId)) {
          e.preventDefault();
          if (typeof PressCraftApp !== 'undefined' && typeof PressCraftApp.selectSection === 'function') {
            PressCraftApp.selectSection(targetId, findQuery);
          }
        }
      });

      if (this._pendingScrollFind) {
        const query = this._pendingScrollFind;
        this._pendingScrollFind = '';
        setTimeout(() => this.scrollToFindText(doc, query), 40);
      }

      // Update Device Footer Status
      const currentIndex = book.sections.findIndex(s => s.id === sec.id);
      const progressPercent = Math.round(((currentIndex + 1) / book.sections.length) * 100);
      this.updateFooterMeta(sec.title, `${progressPercent}%`);
    } catch (err) {
      console.error('Error updating preview iframe:', err);
    }
  },

  updateFooterMeta(sectionTitle, progress) {
    const footerTitle = document.getElementById('mockupFooterTitle');
    const footerProgress = document.getElementById('mockupFooterProgress');
    if (footerTitle) footerTitle.textContent = sectionTitle;
    if (footerProgress) footerProgress.textContent = progress;
  },

  scrollToFindText(doc, query) {
    if (!doc || !doc.body || !query) return;
    const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
    const targetNorm = norm(query);
    if (!targetNorm) return;
    const afterSep = query.includes(':') || query.includes('—') ? norm(query.split(/[:—–-]/).slice(1).join(' ')) : '';
    const blocks = doc.body.querySelectorAll('h1, h2, h3, h4, .callout, p, li, figcaption, tr');
    for (const el of blocks) {
      const txt = norm(el.textContent || '');
      if (!txt) continue;
      if (txt.includes(targetNorm) || (afterSep && afterSep.length >= 6 && txt.includes(afterSep))) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
  },

  normalizeChapterHeading(bodyHtml, title, showHeader) {
    if (!bodyHtml) return bodyHtml;

    // Pattern matching optional leading wrappers/empty paragraphs followed by h1 or h2
    const headingPattern = /^(\s*(?:<p>\s*(?:<br\s*\/?>|&nbsp;|&#160;)?\s*<\/p>|<figure\b[^>]*>[\s\S]*?<\/figure>|<div[^>]*>|\s*)*)<h([12])\b[^>]*>([\s\S]*?)<\/h\2>(\s*)/i;
    const match = bodyHtml.match(headingPattern);

    if (match) {
      const leadingEmpty = match[1];
      const headingInner = match[3];
      const headingTextClean = headingInner.replace(/<[^>]+>/g, '').replace(/&#160;|&nbsp;/gi, ' ').trim();

      const isChapterOrTitle = /^chapter\s+(?:zero|[0-9ivxlcdm]+)/i.test(headingTextClean) ||
        /^chapter\b/i.test(headingTextClean) ||
        (title && headingTextClean.toLowerCase().includes(title.toLowerCase().substring(0, 10))) ||
        (title && title.toLowerCase().includes(headingTextClean.toLowerCase().substring(0, 10)));

      if (showHeader) {
        // Official .chapter-header is already rendered above; strip duplicate body heading
        if (isChapterOrTitle) {
          return bodyHtml.replace(headingPattern, leadingEmpty);
        }
      } else {
        // showHeader is unchecked: promote this leading heading into the official styled chapter-header
        if (isChapterOrTitle) {
          const replacement = `${leadingEmpty}<div class="chapter-header"><h1 class="chapter-title">${headingInner}</h1></div>`;
          return bodyHtml.replace(headingPattern, replacement);
        }
      }
    }

    return bodyHtml;
  },

  sanitizeManuscriptHtml(html) {
    if (!html) return '';
    return html
      .replace(/style\s*=\s*(["'])([\s\S]*?)\1/gi, (match, quote, styleStr) => {
        const cleaned = styleStr
          .replace(/(?:background(?:-color)?|color)\s*:[^;]+;?/gi, '')
          .trim();
        return cleaned ? `style="${cleaned}"` : '';
      })
      .replace(/<font\b[^>]*face=(["'])([^"']+)\1[^>]*>([\s\S]*?)<\/font>/gi, '<span style="font-family: $2;">$3</span>')
      .replace(/<font\b[^>]*>/gi, '')
      .replace(/<\/font>/gi, '');
  }
};
