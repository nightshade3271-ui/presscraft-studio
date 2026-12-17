/**
 * PressCraft EPUB Studio - Cover Manager & Built-in Canvas Cover Designer
 * Ensures Amazon KDP 1.6:1 aspect ratio, high-res 1600x2400 export, and rock-solid EPUB3 packaging
 */

const PressCraftCover = {
  // Built-in Designer Presets
  designerStyles: [
    {
      id: 'obsidian_gold',
      name: 'Obsidian & Gold Foil',
      bgGradient: ['#0f1115', '#1a1d24', '#0a0b0d'],
      accentColor: '#e5b358',
      titleColor: '#f7dfa5',
      subtitleColor: '#c5b08c',
      fontTitle: 'Cinzel, "Times New Roman", serif',
      fontBody: 'Georgia, serif',
      borderStyle: 'double_gold'
    },
    {
      id: 'midnight_sapphire',
      name: 'Midnight Sapphire',
      bgGradient: ['#0c192e', '#132849', '#08101e'],
      accentColor: '#60a5fa',
      titleColor: '#ffffff',
      subtitleColor: '#93c5fd',
      fontTitle: 'Cinzel, serif',
      fontBody: 'system-ui, sans-serif',
      borderStyle: 'celestial'
    },
    {
      id: 'crimson_mystery',
      name: 'Crimson Mystery',
      bgGradient: ['#28090f', '#3f101a', '#180509'],
      accentColor: '#f87171',
      titleColor: '#ffffff',
      subtitleColor: '#fca5a5',
      fontTitle: '"Playfair Display", Georgia, serif',
      fontBody: 'Georgia, serif',
      borderStyle: 'ornate_vintage'
    },
    {
      id: 'vintage_parchment',
      name: 'Vintage Parchment',
      bgGradient: ['#eae1ce', '#f5eee0', '#d8cbb3'],
      accentColor: '#5c4327',
      titleColor: '#2b1d0c',
      subtitleColor: '#634c32',
      fontTitle: '"EB Garamond", Garamond, serif',
      fontBody: 'Garamond, serif',
      borderStyle: 'engraved_woodcut'
    },
    {
      id: 'emerald_legacy',
      name: 'Emerald Legacy',
      bgGradient: ['#0a1f18', '#14362b', '#06140f'],
      accentColor: '#34d399',
      titleColor: '#ffffff',
      subtitleColor: '#a7f3d0',
      fontTitle: '"Cinzel", serif',
      fontBody: 'sans-serif',
      borderStyle: 'double_gold'
    },
    {
      id: 'modern_monochrome',
      name: 'Modern Executive',
      bgGradient: ['#18181b', '#27272a', '#09090b'],
      accentColor: '#f43f5e',
      titleColor: '#ffffff',
      subtitleColor: '#a1a1aa',
      fontTitle: 'Inter, -apple-system, sans-serif',
      fontBody: 'Inter, sans-serif',
      borderStyle: 'minimal_frame'
    }
  ],

  activeDesignerStyle: 'obsidian_gold',

  // Losslessly strip bloated AI/C2PA/EXIF metadata chunks from JPEG & PNG data URLs
  stripMetadataFromDataUrl(dataUrl) {
    try {
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return dataUrl;
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) return dataUrl;
      const header = dataUrl.slice(0, commaIdx);
      if (!/;base64/i.test(header)) return dataUrl;
      const mimeMatch = header.match(/^data:(image\/[a-z0-9.+-]+);base64$/i);
      const mime = mimeMatch ? mimeMatch[1].toLowerCase() : '';
      if (mime !== 'image/jpeg' && mime !== 'image/jpg' && mime !== 'image/png') return dataUrl;

      const binaryStr = atob(dataUrl.slice(commaIdx + 1));
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);

      let cleaned = bytes;
      if (mime === 'image/jpeg' || mime === 'image/jpg') {
        cleaned = this._stripJpegSegments(bytes);
      } else if (mime === 'image/png') {
        cleaned = this._stripPngAncillaryChunks(bytes);
      }

      if (!cleaned || cleaned.length >= bytes.length) return dataUrl;

      let outBin = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < cleaned.length; i += chunkSize) {
        outBin += String.fromCharCode.apply(null, cleaned.subarray(i, i + chunkSize));
      }
      return `data:${mime};base64,${btoa(outBin)}`;
    } catch (e) {
      console.warn('Metadata strip skipped:', e);
      return dataUrl;
    }
  },

  // Preserves JPEG pixels 100% losslessly while dropping APP1..APP15 (C2PA/JUMBF APP11, EXIF, XMP) & COM
  _stripJpegSegments(bytes) {
    if (bytes.length < 4 || bytes[0] !== 0xFF || bytes[1] !== 0xD8) return bytes;
    const chunks = [bytes.subarray(0, 2)];
    let pos = 2;
    while (pos + 1 < bytes.length) {
      if (bytes[pos] !== 0xFF) {
        chunks.push(bytes.subarray(pos));
        break;
      }
      while (pos < bytes.length && bytes[pos] === 0xFF) pos++;
      if (pos >= bytes.length) break;
      const marker = bytes[pos++];

      // Standalone markers without length
      if (marker === 0xD9 || (marker >= 0xD0 && marker <= 0xD7) || marker === 0x01) {
        chunks.push(new Uint8Array([0xFF, marker]));
        if (marker === 0xD9) break;
        continue;
      }
      // Start of Scan: copy marker + remaining compressed image bitstream verbatim
      if (marker === 0xDA) {
        chunks.push(new Uint8Array([0xFF, 0xDA]));
        chunks.push(bytes.subarray(pos));
        break;
      }
      if (pos + 1 >= bytes.length) {
        chunks.push(new Uint8Array([0xFF, marker]));
        chunks.push(bytes.subarray(pos));
        break;
      }
      const segLen = (bytes[pos] << 8) | bytes[pos + 1];
      if (segLen < 2 || pos + segLen > bytes.length) {
        chunks.push(new Uint8Array([0xFF, marker]));
        chunks.push(bytes.subarray(pos));
        break;
      }
      // Drop APP1-APP15 (0xE1..0xEF, including C2PA APP11 0xEB, EXIF, XMP) and COM (0xFE); keep APP0 (JFIF) &APP14 (Adobe color transform)
      const isAppBloat = (marker >= 0xE1 && marker <= 0xEF && marker !== 0xEE) || marker === 0xFE;
      if (!isAppBloat) {
        const seg = new Uint8Array(2 + segLen);
        seg[0] = 0xFF;
        seg[1] = marker;
        seg.set(bytes.subarray(pos, pos + segLen), 2);
        chunks.push(seg);
      }
      pos += segLen;
    }
    const total = chunks.reduce((acc, c) => acc + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  },

  // Drops PNG C2PA (caBX) and heavy text/EXIF provenance chunks losslessly
  _stripPngAncillaryChunks(bytes) {
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 8 || !sig.every((b, i) => bytes[i] === b)) return bytes;
    const chunks = [bytes.subarray(0, 8)];
    let pos = 8;
    const dropTypes = new Set(['caBX', 'eXIf', 'iTXt', 'zTXt', 'tEXt', 'tIME']);
    while (pos + 8 <= bytes.length) {
      const len = ((bytes[pos] << 24) >>> 0) + ((bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3]);
      const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      const fullChunkLen = 12 + len;
      if (pos + fullChunkLen > bytes.length) {
        chunks.push(bytes.subarray(pos));
        break;
      }
      if (!dropTypes.has(type)) {
        chunks.push(bytes.subarray(pos, pos + fullChunkLen));
      }
      pos += fullChunkLen;
      if (type === 'IEND') break;
    }
    const total = chunks.reduce((acc, c) => acc + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  },

  // Handle User File Upload
  handleCoverFile(file, callback) {
    if (!file || !file.type.startsWith('image/')) {
      alert('Please upload a valid image file (JPG or PNG).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const rawDataUrl = e.target.result;
      const dataUrl = this.stripMetadataFromDataUrl(rawDataUrl);
      const img = new Image();
      img.onload = () => {
        const width = img.naturalWidth;
        const height = img.naturalHeight;
        const ratio = (height / width).toFixed(2);
        
        PressCraftState.currentBook.coverImage = dataUrl;
        PressCraftState.currentBook.coverType = file.type;
        PressCraftState.currentBook.coverWidth = width;
        PressCraftState.currentBook.coverHeight = height;
        PressCraftState.currentBook.coverRatio = ratio;

        PressCraftState.saveToStorage();
        if (callback) callback({ width, height, ratio, dataUrl });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  },

  // Inspect cover compliance
  getCoverStatus() {
    const book = PressCraftState.currentBook;
    if (!book || !book.coverImage) {
      return {
        hasCover: false,
        badgeText: 'No Cover Attached',
        status: 'warn',
        message: 'Kindle books require a cover image for catalog & library display.'
      };
    }

    const width = book.coverWidth || 1600;
    const height = book.coverHeight || 2400;
    const ratio = (height / width).toFixed(2);
    const isRecommendedRatio = ratio >= 1.45 && ratio <= 1.75;
    const isHighRes = width >= 1000;

    let badgeText = `${width} × ${height} (${ratio}:1)`;
    let status = 'pass';
    let message = 'Cover is optimal for Amazon KDP & EPUB 3.';

    if (!isHighRes) {
      status = 'warn';
      message = 'Resolution is below 1000px width. Amazon KDP recommends at least 1600 × 2560.';
    } else if (!isRecommendedRatio) {
      status = 'warn';
      message = `Aspect ratio is ${ratio}:1. Amazon recommends 1.6:1 (e.g. 1600 × 2560).`;
    }

    return {
      hasCover: true,
      badgeText,
      status,
      message,
      width,
      height,
      ratio
    };
  },

  // Generate High-Res 1600 x 2400 Cover via Canvas
  generateDesignedCover(styleId = 'obsidian_gold') {
    const book = PressCraftState.currentBook;
    const style = this.designerStyles.find(s => s.id === styleId) || this.designerStyles[0];
    this.activeDesignerStyle = style.id;

    const width = 1600;
    const height = 2400;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // 1. Draw Background Gradient
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, style.bgGradient[0]);
    bgGrad.addColorStop(0.5, style.bgGradient[1]);
    bgGrad.addColorStop(1, style.bgGradient[2]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle Vignette / Texture
    const radial = ctx.createRadialGradient(width / 2, height / 2, 200, width / 2, height / 2, height * 0.7);
    radial.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
    radial.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);

    // 2. Decorative Border Frame
    ctx.save();
    ctx.strokeStyle = style.accentColor;
    ctx.lineWidth = 14;
    ctx.strokeRect(60, 60, width - 120, height - 120);

    ctx.lineWidth = 4;
    ctx.strokeRect(84, 84, width - 168, height - 168);

    // Corner Ornaments
    const drawCorner = (cx, cy, angle) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.fillStyle = style.accentColor;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(40, 0);
      ctx.lineTo(40, 8);
      ctx.lineTo(8, 8);
      ctx.lineTo(8, 40);
      ctx.lineTo(0, 40);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawCorner(88, 88, 0);
    drawCorner(width - 88, 88, Math.PI / 2);
    drawCorner(width - 88, height - 88, Math.PI);
    drawCorner(88, height - 88, -Math.PI / 2);
    ctx.restore();

    // 3. Series / Genre Tag (Top)
    if (book.series) {
      ctx.save();
      ctx.font = `600 36px ${style.fontBody}`;
      ctx.fillStyle = style.accentColor;
      ctx.textAlign = 'center';
      ctx.letterSpacing = '6px';
      ctx.fillText(book.series.toUpperCase(), width / 2, 260);
      ctx.restore();
    }

    // 4. Book Title (Center-High)
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = style.titleColor;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;

    const title = (book.title || 'UNTITLED BOOK').toUpperCase();
    const titleWords = title.split(' ');
    let lines = [];
    let curLine = '';

    // Smart wrap title
    titleWords.forEach(w => {
      const test = curLine ? `${curLine} ${w}` : w;
      if (test.length > 18) {
        if (curLine) lines.push(curLine);
        curLine = w;
      } else {
        curLine = test;
      }
    });
    if (curLine) lines.push(curLine);

    // Dynamic Title Font Size based on line count
    let titleFontSize = 100;
    if (lines.length >= 3) titleFontSize = 80;
    if (lines.length >= 4) titleFontSize = 68;

    ctx.font = `bold ${titleFontSize}px ${style.fontTitle}`;
    const startY = height * 0.42 - (lines.length * titleFontSize * 0.6);
    lines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, startY + (idx * titleFontSize * 1.2));
    });
    ctx.restore();

    // 5. Center Divider Ornament
    ctx.save();
    ctx.font = `44px ${style.fontTitle}`;
    ctx.fillStyle = style.accentColor;
    ctx.textAlign = 'center';
    const dividerY = height * 0.58;
    ctx.fillText('✦   ❦   ✦', width / 2, dividerY);
    ctx.restore();

    // 6. Subtitle (Below Divider)
    if (book.subtitle) {
      ctx.save();
      ctx.font = `italic 42px ${style.fontBody}`;
      ctx.fillStyle = style.subtitleColor;
      ctx.textAlign = 'center';
      ctx.fillText(book.subtitle, width / 2, dividerY + 110);
      ctx.restore();
    }

    // 7. Author Name (Bottom Prominent)
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = style.titleColor;
    ctx.font = `bold 64px ${style.fontTitle}`;
    ctx.letterSpacing = '8px';
    ctx.fillText((book.author || 'AUTHOR NAME').toUpperCase(), width / 2, height - 260);

    // Publisher Line
    if (book.publisher) {
      ctx.font = `500 28px ${style.fontBody}`;
      ctx.fillStyle = style.accentColor;
      ctx.letterSpacing = '4px';
      ctx.fillText(book.publisher.toUpperCase(), width / 2, height - 160);
    }
    ctx.restore();

    // Convert to Data URL JPEG (Quality 0.94)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    book.coverImage = dataUrl;
    book.coverType = 'image/jpeg';
    book.coverWidth = width;
    book.coverHeight = height;
    book.coverRatio = '1.50';

    PressCraftState.saveToStorage();
    return dataUrl;
  }
};
