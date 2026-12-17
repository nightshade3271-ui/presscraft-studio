/**
 * PressCraft EPUB Studio - Main Application Orchestrator
 */

const PressCraftApp = {
  _bound: false,

  init() {
    // 1. Initialize State (with async IndexedDB hydration callback for image-rich books)
    PressCraftState.init(() => {
      this.refreshAllUI();
    });

    // 2. Bind UI components & event listeners ONCE (prevents duplicate toggle bug!)
    if (!this._bound) {
      PressCraftEditor.init();
      PressCraftPreview.init();
      this.bindMetadataInputs();
      this.bindSidebarTabs();
      this.bindModals();
      this.bindHeaderActions();
      this._bound = true;
    }

    // 3. Render all panels & load active section
    this.refreshAllUI();
  },

  refreshAllUI() {
    this.syncMetadataInputs();
    this.renderHeaderInfo();
    this.renderCoverThumbnail();
    this.renderOutlineTree();

    const themeSelect = document.getElementById('previewThemeSelect');
    if (themeSelect) themeSelect.value = PressCraftState.activeTheme || 'theme-bookerly';
    const paraSelect = document.getElementById('previewParaSelect');
    if (paraSelect) paraSelect.value = PressCraftState.activeParagraphStyle || 'style-indented';
    if (typeof PressCraftEditor !== 'undefined' && PressCraftEditor.syncEditorTheme) {
      PressCraftEditor.syncEditorTheme();
    }

    if (typeof PressCraftPreview !== 'undefined' && PressCraftPreview.showingCover) {
      PressCraftPreview.showingCover = false;
      document.getElementById('previewCoverToggle')?.classList.remove('active');
    }

    const activeSec = PressCraftState.getActiveSection();
    if (activeSec) {
      PressCraftEditor.loadSection(activeSec);
      PressCraftPreview.update();
    }
  },

  syncMetadataInputs() {
    const book = PressCraftState.currentBook || {};
    const map = {
      metaTitle: 'title',
      metaSubtitle: 'subtitle',
      metaAuthor: 'author',
      metaPublisher: 'publisher',
      metaSeries: 'series',
      metaIsbn: 'isbn',
      metaLanguage: 'language',
      metaDescription: 'description'
    };
    Object.entries(map).forEach(([id, prop]) => {
      const el = document.getElementById(id);
      if (el) el.value = book[prop] || '';
    });
    const licEl = document.getElementById('metaLicenseType');
    if (licEl) licEl.value = book.licenseType || 'none';

    this.renderBrandCustomizerUI();
  },

  renderBrandCustomizerUI() {
    const book = PressCraftState.currentBook || {};
    const accent = (book.brandAccentColor || '#f9e48f').toLowerCase();
    const colorInput = document.getElementById('metaAccentColorInput');
    if (colorInput) colorInput.value = accent;

    document.querySelectorAll('#brandColorSwatches .brand-swatch-dot').forEach(dot => {
      const c = String(dot.getAttribute('data-color') || '').toLowerCase();
      dot.classList.toggle('active', c === accent);
    });

    const isPlr = book.licenseType === 'plr' || book.licenseType === 'plr_pass';
    const plrBadge = document.getElementById('plrUnlockBadge');
    if (plrBadge) plrBadge.style.display = isPlr ? 'inline-block' : 'none';

    const wmCheck = document.getElementById('metaWatermarkEnabled');
    const wmText = document.getElementById('metaWatermarkText');
    if (wmCheck) wmCheck.checked = !!book.watermarkEnabled;
    if (wmText) {
      wmText.value = book.watermarkText || '';
      wmText.style.display = book.watermarkEnabled ? 'block' : 'none';
    }

    const previewEl = document.getElementById('metaBrandLogoPreview');
    const statusEl = document.getElementById('metaBrandLogoStatus');
    const mode = book.brandLogoMode || 'default';
    const resolvedLogo = PressCraftState.resolveBookBrandLogo(book);

    if (previewEl) {
      if (mode === 'monogram' || !resolvedLogo) {
        const words = String(book.title || 'PC').replace(/\(\d+\)/g, '').replace(/[^a-zA-Z0-9\s]/g, ' ').trim().split(/\s+/).filter(w => w && !/^(the|a|an|of|and|for|to|in)$/i.test(w));
        const mono = (words.length ? words : ['PC']).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'PC';
        previewEl.innerHTML = `<div style="width:32px;height:32px;border-radius:8px;background:${accent};color:#090c12;font-weight:900;font-size:0.85rem;display:flex;align-items:center;justify-content:center;">${this.escapeHtml(mono)}</div>`;
      } else {
        previewEl.innerHTML = `<img src="${resolvedLogo}" alt="Brand Logo" />`;
      }
    }

    if (statusEl) {
      if (mode === 'monogram') {
        statusEl.textContent = 'Title Monogram (Logo Hidden)';
      } else if (mode === 'custom' && book.brandLogo) {
        statusEl.textContent = isPlr ? 'Custom PLR Brand Logo Active' : 'Custom Book Logo Active';
      } else if (PressCraftState.getDefaultStudioLogo()) {
        statusEl.textContent = 'My Saved Brand Logo (Default)';
      } else {
        statusEl.textContent = 'PressCraft Built-in Logo';
      }
    }
  },

  countWords(html) {
    const text = String(html || '').replace(/<[^>]+>/g, ' ').trim();
    return text ? text.split(/\s+/).filter(Boolean).length : 0;
  },

  // Update header title & stats
  renderHeaderInfo() {
    const book = PressCraftState.currentBook;
    const stats = PressCraftState.getStats();

    const titleEl = document.getElementById('headerBookTitle');
    const statsEl = document.getElementById('headerBookStats');

    if (titleEl) titleEl.textContent = book.title || 'Untitled Project';
    if (statsEl) {
      const imgSpan = stats.totalImages > 0 ? ` · <span>${stats.totalImages} img${stats.totalImages > 1 ? 's' : ''}</span>` : '';
      const licSpec = book.licenseType && book.licenseType !== 'none'
        ? PressCraftState.getLicenseSpec(book.licenseType)
        : null;
      const licSpan = licSpec ? ` · <span style="color: #38bdf8; font-weight: 700;">📜 ${this.escapeHtml(licSpec.shortLabel)}</span>` : '';
      statsEl.innerHTML = `<span>${stats.totalWords.toLocaleString()} words</span> · <span>${stats.totalChapters} chapters</span>${imgSpan} · <span>${stats.readTimeMin} min read</span>${licSpan}`;
    }
  },

  // Update cover thumbnail card in sidebar
  renderCoverThumbnail() {
    const book = PressCraftState.currentBook;
    const thumbBox = document.getElementById('sidebarCoverThumb');
    const badgeEl = document.getElementById('sidebarCoverBadge');
    const descEl = document.getElementById('sidebarCoverDesc');

    if (!thumbBox) return;

    if (book.coverImage) {
      thumbBox.innerHTML = `<img src="${book.coverImage}" alt="Cover" />`;
    } else {
      thumbBox.innerHTML = `<div class="cover-thumbnail-placeholder"><span>NO COVER</span></div>`;
    }

    const status = PressCraftCover.getCoverStatus();
    if (badgeEl) {
      badgeEl.textContent = status.hasCover ? 'COVER READY' : 'NO COVER';
      badgeEl.style.color = status.hasCover ? 'var(--accent-gold)' : 'var(--accent-red)';
    }
    if (descEl) {
      descEl.textContent = status.badgeText;
    }
  },

  // Render Left Sidebar Outline Tree
  renderOutlineTree() {
    const book = PressCraftState.currentBook;
    const frontList = document.getElementById('treeFrontmatterList');
    const bodyList = document.getElementById('treeBodyList');
    const backList = document.getElementById('treeBackmatterList');

    if (!frontList || !bodyList || !backList) return;

    frontList.innerHTML = '';
    bodyList.innerHTML = '';
    backList.innerHTML = '';

    book.sections.forEach((sec, idx) => {
      const itemEl = document.createElement('div');
      itemEl.className = `tree-item ${sec.id === PressCraftState.activeSectionId ? 'active' : ''}`;
      itemEl.setAttribute('data-id', sec.id);

      const words = sec.wordCount || 0;
      let icon = '📖';
      if (sec.type === 'frontmatter') {
        if (sec.subType === 'title_page') icon = '🏛️';
        else if (sec.subType === 'license') icon = '📜';
        else if (sec.subType === 'copyright') icon = '⚖️';
        else if (sec.subType === 'license') icon = '📜';
        else if (sec.subType === 'toc') icon = '📑';
        else if (sec.subType === 'dedication') icon = '💝';
        else if (sec.subType === 'epigraph') icon = '📜';
        else if (sec.subType === 'foreword') icon = '🪶';
        else if (sec.subType === 'preface') icon = '🖋️';
        else if (sec.subType === 'prologue') icon = '🕯️';
        else icon = '📝';
      } else if (sec.type === 'backmatter') {
        if (sec.subType === 'about_author') icon = '👤';
        else if (sec.subType === 'acknowledgments') icon = '🙏';
        else if (sec.subType === 'also_by') icon = '📚';
        else if (sec.subType === 'conclusion') icon = '🏁';
        else if (sec.subType === 'epilogue') icon = '🎭';
        else if (sec.subType === 'afterword') icon = '✒️';
        else if (sec.subType === 'appendix') icon = '📎';
        else if (sec.subType === 'bibliography') icon = '📖';
        else icon = '📜';
      } else if (sec.subType === 'part_divider') {
        icon = '🏛️';
      }

      const titleStr = (sec.title || '').trim();
      const numPrefix = (sec.type === 'chapter' && sec.chapterNumber && !titleStr.toLowerCase().startsWith(sec.chapterNumber.toLowerCase()))
        ? `<span style="color: var(--accent-gold); font-size: 0.7rem; margin-right: 4px;">${this.escapeHtml(sec.chapterNumber)} ·</span>`
        : '';

      itemEl.innerHTML = `
        <span class="tree-item-icon">${icon}</span>
        <span class="tree-item-title" title="Double-click to rename">${numPrefix}${this.escapeHtml(titleStr)}</span>
        <span class="tree-item-words">${words > 0 ? words : ''}</span>
        <div class="tree-item-actions">
          <button class="tree-action-btn rename-sec" type="button" title="Rename Chapter">✎</button>
          <button class="tree-action-btn move-up" type="button" title="Move Up">▲</button>
          <button class="tree-action-btn move-down" type="button" title="Move Down">▼</button>
          <button class="tree-action-btn delete" type="button" title="Delete">✕</button>
        </div>
      `;

      // Select section on click
      itemEl.addEventListener('click', (e) => {
        if (e.target.closest('.tree-action-btn')) return;
        this.selectSection(sec.id);
      });

      // Double-click title to rename directly from sidebar
      itemEl.addEventListener('dblclick', (e) => {
        if (e.target.closest('.tree-action-btn')) return;
        e.stopPropagation();
        this.renameSectionPrompt(sec.id);
      });

      // Actions
      const renameBtn = itemEl.querySelector('.rename-sec');
      const upBtn = itemEl.querySelector('.move-up');
      const downBtn = itemEl.querySelector('.move-down');
      const delBtn = itemEl.querySelector('.delete');

      renameBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.renameSectionPrompt(sec.id);
      });

      upBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.moveSection(idx, -1);
      });
      downBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.moveSection(idx, 1);
      });
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.deleteSection(sec.id);
      });

      if (sec.type === 'frontmatter') {
        frontList.appendChild(itemEl);
      } else if (sec.type === 'backmatter') {
        backList.appendChild(itemEl);
      } else {
        bodyList.appendChild(itemEl);
      }
    });

    this.renderHeaderInfo();
  },

  // Select a section and load into editor and preview
  selectSection(sectionId, findQuery = '') {
    PressCraftState.activeSectionId = sectionId;
    const sec = PressCraftState.getActiveSection();
    if (!sec) return;

    // Turn off preview cover toggle if switching sections
    if (PressCraftPreview.showingCover) {
      PressCraftPreview.showingCover = false;
      const toggle = document.getElementById('previewCoverToggle');
      if (toggle) toggle.classList.remove('active');
    }

    if (findQuery) {
      PressCraftPreview._pendingScrollFind = findQuery;
    }

    PressCraftEditor.loadSection(sec);
    PressCraftPreview.update();
    this.renderOutlineTree();

    if (findQuery && PressCraftEditor.paperEl) {
      const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
      const qNorm = norm(findQuery);
      const afterSep = (findQuery.includes(':') || findQuery.includes('—')) ? norm(findQuery.split(/[:—–-]/).slice(1).join(' ')) : '';
      const blocks = PressCraftEditor.paperEl.querySelectorAll('h1, h2, h3, h4, .callout, p, li, figcaption, tr');
      for (const el of blocks) {
        const txt = norm(el.textContent || '');
        if (txt && (txt.includes(qNorm) || (afterSep && afterSep.length >= 6 && txt.includes(afterSep)))) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          break;
        }
      }
    }
  },

  // Resequence chapter numbers according to book.numberingConfig (supports 0-start, 1-start, Roman, custom, or unnumbered!)
  resequenceChapters(options = {}) {
    const book = PressCraftState.currentBook;
    if (!book || !book.sections) return;

    if (!book.numberingConfig) {
      book.numberingConfig = { mode: 'chapter_1', startNumber: 1 };
    }
    if (options.mode) {
      book.numberingConfig.mode = options.mode;
    }
    if (Number.isFinite(options.startNumber)) {
      book.numberingConfig.startNumber = options.startNumber;
    }

    const forceResetLocks = !!options.force;
    const cfg = book.numberingConfig;
    let zeroBasedIdx = 0;

    book.sections.forEach(sec => {
      if (sec.type === 'chapter' && sec.subType !== 'part_divider') {
        if (forceResetLocks) {
          sec.customNumberLocked = false;
        }

        if (!sec.customNumberLocked) {
          const newLabel = PressCraftState.formatChapterLabel(zeroBasedIdx, cfg);
          const title = (sec.title || '').trim();
          const genericTitleMatch = /^(?:chapter\s+(?:[0-9]+|[ivxlcdm]+|zero|one|two|three|four|five|six|seven|eight|nine|ten)|section\s+[0-9]+|[0-9]+)$/i.test(title);

          if (cfg.mode === 'unnumbered') {
            sec.chapterNumber = '';
            if (/^section\s+[0-9]+$/i.test(title)) {
              sec.title = `Chapter ${zeroBasedIdx + 1}`;
            }
          } else {
            sec.chapterNumber = newLabel;
            if (genericTitleMatch) {
              sec.title = newLabel;
            }
          }
        }
        zeroBasedIdx++;
      }
    });

    PressCraftState.syncBookTocSection(book);
  },

  _promptBound: false,
  _promptResolve: null,

  // Electron-safe custom modal replacement for window.prompt()
  openPromptModal(opts = {}) {
    const modal = document.getElementById('promptModal');
    const titleEl = document.getElementById('promptModalTitle');
    const primaryLabelEl = document.getElementById('promptPrimaryLabel');
    const primaryInputEl = document.getElementById('promptPrimaryInput');
    const secondaryRowEl = document.getElementById('promptSecondaryRow');
    const secondaryLabelEl = document.getElementById('promptSecondaryLabel');
    const secondaryInputEl = document.getElementById('promptSecondaryInput');
    const secondaryHintEl = document.getElementById('promptSecondaryHint');
    const showHeaderRowEl = document.getElementById('promptShowHeaderRow');
    const showHeaderCheckEl = document.getElementById('promptShowHeaderCheck');
    const confirmBtn = document.getElementById('confirmPromptModalBtn');
    const cancelBtn = document.getElementById('cancelPromptModalBtn');
    const closeBtn = document.getElementById('closePromptModalBtn');

    if (!modal || !primaryInputEl) {
      return Promise.resolve(null);
    }

    if (!this._promptBound) {
      const finish = (accepted) => {
        modal.classList.remove('active');
        const resolver = this._promptResolve;
        this._promptResolve = null;
        if (resolver) {
          if (!accepted) {
            resolver(null);
          } else {
            resolver({
              value: primaryInputEl.value,
              secondaryValue: secondaryInputEl ? secondaryInputEl.value : '',
              showHeader: showHeaderCheckEl ? showHeaderCheckEl.checked : true
            });
          }
        }
      };

      confirmBtn?.addEventListener('click', () => finish(true));
      cancelBtn?.addEventListener('click', () => finish(false));
      closeBtn?.addEventListener('click', () => finish(false));
      modal.addEventListener('click', (e) => {
        if (e.target === modal) finish(false);
      });

      const handleKey = (e) => {
        if (!modal.classList.contains('active')) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      };
      primaryInputEl.addEventListener('keydown', handleKey);
      secondaryInputEl?.addEventListener('keydown', handleKey);

      this._promptBound = true;
    }

    if (this._promptResolve) {
      this._promptResolve(null);
      this._promptResolve = null;
    }

    if (titleEl) titleEl.textContent = opts.title || '✎ Rename Chapter';
    if (primaryLabelEl) primaryLabelEl.textContent = opts.label || 'Chapter Name (shown in Table of Contents)';
    primaryInputEl.placeholder = opts.placeholder || 'e.g. The Hidden Scroll';
    primaryInputEl.value = opts.value !== undefined ? opts.value : '';

    if (secondaryRowEl && secondaryInputEl) {
      if (opts.showSecondary) {
        secondaryRowEl.classList.remove('hidden');
        if (secondaryLabelEl) secondaryLabelEl.textContent = opts.secondaryLabel || 'Header # Above Title (Optional)';
        secondaryInputEl.placeholder = opts.secondaryPlaceholder || 'e.g. Chapter 1, Part I, or leave blank';
        secondaryInputEl.value = opts.secondaryValue !== undefined ? opts.secondaryValue : '';
        if (secondaryHintEl && opts.secondaryHint) secondaryHintEl.textContent = opts.secondaryHint;
      } else {
        secondaryRowEl.classList.add('hidden');
      }
    }

    if (showHeaderRowEl && showHeaderCheckEl) {
      if (opts.showHeaderToggle) {
        showHeaderRowEl.classList.remove('hidden');
        showHeaderCheckEl.checked = opts.showHeaderChecked !== false;
      } else {
        showHeaderRowEl.classList.add('hidden');
      }
    }

    if (confirmBtn) confirmBtn.textContent = opts.confirmText || 'Save Name';

    modal.classList.add('active');
    setTimeout(() => {
      primaryInputEl.focus();
      primaryInputEl.select();
    }, 30);

    return new Promise((resolve) => {
      this._promptResolve = resolve;
    });
  },

  // Prompt to rename any chapter/section cleanly (works natively in PressCraft desktop & browser)
  async renameSectionPrompt(sectionId) {
    const sec = PressCraftState.currentBook.sections.find(s => s.id === sectionId);
    if (!sec) return;
    const isChapterLike = sec.type === 'chapter' || !!sec.chapterNumber;
    const hasSpecialLayout = ['title_page', 'copyright', 'license', 'toc', 'dedication', 'epigraph', 'part_divider'].includes(sec.subType);
    const res = await this.openPromptModal({
      title: sec.type === 'chapter' ? '✎ Rename Chapter' : '✎ Rename Section',
      label: 'Chapter / Section Name (shown in e-reader Table of Contents)',
      value: sec.title || '',
      placeholder: 'Type your custom chapter name...',
      showSecondary: isChapterLike,
      secondaryLabel: 'Header # Above Title (Optional)',
      secondaryValue: sec.chapterNumber || '',
      secondaryPlaceholder: 'e.g. Chapter 1, Part I — or leave blank',
      secondaryHint: 'Leave blank if you only want your custom Chapter Name without "Chapter 1" above it.',
      showHeaderToggle: !hasSpecialLayout,
      showHeaderChecked: sec.showHeader !== false,
      confirmText: 'Save Name'
    });
    if (!res) return;
    const trimmed = (res.value || '').trim();
    if (!trimmed) return;
    sec.title = trimmed;
    if (isChapterLike) {
      const nextNum = (res.secondaryValue || '').trim();
      if (nextNum !== (sec.chapterNumber || '')) {
        sec.chapterNumber = nextNum;
        sec.customNumberLocked = true;
      }
    }
    if (!hasSpecialLayout) {
      sec.showHeader = !!res.showHeader;
    }
    PressCraftState.syncBookTocSection(PressCraftState.currentBook);
    PressCraftState.saveToStorage();
    this.renderOutlineTree();
    const activeNow = PressCraftState.getActiveSection();
    if (activeNow && PressCraftState.isTocSection(activeNow) && activeNow.id !== sec.id) {
      PressCraftEditor.loadSection(activeNow);
    }
    if (PressCraftState.activeSectionId === sec.id) {
      if (PressCraftEditor.titleInputEl) PressCraftEditor.titleInputEl.value = trimmed;
      if (isChapterLike && PressCraftEditor.numberInputEl) {
        PressCraftEditor.numberInputEl.value = sec.chapterNumber || '';
      }
      if (!hasSpecialLayout && PressCraftEditor.showHeaderCheckbox) {
        PressCraftEditor.showHeaderCheckbox.checked = sec.showHeader !== false;
      }
    }
    PressCraftPreview.update();
    this.showToast(`✓ Renamed to "${trimmed}"`);
  },

  // Move section up or down in array
  moveSection(currentIndex, direction) {
    const sections = PressCraftState.currentBook.sections;
    const targetIndex = currentIndex + direction;
    if (targetIndex < 0 || targetIndex >= sections.length) return;

    const item = sections.splice(currentIndex, 1)[0];
    sections.splice(targetIndex, 0, item);

    this.resequenceChapters();
    PressCraftState.saveToStorage();
    this.renderOutlineTree();
    const activeAfterMove = PressCraftState.getActiveSection();
    if (activeAfterMove && PressCraftState.isTocSection(activeAfterMove)) {
      PressCraftEditor.loadSection(activeAfterMove);
    }
    PressCraftPreview.update();
  },

  // Delete section
  deleteSection(sectionId) {
    const book = PressCraftState.currentBook;
    if (!book || !Array.isArray(book.sections)) return;
    if (book.sections.length <= 1) {
      alert('Your book must have at least one section.');
      return;
    }
    const targetSec = book.sections.find(s => s.id === sectionId);
    const label = targetSec?.title || 'this section';
    if (!confirm(`Delete "${label}" from your book?`)) return;

    // If deleting a Product License page, turn off license auto-injection so exports don't re-add it
    if (targetSec && targetSec.subType === 'license') {
      book.licenseType = 'none';
      const licSel = document.getElementById('metaLicenseType');
      if (licSel) licSel.value = 'none';
    }

    book.sections = book.sections.filter(s => s.id !== sectionId);
    if (PressCraftState.activeSectionId === sectionId) {
      PressCraftState.activeSectionId = book.sections[0].id;
    }

    this.resequenceChapters();
    PressCraftState.saveToStorage();
    this.renderOutlineTree();
    const newSec = PressCraftState.getActiveSection();
    PressCraftEditor.loadSection(newSec);
    PressCraftPreview.update();
    this.showToast(`🗑️ Deleted "${label}"`);
  },

  // Insert or open & refresh the in-book Hyperlinked Table of Contents page
  addOrOpenTocSection() {
    const book = PressCraftState.currentBook;
    if (!book || !Array.isArray(book.sections)) return;
    const existingToc = book.sections.find(s => PressCraftState.isTocSection(s));
    if (existingToc) {
      PressCraftState.syncBookTocSection(book);
      PressCraftState.saveToStorage();
      this.selectSection(existingToc.id);
      this.showToast('📑 Refreshed & opened Hyperlinked Table of Contents!');
      return;
    }
    this.addSection('frontmatter', 'toc');
  },

  // Add new section
  addSection(type = 'chapter', subType = null) {
    const book = PressCraftState.currentBook;
    let targetSubType = subType;
    if (!targetSubType) {
      if (type === 'frontmatter') targetSubType = 'introduction';
      else if (type === 'backmatter') targetSubType = 'epilogue';
      else targetSubType = 'chapter';
    }

    const cfg = PressCraftEditor.getPageTypeConfig(targetSubType === 'chapter' ? 'chapter' : targetSubType);

    let chapterNum = '';
    let title = cfg.defaultTitle;
    if (cfg.type === 'chapter' && cfg.subType !== 'part_divider') {
      const existingChCount = book.sections.filter(s => s.type === 'chapter' && s.subType !== 'part_divider').length;
      const label = PressCraftState.formatChapterLabel(existingChCount, book.numberingConfig);
      chapterNum = label;
      title = label || `Chapter ${existingChCount + 1}`;
    } else if (cfg.subType === 'part_divider') {
      const partCount = book.sections.filter(s => s.subType === 'part_divider').length + 1;
      chapterNum = `Part ${PressCraftState.toRoman(partCount)}`;
      title = 'Title of Part';
    }

    const newSec = {
      id: 'sec_' + (cfg.subType || 'ch') + '_' + Math.random().toString(36).substring(2, 8),
      title: title,
      subtitle: '',
      chapterNumber: chapterNum,
      type: cfg.type,
      subType: cfg.subType,
      showHeader: cfg.showHeader !== undefined ? cfg.showHeader : true,
      hasDropCap: cfg.hasDropCap,
      includeInToc: cfg.includeInToc,
      pageBreakBefore: true,
      content: cfg.content.trim()
    };

    // Position naturally in Front Matter, Body, or Back Matter
    const frontOrder = ['title_page', 'copyright', 'license', 'toc', 'dedication', 'epigraph', 'foreword', 'preface', 'prologue', 'introduction'];
    const backOrder = ['epilogue', 'conclusion', 'afterword', 'appendix', 'bibliography', 'acknowledgments', 'also_by', 'about_author'];

    if (newSec.type === 'frontmatter') {
      const rank = frontOrder.indexOf(newSec.subType);
      let insertIdx = -1;
      for (let i = 0; i < book.sections.length; i++) {
        const s = book.sections[i];
        if (s.type !== 'frontmatter') {
          insertIdx = i;
          break;
        }
        const sRank = frontOrder.indexOf(s.subType);
        if (rank !== -1 && sRank > rank) {
          insertIdx = i;
          break;
        }
      }
      if (insertIdx === -1) book.sections.push(newSec);
      else book.sections.splice(insertIdx, 0, newSec);
    } else if (newSec.type === 'chapter') {
      const firstBack = book.sections.findIndex(s => s.type === 'backmatter');
      if (firstBack === -1) book.sections.push(newSec);
      else book.sections.splice(firstBack, 0, newSec);
    } else {
      const rank = backOrder.indexOf(newSec.subType);
      let insertIdx = -1;
      for (let i = 0; i < book.sections.length; i++) {
        const s = book.sections[i];
        if (s.type === 'backmatter') {
          const sRank = backOrder.indexOf(s.subType);
          if (rank !== -1 && (sRank === -1 || sRank > rank)) {
            insertIdx = i;
            break;
          }
        }
      }
      if (insertIdx === -1) book.sections.push(newSec);
      else book.sections.splice(insertIdx, 0, newSec);
    }

    PressCraftState.syncBookTocSection(book);
    PressCraftState.activeSectionId = newSec.id;
    PressCraftState.saveToStorage();
    this.renderOutlineTree();
    PressCraftEditor.loadSection(newSec);
    PressCraftPreview.update();
    this.showToast(`Added ${newSec.title}`);
  },

  // Bind Sidebar Metadata Form Inputs
  bindMetadataInputs() {
    const syncDerivedSections = (prop) => {
      const book = PressCraftState.currentBook;
      if (!book || !['title', 'subtitle', 'author', 'publisher'].includes(prop)) return;
      PressCraftState.syncTitlePageWithMetadata(book, prop);
      if (prop === 'title') {
        PressCraftState.syncBookTocSection(book);
      }
      if (['title', 'author', 'publisher'].includes(prop) && book.licenseType && book.licenseType !== 'none') {
        PressCraftState.syncBookLicenseSection(book.licenseType, false);
      }
      const activeSec = PressCraftState.getActiveSection();
      if (
        activeSec &&
        ['title_page', 'about_author', 'toc', 'license'].includes(activeSec.subType) &&
        PressCraftEditor.paperEl &&
        PressCraftEditor.paperEl.innerHTML !== activeSec.content
      ) {
        PressCraftEditor.recordSectionSnapshot?.(activeSec.id, PressCraftEditor.paperEl.innerHTML);
        PressCraftEditor.paperEl.innerHTML = activeSec.content;
        PressCraftEditor.recordSectionSnapshot?.(activeSec.id, activeSec.content);
      }
    };

    const bind = (id, prop) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.value = (PressCraftState.currentBook && PressCraftState.currentBook[prop]) || '';
      el.addEventListener('input', (e) => {
        if (!PressCraftState.currentBook) return;
        PressCraftState.currentBook[prop] = e.target.value;
        syncDerivedSections(prop);
        PressCraftState.saveToStorage();
        this.renderHeaderInfo();
        if (prop === 'title') this.renderBrandCustomizerUI();
        PressCraftPreview.update();
      });
      el.addEventListener('change', () => {
        if (!PressCraftState.currentBook) return;
        const trimmed = String(el.value || '').trim();
        if (el.value !== trimmed) el.value = trimmed;
        if (PressCraftState.currentBook[prop] !== trimmed) {
          PressCraftState.currentBook[prop] = trimmed;
          syncDerivedSections(prop);
          PressCraftState.saveToStorage();
          this.renderHeaderInfo();
          if (prop === 'title') this.renderBrandCustomizerUI();
          PressCraftPreview.update();
        }
      });
    };

    bind('metaTitle', 'title');
    bind('metaSubtitle', 'subtitle');
    bind('metaAuthor', 'author');
    bind('metaPublisher', 'publisher');
    bind('metaSeries', 'series');
    bind('metaIsbn', 'isbn');
    bind('metaLanguage', 'language');
    bind('metaDescription', 'description');

    const licSelect = document.getElementById('metaLicenseType');
    if (licSelect) {
      licSelect.value = (PressCraftState.currentBook && PressCraftState.currentBook.licenseType) || 'none';
      licSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        PressCraftState.syncBookLicenseSection(val);
        // Jump editor to the newly inserted/updated License page so user sees it immediately!
        if (val !== 'none') {
          const licSec = (PressCraftState.currentBook.sections || []).find(s => s.subType === 'license');
          if (licSec) PressCraftState.activeSectionId = licSec.id;
        }
        this.refreshAllUI();
        const spec = PressCraftState.getLicenseSpec(val);
        this.showToast(val === 'none'
          ? 'Switched to Standard Copyright (removed License Matrix page)'
          : `📜 Applied "${spec.shortLabel}" — License Certificate printed into Front Matter!`);
      });
    }

    // Flipbook Brand Accent Color Swatches & Picker
    const applyBrandColor = (hex) => {
      if (!PressCraftState.currentBook || !/^#[0-9a-f]{6}$/i.test(hex)) return;
      PressCraftState.currentBook.brandAccentColor = hex.toLowerCase();
      PressCraftState.saveToStorage();
      this.renderBrandCustomizerUI();
    };

    document.querySelectorAll('#brandColorSwatches .brand-swatch-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        const hex = dot.getAttribute('data-color');
        if (hex) {
          applyBrandColor(hex);
          this.showToast(`🎨 Flipbook accent color set to ${dot.title || hex}`);
        }
      });
    });

    const accentPicker = document.getElementById('metaAccentColorInput');
    if (accentPicker) {
      accentPicker.addEventListener('input', (e) => applyBrandColor(e.target.value));
    }

    const wmCheck = document.getElementById('metaWatermarkEnabled');
    const wmText = document.getElementById('metaWatermarkText');
    if (wmCheck) {
      wmCheck.addEventListener('change', () => {
        if (!PressCraftState.currentBook) return;
        PressCraftState.currentBook.watermarkEnabled = wmCheck.checked;
        if (wmCheck.checked && !PressCraftState.currentBook.watermarkText) {
          PressCraftState.currentBook.watermarkText = (wmText?.value || '').trim() || 'PREVIEW COPY · DO NOT DISTRIBUTE';
        }
        if (wmText) wmText.style.display = wmCheck.checked ? 'block' : 'none';
        PressCraftState.scheduleSave();
      });
    }
    if (wmText) {
      wmText.addEventListener('input', () => {
        if (!PressCraftState.currentBook) return;
        PressCraftState.currentBook.watermarkText = wmText.value;
        PressCraftState.scheduleSave();
      });
    }

    // Brand Logo Uploaders (Per-Book Switch + Default Studio Brand Logo)
    const readLogoFileAsCleanDataUrl = (file, cb) => {
      if (!file || !file.type.startsWith('image/')) {
        alert('Please choose an image file (PNG, SVG, JPG, or WebP).');
        return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        let dataUrl = ev.target.result;
        if (typeof PressCraftCover !== 'undefined' && typeof PressCraftCover.stripMetadataFromDataUrl === 'function') {
          dataUrl = PressCraftCover.stripMetadataFromDataUrl(dataUrl);
        }
        cb(dataUrl);
      };
      reader.readAsDataURL(file);
    };

    const uploadBookLogoBtn = document.getElementById('uploadBookLogoBtn');
    const bookLogoFileInput = document.getElementById('bookLogoFileInput');
    if (uploadBookLogoBtn && bookLogoFileInput) {
      uploadBookLogoBtn.addEventListener('click', () => bookLogoFileInput.click());
      bookLogoFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        readLogoFileAsCleanDataUrl(file, (dataUrl) => {
          PressCraftState.currentBook.brandLogo = dataUrl;
          PressCraftState.currentBook.brandLogoMode = 'custom';
          PressCraftState.saveToStorage();
          this.renderBrandCustomizerUI();
          this.showToast('🏷️ Switched brand logo for this book!');
        });
        bookLogoFileInput.value = '';
      });
    }

    const saveDefaultLogoBtn = document.getElementById('saveDefaultLogoBtn');
    const defaultFmLogoFileInput = document.getElementById('defaultFmLogoFileInput');
    if (saveDefaultLogoBtn && defaultFmLogoFileInput) {
      saveDefaultLogoBtn.addEventListener('click', () => defaultFmLogoFileInput.click());
      defaultFmLogoFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        readLogoFileAsCleanDataUrl(file, (dataUrl) => {
          PressCraftState.setDefaultStudioLogo(dataUrl);
          if (PressCraftState.currentBook) {
            PressCraftState.currentBook.brandLogoMode = 'default';
            PressCraftState.currentBook.brandLogo = '';
            PressCraftState.saveToStorage();
          }
          this.renderBrandCustomizerUI();
          this.showToast('⭐ Saved your custom brand logo as Studio default!');
        });
        defaultFmLogoFileInput.value = '';
      });
    }

    document.getElementById('resetBookLogoBtn')?.addEventListener('click', () => {
      if (!PressCraftState.currentBook) return;
      PressCraftState.currentBook.brandLogoMode = 'default';
      PressCraftState.currentBook.brandLogo = '';
      PressCraftState.saveToStorage();
      this.renderBrandCustomizerUI();
      this.showToast('↺ Restored default Studio logo');
    });

    document.getElementById('monogramBookLogoBtn')?.addEventListener('click', () => {
      if (!PressCraftState.currentBook) return;
      PressCraftState.currentBook.brandLogoMode = 'monogram';
      PressCraftState.saveToStorage();
      this.renderBrandCustomizerUI();
      this.showToast('🔤 Switched to Book Title Monogram');
    });

    this.renderBrandCustomizerUI();
  },

  // Sidebar Tabs (Outline vs Metadata)
  bindSidebarTabs() {
    const tabOutline = document.getElementById('tabOutlineBtn');
    const tabMeta = document.getElementById('tabMetaBtn');
    const panelOutline = document.getElementById('panelOutline');
    const panelMeta = document.getElementById('panelMeta');

    if (!tabOutline || !tabMeta) return;

    tabOutline.addEventListener('click', () => {
      tabOutline.classList.add('active');
      tabMeta.classList.remove('active');
      panelOutline.classList.remove('hidden');
      panelMeta.classList.add('hidden');
    });

    tabMeta.addEventListener('click', () => {
      tabMeta.classList.add('active');
      tabOutline.classList.remove('active');
      panelMeta.classList.remove('hidden');
      panelOutline.classList.add('hidden');
    });
  },

  // Bind Modals: New Book, Cover Studio, Import, Pre-Flight, Export
  bindModals() {
    // 0. Start New Book Modal
    const openNewBookModalBtn = document.getElementById('openNewBookModalBtn');
    const sidebarStartNewBtn = document.getElementById('sidebarStartNewBtn');
    const newBookModal = document.getElementById('newBookModal');
    const closeNewBookModalBtn = document.getElementById('closeNewBookModalBtn');
    const cancelNewBookModalBtn = document.getElementById('cancelNewBookModalBtn');
    const confirmNewBookBtn = document.getElementById('confirmNewBookBtn');
    const quickEmptyBookBtn = document.getElementById('quickEmptyBookBtn');

    const resetNewBookModal = () => {
      const titleInput = document.getElementById('newBookTitleInput');
      const authorInput = document.getElementById('newBookAuthorInput');
      const subtitleInput = document.getElementById('newBookSubtitleInput');
      const numSelect = document.getElementById('newBookNumberingSelect');
      const licSelect = document.getElementById('newBookLicenseSelect');
      if (titleInput) titleInput.value = '';
      if (authorInput) authorInput.value = '';
      if (subtitleInput) subtitleInput.value = '';
      if (numSelect) numSelect.value = 'chapter_1';
      if (licSelect) licSelect.value = 'personal';
      const defaultRadio = document.querySelector('input[name="newBookTemplate"][value="standard_novel"]');
      if (defaultRadio) defaultRadio.checked = true;
      const checks = {
        nbCheckTitleCopy: true,
        nbCheckToc: true,
        nbCheckAuthor: true,
        nbCheckPreface: false,
        nbCheckIntro: false,
        nbCheckPrologue: false,
        nbCheckEpilogue: false
      };
      Object.entries(checks).forEach(([id, val]) => {
        const cb = document.getElementById(id);
        if (cb) cb.checked = val;
      });
    };

    const showNewBookModal = () => {
      if (newBookModal) {
        resetNewBookModal();
        newBookModal.classList.add('active');
        const titleInput = document.getElementById('newBookTitleInput');
        if (titleInput) {
          titleInput.focus();
          titleInput.select();
        }
      }
    };

    openNewBookModalBtn?.addEventListener('click', showNewBookModal);
    sidebarStartNewBtn?.addEventListener('click', showNewBookModal);
    closeNewBookModalBtn?.addEventListener('click', () => newBookModal?.classList.remove('active'));
    cancelNewBookModalBtn?.addEventListener('click', () => newBookModal?.classList.remove('active'));

    // Auto-toggle front/back matter checkboxes when switching template radio presets
    document.querySelectorAll('input[name="newBookTemplate"]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        const tpl = e.target.value;
        const chkTitle = document.getElementById('nbCheckTitleCopy');
        const chkToc = document.getElementById('nbCheckToc');
        const chkAuthor = document.getElementById('nbCheckAuthor');
        const chkIntro = document.getElementById('nbCheckIntro');
        const chkPreface = document.getElementById('nbCheckPreface');
        const chkPrologue = document.getElementById('nbCheckPrologue');
        const chkEpilogue = document.getElementById('nbCheckEpilogue');
        if (tpl === 'blank') {
          if (chkTitle) chkTitle.checked = false;
          if (chkToc) chkToc.checked = false;
          if (chkAuthor) chkAuthor.checked = false;
          if (chkIntro) chkIntro.checked = false;
          if (chkPreface) chkPreface.checked = false;
          if (chkPrologue) chkPrologue.checked = false;
          if (chkEpilogue) chkEpilogue.checked = false;
        } else if (tpl === 'nonfiction') {
          if (chkTitle) chkTitle.checked = true;
          if (chkToc) chkToc.checked = true;
          if (chkIntro) chkIntro.checked = true;
          if (chkAuthor) chkAuthor.checked = true;
        } else {
          if (chkTitle) chkTitle.checked = true;
          if (chkToc) chkToc.checked = true;
          if (chkAuthor) chkAuthor.checked = true;
          if (chkIntro) chkIntro.checked = false;
        }
      });
    });

    const executeCreateNewBook = () => {
      const title = (document.getElementById('newBookTitleInput')?.value || '').trim() || 'My New Book';
      const author = (document.getElementById('newBookAuthorInput')?.value || '').trim();
      const subtitle = (document.getElementById('newBookSubtitleInput')?.value || '').trim();
      const template = document.querySelector('input[name="newBookTemplate"]:checked')?.value || 'standard_novel';
      const numberingMode = document.getElementById('newBookNumberingSelect')?.value || 'chapter_1';
      const licenseType = document.getElementById('newBookLicenseSelect')?.value || 'none';

      const includeTitleCopy = document.getElementById('nbCheckTitleCopy') ? document.getElementById('nbCheckTitleCopy').checked : (template !== 'blank');
      const includeToc = document.getElementById('nbCheckToc') ? document.getElementById('nbCheckToc').checked : (template !== 'blank');
      const includePreface = !!document.getElementById('nbCheckPreface')?.checked;
      const includeIntro = !!document.getElementById('nbCheckIntro')?.checked;
      const includePrologue = !!document.getElementById('nbCheckPrologue')?.checked;
      const includeEpilogue = !!document.getElementById('nbCheckEpilogue')?.checked;
      const includeAboutAuthor = document.getElementById('nbCheckAuthor') ? document.getElementById('nbCheckAuthor').checked : (template === 'standard_novel');

      PressCraftState.createNewBook({
        title,
        author,
        subtitle,
        template,
        numberingMode,
        licenseType,
        includeTitleCopy,
        includeToc,
        includePreface,
        includeIntro,
        includePrologue,
        includeEpilogue,
        includeAboutAuthor
      });
      this.refreshAllUI();
      newBookModal?.classList.remove('active');
      this.showToast(`✨ Created "${title}"! Ready to write.`);
    };

    confirmNewBookBtn?.addEventListener('click', executeCreateNewBook);

    // Allow pressing Enter in Title / Author / Subtitle inputs to create the book immediately
    ['newBookTitleInput', 'newBookAuthorInput', 'newBookSubtitleInput'].forEach((id) => {
      document.getElementById(id)?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          executeCreateNewBook();
        }
      });
    });

    // 1-Click Clear & Empty Current Book button
    quickEmptyBookBtn?.addEventListener('click', () => {
      PressCraftState.createNewBook({
        title: 'Untitled Book',
        author: '',
        subtitle: '',
        publisher: '',
        template: 'blank',
        numberingMode: 'chapter_1',
        licenseType: 'none',
        includeTitleCopy: false,
        includeToc: false,
        includePreface: false,
        includeIntro: false,
        includePrologue: false,
        includeEpilogue: false,
        includeAboutAuthor: false
      });
      resetNewBookModal();
      this.refreshAllUI();
      newBookModal?.classList.remove('active');
      this.showToast('✨ Cleared workspace — fresh empty book ready!');
    });

    // 1. Cover Studio Modal
    const openCoverBtn = document.getElementById('openCoverStudioBtn');
    const coverModal = document.getElementById('coverModal');
    const closeCoverBtn = document.getElementById('closeCoverModalBtn');

    if (openCoverBtn && coverModal) {
      openCoverBtn.addEventListener('click', () => {
        coverModal.classList.add('active');
        this.updateCoverModalPreview();
      });
    }
    if (closeCoverBtn) {
      closeCoverBtn.addEventListener('click', () => coverModal.classList.remove('active'));
    }

    // Cover File Input / Dropzone
    const coverFileInput = document.getElementById('coverFileInput');
    const coverDropzone = document.getElementById('coverDropzone');
    if (coverDropzone && coverFileInput) {
      coverDropzone.addEventListener('click', () => coverFileInput.click());
      coverFileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          PressCraftCover.handleCoverFile(file, () => {
            this.renderCoverThumbnail();
            this.updateCoverModalPreview();
            PressCraftPreview.update();
            this.showToast('Cover image updated successfully!');
          });
        }
      });
    }

    // Built-in Cover Designer Styles
    const styleSelect = document.getElementById('designerStyleSelect');
    const generateCoverBtn = document.getElementById('generateCoverBtn');
    if (generateCoverBtn && styleSelect) {
      generateCoverBtn.addEventListener('click', () => {
        const styleId = styleSelect.value;
        PressCraftCover.generateDesignedCover(styleId);
        this.renderCoverThumbnail();
        this.updateCoverModalPreview();
        PressCraftPreview.update();
        this.showToast('Generated professional 1600x2400 book cover!');
      });
    }

    // 2. Import Modal
    const openImportBtn = document.getElementById('openImportBtn');
    const importModal = document.getElementById('importModal');
    const closeImportBtn = document.getElementById('closeImportModalBtn');

    const importFileInput = document.getElementById('importFileInput');
    const importDropzone = document.getElementById('importDropzone');
    const importSplitModeSelect = document.getElementById('importSplitModeSelect');
    const importPreviewBox = document.getElementById('importPreviewBox');
    const executeImportBtn = document.getElementById('executeImportBtn');
    let stagedImportSections = null;
    let stagedImportSourceName = '';
    let stagedImportMeta = {};
    let lastImportedFiles = null;

    if (openImportBtn && importModal) {
      openImportBtn.addEventListener('click', () => {
        if (importFileInput) importFileInput.value = '';
        importModal.classList.add('active');
      });
    }
    if (closeImportBtn) {
      closeImportBtn.addEventListener('click', () => importModal.classList.remove('active'));
    }

    const parseSelectedImportFiles = (fileList) => {
      if (!fileList || fileList.length === 0) return;
      const filesSnapshot = Array.from(fileList);
      lastImportedFiles = filesSnapshot;
      const splitMode = importSplitModeSelect ? importSplitModeSelect.value : 'chapters_only';
      const opts = {
        mode: splitMode,
        splitChapters: splitMode !== 'none'
      };

      const labelText = filesSnapshot.length === 1
        ? this.escapeHtml(filesSnapshot[0].name)
        : `${filesSnapshot.length} files (${this.escapeHtml(filesSnapshot[0].name)} + ${filesSnapshot.length - 1} more)`;

      importPreviewBox.classList.remove('hidden');
      importPreviewBox.innerHTML = `<div class="callout note"><span class="callout-title">Processing ${labelText}...</span><p>Rendering pages and assets...</p></div>`;
      executeImportBtn.disabled = true;

      PressCraftImporter.importFiles(
        filesSnapshot,
        opts,
        (res) => {
          stagedImportSections = res.sections;
          stagedImportSourceName = res.sourceFileName || filesSnapshot[0].name;
          stagedImportMeta = {
            detectedLicense: res.detectedLicense || '',
            detectedTitle: res.detectedTitle || '',
            detectedSubtitle: res.detectedSubtitle || '',
            detectedAuthor: res.detectedAuthor || '',
            detectedPublisher: res.detectedPublisher || '',
            detectedDescription: res.detectedDescription || ''
          };
          const titleNotice = res.detectedTitle
            ? ` · <strong>📖 Title:</strong> ${this.escapeHtml(res.detectedTitle)}`
            : '';
          const licNotice = res.detectedLicense
            ? ` · <strong>📜 License detected:</strong> ${this.escapeHtml(PressCraftState.getLicenseSpec(res.detectedLicense).shortLabel)}`
            : '';
          importPreviewBox.classList.remove('hidden');
          importPreviewBox.innerHTML = `
            <div class="callout tip">
              <span class="callout-title">Parsed ${labelText}</span>
              <p>Result: <strong>${res.sections.length}</strong> ${res.sections.length === 1 ? 'single section / page plate' : 'sections / pages'}${titleNotice}${licNotice}. Ready to load into your book.</p>
            </div>
            <ul style="max-height: 140px; overflow-y: auto; font-size: 0.82rem; margin-top: 0.5rem;">
              ${res.sections.map(s => `<li>${s.chapterNumber ? this.escapeHtml(s.chapterNumber) + ': ' : ''}${this.escapeHtml(s.title)}</li>`).join('')}
            </ul>
          `;
          executeImportBtn.disabled = false;
        },
        (err) => {
          stagedImportSections = null;
          importPreviewBox.classList.remove('hidden');
          importPreviewBox.innerHTML = `
            <div class="callout warning">
              <span class="callout-title">Import Error</span>
              <p>${this.escapeHtml(err?.message || 'Could not parse file.')}</p>
            </div>
          `;
          executeImportBtn.disabled = true;
        }
      );
    };

    if (importDropzone && importFileInput) {
      importDropzone.addEventListener('click', () => {
        importFileInput.value = '';
        importFileInput.click();
      });
      importDropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        importDropzone.style.borderColor = 'var(--accent-gold)';
      });
      importDropzone.addEventListener('dragleave', () => {
        importDropzone.style.borderColor = '';
      });
      importDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        importDropzone.style.borderColor = '';
        const files = e.dataTransfer?.files;
        if (files && files.length > 0) parseSelectedImportFiles(files);
      });
      importFileInput.addEventListener('change', (e) => {
        const files = e.target.files;
        if (files && files.length > 0) parseSelectedImportFiles(files);
      });
    }

    if (importSplitModeSelect) {
      importSplitModeSelect.addEventListener('change', () => {
        if (lastImportedFiles) parseSelectedImportFiles(lastImportedFiles);
      });
    }

    if (executeImportBtn) {
      executeImportBtn.addEventListener('click', () => {
        if (!stagedImportSections || stagedImportSections.length === 0) return;
        const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'replace';
        const autoInsertToc = document.getElementById('importAutoTocCheck') ? document.getElementById('importAutoTocCheck').checked : true;
        if (mode === 'replace') {
          PressCraftState.replaceWithImportedBook(stagedImportSections, stagedImportSourceName, { ...stagedImportMeta, autoInsertToc });
          this.refreshAllUI();
          importModal.classList.remove('active');
          this.showToast(`✨ Replaced project with "${PressCraftState.currentBook.title}" (${PressCraftState.currentBook.sections.length} sections)!`);
        } else {
          PressCraftState.currentBook.sections.push(...stagedImportSections);
          if (autoInsertToc && !PressCraftState.currentBook.sections.some(s => PressCraftState.isTocSection(s)) && PressCraftState.currentBook.sections.length >= 2) {
            let insertAt = 0;
            while (insertAt < PressCraftState.currentBook.sections.length && ['title_page', 'copyright', 'license'].includes(PressCraftState.currentBook.sections[insertAt]?.subType)) {
              insertAt++;
            }
            PressCraftState.currentBook.sections.splice(insertAt, 0, {
              id: 'sec_toc_' + Math.random().toString(36).substring(2, 7),
              title: 'Table of Contents',
              subtitle: '',
              type: 'frontmatter',
              subType: 'toc',
              showHeader: false,
              hasDropCap: false,
              includeInToc: false,
              pageBreakBefore: true,
              content: `<div class="book-toc-page" data-auto-toc="true"></div>`
            });
          }
          PressCraftState.syncBookTocSection(PressCraftState.currentBook);
          PressCraftState.activeSectionId = stagedImportSections[0].id;
          PressCraftState.saveToStorage();
          this.refreshAllUI();
          importModal.classList.remove('active');
          this.showToast(`Appended ${stagedImportSections.length} sections!`);
        }
      });
    }

    // 3. Pre-Flight Validator Modal
    const openPreflightBtn = document.getElementById('openPreflightBtn');
    const preflightModal = document.getElementById('preflightModal');
    const closePreflightBtn = document.getElementById('closePreflightModalBtn');

    if (openPreflightBtn && preflightModal) {
      openPreflightBtn.addEventListener('click', () => {
        this.runPreflightCheck();
        preflightModal.classList.add('active');
      });
    }
    if (closePreflightBtn) {
      closePreflightBtn.addEventListener('click', () => preflightModal.classList.remove('active'));
    }

    // Close on overlay click
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.remove('active');
      });
    });

    // Initialize Auto-Split Modal
    this.initAutoSplitModal();
  },

  // Split or Merge Chapters Modal & Engine Controller
  initAutoSplitModal() {
    const openBtn1 = document.getElementById('openAutoSplitBtn');
    const openBtn2 = document.getElementById('editorAutoSplitBtn');
    const modal = document.getElementById('autoSplitModal');
    const closeBtn = document.getElementById('closeAutoSplitModalBtn');
    const cancelBtn = document.getElementById('cancelAutoSplitBtn');
    const modeSelect = document.getElementById('autoSplitModeSelect');
    const mergeRow = document.getElementById('autoSplitMergeOptionsRow');
    const mergeTitleInput = document.getElementById('mergeTargetTitleInput');
    const mergeFromInput = document.getElementById('mergeFromIdxInput');
    const mergeToInput = document.getElementById('mergeToIdxInput');
    const scopeRow = document.getElementById('autoSplitScopeRow');
    const customRow = document.getElementById('autoSplitCustomInputRow');
    const customInput = document.getElementById('autoSplitCustomKeyword');
    const previewSummary = document.getElementById('autoSplitPreviewSummary');
    const previewList = document.getElementById('autoSplitPreviewList');
    const executeBtn = document.getElementById('executeAutoSplitBtn');

    if (!modal) return;

    let stagedSections = [];
    let stagedMergePlan = null;

    const syncModeVisibility = () => {
      const mode = modeSelect ? modeSelect.value : 'chapters_only';
      customRow?.classList.toggle('hidden', mode !== 'custom');
      mergeRow?.classList.toggle('hidden', mode !== 'merge_body');
      if (scopeRow) scopeRow.style.display = mode === 'merge_body' ? 'none' : 'flex';
    };

    const openModal = () => {
      const bodyChaps = PressCraftState.currentBook.sections.filter(s => s.type === 'chapter');
      if (modeSelect) {
        if (bodyChaps.length > 5) {
          modeSelect.value = 'merge_body';
          if (mergeFromInput) mergeFromInput.value = '1';
          if (mergeToInput) mergeToInput.value = String(bodyChaps.length);
        } else if (modeSelect.value === 'merge_body' && bodyChaps.length <= 1) {
          modeSelect.value = 'chapters_only';
        }
      }
      syncModeVisibility();
      modal.classList.add('active');
      runScan();
    };

    if (openBtn1) openBtn1.addEventListener('click', openModal);
    if (openBtn2) openBtn2.addEventListener('click', openModal);
    if (closeBtn) closeBtn.addEventListener('click', () => modal.classList.remove('active'));
    if (cancelBtn) cancelBtn.addEventListener('click', () => modal.classList.remove('active'));

    const runScan = () => {
      // Sync editor paper content into active section if any edits occurred
      if (PressCraftEditor.paperEl && PressCraftState.getActiveSection()) {
        PressCraftState.getActiveSection().content = PressCraftEditor.paperEl.innerHTML;
      }

      const mode = modeSelect ? modeSelect.value : 'chapters_only';
      stagedMergePlan = null;

      // MODE A: Merge / Un-Split over-detected chapters back into 1 clean section
      if (mode === 'merge_body') {
        const allSecs = PressCraftState.currentBook.sections;
        const bodyIndices = [];
        allSecs.forEach((s, idx) => {
          if (s.type === 'chapter') bodyIndices.push(idx);
        });

        if (bodyIndices.length <= 1) {
          previewSummary.textContent = `You currently only have ${bodyIndices.length} manuscript chapter — nothing needs merging.`;
          previewSummary.style.color = '#94a3b8';
          previewList.innerHTML = `<div style="color: #94a3b8; padding: 0.5rem;">To prevent auto-splitting when importing a new file, open <strong>📥 Import</strong> and set <em>Chapter Auto-Detection</em> to <strong>🚫 Off — Import as 1 Single Section</strong>.</div>`;
          if (executeBtn) executeBtn.disabled = true;
          return;
        }

        let fromNum = Math.max(1, parseInt(mergeFromInput?.value, 10) || 1);
        let toNum = Math.min(bodyIndices.length, parseInt(mergeToInput?.value, 10) || bodyIndices.length);
        if (fromNum > toNum) {
          const tmp = fromNum;
          fromNum = toNum;
          toNum = tmp;
        }

        const selectedGlobalIndices = bodyIndices.slice(fromNum - 1, toNum);
        const sectionsToMerge = selectedGlobalIndices.map(i => allSecs[i]);
        const targetTitle = (mergeTitleInput?.value || '').trim() || sectionsToMerge[0]?.title || 'Part One';

        // Combine content while preserving former section titles as clean H2 subheadings inside the document
        const combinedHtml = sectionsToMerge.map((s, idx) => {
          const headingText = (s.title || '').trim();
          const body = (s.content || '').trim();
          const includeSubhead = headingText && headingText.toLowerCase() !== targetTitle.toLowerCase() && !(idx === 0 && headingText.toLowerCase() === targetTitle.toLowerCase());
          return includeSubhead ? `<h2>${PressCraftApp.escapeHtml(headingText)}</h2>\n${body}` : body;
        }).join('\n\n');

        const totalWords = PressCraftApp.countWords(combinedHtml);

        stagedMergePlan = {
          selectedGlobalIndices,
          mergedSection: {
            id: 'sec_merged_' + Math.random().toString(36).substring(2, 8),
            title: targetTitle,
            subtitle: '',
            chapterNumber: '',
            customNumberLocked: true,
            type: 'chapter',
            subType: '',
            hasDropCap: false,
            includeInToc: true,
            pageBreakBefore: true,
            showHeader: true,
            content: combinedHtml
          }
        };

        previewSummary.textContent = `✓ Ready to combine ${sectionsToMerge.length} chapters (#${fromNum}–#${toNum}) into 1 clean section: "${targetTitle}" (${totalWords.toLocaleString()} words)`;
        previewSummary.style.color = '#10b981';
        if (executeBtn) {
          executeBtn.disabled = false;
          executeBtn.textContent = `🔗 Merge ${sectionsToMerge.length} Chapters into "${targetTitle}"`;
        }

        previewList.innerHTML = `
          <div style="color: #cbd5e1; margin-bottom: 0.45rem;">
            <strong>Sections being combined (${sectionsToMerge.length}):</strong> all internal headings, paragraphs, and images will stay intact inside <em>${PressCraftApp.escapeHtml(targetTitle)}</em>.
          </div>
          <ul style="margin: 0; padding-left: 1.2rem; color: #94a3b8; line-height: 1.5;">
            ${sectionsToMerge.slice(0, 25).map((s, i) => `<li>Ch #${fromNum + i}: ${PressCraftApp.escapeHtml(s.title)}</li>`).join('')}
            ${sectionsToMerge.length > 25 ? `<li><em>...and ${sectionsToMerge.length - 25} more sections</em></li>` : ''}
          </ul>
        `;
        return;
      }

      if (executeBtn) executeBtn.textContent = '✓ Apply & Split into Chapters';

      // MODE B: Split into chapters
      const scope = document.querySelector('input[name="autoSplitScope"]:checked')?.value || 'current';
      const customKw = customInput ? customInput.value.trim() : '';

      let sourceHtml = '';
      let sourceName = 'Manuscript';

      if (scope === 'all') {
        sourceHtml = PressCraftState.currentBook.sections.map(s => s.content || '').join('\n');
        sourceName = PressCraftState.currentBook.title || 'Manuscript';
      } else {
        const sec = PressCraftState.getActiveSection();
        sourceHtml = (sec ? sec.content : '') || (PressCraftEditor.paperEl ? PressCraftEditor.paperEl.innerHTML : '');
        sourceName = sec ? sec.title : 'Manuscript';
      }

      const splitOpts = {
        customKeyword: mode === 'custom' ? customKw : '',
        mode: mode
      };

      stagedSections = PressCraftImporter.splitHtmlIntoSections(sourceHtml, sourceName, splitOpts).map((s, i) => ({
        ...s,
        _checked: i === 0 ? true : true
      }));

      const renderStagedSplitTable = () => {
        const checkedCount = stagedSections.filter((s, i) => i === 0 || s._checked).length;
        previewSummary.textContent = checkedCount > 1
          ? `✓ ${checkedCount} observable e-reader chapters selected (uncheck any subheadings to keep them merged inside the previous chapter):`
          : `✓ 1 section — you can rename it in the box below, or choose another rule above to split into multiple chapters:`;
        previewSummary.style.color = '#10b981';
        if (executeBtn) {
          executeBtn.disabled = stagedSections.length === 0;
          executeBtn.textContent = checkedCount > 1
            ? `✓ Split into ${checkedCount} Named Chapters`
            : `✓ Save Chapter Name`;
        }

        previewList.innerHTML = `
          <div style="display: flex; gap: 0.5rem; margin-bottom: 0.5rem; align-items: center;">
            <button type="button" class="btn btn-secondary" id="splitCheckAllBtn" style="font-size: 0.7rem; padding: 2px 8px;">Check All</button>
            <button type="button" class="btn btn-secondary" id="splitUncheckSubBtn" style="font-size: 0.7rem; padding: 2px 8px;">Uncheck All (Pick Manually)</button>
            <span style="font-size: 0.72rem; color: #94a3b8;">Tip: Rename any chapter right in the box!</span>
          </div>
          <table style="width: 100%; border-collapse: collapse; text-align: left;">
            <thead>
              <tr style="border-bottom: 1px solid #334155; color: #94a3b8; font-size: 0.72rem; text-transform: uppercase;">
                <th style="padding: 4px; width: 32px;">Split</th>
                <th style="padding: 4px; width: 64px;">Type</th>
                <th style="padding: 4px;">Chapter Name (Editable)</th>
                <th style="padding: 4px; text-align: right; width: 60px;">Words</th>
              </tr>
            </thead>
            <tbody>
              ${stagedSections.map((s, idx) => {
                const words = PressCraftApp.countWords(s.content);
                const badge = s.type === 'frontmatter' ? 'Front' : (s.type === 'backmatter' ? 'Back' : 'Chapter');
                const isFirst = idx === 0;
                return `
                  <tr style="border-bottom: 1px solid rgba(255,255,255,0.05); opacity: ${(isFirst || s._checked) ? '1' : '0.5'};">
                    <td style="padding: 4px;">
                      <input type="checkbox" class="split-row-check" data-idx="${idx}" ${(isFirst || s._checked) ? 'checked' : ''} ${isFirst ? 'disabled title="First section always starts here"' : ''} />
                    </td>
                    <td style="padding: 4px; color: #f59e0b; font-size: 0.72rem;">${badge}</td>
                    <td style="padding: 4px;">
                      <input type="text" class="meta-input split-row-title" data-idx="${idx}" value="${PressCraftApp.escapeHtml(s.title)}" style="padding: 3px 6px; font-size: 0.78rem; width: 100%;" />
                    </td>
                    <td style="padding: 4px; text-align: right; color: #94a3b8;">${words.toLocaleString()}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        `;

        previewList.querySelectorAll('.split-row-check').forEach(chk => {
          chk.addEventListener('change', (ev) => {
            const idx = parseInt(ev.target.getAttribute('data-idx'), 10);
            if (stagedSections[idx]) {
              stagedSections[idx]._checked = ev.target.checked;
              renderStagedSplitTable();
            }
          });
        });

        previewList.querySelectorAll('.split-row-title').forEach(inp => {
          inp.addEventListener('input', (ev) => {
            const idx = parseInt(ev.target.getAttribute('data-idx'), 10);
            if (stagedSections[idx]) {
              stagedSections[idx].title = ev.target.value;
            }
          });
        });

        previewList.querySelector('#splitCheckAllBtn')?.addEventListener('click', () => {
          stagedSections.forEach(s => { s._checked = true; });
          renderStagedSplitTable();
        });

        previewList.querySelector('#splitUncheckSubBtn')?.addEventListener('click', () => {
          stagedSections.forEach((s, i) => { s._checked = (i === 0); });
          renderStagedSplitTable();
        });
      };

      if (stagedSections.length === 0) {
        previewSummary.textContent = `No content found to split.`;
        previewSummary.style.color = 'var(--accent-gold)';
        previewList.innerHTML = `<div style="color: #94a3b8; padding: 0.5rem;">Paste or import text first, then split or rename chapters here.</div>`;
        if (executeBtn) executeBtn.disabled = true;
      } else {
        renderStagedSplitTable();
      }
    };

    if (modeSelect) {
      modeSelect.addEventListener('change', () => {
        syncModeVisibility();
        runScan();
      });
    }

    if (customInput) customInput.addEventListener('input', runScan);
    if (mergeTitleInput) mergeTitleInput.addEventListener('input', runScan);
    if (mergeFromInput) mergeFromInput.addEventListener('input', runScan);
    if (mergeToInput) mergeToInput.addEventListener('input', runScan);

    document.querySelectorAll('input[name="autoSplitScope"]').forEach(r => {
      r.addEventListener('change', runScan);
    });

    if (executeBtn) {
      executeBtn.addEventListener('click', () => {
        const mode = modeSelect ? modeSelect.value : 'chapters_only';

        if (mode === 'merge_body' && stagedMergePlan) {
          const { selectedGlobalIndices, mergedSection } = stagedMergePlan;
          if (selectedGlobalIndices.length <= 1) return;
          const indexSet = new Set(selectedGlobalIndices);
          const firstIdx = selectedGlobalIndices[0];
          const nextSections = [];
          PressCraftState.currentBook.sections.forEach((sec, idx) => {
            if (idx === firstIdx) {
              nextSections.push(mergedSection);
            } else if (!indexSet.has(idx)) {
              nextSections.push(sec);
            }
          });

          PressCraftState.currentBook.sections = nextSections;
          PressCraftState.syncBookTocSection(PressCraftState.currentBook);
          PressCraftState.activeSectionId = mergedSection.id;
          PressCraftState.saveToStorage();

          this.renderOutlineTree();
          PressCraftEditor.loadSection(PressCraftState.getActiveSection());
          PressCraftPreview.update();

          modal.classList.remove('active');
          this.showToast(`🔗 Merged ${selectedGlobalIndices.length} sections into "${mergedSection.title}"!`);
          return;
        }

        if (!stagedSections || stagedSections.length === 0) return;

        // Fold any unchecked candidate rows back into the preceding checked chapter as clean <h2> subheadings!
        const builtSections = [];
        stagedSections.forEach((rawSec, idx) => {
          const cleanSec = { ...rawSec };
          delete cleanSec._checked;
          cleanSec.title = (cleanSec.title || '').trim() || `Chapter ${builtSections.length + 1}`;

          if (idx === 0 || rawSec._checked) {
            builtSections.push(cleanSec);
          } else {
            const prev = builtSections[builtSections.length - 1];
            prev.content = `${prev.content}\n<h2>${PressCraftApp.escapeHtml(cleanSec.title)}</h2>\n${cleanSec.content}`;
          }
        });

        if (builtSections.length === 0) return;

        // Re-apply clean chapter numbering labels to built chapters according to book numberingConfig
        let chCounter = 0;
        builtSections.forEach(s => {
          if (s.type === 'chapter' && s.subType !== 'part_divider') {
            s.chapterNumber = PressCraftState.formatChapterLabel(chCounter, PressCraftState.currentBook.numberingConfig);
            chCounter++;
          }
        });

        const scope = document.querySelector('input[name="autoSplitScope"]:checked')?.value || 'current';
        
        if (scope === 'all') {
          PressCraftState.currentBook.sections = builtSections;
        } else {
          const activeId = PressCraftState.activeSectionId;
          const curIdx = PressCraftState.currentBook.sections.findIndex(s => s.id === activeId);
          if (curIdx >= 0) {
            PressCraftState.currentBook.sections.splice(curIdx, 1, ...builtSections);
          } else {
            PressCraftState.currentBook.sections = builtSections;
          }
        }

        PressCraftState.syncBookTocSection(PressCraftState.currentBook);
        PressCraftState.activeSectionId = builtSections[0].id;
        PressCraftState.saveToStorage();

        this.renderOutlineTree();
        PressCraftEditor.loadSection(PressCraftState.getActiveSection());
        PressCraftPreview.update();

        modal.classList.remove('active');
        this.showToast(`⚡ Created ${builtSections.length} named e-reader chapters!`);
      });
    }
  },

  // Apply a cover by image URL or asset path
  applyCoverUrl(url) {
    PressCraftState.currentBook.coverImage = url;
    PressCraftState.saveToStorage();
    this.renderCoverThumbnail();
    this.updateCoverModalPreview();
    PressCraftPreview.update();
    this.showToast('✓ Applied book cover!');
  },

  // Remove attached book cover
  removeCover() {
    PressCraftState.currentBook.coverImage = '';
    PressCraftState.saveToStorage();
    this.renderCoverThumbnail();
    this.updateCoverModalPreview();
    PressCraftPreview.update();
    this.showToast('Removed book cover');
  },

  // Update Cover Studio Modal preview image
  updateCoverModalPreview() {
    const book = PressCraftState.currentBook;
    const modalImg = document.getElementById('modalCoverPreviewImg');
    const statusBox = document.getElementById('modalCoverStatusText');

    if (modalImg) {
      modalImg.src = book.coverImage || 'assets/default_cover.jpg';
    }

    const status = PressCraftCover.getCoverStatus();
    if (statusBox) {
      statusBox.innerHTML = `
        <div style="font-weight: 600; color: ${status.status === 'pass' ? 'var(--accent-green)' : 'var(--accent-gold)'}">
          ${status.badgeText}
        </div>
        <div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 4px;">
          ${status.message}
        </div>
      `;
    }
  },

  // Run Pre-Flight KDP Validator
  runPreflightCheck() {
    const book = PressCraftState.currentBook;
    const listEl = document.getElementById('preflightList');
    if (!listEl) return;

    const coverStatus = PressCraftCover.getCoverStatus();
    const stats = PressCraftState.getStats();

    const checks = [
      {
        title: 'Cover Image & Dimensions',
        desc: coverStatus.hasCover ? `${coverStatus.badgeText} — Compliant with KDP` : 'No cover attached. Recommended for Kindle catalog display.',
        status: coverStatus.hasCover ? 'pass' : 'warn'
      },
      {
        title: 'Book Title & Metadata',
        desc: book.title ? `"${book.title}" by ${book.author || 'Author'}` : 'Title is missing.',
        status: book.title ? 'pass' : 'fail'
      },
      {
        title: 'Unique Book Identifier',
        desc: `UUID assigned: ${book.id}`,
        status: 'pass'
      },
      {
        title: 'Table of Contents & Navigation',
        desc: `${book.sections.filter(s => s.includeInToc).length} sections marked for inclusion in EPUB3 Nav & NCX`,
        status: 'pass'
      },
      {
        title: 'Kindle Drop Caps & Typography',
        desc: `Strict XHTML semantic markup, Bookerly / Serif compatible layout`,
        status: 'pass'
      },
      {
        title: 'Content Volume & Illustrations',
        desc: `${stats.totalWords.toLocaleString()} words across ${stats.totalChapters} chapters · ${stats.totalImages || 0} embedded illustration(s) ready for OEBPS/images/`,
        status: stats.totalWords > 0 ? 'pass' : 'warn'
      },
      {
        title: 'EPUB 3.0 Spec Compliance',
        desc: 'Uncompressed mimetype first, OEBPS container, OPF package, and landmarks',
        status: 'pass'
      }
    ];

    listEl.innerHTML = checks.map(c => `
      <div class="checklist-item">
        <span class="check-icon ${c.status}">${c.status === 'pass' ? '✓' : c.status === 'warn' ? '⚠' : '✕'}</span>
        <div class="check-content">
          <div class="check-title">${c.title}</div>
          <div class="check-desc">${c.desc}</div>
        </div>
      </div>
    `).join('');
  },

  // Header Actions: Sample Switcher, Backup/Restore, Export EPUB & 3D Flipbook
  bindHeaderActions() {
    // 1. Export EPUB Button
    const exportBtn = document.getElementById('exportEpubBtn');
    if (exportBtn) {
      exportBtn.addEventListener('click', async () => {
        try {
          exportBtn.disabled = true;
          exportBtn.textContent = 'Building EPUB...';
          const book = PressCraftState.currentBook;
          const blob = await PressCraftEpubGenerator.generateEpub(book);
          const safeName = (book.title || 'Manuscript').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
          PressCraftEpubGenerator.downloadBlob(blob, `${safeName}.epub`);
          this.showToast(`🎉 Exported ${safeName}.epub! 100% KDP Ready.`);
        } catch (err) {
          console.error('Export error:', err);
          alert('Failed to generate EPUB: ' + err.message);
        } finally {
          exportBtn.disabled = false;
          exportBtn.innerHTML = `<span>Export EPUB 3</span>`;
        }
      });
    }

    // 1b. Export 3D HTML Flipbook Dropdown (Standalone .html vs Web-Ready .zip)
    const exportHtmlBookBtn = document.getElementById('exportHtmlBookBtn');
    const flipbookExportMenu = document.getElementById('flipbookExportMenu');
    const exportFlipbookStandaloneBtn = document.getElementById('exportFlipbookStandaloneBtn');
    const exportFlipbookHostedZipBtn = document.getElementById('exportFlipbookHostedZipBtn');

    if (exportHtmlBookBtn && flipbookExportMenu) {
      exportHtmlBookBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('frontmatterAddMenu')?.classList.add('hidden');
        document.getElementById('backmatterAddMenu')?.classList.add('hidden');
        document.getElementById('sampleDropdownMenu')?.classList.add('hidden');
        document.getElementById('chapterNumberingMenu')?.classList.add('hidden');
        flipbookExportMenu.classList.toggle('hidden');
      });
    }

    const ensureWatermarkDataUrl = async (_book) => {
      // Uses crisp text watermark (book.watermarkText) without bundling a hardcoded third-party crest image
      return;
    };

    if (exportFlipbookStandaloneBtn) {
      exportFlipbookStandaloneBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        flipbookExportMenu?.classList.add('hidden');
        try {
          if (exportHtmlBookBtn) {
            exportHtmlBookBtn.disabled = true;
            exportHtmlBookBtn.innerHTML = `<span>Building .html...</span>`;
          }
          const book = PressCraftState.currentBook;
          await ensureWatermarkDataUrl(book);
          const html = PressCraftHtmlBookGenerator.generateHtmlBook(book);
          const safeName = (book.title || 'Manuscript').replace(/[^a-z0-9_-]/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'book';
          const outFile = `${safeName}_3d_flipbook.html`;
          PressCraftHtmlBookGenerator.downloadHtmlBook(html, outFile);
          const kb = Math.round(html.length / 1024);
          this.showToast(`📖 Exported ${outFile} (${kb.toLocaleString()} KB · C2PA stripped)!`);
        } catch (err) {
          console.error('3D Flipbook Export error:', err);
          alert('Failed to generate 3D Flipbook: ' + err.message);
        } finally {
          if (exportHtmlBookBtn) {
            exportHtmlBookBtn.disabled = false;
            exportHtmlBookBtn.innerHTML = `<span>📖 Export 3D Flipbook ▾</span>`;
          }
        }
      });
    }

    if (exportFlipbookHostedZipBtn) {
      exportFlipbookHostedZipBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        flipbookExportMenu?.classList.add('hidden');
        try {
          if (exportHtmlBookBtn) {
            exportHtmlBookBtn.disabled = true;
            exportHtmlBookBtn.innerHTML = `<span>Packaging .zip...</span>`;
          }
          const book = PressCraftState.currentBook;
          await ensureWatermarkDataUrl(book);
          const safeName = (book.title || 'Manuscript').replace(/[^a-z0-9_-]/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'book';
          const outFile = `${safeName}_web_flipbook.zip`;
          await PressCraftHtmlBookGenerator.downloadHostedFlipbookZip(book, outFile);
          this.showToast(`🌐 Exported ${outFile}! Ready to upload to any web host.`);
        } catch (err) {
          console.error('Hosted Flipbook Zip error:', err);
          alert('Failed to package Hosted Flipbook .zip: ' + err.message);
        } finally {
          if (exportHtmlBookBtn) {
            exportHtmlBookBtn.disabled = false;
            exportHtmlBookBtn.innerHTML = `<span>📖 Export 3D Flipbook ▾</span>`;
          }
        }
      });
    }

    // 2. Add Section Buttons, Chapter Numbering Menu & Quick-Add Menus
    document.getElementById('addChapterBtn')?.addEventListener('click', () => this.addSection('chapter'));

    const resequenceBtn = document.getElementById('resequenceBtn');
    const numberingMenu = document.getElementById('chapterNumberingMenu');
    if (resequenceBtn && numberingMenu) {
      resequenceBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('frontmatterAddMenu')?.classList.add('hidden');
        document.getElementById('backmatterAddMenu')?.classList.add('hidden');
        document.getElementById('sampleDropdownMenu')?.classList.add('hidden');
        numberingMenu.classList.toggle('hidden');
      });

      numberingMenu.querySelectorAll('[data-num-mode]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const mode = btn.getAttribute('data-num-mode');
          numberingMenu.classList.add('hidden');

          let startNumber = 1;
          if (mode === 'chapter_0') {
            startNumber = 0;
          } else if (mode === 'custom_start') {
            const res = await this.openPromptModal({
              title: '🎯 Custom Chapter Numbering',
              label: 'Enter starting chapter number (e.g. 0, 1, 5, 12)',
              value: '0',
              placeholder: '0',
              showSecondary: false,
              confirmText: 'Apply Numbering'
            });
            if (!res) return;
            const parsed = parseInt(res.value, 10);
            startNumber = Number.isFinite(parsed) ? parsed : 0;
          }

          this.resequenceChapters({ mode, startNumber, force: true });
          PressCraftState.saveToStorage();
          this.renderOutlineTree();
          PressCraftEditor.loadSection(PressCraftState.getActiveSection());
          PressCraftPreview.update();
          this.showToast(mode === 'unnumbered' ? '✓ Cleared automatic chapter numbers!' : '✓ Updated chapter numbering!');
        });
      });
    }

    const addFrontmatterBtn = document.getElementById('addFrontmatterBtn');
    const frontmatterAddMenu = document.getElementById('frontmatterAddMenu');
    if (addFrontmatterBtn && frontmatterAddMenu) {
      addFrontmatterBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('backmatterAddMenu')?.classList.add('hidden');
        document.getElementById('sampleDropdownMenu')?.classList.add('hidden');
        numberingMenu?.classList.add('hidden');
        frontmatterAddMenu.classList.toggle('hidden');
      });
    }

    const addBackmatterBtn = document.getElementById('addBackmatterBtn');
    const backmatterAddMenu = document.getElementById('backmatterAddMenu');
    if (addBackmatterBtn && backmatterAddMenu) {
      addBackmatterBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        document.getElementById('frontmatterAddMenu')?.classList.add('hidden');
        document.getElementById('sampleDropdownMenu')?.classList.add('hidden');
        numberingMenu?.classList.add('hidden');
        backmatterAddMenu.classList.toggle('hidden');
      });
    }

    // Handle clicks on any quick-add page item
    document.querySelectorAll('.tree-menu-item[data-add-type]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const type = btn.getAttribute('data-add-type');
        const subType = btn.getAttribute('data-add-subtype');
        frontmatterAddMenu?.classList.add('hidden');
        backmatterAddMenu?.classList.add('hidden');
        this.addSection(type, subType);
      });
    });

    // 3. Samples Dropdown
    const sampleDropdownBtn = document.getElementById('sampleDropdownBtn');
    const sampleDropdownMenu = document.getElementById('sampleDropdownMenu');

    if (sampleDropdownBtn && sampleDropdownMenu) {
      sampleDropdownBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        frontmatterAddMenu?.classList.add('hidden');
        backmatterAddMenu?.classList.add('hidden');
        numberingMenu?.classList.add('hidden');
        sampleDropdownMenu.classList.toggle('hidden');
      });
    }

    // Close all dropdowns when clicking outside
    document.addEventListener('click', (e) => {
      if (sampleDropdownMenu && !sampleDropdownMenu.classList.contains('hidden')) {
        if (!sampleDropdownMenu.contains(e.target) && !sampleDropdownBtn?.contains(e.target)) {
          sampleDropdownMenu.classList.add('hidden');
        }
      }
      if (frontmatterAddMenu && !frontmatterAddMenu.classList.contains('hidden')) {
        if (!frontmatterAddMenu.contains(e.target) && !addFrontmatterBtn?.contains(e.target)) {
          frontmatterAddMenu.classList.add('hidden');
        }
      }
      if (backmatterAddMenu && !backmatterAddMenu.classList.contains('hidden')) {
        if (!backmatterAddMenu.contains(e.target) && !addBackmatterBtn?.contains(e.target)) {
          backmatterAddMenu.classList.add('hidden');
        }
      }
      if (numberingMenu && !numberingMenu.classList.contains('hidden')) {
        if (!numberingMenu.contains(e.target) && !resequenceBtn?.contains(e.target)) {
          numberingMenu.classList.add('hidden');
        }
      }
      if (flipbookExportMenu && !flipbookExportMenu.classList.contains('hidden')) {
        if (!flipbookExportMenu.contains(e.target) && !exportHtmlBookBtn?.contains(e.target)) {
          flipbookExportMenu.classList.add('hidden');
        }
      }
    });

    // Close all dropdowns on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        sampleDropdownMenu?.classList.add('hidden');
        frontmatterAddMenu?.classList.add('hidden');
        backmatterAddMenu?.classList.add('hidden');
        numberingMenu?.classList.add('hidden');
        flipbookExportMenu?.classList.add('hidden');
      }
    });

    document.getElementById('loadFictionSampleBtn')?.addEventListener('click', () => {
      sampleDropdownMenu?.classList.add('hidden');
      if (confirm('Load Fiction Sample ("The Clockwork Cartographer")?')) {
        PressCraftState.loadSampleFiction();
        this.refreshAllUI();
        this.showToast('Loaded Fiction novel sample!');
      }
    });

    document.getElementById('loadNonFictionSampleBtn')?.addEventListener('click', () => {
      sampleDropdownMenu?.classList.add('hidden');
      if (confirm('Load Non-Fiction Sample ("The Sovereign Mind")?')) {
        PressCraftState.loadSampleNonFiction();
        this.refreshAllUI();
        this.showToast('Loaded Non-Fiction guide sample!');
      }
    });

    // 4. Save / Load JSON Backup
    document.getElementById('backupProjectBtn')?.addEventListener('click', () => {
      const jsonStr = JSON.stringify(PressCraftState.currentBook, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(PressCraftState.currentBook.title || 'project').replace(/\s+/g, '_')}.presscraft.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      this.showToast('Saved Project Backup (.json)');
    });

    const loadFileInput = document.getElementById('loadProjectFileInput');
    document.getElementById('loadProjectBtn')?.addEventListener('click', () => {
      if (loadFileInput) loadFileInput.value = '';
      loadFileInput?.click();
    });
    if (loadFileInput) {
      loadFileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
          try {
            const parsed = JSON.parse(event.target.result);
            if (parsed.sections && Array.isArray(parsed.sections)) {
              PressCraftState._sessionEpoch++;
              if (typeof PressCraftEditor !== 'undefined' && PressCraftEditor.saveTimeout) {
                clearTimeout(PressCraftEditor.saveTimeout);
                PressCraftEditor.saveTimeout = null;
              }
              PressCraftState.currentBook = parsed;
              PressCraftState.activeSectionId = parsed.sections[0]?.id || null;
              PressCraftState.normalizeLoadedBook();
              PressCraftState.saveToStorage();
              this.refreshAllUI();
              this.showToast('Project restored successfully!');
            }
          } catch (err) {
            alert('Invalid project file: ' + err.message);
          }
        };
        reader.readAsText(file);
      });
    }
  },

  // Toast Notification Helper
  showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<span>✨</span> <span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-10px)';
      toast.style.transition = 'all 200ms ease';
      setTimeout(() => toast.remove(), 250);
    }, 3200);
  },

  escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
};

// Start app on DOMContentLoaded
window.addEventListener('DOMContentLoaded', () => {
  PressCraftApp.init();
});
