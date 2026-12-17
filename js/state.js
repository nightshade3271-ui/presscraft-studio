/**
 * PressCraft EPUB Studio - Project State Management & Sample Manuscripts
 */

const PressCraftState = {
  // Current active book project
  currentBook: null,
  activeSectionId: null,
  _sessionEpoch: 0,

  // UI State
  activeDevice: 'kindle', // 'kindle' | 'ipad' | 'phone'
  activeTheme: 'theme-bookerly', // 'theme-bookerly' | 'theme-garamond' | 'theme-ember' | 'theme-fantasy' | 'theme-nonfiction'
  activeColorMode: 'mode-warm', // 'mode-light' | 'mode-sepia' | 'mode-warm' | 'mode-dark'
  activeParagraphStyle: 'style-indented', // 'style-indented' | 'style-block'
  fontSize: 100, // percentage

  // Flipbook Brand Accent Color Presets (for Private Label & Custom Editions)
  BRAND_COLOR_PRESETS: [
    { id: 'amber', name: 'Amber Gold', hex: '#f59e0b' },
    { id: 'champagne', name: 'Champagne Foil', hex: '#c8a464' },
    { id: 'sapphire', name: 'Royal Sapphire', hex: '#3b82f6' },
    { id: 'emerald', name: 'Emerald Sage', hex: '#10b981' },
    { id: 'amethyst', name: 'Royal Amethyst', hex: '#8b5cf6' },
    { id: 'rose', name: 'Rose Berry', hex: '#f43f5e' },
    { id: 'teal', name: 'Ocean Teal', hex: '#06b6d4' },
    { id: 'crimson', name: 'Crimson Ruby', hex: '#ef4444' }
  ],

  // Built-in crisp vector SVG mark for PressCraft Publishing Studio (used when no custom image logo is uploaded yet)
  getBuiltInStudioLogoDataUrl(accentHex = '#f9e48f') {
    const hex = /^#[0-9a-f]{6}$/i.test(String(accentHex || '').trim()) ? accentHex.trim() : '#f9e48f';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 72" fill="none">
      <rect x="2" y="6" width="60" height="60" rx="14" fill="${hex}" fill-opacity="0.16" stroke="${hex}" stroke-width="2"/>
      <path d="M16 24C22 21 28 22 32 26V50C28 46 22 45 16 48V24Z" fill="${hex}"/>
      <path d="M48 24C42 21 36 22 32 26V50C36 46 42 45 48 48V24Z" stroke="${hex}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M44 19L33 25V47L44 41V19Z" fill="#ffffff" fill-opacity="0.9"/>
      <text x="74" y="34" fill="#f8fafc" font-family="Outfit, Inter, system-ui, sans-serif" font-weight="800" font-size="18.5" letter-spacing="0.8">PRESSCRAFT</text>
      <text x="74" y="53" fill="${hex}" font-family="Outfit, Inter, system-ui, sans-serif" font-weight="700" font-size="11" letter-spacing="1.8">PUBLISHING STUDIO</text>
    </svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  },

  getBuiltInFlipbooksLogoDataUrl(accentHex = '#f9e48f') {
    return this.getBuiltInStudioLogoDataUrl(accentHex);
  },

  getDefaultStudioLogo() {
    try {
      return localStorage.getItem('presscraft_studio_default_logo') || '';
    } catch (_) {
      return '';
    }
  },

  setDefaultStudioLogo(dataUrl) {
    try {
      if (dataUrl) {
        localStorage.setItem('presscraft_studio_default_logo', dataUrl);
      } else {
        localStorage.removeItem('presscraft_studio_default_logo');
      }
    } catch (e) {
      console.warn('Could not save default studio logo:', e);
    }
  },

  resolveBookBrandLogo(book) {
    const b = book || this.currentBook || {};
    const mode = b.brandLogoMode || 'default';
    if (mode === 'monogram') return '';
    if (mode === 'custom' && b.brandLogo) return b.brandLogo;
    const savedDefault = this.getDefaultStudioLogo();
    if (savedDefault) return savedDefault;
    return this.getBuiltInStudioLogoDataUrl(b.brandAccentColor || '#f9e48f');
  },

  // Digital Product & Book Licensing Specifications
  LICENSE_SPECS: {
    none: {
      code: 'none',
      shortLabel: 'Standard Copyright',
      name: 'Standard All Rights Reserved',
      badge: 'ALL RIGHTS RESERVED',
      editContent: 'No',
      rebrand: 'No',
      resell: 'No',
      passResell: 'No',
      summary: 'Standard book copyright. All rights reserved by the author and publisher.'
    },
    personal: {
      code: 'personal',
      shortLabel: 'Personal Use',
      name: 'Personal Use Only License',
      badge: 'PERSONAL USE LICENSE',
      editContent: 'No',
      rebrand: 'No',
      resell: 'No',
      passResell: 'No',
      summary: 'Granted for the individual purchaser’s private reading, study, and personal implementation only.',
      canDo: [
        'Read on any personal device and print checklists/worksheets for your own personal use.',
        'Apply all frameworks, trackers, and templates in your own personal life or household.'
      ],
      cannotDo: [
        'Share, upload, gift, distribute, or resell this book or its files to anyone else.',
        'Modify, rebrand, or claim authorship of any portion of this publication.'
      ]
    },
    rr: {
      code: 'rr',
      shortLabel: 'Resell Rights (RR)',
      name: 'Resell Rights (RR) License',
      badge: 'RESELL RIGHTS (RR)',
      editContent: 'Usually No',
      rebrand: 'No',
      resell: 'Yes',
      passResell: 'No',
      summary: 'You may sell this unmodified product directly to end-user customers and keep 100% of your retail proceeds.',
      canDo: [
        'Resell this complete, unmodified edition directly to end-users and keep 100% of every sale.',
        'Bundle with complementary products sold for Personal Use.'
      ],
      cannotDo: [
        'Edit the interior content/colors, remove attribution, or rebrand under your own author name.',
        'Pass Resell Rights, Master Resell Rights, or Private Label Rights to your customers (your buyers receive Personal Use Only).'
      ]
    },
    mrr: {
      code: 'mrr',
      shortLabel: 'Master Resell Rights (MRR)',
      name: 'Master Resell Rights (MRR) License',
      badge: 'MASTER RESELL RIGHTS (MRR)',
      editContent: 'Usually No',
      rebrand: 'No',
      resell: 'Yes',
      passResell: 'Yes',
      summary: 'You may resell this unmodified product AND grant your customers the right to resell it as well.',
      canDo: [
        'Resell this unmodified publication to customers and keep 100% of every sale.',
        'Pass Resell Rights / Master Resell Rights along to your buyers so they can also resell it.'
      ],
      cannotDo: [
        'Alter the core text/design, strip publisher notices, or claim original authorship.',
        'Give away the Master Resell Rights edition completely for free on public file-sharing sites.'
      ]
    },
    plr: {
      code: 'plr',
      shortLabel: 'Private Label Rights (PLR)',
      name: 'Private Label Rights (PLR) License',
      badge: 'PRIVATE LABEL RIGHTS (PLR)',
      editContent: 'Yes',
      rebrand: 'Yes',
      resell: 'Yes',
      passResell: 'Only if explicitly allowed',
      summary: 'Full customization and rebranding license — edit content/colors, add your own name or brand, and sell to end-users.',
      canDo: [
        'Edit, customize, restyle colors/covers, add or remove sections, and adapt to your audience.',
        'Rebrand under your own name, brand, or company and sell the finished edition to end-users.'
      ],
      cannotDo: [
        'Pass PLR or Resell Rights to your buyers unless explicitly authorized in writing by the issuer.',
        'Use the original publisher’s name or trademark as endorsement on modified editions.'
      ]
    },
    plr_pass: {
      code: 'plr_pass',
      shortLabel: 'PLR + Transferable Resell',
      name: 'Unrestricted PLR (With Pass-Along Resell Rights)',
      badge: 'UNRESTRICTED PLR + MRR',
      editContent: 'Yes',
      rebrand: 'Yes',
      resell: 'Yes',
      passResell: 'Yes (Explicitly Allowed)',
      summary: 'Full Private Label Rights with explicit authorization to pass Resell Rights to your buyers.',
      canDo: [
        'Freely edit content, colors, covers, and branding, and publish under your own name.',
        'Resell to customers AND pass Resell Rights to your buyers.'
      ],
      cannotDo: [
        'Claim copyright exclusivity that prevents other licensed PLR holders from selling their editions.'
      ]
    }
  },

  isCopyrightSection(sec) {
    if (!sec) return false;
    if (sec.subType === 'copyright') return true;
    const t = String(sec.title || '').trim();
    return /^copyright(\s+page)?$/i.test(t);
  },

  isTocSection(sec) {
    if (!sec) return false;
    if (sec.subType === 'toc') return true;
    const t = String(sec.title || '').trim();
    return /^(?:table\s+of\s+contents|contents)\s*[:\-–—.]?\s*$/i.test(t);
  },

  decodeHtmlEntities(str) {
    return String(str || '')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;|&rsquo;|&lsquo;/gi, "'")
      .replace(/&ldquo;|&rdquo;/gi, '"')
      .replace(/&mdash;/gi, '—')
      .replace(/&ndash;/gi, '–')
      .replace(/&hellip;/gi, '…');
  },

  normalizeTocMatchText(str) {
    return this.decodeHtmlEntities(String(str || '').replace(/<[^>]+>/g, ' '))
      .toLowerCase()
      .replace(/['’`]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  },

  extractTocStructuralKey(str) {
    const clean = this.decodeHtmlEntities(String(str || '').replace(/<[^>]+>/g, ' '))
      .replace(/^[■▪▫●•◦‣▸▹►▻❖✦✧\-–—\s]+/u, '')
      .trim();
    const chMatch = clean.match(/^(chapter|part|book|module|unit|lesson|act)\s+(\d+|[ivxlcdm]+)\b/i);
    if (chMatch) {
      const kind = chMatch[1].toLowerCase();
      let numStr = chMatch[2].toUpperCase();
      if (/^[IVXLCDM]+$/.test(numStr) && !/^\d+$/.test(numStr)) {
        const vals = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
        let total = 0;
        for (let i = 0; i < numStr.length; i++) {
          const cur = vals[numStr[i]] || 0;
          const next = vals[numStr[i + 1]] || 0;
          total += cur < next ? -cur : cur;
        }
        if (total > 0) numStr = String(total);
      }
      return `${kind}:${numStr}`;
    }
    const matterMatch = clean.match(/^(introduction|preface|foreword|prologue|epilogue|conclusion|afterword|acknowledgments|acknowledgements|bibliography|about\s+the\s+author)\b/i);
    if (matterMatch) {
      return 'matter:' + matterMatch[1].toLowerCase().replace(/^acknowledgements$/, 'acknowledgments').replace(/\s+/g, '_');
    }
    return '';
  },

  splitTocEntryKickerAndTitle(rawLabel, explicitKicker = '', isSub = false) {
    const label = String(rawLabel || '').trim();
    const kick = String(explicitKicker || '').trim();
    if (isSub) {
      return { kicker: '', title: label || 'Section' };
    }
    if (kick) {
      if (label.toLowerCase() === kick.toLowerCase()) {
        return { kicker: '', title: label };
      }
      const escKick = kick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const stripped = label.replace(new RegExp('^' + escKick + '\\s*[:\\-–—.·]?\\s*', 'i'), '').trim();
      if (!stripped) {
        return { kicker: '', title: label };
      }
      return { kicker: kick, title: stripped };
    }
    const chSplit = label.match(/^((?:chapter|part|book|module|unit|lesson|act)\s+(?:\d+|[ivxlcdm]+))\s*[:\-–—.]+\s*(.+)$/i);
    if (chSplit) {
      return { kicker: chSplit[1].trim(), title: chSplit[2].trim() };
    }
    const matterSplit = label.match(/^((?:introduction|preface|foreword|prologue|epilogue|conclusion|afterword|appendix(?:\s+[a-z0-9]+)?))\s*[:\-–—]+\s*(.+)$/i);
    if (matterSplit) {
      return { kicker: matterSplit[1].trim(), title: matterSplit[2].trim() };
    }
    return { kicker: '', title: label || 'Untitled Section' };
  },

  buildTocPageHtml(book, options = {}) {
    const b = book || this.currentBook || {};
    const sections = Array.isArray(b.sections) ? b.sections : [];
    const forEpub = !!options.forEpub;
    const hrefBySecId = options.hrefBySecId || null;

    const eligible = sections.filter(s => {
      if (!s) return false;
      if (s.subType === 'title_page' || s.subType === 'license') return false;
      if (this.isCopyrightSection(s) || this.isTocSection(s)) return false;
      if (s.includeInToc === false) return false;
      return true;
    });

    const rowsHtml = eligible.map((sec) => {
      const rawTitle = String(sec.title || '').trim() || 'Untitled Section';
      const rawKicker = String(sec.chapterNumber || '').trim();
      const { kicker, title } = this.splitTocEntryKickerAndTitle(rawTitle, rawKicker, false);

      let href = `#${this.escapeXml(sec.id)}`;
      if (forEpub) {
        const mapped = hrefBySecId && typeof hrefBySecId.get === 'function' ? hrefBySecId.get(sec.id) : '';
        href = mapped ? this.escapeXml(mapped) : '#';
      }
      const dataAttrs = forEpub ? '' : ` data-toc-sec-id="${this.escapeXml(sec.id)}"`;
      const kickerSpan = kicker ? `<span class="toc-row-kicker">${this.escapeXml(kicker)}</span>` : '';

      return `    <li class="toc-page-row">
      <a class="toc-page-link" href="${href}"${dataAttrs}>
        <span class="toc-row-main">${kickerSpan}<span class="toc-row-title">${this.escapeXml(title)}</span></span>
        <span class="toc-row-page">→</span>
      </a>
    </li>`;
    }).join('\n');

    const rootDataAttr = forEpub ? '' : ' data-auto-toc="true"';
    const bookKicker = b.title ? this.escapeXml(String(b.title).trim()) : 'Navigate This Edition';

    return `<div class="book-toc-page"${rootDataAttr}>
  <div class="toc-page-header">
    <div class="toc-page-kicker">${bookKicker}</div>
    <h1 class="toc-page-title">Table of Contents</h1>
    <p class="toc-page-hint">Select any chapter or section below to jump directly to that page.</p>
  </div>
  <ol class="toc-page-list">
${rowsHtml}
  </ol>
</div>`;
  },

  formatAndLinkImportedToc(tocSection, allSections, options = {}) {
    if (!tocSection) return '';
    const sections = Array.isArray(allSections) ? allSections : (this.currentBook?.sections || []);
    const candidates = sections
      .filter(s => s && s !== tocSection && !this.isTocSection(s) && s.subType !== 'title_page' && !this.isCopyrightSection(s) && s.subType !== 'license')
      .map((s, idx) => {
        const rawT = String(s.title || '').trim();
        const rawC = String(s.chapterNumber || '').trim();
        const combined = rawC ? `${rawC} ${rawT}` : rawT;
        const rawSecHtml = String(s.content || '');
        const anchorIds = new Set();
        const idRe = /\b(?:id|name)\s*=\s*"([^"]+)"/gi;
        let idM;
        while ((idM = idRe.exec(rawSecHtml)) !== null) {
          anchorIds.add(idM[1].trim());
        }
        return {
          sec: s,
          idx,
          anchorIds,
          normTitle: this.normalizeTocMatchText(rawT),
          normCombined: this.normalizeTocMatchText(combined),
          structKey: this.extractTocStructuralKey(combined) || this.extractTocStructuralKey(rawT),
          normContent: this.normalizeTocMatchText(rawSecHtml)
        };
      });

    const rawHtml = String(tocSection.content || '');
    let rawItems = [];
    let customHint = '';

    if (/class="[^"]*toc-page-row/i.test(rawHtml)) {
      const hintMatch = rawHtml.match(/<p[^>]*class="[^"]*toc-page-hint[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
      if (hintMatch) {
        customHint = this.decodeHtmlEntities(hintMatch[1].replace(/<[^>]+>/g, '')).trim();
      }
      const liRe = /<li\b([^>]*class="[^"]*toc-page-row[^"]*"[^>]*)>([\s\S]*?)<\/li>/gi;
      let m;
      while ((m = liRe.exec(rawHtml)) !== null) {
        const isSubRow = /\btoc-sub-row\b/i.test(m[1]);
        const kickM = m[2].match(/<span[^>]*class="[^"]*toc-row-kicker[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
        const titleM = m[2].match(/<span[^>]*class="[^"]*toc-row-title[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
        const kTxt = kickM ? this.decodeHtmlEntities(kickM[1].replace(/<[^>]+>/g, '')).trim() : '';
        const tTxt = titleM ? this.decodeHtmlEntities(titleM[1].replace(/<[^>]+>/g, '')).trim() : this.decodeHtmlEntities(m[2].replace(/<[^>]+>/g, '')).replace(/→|p\.\s*\d+\s*$/gi, '').trim();
        const combinedLine = kTxt ? `${kTxt} — ${tTxt}` : tTxt;
        if (combinedLine) rawItems.push({ line: combinedLine, forceSub: isSubRow });
      }
    } else {
      const blockChunks = rawHtml
        .replace(/<\/(p|li|div|h[1-6]|tr|blockquote)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .split(/\r?\n/);

      for (const chunk of blockChunks) {
        const hrefM = chunk.match(/<a\b[^>]*\bhref\s*=\s*"#([^"]+)"/i);
        const origAnchor = hrefM ? hrefM[1].trim() : '';
        const l = this.decodeHtmlEntities(chunk.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
        if (!l) continue;
        if (/^(?:table\s+of\s+contents|contents)\s*[:\-–—.]?\s*$/i.test(l)) continue;
        if (/^(?:click|tap|select)\s+any\b/i.test(l) && l.length <= 140) {
          if (!customHint) customHint = l;
          continue;
        }
        rawItems.push({ line: l, forceSub: false, origAnchor });
      }
    }

    const stopWords = new Set(['the', 'and', 'for', 'with', 'your', 'this', 'that', 'from', 'into', 'how', 'use', 'what', 'when', 'where']);
    const firstChapterIdx = candidates.findIndex(c => c.structKey.startsWith('chapter:') || c.sec.type === 'chapter');

    const cleanedEntries = [];
    let lastTopCand = null;

    for (const item of rawItems) {
      let line = item.line
        .replace(/(?:\s*[.·•…_]{2,}\s*(?:p\.?\s*|pg\.?\s*|page\s*)?\d+|\s{2,}(?:p\.?\s*|pg\.?\s*|page\s*)?\d+|\t+\d+)\s*$/i, '')
        .replace(/\s*(?:\(\s*p(?:age|\.)?\s*\d+\s*\)|[-–—]\s*p(?:age|\.)?\s*\d+)\s*$/i, '')
        .trim();

      line = line.replace(/^[■▪▫●•◦‣▸▹►▻❖✦✧\-–—]+\s*/u, '').trim();
      if (!line) continue;

      const strippedEmoji = line.replace(/^(?:🖼️|🖼|📝|📋|📊|📌|🔎|💡|🎯|🛠️|🛠|📖|✅|☑️)\s*/u, '').trim();
      const isSub = item.forceSub ||
        /^(?:🖼️|🖼|📝|📋|📊|📌|🔎|💡|🎯|🛠️|🛠|📖)\s*/u.test(line) ||
        /^(?:study\s+plate|plate|worksheet|exercise|activity|checklist|template|figure|table|chart|case\s+study|reflection|journal|practice|lab|drill|bonus)\b/i.test(strippedEmoji) ||
        /^\d+\.\d+\b/.test(strippedEmoji);

      let matchedCand = null;
      let findQuery = '';

      if (item.origAnchor) {
        matchedCand = candidates.find(c => c.anchorIds && c.anchorIds.has(item.origAnchor)) || null;
        if (matchedCand && isSub) {
          findQuery = strippedEmoji;
        }
      }

      const entryNorm = this.normalizeTocMatchText(strippedEmoji);
      const afterSepMatch = strippedEmoji.match(/^[^:\-–—]+[:\-–—]+\s*(.+)$/);
      const afterSepRaw = afterSepMatch ? afterSepMatch[1].trim() : '';
      const afterSepNorm = afterSepRaw ? this.normalizeTocMatchText(afterSepRaw) : '';

      if (!isSub) {
        const entryKey = this.extractTocStructuralKey(strippedEmoji);

        // 1. Exact title or combined match
        matchedCand = candidates.find(c =>
          (entryNorm && (c.normTitle === entryNorm || c.normCombined === entryNorm)) ||
          (afterSepNorm && afterSepNorm.length >= 5 && c.normTitle === afterSepNorm)
        ) || null;

        // 2. Canonical structural key (e.g. chapter:1, part:2, matter:epilogue)
        if (!matchedCand && entryKey) {
          matchedCand = candidates.find(c => c.structKey === entryKey) || null;
        }

        // 2b. Contents rows written as "Section Title + one-line description": the row STARTS with a full section title
        //     (longest title wins, so "Part One Appendix: Quick-Reference..." never lands on a shorter "Part One..." title)
        if (!matchedCand && entryNorm.length >= 8) {
          let bestPrefix = null;
          for (const c of candidates) {
            const t = c.normTitle;
            if (t.length >= 8 && (entryNorm === t || entryNorm.startsWith(t + ' ')) && (!bestPrefix || t.length > bestPrefix.normTitle.length)) {
              bestPrefix = c;
            }
          }
          matchedCand = bestPrefix;
        }

        // 3. Substring / significant keyword match (especially for Intro / custom headings)
        if (!matchedCand) {
          const searchPool = (entryKey === 'matter:introduction' && firstChapterIdx > 0)
            ? candidates.slice(0, firstChapterIdx).concat(candidates.slice(firstChapterIdx))
            : candidates;

          matchedCand = searchPool.find(c =>
            (afterSepNorm && afterSepNorm.length >= 6 && (c.normTitle.includes(afterSepNorm) || afterSepNorm.includes(c.normTitle)) && c.normTitle.length >= 5) ||
            (entryNorm.length >= 6 && (c.normTitle.includes(entryNorm) || c.normCombined.includes(entryNorm)))
          ) || null;

          if (!matchedCand) {
            const sigWords = (afterSepNorm || entryNorm)
              .split(' ')
              .filter(w => w.length >= 4 && !stopWords.has(w));
            if (sigWords.length >= 2) {
              const poolForOverlap = (entryKey === 'matter:introduction' && firstChapterIdx > 0)
                ? candidates.slice(0, firstChapterIdx)
                : candidates.filter(c => !c.structKey.startsWith('chapter:'));
              let bestScore = 0;
              for (const c of poolForOverlap) {
                const titleWords = new Set(c.normTitle.split(' '));
                const hits = sigWords.filter(w => titleWords.has(w)).length;
                const score = hits / sigWords.length;
                if (hits >= 2 && score >= 0.6 && score > bestScore) {
                  bestScore = score;
                  matchedCand = c;
                }
              }
            }
          }
        }

        // 4. Search body text if this entry corresponds to an unsplit sub-heading inside a section
        // (the FULL row text is tried first, so "Book Title: The Series" finds that exact line instead of any "The series" subheading)
        if (!matchedCand) {
          const needles = [];
          if (entryNorm.length >= 8) needles.push([entryNorm, strippedEmoji]);
          if (afterSepNorm && afterSepNorm.length >= 8 && afterSepNorm !== entryNorm) needles.push([afterSepNorm, afterSepRaw]);
          for (const [needle, query] of needles) {
            matchedCand = candidates.find(c => c.normContent.includes(needle)) || null;
            if (matchedCand) {
              findQuery = query;
              break;
            }
          }
        }

        if (matchedCand && !findQuery) {
          lastTopCand = matchedCand;
        }
      } else {
        // Sub-item (Worksheet, Study Plate, Exercise, 1.1, etc.)
        const prefixMatch = strippedEmoji.match(/^((?:study\s+plate|plate|worksheet|exercise|activity|checklist|template|figure|table|chart|case\s+study)\s+[a-z0-9.]+|\d+\.\d+)/i);
        const prefixNorm = prefixMatch ? this.normalizeTocMatchText(prefixMatch[1]) : '';

        // 1. Check if user split this sub-item into its own standalone section
        matchedCand = candidates.find(c =>
          (entryNorm && c.normTitle === entryNorm) ||
          (afterSepNorm && afterSepNorm.length >= 6 && c.normTitle === afterSepNorm)
        ) || null;

        if (!matchedCand) {
          const matchesBody = (cand) => {
            if (!cand || !cand.normContent) return false;
            if (entryNorm.length >= 6 && cand.normContent.includes(entryNorm)) return true;
            if (afterSepNorm && afterSepNorm.length >= 6 && cand.normContent.includes(afterSepNorm)) return true;
            if (prefixNorm && prefixNorm.length >= 5 && cand.normContent.includes(prefixNorm)) return true;
            return false;
          };

          // Prefer current parent chapter first if it contains the worksheet/plate
          if (lastTopCand && matchesBody(lastTopCand)) {
            matchedCand = lastTopCand;
          } else {
            matchedCand = candidates.find(matchesBody) || lastTopCand || candidates[0] || null;
          }
          if (matchedCand) {
            findQuery = strippedEmoji;
          }
        }
      }

      // A top-level contents row whose section no longer exists in the book (e.g. a deleted "About the Author") is dropped, never left as a dead link
      if (!isSub && !matchedCand) continue;

      cleanedEntries.push({
        line,
        isSub,
        targetSecId: matchedCand ? matchedCand.sec.id : '',
        findQuery
      });
    }

    if (cleanedEntries.length === 0) {
      const html = this.buildTocPageHtml({ title: options.bookTitle || this.currentBook?.title || '', sections }, options);
      tocSection.content = html;
      return html;
    }

    const forEpub = !!options.forEpub;
    const hrefBySecId = options.hrefBySecId || null;
    const subAnchorMap = options.subAnchorMap || null;

    const rowsHtml = cleanedEntries.map((entry, idx) => {
      const { kicker, title } = this.splitTocEntryKickerAndTitle(entry.line, '', entry.isSub);
      const rowCls = entry.isSub ? 'toc-page-row toc-sub-row' : 'toc-page-row';
      const kickerSpan = kicker ? `<span class="toc-row-kicker">${this.escapeXml(kicker)}</span>` : '';

      let href = entry.targetSecId ? `#${this.escapeXml(entry.targetSecId)}` : '#';
      if (forEpub) {
        const baseFile = (entry.targetSecId && hrefBySecId && typeof hrefBySecId.get === 'function')
          ? (hrefBySecId.get(entry.targetSecId) || '')
          : '';
        const subAnchor = (subAnchorMap && typeof subAnchorMap.get === 'function')
          ? (subAnchorMap.get(idx) || '')
          : '';
        href = baseFile ? `${this.escapeXml(baseFile)}${subAnchor ? '#' + this.escapeXml(subAnchor) : ''}` : '#';
      }

      let dataAttrs = '';
      if (!forEpub) {
        if (entry.targetSecId) dataAttrs += ` data-toc-sec-id="${this.escapeXml(entry.targetSecId)}"`;
        if (entry.findQuery) dataAttrs += ` data-toc-find="${this.escapeXml(entry.findQuery)}"`;
      }

      return `    <li class="${rowCls}">
      <a class="toc-page-link" href="${href}"${dataAttrs}>
        <span class="toc-row-main">${kickerSpan}<span class="toc-row-title">${this.escapeXml(title)}</span></span>
        <span class="toc-row-page">→</span>
      </a>
    </li>`;
    }).join('\n');

    const rootDataAttr = forEpub ? '' : ' data-auto-toc="imported"';
    const bookTitleStr = options.bookTitle || this.currentBook?.title || '';
    const bookKicker = bookTitleStr ? this.escapeXml(String(bookTitleStr).trim()) : 'Navigate This Edition';
    const hintText = customHint || 'Click any chapter or section below to jump directly to that page.';

    const finalHtml = `<div class="book-toc-page"${rootDataAttr}>
  <div class="toc-page-header">
    <div class="toc-page-kicker">${bookKicker}</div>
    <h1 class="toc-page-title">Table of Contents</h1>
    <p class="toc-page-hint">${this.escapeXml(hintText)}</p>
  </div>
  <ol class="toc-page-list">
${rowsHtml}
  </ol>
</div>`;

    if (!forEpub) {
      tocSection.content = finalHtml;
    }
    return finalHtml;
  },

  syncBookTocSection(book) {
    const targetBook = book || this.currentBook;
    if (!targetBook || !Array.isArray(targetBook.sections)) return false;

    let changed = false;
    const sections = targetBook.sections;

    sections.forEach(sec => {
      if (!sec || !this.isTocSection(sec)) return;
      if (sec.type !== 'frontmatter') { sec.type = 'frontmatter'; changed = true; }
      if (sec.subType !== 'toc') { sec.subType = 'toc'; changed = true; }
      if (sec.chapterNumber) { sec.chapterNumber = ''; changed = true; }
      if (sec.showHeader !== false) { sec.showHeader = false; changed = true; }
      if (sec.hasDropCap !== false) { sec.hasDropCap = false; changed = true; }
      if (sec.includeInToc !== false) { sec.includeInToc = false; changed = true; }

      const content = String(sec.content || '');
      const isAuto = /data-auto-toc="true"/i.test(content) || !content.trim();
      const isImported = /data-auto-toc="imported"/i.test(content);

      if (isAuto) {
        const nextHtml = this.buildTocPageHtml(targetBook);
        if (nextHtml !== content) {
          sec.content = nextHtml;
          changed = true;
        }
      } else if (isImported || !/class="[^"]*book-toc-page/i.test(content)) {
        const prevContent = content;
        this.formatAndLinkImportedToc(sec, sections, { bookTitle: targetBook.title });
        if (sec.content !== prevContent) {
          changed = true;
        }
      }
    });

    return changed;
  },

  isAutoLicenseAuthor(val) {
    const clean = String(val || '').trim().toLowerCase();
    if (!clean || clean === 'author' || clean === 'unknown author') return true;
    for (const k of Object.keys(this.LICENSE_SPECS)) {
      const sp = this.LICENSE_SPECS[k];
      if (!sp || sp.code === 'none') continue;
      if (
        clean === String(sp.shortLabel || '').toLowerCase() ||
        clean === String(sp.name || '').toLowerCase() ||
        clean === String(sp.badge || '').toLowerCase()
      ) {
        return true;
      }
    }
    return false;
  },

  getLicenseSpec(code) {
    const clean = String(code || 'none').trim().toLowerCase();
    return this.LICENSE_SPECS[clean] || this.LICENSE_SPECS.none;
  },

  buildLicensePageHtml(book, overrideCode) {
    const b = book || this.currentBook || {};
    const code = overrideCode !== undefined ? overrideCode : (b.licenseType || 'personal');
    const spec = this.getLicenseSpec(code);
    if (spec.code === 'none') return '';

    const title = this.escapeXml(b.title || 'Digital Publication');
    const rawAuthor = String(b.author || '').trim();
    const showCustomAuthor = rawAuthor && !this.isAutoLicenseAuthor(rawAuthor);
    const author = showCustomAuthor ? this.escapeXml(rawAuthor) : '';
    const publisher = this.escapeXml(b.publisher || 'PressCraft Studio');

    const statusClass = (val) => {
      const v = String(val || '').toLowerCase();
      if (v.startsWith('yes')) return 'lic-yes';
      if (v.startsWith('no')) return 'lic-no';
      return 'lic-cond';
    };

    const rows = [
      { key: 'personal', label: 'Personal Use', edit: 'No', rebrand: 'No', resell: 'No', pass: 'No' },
      { key: 'rr', label: 'Resell Rights (RR)', edit: 'Usually No', rebrand: 'No', resell: 'Yes', pass: 'No' },
      { key: 'mrr', label: 'Master Resell Rights (MRR)', edit: 'Usually No', rebrand: 'No', resell: 'Yes', pass: 'Yes' },
      { key: 'plr', label: 'Private Label Rights (PLR)', edit: 'Yes', rebrand: 'Yes', resell: 'Yes', pass: spec.code === 'plr_pass' ? 'Yes (Allowed)' : 'Only if explicitly allowed' }
    ];

    const activeRowKey = spec.code === 'plr_pass' ? 'plr' : spec.code;

    const matrixRowsHtml = rows.map(r => {
      const isCurrent = r.key === activeRowKey;
      return `<tr class="${isCurrent ? 'lic-active-row' : ''}">
        <td><strong>${isCurrent ? '✓ ' : ''}${this.escapeXml(r.label)}</strong>${isCurrent ? ' <span class="lic-this-tag">(THIS EDITION)</span>' : ''}</td>
        <td class="${statusClass(r.edit)}">${this.escapeXml(r.edit)}</td>
        <td class="${statusClass(r.rebrand)}">${this.escapeXml(r.rebrand)}</td>
        <td class="${statusClass(r.resell)}">${this.escapeXml(r.resell)}</td>
        <td class="${statusClass(r.pass)}">${this.escapeXml(r.pass)}</td>
      </tr>`;
    }).join('\n      ');

    const canList = (spec.canDo || []).map(item => `<li><strong>YES:</strong> ${this.escapeXml(item)}</li>`).join('\n      ');
    const cannotList = (spec.cannotDo || []).map(item => `<li><strong>NO:</strong> ${this.escapeXml(item)}</li>`).join('\n      ');

    return `<div class="license-certificate-page">
  <div class="lic-cert-header">
    <div class="lic-kicker">OFFICIAL LICENSE CERTIFICATE · ${publisher.toUpperCase()}</div>
    <h1 class="lic-main-title">${this.escapeXml(spec.name)}</h1>
    <div class="lic-badge-pill">${this.escapeXml(spec.badge)}</div>
    <p class="lic-product-line">Edition: <strong>${title}</strong>${author ? ` · ${author}` : ''}</p>
    <p class="lic-summary-text">${this.escapeXml(spec.summary)}</p>
  </div>

  <h3 class="lic-subhead">Granted Permissions &amp; License Reference Matrix</h3>
  <table class="license-rights-table">
    <thead>
      <tr>
        <th>License Type</th>
        <th>Edit Content / Colors</th>
        <th>Rebrand / Own Name</th>
        <th>Resell to Others</th>
        <th>Pass Resell Rights</th>
      </tr>
    </thead>
    <tbody>
      ${matrixRowsHtml}
    </tbody>
  </table>

  <div class="lic-rules-box">
    <h3 class="lic-subhead">Your License Terms at a Glance</h3>
    <ul class="lic-terms-list">
      ${canList}
      ${cannotList}
    </ul>
  </div>

  <p class="lic-footer-stamp">Verified Digital License · ${publisher}</p>
</div>`;
  },

  syncBookLicenseSection(licenseCode, shouldSave = true) {
    if (!this.currentBook) return;
    const cleanCode = String(licenseCode || 'none').trim().toLowerCase();
    this.currentBook.licenseType = cleanCode;

    if (!Array.isArray(this.currentBook.sections)) {
      this.currentBook.sections = [];
    }
    const sections = this.currentBook.sections;

    if (cleanCode === 'none') {
      if (this.isAutoLicenseAuthor(this.currentBook.author)) {
        this.currentBook.author = '';
      }
      const existingIdx = sections.findIndex(s => s.subType === 'license');
      if (existingIdx !== -1) {
        const removedId = sections[existingIdx].id;
        sections.splice(existingIdx, 1);
        if (this.activeSectionId === removedId) {
          this.activeSectionId = sections[0]?.id || null;
        }
      }
    } else {
      const spec = this.getLicenseSpec(cleanCode);

      // Never stuff license tier labels (e.g. "Personal Use") into the Author input field
      if (this.currentBook.author && this.isAutoLicenseAuthor(this.currentBook.author)) {
        this.currentBook.author = '';
      }

      // Remove any Copyright page (digital license replaces copyright page)
      for (let i = sections.length - 1; i >= 0; i--) {
        if (this.isCopyrightSection(sections[i])) {
          const removedCopyId = sections[i].id;
          sections.splice(i, 1);
          if (this.activeSectionId === removedCopyId) {
            this.activeSectionId = null;
          }
        }
      }

      // Sync Title Page author line if a Title Page exists
      sections.forEach(s => {
        if (s.subType === 'title_page' && typeof s.content === 'string' && this.currentBook.author) {
          s.content = s.content.replace(
            /(<div\s+class="book-main-author">)[\s\S]*?(<\/div>)/i,
            `$1${this.escapeXml(this.currentBook.author)}$2`
          );
        }
      });

      const html = this.buildLicensePageHtml(this.currentBook, cleanCode);
      const existingIdx = sections.findIndex(s => s.subType === 'license');
      if (existingIdx !== -1) {
        sections[existingIdx].title = `License: ${spec.shortLabel}`;
        sections[existingIdx].content = html;
      } else {
        // Insert cleanly right after Title Page in Front Matter, or at index 0
        let insertAt = 0;
        while (insertAt < sections.length && sections[insertAt].subType === 'title_page') {
          insertAt++;
        }
        sections.splice(insertAt, 0, {
          id: 'sec_license_' + Math.random().toString(36).substring(2, 7),
          title: `License: ${spec.shortLabel}`,
          subtitle: '',
          type: 'frontmatter',
          subType: 'license',
          showHeader: false,
          hasDropCap: false,
          includeInToc: true,
          pageBreakBefore: true,
          content: html
        });
      }

      if (!this.activeSectionId || !sections.some(s => s.id === this.activeSectionId)) {
        this.activeSectionId = sections[0]?.id || null;
      }
    }

    if (shouldSave) this.saveToStorage();
  },
  init(onAsyncHydrate) {
    const initEpoch = this._sessionEpoch;
    const saved = localStorage.getItem('presscraft_saved_book');
    let lsBook = null;
    let lsIsIdbPointer = false;

    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed._idbOnly) {
          lsIsIdbPointer = true;
          lsBook = parsed;
        } else if (parsed && Array.isArray(parsed.sections)) {
          lsBook = parsed;
          this.currentBook = parsed;
        }
      } catch (e) {
        console.warn('Could not parse localStorage book:', e);
      }
    }

    if (!this.currentBook) {
      // Temporary initial state until IndexedDB responds (DO NOT overwrite storage yet!)
      this.loadSampleFiction(false);
    }

    this.normalizeLoadedBook();

    // Hydrate from IndexedDB without racing or overwriting user storage
    this.loadFromIndexedDB((idbBook) => {
      // Never overwrite if the user already clicked "+ New Book", "Import", or "Samples" during startup!
      if (this._sessionEpoch !== initEpoch) return;

      if (idbBook && Array.isArray(idbBook.sections) && idbBook.sections.length > 0) {
        const lsTime = lsBook?.updatedAt ? Date.parse(lsBook.updatedAt) : 0;
        const idbTime = idbBook.updatedAt ? Date.parse(idbBook.updatedAt) : 0;
        const shouldUseIdb = !lsBook || lsIsIdbPointer || idbTime >= lsTime;

        if (shouldUseIdb) {
          this.currentBook = idbBook;
          this.activeSectionId = null;
          const fixed = this.normalizeLoadedBook();
          if (fixed) this.saveToStorage();
          if (typeof onAsyncHydrate === 'function') onAsyncHydrate();
        }
      } else if (!lsBook || lsIsIdbPointer) {
        // First time ever opening PressCraft — persist the starter sample
        this.saveToStorage();
      } else if (lsBook && !lsIsIdbPointer) {
        this.saveToStorage();
      }
    });
  },

  // Keep Title Page & About Author sections automatically synchronized with Book Metadata
  syncTitlePageWithMetadata(book, changedProp = null) {
    const targetBook = book || this.currentBook;
    if (!targetBook || !Array.isArray(targetBook.sections)) return false;

    let changed = false;
    const rawAuthor = String(targetBook.author || '').trim();
    const isPlaceholderAuthor =
      /^(author(\s+name)?|unknown\s+author)$/i.test(rawAuthor) ||
      (rawAuthor && typeof this.isAutoLicenseAuthor === 'function' && this.isAutoLicenseAuthor(rawAuthor));
    if (isPlaceholderAuthor && rawAuthor) {
      targetBook.author = '';
      changed = true;
    }

    const cleanedAuthor = isPlaceholderAuthor ? '' : rawAuthor;
    const resolvedAuthor = cleanedAuthor;
    const resolvedTitle = String(targetBook.title || '').trim();
    const resolvedSubtitle = String(targetBook.subtitle || '').trim();
    const resolvedPublisher = String(targetBook.publisher || '').trim();

    const stripTags = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/gi, ' ').trim();

    targetBook.sections.forEach(sec => {
      if (!sec) return;
      const isTitlePage = sec.subType === 'title_page' ||
        /frontmatter-title-page/i.test(sec.content || '') ||
        (sec.type === 'frontmatter' && /^title\s*page$/i.test(String(sec.title || '').trim()));

      if (isTitlePage) {
        if (sec.subType !== 'title_page') {
          sec.subType = 'title_page';
          changed = true;
        }
        if (sec.showHeader !== false) {
          sec.showHeader = false;
          changed = true;
        }
        let html = sec.content || '';
        if (!/frontmatter-title-page/i.test(html)) {
          html = `<div class="frontmatter-title-page">${html}</div>`;
        }

        // 1. Sync Title (.book-main-title)
        const titleRe = /<(h1|div)\b([^>]*class="[^"]*book-main-title[^"]*"[^>]*)>([\s\S]*?)<\/\1>/i;
        const titleMatch = html.match(titleRe);
        if (titleMatch) {
          const curTitleText = stripTags(titleMatch[3]);
          if (changedProp === 'title' || (resolvedTitle && (!curTitleText || /^(untitled\s+book|my\s+new\s+book)$/i.test(curTitleText)))) {
            const safeTitle = this.escapeXml(resolvedTitle);
            html = html.replace(titleRe, `<$1$2>${safeTitle}</$1>`);
          }
        } else if (resolvedTitle) {
          html = html.replace(
            /(<div\b[^>]*class="[^"]*frontmatter-title-page[^"]*"[^>]*>)/i,
            `$1\n  <h1 class="book-main-title">${this.escapeXml(resolvedTitle)}</h1>`
          );
        }

        // 2. Sync Subtitle (.book-main-subtitle)
        const subRe = /<(div|p|h2)\b([^>]*class="[^"]*book-main-subtitle[^"]*"[^>]*)>([\s\S]*?)<\/\1>/i;
        if (subRe.test(html)) {
          if (resolvedSubtitle) {
            if (changedProp === 'subtitle' || !stripTags(html.match(subRe)[3])) {
              html = html.replace(subRe, `<$1$2>${this.escapeXml(resolvedSubtitle)}</$1>`);
            }
          } else if (changedProp === 'subtitle') {
            html = html.replace(subRe, '');
          }
        } else if (resolvedSubtitle && (changedProp === 'subtitle' || changedProp === null)) {
          if (titleRe.test(html)) {
            html = html.replace(titleRe, `$&\n  <div class="book-main-subtitle">${this.escapeXml(resolvedSubtitle)}</div>`);
          } else {
            html = html.replace(
              /(<div\b[^>]*class="[^"]*frontmatter-title-page[^"]*"[^>]*>)/i,
              `$1\n  <div class="book-main-subtitle">${this.escapeXml(resolvedSubtitle)}</div>`
            );
          }
        }

        // 3. Sync Author (.book-main-author) — NEVER leave "Author Name" placeholder!
        const authRe = /<(div|p)\b([^>]*class="[^"]*book-main-author[^"]*"[^>]*)>([\s\S]*?)<\/\1>/i;
        const authMatch = html.match(authRe);
        if (authMatch) {
          const curAuthText = stripTags(authMatch[3]);
          const curIsPlaceholder = !curAuthText ||
            /^(author(\s+name)?|unknown\s+author)$/i.test(curAuthText) ||
            (typeof this.isAutoLicenseAuthor === 'function' && this.isAutoLicenseAuthor(curAuthText));
          if (changedProp === 'author' || curIsPlaceholder || (cleanedAuthor && curAuthText !== cleanedAuthor)) {
            html = html.replace(authRe, `<$1$2>${this.escapeXml(resolvedAuthor)}</$1>`);
          }
        } else if (resolvedAuthor) {
          const pubRe = /<(?:div|p)\b[^>]*class="[^"]*book-main-publisher[^"]*"[^>]*>/i;
          if (pubRe.test(html)) {
            html = html.replace(pubRe, `<div class="book-main-author">${this.escapeXml(resolvedAuthor)}</div>\n  $&`);
          } else {
            html = html.replace(/<\/div>\s*$/i, `  <div class="book-main-author">${this.escapeXml(resolvedAuthor)}</div>\n</div>`);
          }
        }

        // 4. Sync Publisher (.book-main-publisher)
        const pubFullRe = /<(div|p)\b([^>]*class="[^"]*book-main-publisher[^"]*"[^>]*)>([\s\S]*?)<\/\1>/i;
        if (changedProp === 'publisher') {
          if (pubFullRe.test(html)) {
            if (resolvedPublisher) {
              html = html.replace(pubFullRe, `<$1$2>${this.escapeXml(resolvedPublisher)}</$1>`);
            } else {
              html = html.replace(pubFullRe, '');
            }
          } else if (resolvedPublisher) {
            html = html.replace(/<\/div>\s*$/i, `\n  <div class="book-main-publisher">${this.escapeXml(resolvedPublisher)}</div>\n</div>`);
          }
        }

        if (html !== sec.content) {
          sec.content = html;
          changed = true;
        }
      } else if (sec.subType === 'about_author' && (changedProp === 'author' || cleanedAuthor)) {
        let html = sec.content || '';
        const aboutHeading = cleanedAuthor ? `About ${this.escapeXml(cleanedAuthor)}` : 'About the Author';
        html = html.replace(/<h2>\s*About[^<]*<\/h2>/gi, `<h2>${aboutHeading}</h2>`);
        if (cleanedAuthor) {
          html = html.replace(/\bAuthor Name is a writer\b/gi, `${this.escapeXml(cleanedAuthor)} is a writer`);
        }
        if (html !== sec.content) {
          sec.content = html;
          changed = true;
        }
      }
    });

    return changed;
  },

  normalizeLoadedBook() {
    if (!this.currentBook) return false;
    let changed = false;
    if (!this.currentBook.numberingConfig) {
      this.currentBook.numberingConfig = { mode: 'chapter_1', startNumber: 1 };
    }

    if (!this.currentBook.brandAccentColor || !/^#[0-9a-f]{6}$/i.test(this.currentBook.brandAccentColor)) {
      this.currentBook.brandAccentColor = '#f9e48f';
    }
    if (!this.currentBook.brandLogoMode) {
      this.currentBook.brandLogoMode = this.currentBook.brandLogo ? 'custom' : 'default';
    }

    // Never persist literal 'Author', 'Author Name', or auto-license labels in Author field
    if (
      /^(author(\s+name)?|unknown\s+author)$/i.test(String(this.currentBook.author || '').trim()) ||
      (this.currentBook.author && this.isAutoLicenseAuthor(this.currentBook.author))
    ) {
      this.currentBook.author = '';
      changed = true;
    }

    // If book has an active license, sync License Certificate & strip any Copyright page
    if (this.currentBook.licenseType && this.currentBook.licenseType !== 'none') {
      this.syncBookLicenseSection(this.currentBook.licenseType, false);
    }

    // Sync any Title Page / About Author sections with Book Metadata (fixes stale "Author Name")
    if (this.syncTitlePageWithMetadata(this.currentBook)) {
      changed = true;
    }

    // Upgrade & sync any Table of Contents section so links stay live
    if (this.syncBookTocSection(this.currentBook)) {
      changed = true;
    }

    const sections = Array.isArray(this.currentBook.sections) ? this.currentBook.sections : [];
    const hasActive = this.activeSectionId && sections.some(s => s.id === this.activeSectionId);
    if (!hasActive && sections.length > 0) {
      this.activeSectionId = sections[0].id;
    }
    return changed;
  },

  openIndexedDB(cb) {
    if (typeof indexedDB === 'undefined') return cb(null);
    try {
      const req = indexedDB.open('PressCraftStudioDB', 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects');
        }
      };
      req.onsuccess = (e) => cb(e.target.result);
      req.onerror = () => cb(null);
    } catch (_) {
      cb(null);
    }
  },

  loadFromIndexedDB(cb) {
    this.openIndexedDB((db) => {
      if (!db) return cb(null);
      try {
        const tx = db.transaction('projects', 'readonly');
        const getReq = tx.objectStore('projects').get('current_book');
        getReq.onsuccess = () => cb(getReq.result || null);
        getReq.onerror = () => cb(null);
      } catch (_) {
        cb(null);
      }
    });
  },

  // Save current book to IndexedDB (unlimited image capacity) + localStorage fast cache
  saveToStorage() {
    if (!this.currentBook) return;
    this.currentBook.updatedAt = new Date().toISOString();

    // 1. Always persist full project (including high-res chapter images) to IndexedDB
    const snapshot = this.currentBook;
    this.openIndexedDB((db) => {
      if (!db) return;
      try {
        const tx = db.transaction('projects', 'readwrite');
        tx.objectStore('projects').put(snapshot, 'current_book');
      } catch (err) {
        console.warn('IndexedDB save warning:', err);
      }
    });

    // 2. Sync to localStorage; if project exceeds quota due to images, write a lightweight pointer
    //    so localStorage NEVER retains a stale older book!
    try {
      localStorage.setItem('presscraft_saved_book', JSON.stringify(this.currentBook));
    } catch (e) {
      try {
        localStorage.setItem('presscraft_saved_book', JSON.stringify({
          _idbOnly: true,
          id: this.currentBook.id,
          title: this.currentBook.title,
          updatedAt: this.currentBook.updatedAt
        }));
      } catch (_) {
        localStorage.removeItem('presscraft_saved_book');
      }
    }
  },

  toRoman(num) {
    if (num <= 0) return String(num);
    const map = [
      [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
      [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
      [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']
    ];
    let n = Math.floor(num);
    let out = '';
    for (const [val, sym] of map) {
      while (n >= val) { out += sym; n -= val; }
    }
    return out;
  },

  formatChapterLabel(zeroBasedIdx, cfg) {
    const c = cfg || this.currentBook?.numberingConfig || { mode: 'chapter_1', startNumber: 1 };
    const mode = c.mode || 'chapter_1';
    if (mode === 'unnumbered') return '';
    if (mode === 'chapter_0') return `Chapter ${zeroBasedIdx}`;
    if (mode === 'roman') return `Chapter ${this.toRoman(zeroBasedIdx + 1)}`;
    if (mode === 'number_only') {
      const start = Number.isFinite(c.startNumber) ? c.startNumber : 1;
      return `${start + zeroBasedIdx}`;
    }
    if (mode === 'custom_start') {
      const start = Number.isFinite(c.startNumber) ? c.startNumber : 1;
      return `Chapter ${start + zeroBasedIdx}`;
    }
    return `Chapter ${zeroBasedIdx + 1}`;
  },

  // Get active section object
  getActiveSection() {
    if (!this.currentBook || !this.activeSectionId) return null;
    return this.currentBook.sections.find(s => s.id === this.activeSectionId) || this.currentBook.sections[0];
  },

  // Create unique UUID for EPUB identifier
  generateUUID() {
    return 'urn:uuid:' + 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  },

  // Calculate book stats
  getStats() {
    if (!this.currentBook || !this.currentBook.sections) {
      return { totalWords: 0, totalChapters: 0, totalImages: 0, readTimeMin: 0 };
    }
    let totalWords = 0;
    let totalImages = 0;
    this.currentBook.sections.forEach(sec => {
      const html = sec.content || '';
      const imgMatches = html.match(/<img\b/gi);
      if (imgMatches) totalImages += imgMatches.length;
      const text = html.replace(/<[^>]+>/g, ' ').trim();
      const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
      sec.wordCount = words;
      totalWords += words;
    });
    const readTimeMin = Math.ceil(totalWords / 220); // ~220 words per minute average reading speed
    return {
      totalWords,
      totalChapters: this.currentBook.sections.filter(s => s.type === 'chapter').length,
      totalImages,
      readTimeMin
    };
  },

  // Start a fresh new book project (vacates previous book completely)
  createNewBook(options = {}) {
    this._sessionEpoch++;
    if (typeof PressCraftEditor !== 'undefined') {
      if (PressCraftEditor.saveTimeout) {
        clearTimeout(PressCraftEditor.saveTimeout);
        PressCraftEditor.saveTimeout = null;
      }
      if (PressCraftEditor.sectionHistory) {
        PressCraftEditor.sectionHistory = {};
      }
    }

    const title = (options.title || '').trim() || 'My New Book';
    const author = (options.author || '').trim() || '';
    const subtitle = (options.subtitle || '').trim();
    const publisher = options.publisher !== undefined ? String(options.publisher).trim() : '';
    const template = options.template || 'standard_novel'; // 'standard_novel' | 'nonfiction' | 'blank'
    const numberingMode = options.numberingMode || 'chapter_1';
    const startNum = numberingMode === 'chapter_0' ? 0 : 1;
    const numberingConfig = { mode: numberingMode, startNumber: startNum };

    const incTitleCopy = options.includeTitleCopy !== undefined ? options.includeTitleCopy : (template !== 'blank');
    const incToc = options.includeToc !== undefined ? !!options.includeToc : (template !== 'blank');
    const incPreface = !!options.includePreface;
    const incIntro = options.includeIntro !== undefined ? options.includeIntro : (template === 'nonfiction');
    const incPrologue = !!options.includePrologue;
    const incEpilogue = !!options.includeEpilogue;
    const incAuthor = options.includeAboutAuthor !== undefined ? options.includeAboutAuthor : (template === 'standard_novel');

    const curYear = new Date().getFullYear();
    const curMonth = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const sections = [];

    if (incTitleCopy) {
      const displayAuthor = author || ((options.licenseType && options.licenseType !== 'none') ? this.getLicenseSpec(options.licenseType).shortLabel : '');
      sections.push({
        id: 'sec_title_' + Math.random().toString(36).substring(2, 7),
        title: 'Title Page',
        subtitle: '',
        type: 'frontmatter',
        subType: 'title_page',
        showHeader: false,
        hasDropCap: false,
        includeInToc: false,
        pageBreakBefore: true,
        content: `
          <div class="frontmatter-title-page">
            <h1 class="book-main-title">${this.escapeXml(title)}</h1>
            ${subtitle ? `<div class="book-main-subtitle">${this.escapeXml(subtitle)}</div>` : ''}
            <div class="book-main-author">${this.escapeXml(displayAuthor)}</div>
            ${publisher ? `<div class="book-main-publisher">${this.escapeXml(publisher)}</div>` : ''}
          </div>
        `
      });
    }

    if (incToc) {
      sections.push({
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

    if (incPreface) {
      sections.push({
        id: 'sec_preface_' + Math.random().toString(36).substring(2, 7),
        title: 'Preface',
        subtitle: '',
        type: 'frontmatter',
        subType: 'preface',
        hasDropCap: true,
        includeInToc: true,
        pageBreakBefore: true,
        content: `<p>Share why you wrote <em>${this.escapeXml(title)}</em>, the context behind this work, and how it came together...</p>`
      });
    }

    if (incIntro) {
      sections.push({
        id: 'sec_intro_' + Math.random().toString(36).substring(2, 7),
        title: 'Introduction',
        subtitle: '',
        type: 'frontmatter',
        subType: 'introduction',
        hasDropCap: true,
        includeInToc: true,
        pageBreakBefore: true,
        content: `<p>Welcome to <em>${this.escapeXml(title)}</em>. Introduce the premise, core questions, and journey ahead...</p>`
      });
    }

    if (incPrologue) {
      sections.push({
        id: 'sec_prologue_' + Math.random().toString(36).substring(2, 7),
        title: 'Prologue',
        subtitle: '',
        type: 'frontmatter',
        subType: 'prologue',
        hasDropCap: true,
        includeInToc: true,
        pageBreakBefore: true,
        content: `<p>Set the opening scene before the main narrative begins...</p>`
      });
    }

    const firstChLabel = this.formatChapterLabel(0, numberingConfig);
    const firstChTitle = firstChLabel || (template === 'nonfiction' ? 'The Core Framework' : 'Opening Section');

    sections.push({
      id: 'sec_ch_1',
      title: template === 'nonfiction' ? 'The Core Framework' : firstChTitle,
      subtitle: '',
      chapterNumber: firstChLabel,
      type: 'chapter',
      hasDropCap: true,
      includeInToc: true,
      pageBreakBefore: true,
      content: template === 'nonfiction'
        ? `<p>State your main hypothesis or core principle here...</p><div class="callout takeaway"><span class="callout-title">Core Takeaway</span><p>Highlight the key action or mindset shift for the reader.</p></div>`
        : `<p>Start writing here, paste your manuscript, or insert illustrations using 🖼️ Image in the toolbar...</p>`
    });

    if (incEpilogue) {
      sections.push({
        id: 'sec_epilogue_' + Math.random().toString(36).substring(2, 7),
        title: 'Epilogue',
        subtitle: '',
        type: 'backmatter',
        subType: 'epilogue',
        hasDropCap: true,
        includeInToc: true,
        pageBreakBefore: true,
        content: `<p>Write the closing reflection or aftermath following the final chapter...</p>`
      });
    }

    if (incAuthor) {
      sections.push({
        id: 'sec_author_' + Math.random().toString(36).substring(2, 7),
        title: 'About the Author',
        subtitle: '',
        type: 'backmatter',
        subType: 'about_author',
        hasDropCap: false,
        includeInToc: true,
        pageBreakBefore: true,
        content: `
          <div class="about-author-page">
            <div class="about-author-header">
              <h2>${author ? 'About ' + this.escapeXml(author) : 'About the Author'}</h2>
            </div>
            <p>Write your author biography and website/social links here...</p>
          </div>
        `
      });
    }

    const licenseType = options.licenseType || 'none';

    this.currentBook = {
      id: this.generateUUID(),
      title: title,
      subtitle: subtitle,
      author: author,
      publisher: publisher,
      licenseType: licenseType,
      brandAccentColor: options.brandAccentColor || '#f9e48f',
      brandLogoMode: 'default',
      brandLogo: '',
      watermarkEnabled: false,
      watermarkText: '',
      watermarkImage: '',
      watermarkVersion: 0,
      language: 'en',
      description: '',
      series: '',
      isbn: '',
      numberingConfig: numberingConfig,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      coverImage: null,
      coverType: null,
      coverWidth: null,
      coverHeight: null,
      coverRatio: null,
      sections: sections
    };

    if (licenseType && licenseType !== 'none') {
      this.syncBookLicenseSection(licenseType, false);
    }

    this.syncBookTocSection(this.currentBook);

    // Set active section
    const firstEditable = sections.find(s => ['preface', 'introduction', 'prologue'].includes(s.subType)) || sections.find(s => s.type === 'chapter') || sections[0];
    this.activeSectionId = firstEditable.id;
    this.activeTheme = template === 'nonfiction' ? 'theme-nonfiction' : 'theme-bookerly';
    this.activeParagraphStyle = template === 'nonfiction' ? 'style-block' : 'style-indented';

    this.saveToStorage();
  },

  escapeXml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  // Replace entire current book when importing a new manuscript in "Replace" mode
  replaceWithImportedBook(sections, sourceFileName = '', importMeta = {}) {
    this._sessionEpoch++;
    if (typeof PressCraftEditor !== 'undefined' && PressCraftEditor.saveTimeout) {
      clearTimeout(PressCraftEditor.saveTimeout);
      PressCraftEditor.saveTimeout = null;
    }

    const derivedTitle = (importMeta && importMeta.detectedTitle) || String(sourceFileName || '')
      .replace(/(?:[_-\s](?:for_flipbooks_media|nichecraft|presscraft))$/i, '')
      .replace(/\.[^/.]+$/, '')
      .replace(/\s*\(\d+\)\s*$/, '')
      .replace(/(?:[_-\s]+(?:nichecraft|presscraft))$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Imported Manuscript';

    const prev = this.currentBook || {};
    const isBuiltInSample = (
      (prev.title === 'The Clockwork Cartographer' && prev.author === 'Julian Vance') ||
      (prev.title === 'The Sovereign Mind' && prev.author === 'Elena Rostova')
    );
    const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const prevSlug = slugify(prev.title);
    const newSlug = slugify(derivedTitle);
    const sameBookSlug = !isBuiltInSample && prevSlug && newSlug && (prevSlug === newSlug || prevSlug.includes(newSlug) || newSlug.includes(prevSlug));

    const prevBodyWords = Array.isArray(prev.sections)
      ? prev.sections
          .filter(s => s && s.subType !== 'license' && s.subType !== 'copyright' && s.subType !== 'title_page')
          .reduce((acc, s) => {
            const txt = String(s.content || '').replace(/<[^>]+>/g, ' ').trim();
            return acc + (txt ? txt.split(/\s+/).length : 0);
          }, 0)
      : 9999;
    const isFreshNewBookShell = !isBuiltInSample && prevBodyWords < 160;
    const keepSetupMeta = sameBookSlug || isFreshNewBookShell;

    const detectedLicense = (importMeta && importMeta.detectedLicense && importMeta.detectedLicense !== 'none')
      ? importMeta.detectedLicense
      : (keepSetupMeta && prev.licenseType ? prev.licenseType : 'none');

    // Keep an imported Copyright page unless a digital license will replace it
    const cleanedSections = (detectedLicense && detectedLicense !== 'none')
      ? (sections || []).filter(s => !this.isCopyrightSection(s))
      : (sections || []).slice();
    if (keepSetupMeta && Array.isArray(prev.sections)) {
      const prevTitlePage = prev.sections.find(s => s && s.subType === 'title_page');
      const hasImportedTitlePage = cleanedSections.some(s => s && (s.subType === 'title_page' || /^title\s*page$/i.test(String(s.title || '').trim())));
      if (prevTitlePage && !hasImportedTitlePage) {
        cleanedSections.unshift(JSON.parse(JSON.stringify(prevTitlePage)));
      }
    }

    const manuscriptTitle = String((importMeta && importMeta.detectedTitle) || '').trim();
    const manuscriptSubtitle = String((importMeta && importMeta.detectedSubtitle) || '').trim();
    const manuscriptAuthor = String((importMeta && importMeta.detectedAuthor) || '').trim();
    const manuscriptPublisher = String((importMeta && importMeta.detectedPublisher) || '').trim();
    const manuscriptDescription = String((importMeta && importMeta.detectedDescription) || '').trim();

    if (manuscriptTitle && !cleanedSections.some(s => s && (s.subType === 'title_page' || /^title\s*page$/i.test(String(s.title || '').trim())))) {
      cleanedSections.unshift({
        id: 'sec_title_' + Math.random().toString(36).substring(2, 7),
        title: 'Title Page',
        subtitle: '',
        type: 'frontmatter',
        subType: 'title_page',
        showHeader: false,
        hasDropCap: false,
        includeInToc: false,
        pageBreakBefore: true,
        content: '<div class="frontmatter-title-page"></div>'
      });
    }

    // Ensure imported TOC resides cleanly in Front Matter or auto-insert TOC if requested
    const existingTocIdx = cleanedSections.findIndex(s => this.isTocSection(s));
    const wantAutoToc = (importMeta && importMeta.autoInsertToc !== undefined)
      ? !!importMeta.autoInsertToc
      : (keepSetupMeta && Array.isArray(prev.sections) && prev.sections.some(s => this.isTocSection(s)));

    if (existingTocIdx !== -1) {
      const tocSec = cleanedSections[existingTocIdx];
      tocSec.type = 'frontmatter';
      tocSec.subType = 'toc';
      tocSec.chapterNumber = '';
      tocSec.showHeader = false;
      tocSec.hasDropCap = false;
      tocSec.includeInToc = false;
      tocSec.pageBreakBefore = true;
    } else if (wantAutoToc) {
      const bodyLikeCount = cleanedSections.filter(s => s && s.subType !== 'title_page' && s.subType !== 'license').length;
      if (bodyLikeCount >= 2) {
        let insertTocAt = 0;
        while (insertTocAt < cleanedSections.length && ['title_page', 'copyright', 'license'].includes(cleanedSections[insertTocAt]?.subType)) {
          insertTocAt++;
        }
        cleanedSections.splice(insertTocAt, 0, {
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
    }

    const preservedAuthor = (keepSetupMeta && prev.author && !/^(author(\s+name)?|unknown\s+author)$/i.test(String(prev.author).trim()))
      ? String(prev.author).trim()
      : '';
    const initialAuthor = manuscriptAuthor || preservedAuthor || '';
    // A title found on the manuscript's own Title Page always wins over a stale or file-name-derived title
    const finalTitle = String(
      manuscriptTitle ||
      ((keepSetupMeta && prev.title && !/^(my new book|imported manuscript|untitled book)$/i.test(String(prev.title).trim()))
        ? prev.title
        : derivedTitle)
    ).trim() || 'Imported Manuscript';

    this.currentBook = {
      id: this.generateUUID(),
      title: finalTitle,
      subtitle: manuscriptSubtitle || (keepSetupMeta && !manuscriptTitle ? String(prev.subtitle || '').trim() : ''),
      author: String(initialAuthor || '').trim(),
      publisher: manuscriptPublisher || (keepSetupMeta ? String(prev.publisher || '').trim() : ''),
      licenseType: detectedLicense,
      brandAccentColor: prev.brandAccentColor || '#f9e48f',
      brandLogoMode: keepSetupMeta ? (prev.brandLogoMode || 'default') : 'default',
      brandLogo: keepSetupMeta ? (prev.brandLogo || '') : '',
      watermarkEnabled: keepSetupMeta ? !!prev.watermarkEnabled : false,
      watermarkText: keepSetupMeta ? (prev.watermarkText || '') : '',
      language: prev.language || 'en',
      description: manuscriptDescription || (keepSetupMeta ? (prev.description || '') : ''),
      series: keepSetupMeta ? (prev.series || '') : '',
      isbn: keepSetupMeta ? (prev.isbn || '') : '',
      numberingConfig: keepSetupMeta && prev.numberingConfig ? prev.numberingConfig : { mode: 'chapter_1', startNumber: 1 },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      coverImage: keepSetupMeta ? (prev.coverImage || null) : null,
      coverType: keepSetupMeta ? (prev.coverType || null) : null,
      coverWidth: keepSetupMeta ? (prev.coverWidth || null) : null,
      coverHeight: keepSetupMeta ? (prev.coverHeight || null) : null,
      coverRatio: keepSetupMeta ? (prev.coverRatio || null) : null,
      sections: cleanedSections
    };

    if (detectedLicense && detectedLicense !== 'none') {
      this.syncBookLicenseSection(detectedLicense, false);
    }
    this.syncTitlePageWithMetadata(this.currentBook);
    this.syncBookTocSection(this.currentBook);

    this.activeSectionId = this.currentBook.sections.find(s => s.type === 'chapter')?.id || this.currentBook.sections[0]?.id || null;
    this.saveToStorage();
  },

  // Load Starter Fiction Novel: "The Clockwork Cartographer"
  loadSampleFiction(persist = true) {
    if (persist) {
      this._sessionEpoch++;
      if (typeof PressCraftEditor !== 'undefined' && PressCraftEditor.saveTimeout) {
        clearTimeout(PressCraftEditor.saveTimeout);
        PressCraftEditor.saveTimeout = null;
      }
    }
    this.currentBook = {
      id: this.generateUUID(),
      title: "The Clockwork Cartographer",
      subtitle: "Chronicles of the Celestial Meridian",
      author: "Julian Vance",
      publisher: "Brass & Quill Press",
      language: "en",
      description: "In the shadow of Brassburg's great clocktower, an ancient atlas reveals sea routes that alter the geography of the mortal world with every stroke of midnight.",
      series: "The Cartographer's Enigma, Book 1",
      isbn: "978-1-987654-32-1",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      coverImage: "assets/default_cover.jpg",
      coverType: "image/jpeg",
      sections: [
        {
          id: "sec_front_title",
          title: "Title Page",
          subtitle: "",
          type: "frontmatter",
          subType: "title_page",
          hasDropCap: false,
          includeInToc: false,
          pageBreakBefore: true,
          content: `
            <div class="frontmatter-title-page">
              <h1 class="book-main-title">THE CLOCKWORK CARTOGRAPHER</h1>
              <div class="book-main-subtitle">Chronicles of the Celestial Meridian</div>
              <div class="book-main-author">Julian Vance</div>
              <div class="book-main-publisher">Brass & Quill Press · New York & London</div>
            </div>
          `
        },
        {
          id: "sec_front_copyright",
          title: "Copyright",
          subtitle: "",
          type: "frontmatter",
          subType: "copyright",
          hasDropCap: false,
          includeInToc: false,
          pageBreakBefore: true,
          content: `
            <div class="copyright-page">
              <p>This is a work of fiction. Names, characters, businesses, places, events, and incidents are either the products of the author’s imagination or used in a fictitious manner.</p>
              <p>Copyright © 2026 by Julian Vance</p>
              <p>All rights reserved. No part of this publication may be reproduced, distributed, or transmitted in any form or by any means, including photocopying, recording, or other electronic or mechanical methods, without the prior written permission of the publisher.</p>
              <p>First Edition: October 2026</p>
              <p>Cover Art &amp; Typographic Design by PressCraft Publishing Studio</p>
              <p>ISBN: 978-1-987654-32-1</p>
            </div>
          `
        },
        {
          id: "sec_front_toc",
          title: "Table of Contents",
          subtitle: "",
          type: "frontmatter",
          subType: "toc",
          showHeader: false,
          hasDropCap: false,
          includeInToc: false,
          pageBreakBefore: true,
          content: `<div class="book-toc-page" data-auto-toc="true"></div>`
        },
        {
          id: "sec_front_dedication",
          title: "Dedication",
          subtitle: "",
          type: "frontmatter",
          subType: "dedication",
          hasDropCap: false,
          includeInToc: false,
          pageBreakBefore: true,
          content: `
            <div class="dedication-page">
              <p>For those who still look up at night,</p>
              <p>and believe the stars are keeping score.</p>
            </div>
          `
        },
        {
          id: "sec_ch_1",
          title: "The Brass Astrolabe",
          subtitle: "Where the Tide Meets the Gear",
          chapterNumber: "Chapter I",
          type: "chapter",
          hasDropCap: true,
          includeInToc: true,
          pageBreakBefore: true,
          content: `
            <p>The gears inside the master chronometer stopped turning seven minutes before midnight, precisely when the salt water began seeping under Master Cartographer Corvus’s threshold. It was not seawater from the harbor three leagues to the east, but liquid brass that carried the scent of crushed juniper and ionized air.</p>
            <p>Corvus adjusted his twin magnifying loupes, his fingers trembling against the mahogany trim of his draft table. Across the vellum sheet pinned beneath lead weights, ink was moving on its own accord. An archipelago of jagged isles was etching itself into existence, coastline by coastline, reef by reef.</p>
            <blockquote>
              "When the map re-draws the ocean, the prudent sailor burns his charts and learns the language of the gulls."
              <cite>— The Mariner's Codex, Eleventh Age</cite>
            </blockquote>
            <p>He dipped his crowquill into iron-gall ink, determined to register the longitude before the clockwork seized completely. Outside, the foghorns of Brassburg wailed against the encroaching fog—a low, resonant copper hum that set the windowpanes vibrating in their lead cames.</p>
            <div class="scene-break flourish">❦</div>
            <p>A knock struck the oak door—three crisp taps followed by the distinctive metallic scrape of an automaton's index knuckle. Corvus did not raise his gaze from the meridian line.</p>
            <p>"If you have come for the meridian keys," Corvus whispered to the shadowed room, "you are eighty years too late, and twelve fathoms too shallow."</p>
            <p>The latch lifted without another sound.</p>
          `
        },
        {
          id: "sec_ch_2",
          title: "The Whispering Meridian",
          subtitle: "Longitude of the Unforgiven",
          chapterNumber: "Chapter II",
          type: "chapter",
          hasDropCap: true,
          includeInToc: true,
          pageBreakBefore: true,
          content: `
            <p>Dawn did not rise so much as rust into the sky above the copper-roofed spires of the Upper Ward. Corvus carried the cylinder under his woolen greatcoat, feeling the bronze casing grow warmer with each bell that struck from the Cathedral of Saint Clement.</p>
            <p>The cobblestones were slick with diesel frost. Street sweeps with long wicker brooms moved in synchronization, their mechanical limbs chiming in four-four tempo. To anyone glancing from the high dormers, Corvus was simply another aging scholar rushing to catch the morning steam ferry at Quay Nine.</p>
            <p>Yet inside his pocket, the compass needle was spinning counter-clockwise, tracking a magnetic north that did not belong to this hemisphere.</p>
            <div class="scene-break">✦ ✦ ✦</div>
            <p>He turned down Black Gull Alley, stepping over coils of braided steel mooring lines. At the dead-end slipway, a vessel lay moored beneath damp canvas awnings—neither steam cutter nor clipper, but an iron-ribbed submersible with sails woven from copper mesh.</p>
            <p>"You took your time, old man," a voice called from the conning hatch. A woman with hair the color of oxidized copper and a brass spectacles harness strapped across her forehead leaned out into the mist.</p>
            <p>"The clocks were slow," Corvus replied, stepping aboard. "Or perhaps time was fast."</p>
          `
        },
        {
          id: "sec_back_author",
          title: "About the Author",
          subtitle: "",
          type: "backmatter",
          subType: "about_author",
          hasDropCap: false,
          includeInToc: true,
          pageBreakBefore: true,
          content: `
            <div class="about-author-page">
              <div class="about-author-header">
                <h2>Julian Vance</h2>
              </div>
              <p>Julian Vance is a speculative fiction author, antique instrument collector, and amateur horologist. Raised along the misty shores of the North Atlantic, his fascination with navigational anomalies and clockwork mechanics has fueled award-winning stories across four continents.</p>
              <p>When not drafting nautical mysteries or restoring antique brass astrolabes, Julian can be found wandering coastal tide pools or hunting for first editions in tucked-away bookshops.</p>
              <p>To receive chapter previews and companion gazetteers for <em>The Cartographer's Enigma</em> series, visit <strong>julianvancebooks.com</strong>.</p>
            </div>
          `
        }
      ]
    };
    this.syncBookTocSection(this.currentBook);
    this.activeSectionId = "sec_ch_1";
    this.activeTheme = "theme-fantasy";
    this.activeParagraphStyle = "style-indented";
    if (persist) {
      this.saveToStorage();
    }
  },

  // Load Starter Non-Fiction Guide: "The Sovereign Mind"
  loadSampleNonFiction() {
    this._sessionEpoch++;
    if (typeof PressCraftEditor !== 'undefined' && PressCraftEditor.saveTimeout) {
      clearTimeout(PressCraftEditor.saveTimeout);
      PressCraftEditor.saveTimeout = null;
    }
    this.currentBook = {
      id: this.generateUUID(),
      title: "The Sovereign Mind",
      subtitle: "High-Signal Strategies for Deep Work and Intellectual Autonomy",
      author: "Elena Rostova",
      publisher: "Foundry & Focus Publishing",
      language: "en",
      description: "A pragmatic blueprint for reclaiming cognitive sovereignty, overcoming digital fragmentation, and executing high-leverage intellectual work.",
      series: "Foundational Thinking Series, Vol. 1",
      isbn: "978-0-123456-78-9",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      coverImage: "assets/default_cover.jpg",
      coverType: "image/jpeg",
      sections: [
        {
          id: "sec_nf_title",
          title: "Title Page",
          subtitle: "",
          type: "frontmatter",
          subType: "title_page",
          hasDropCap: false,
          includeInToc: false,
          pageBreakBefore: true,
          content: `
            <div class="frontmatter-title-page">
              <h1 class="book-main-title">THE SOVEREIGN MIND</h1>
              <div class="book-main-subtitle">High-Signal Strategies for Deep Work and Intellectual Autonomy</div>
              <div class="book-main-author">Elena Rostova</div>
              <div class="book-main-publisher">Foundry & Focus Publishing · San Francisco</div>
            </div>
          `
        },
        {
          id: "sec_nf_toc",
          title: "Table of Contents",
          subtitle: "",
          type: "frontmatter",
          subType: "toc",
          showHeader: false,
          hasDropCap: false,
          includeInToc: false,
          pageBreakBefore: true,
          content: `<div class="book-toc-page" data-auto-toc="true"></div>`
        },
        {
          id: "sec_nf_ch1",
          title: "The Architecture of Cognitive Surplus",
          subtitle: "Why Time Management Fails and Energy Architecture Wins",
          chapterNumber: "Chapter 1",
          type: "chapter",
          hasDropCap: true,
          includeInToc: true,
          pageBreakBefore: true,
          content: `
            <p>Every knowledge worker is told the same comforting lie: if you simply install the right calendar application, wake up at five in the morning, and batch your email inbox into fifteen-minute increments, you will finally achieve creative tranquility.</p>
            <p>This is a tactical answer to an existential engineering problem. Modern cognitive fatigue is not caused by poor time management. It is caused by context thrashing—the micro-hemorrhaging of working memory each time attention pivots between competing feeds.</p>
            
            <div class="callout takeaway">
              <span class="callout-title">Core Axiom</span>
              <p>Attention is not a reservoir that drains evenly across eight hours; it is a chemical state that requires twenty minutes of unbroken immersion to reach peak synthesis.</p>
            </div>

            <h2>The Three Cognitive Gates</h2>
            <p>To insulate your highest-order thinking from digital entropy, you must construct three non-negotiable boundaries around your daily routine:</p>
            <ul>
              <li><strong>The Asynchronous Perimeter:</strong> Zero reactive communications before 11:00 AM. Your freshest dopamine must be spent on creation, never consumption.</li>
              <li><strong>The 90-Minute Monolith:</strong> A single uninterrupted block dedicated exclusively to your highest-variance initiative.</li>
              <li><strong>The Sensory Sunset:</strong> Total decoupling from algorithmic stimulus thirty minutes before sleep to facilitate deep memory consolidation.</li>
            </ul>

            <div class="callout tip">
              <span class="callout-title">Operational Protocol</span>
              <p>Treat your calendar like a defensive moat. If an appointment does not produce long-term leverage, it does not belong in your morning quadrant.</p>
            </div>
          `
        },
        {
          id: "sec_nf_ch2",
          title: "Signal Filtration & The Noise Trap",
          subtitle: "Navigating the Algorithmic Infosphere",
          chapterNumber: "Chapter 2",
          type: "chapter",
          hasDropCap: true,
          includeInToc: true,
          pageBreakBefore: true,
          content: `
            <p>Information abundance naturally creates an attention deficit. When high-speed digital feeds deliver limitless commentary on ephemeral events, the human brain instinctively equates urgency with significance.</p>
            <p>Intellectual autonomy begins when you systematically invert your information diet from ephemeral breaking news to enduring foundational texts.</p>
            <blockquote>
              "To know what is truly important, study what was important one hundred years ago and what will remain important one hundred years hence."
            </blockquote>
            <p>By filtering for half-life rather than immediacy, you immediately place your problem-solving capabilities into a category that algorithmic aggregators cannot replicate.</p>
          `
        }
      ]
    };
    this.syncBookTocSection(this.currentBook);
    this.activeSectionId = "sec_nf_ch1";
    this.activeTheme = "theme-nonfiction";
    this.activeParagraphStyle = "style-block";
    this.saveToStorage();
  }
};
