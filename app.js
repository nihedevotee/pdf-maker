const $ = (selector) => document.querySelector(selector);
const fileInput = $('#fileInput');
const dropZone = $('#dropZone');
const pagesArea = $('#pagesArea');
const imageList = $('#imageList');
const downloadButton = $('#downloadButton');
const status = $('#status');
let pages = [];
let draggedId = null;

function addFiles(files) {
  const images = [...files].filter((file) => file.type.startsWith('image/'));
  if (!images.length) { status.textContent = 'Please choose image files.'; return; }
  pages.push(...images.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), rotation: 0 })));
  pages.sort(naturalSort); // auto-order: 1, 2, 3, ... 10, 11
  render();
  status.textContent = `${images.length} image${images.length === 1 ? '' : 's'} added and sorted.`;
}

function render() {
  imageList.innerHTML = '';
  pages.forEach((page, index) => {
    const card = document.createElement('li');
    card.className = 'page-card'; card.draggable = true; card.dataset.id = page.id;
    card.innerHTML = `<div class="thumb"><img src="${page.url}" alt="Page ${index + 1} preview" style="transform:rotate(${page.rotation}deg)${page.rotation % 180 ? ' scale(.7)' : ''}"></div><div class="card-meta"><span class="page-number">${index + 1}</span><span class="filename" title="${page.file.name}">${page.file.name}</span></div><button class="rotate" type="button" aria-label="Rotate ${page.file.name}">↻</button><button class="remove" type="button" aria-label="Remove ${page.file.name}">×</button>`;
    card.addEventListener('dragstart', () => { draggedId = page.id; card.classList.add('drag-source'); });
    card.addEventListener('dragend', () => { draggedId = null; document.querySelectorAll('.page-card').forEach(c => c.classList.remove('drag-source', 'drag-over')); });
    card.addEventListener('dragover', (event) => { event.preventDefault(); if (draggedId !== page.id) card.classList.add('drag-over'); });
    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
    card.addEventListener('drop', (event) => { event.preventDefault(); movePage(draggedId, page.id); });
    card.querySelector('.remove').addEventListener('click', () => removePage(page.id));
    card.querySelector('.rotate').addEventListener('click', (e) => { e.stopPropagation(); page.rotation = (page.rotation + 90) % 360; render(); });
    imageList.append(card);
  });
  $('#pageCount').textContent = `${pages.length} page${pages.length === 1 ? '' : 's'}`;
  pagesArea.hidden = pages.length === 0; dropZone.hidden = pages.length > 0; downloadButton.disabled = pages.length === 0;
}

function movePage(fromId, toId) { const from = pages.findIndex(p => p.id === fromId); const to = pages.findIndex(p => p.id === toId); if (from < 0 || to < 0 || from === to) return; pages.splice(to, 0, pages.splice(from, 1)[0]); render(); }
function removePage(id) { const page = pages.find(p => p.id === id); URL.revokeObjectURL(page.url); pages = pages.filter(p => p.id !== id); render(); }
function naturalSort(a, b) { return a.file.name.localeCompare(b.file.name, undefined, { numeric:true, sensitivity:'base' }); }

async function imageData(file, quality, rotation = 0) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        if (!quality && !rotation) { resolve({ img, format: pdfImageFormat(file) }); return; }
        const turn = rotation % 180 !== 0;
        const canvas = document.createElement('canvas');
        canvas.width = turn ? img.naturalHeight : img.naturalWidth;
        canvas.height = turn ? img.naturalWidth : img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(rotation * Math.PI / 180);
        ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
        const out = new Image();
        out.onload = () => resolve({ img: out, format: 'JPEG' });
        out.onerror = reject;
        out.src = canvas.toDataURL('image/jpeg', quality || 0.92);
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function pdfImageFormat(file) {
  if (file.type === 'image/png') return 'PNG';
  if (file.type === 'image/webp') return 'WEBP';
  return 'JPEG';
}
async function makePdf() {
  if (!pages.length || !window.jspdf) { status.textContent = 'PDF library could not load. Check your internet connection and try again.'; return; }
  const compress = confirm('Compress the PDF to reduce file size? (Slightly lowers image quality)');
  downloadButton.disabled = true; status.textContent = compress ? 'Compressing and building your PDF…' : 'Building your PDF…';
  try {
    const { jsPDF } = window.jspdf; const format = $('#pageSize').value; const orientation = $('#orientation').value;
    const pdf = new jsPDF({ orientation, unit:'mm', format, compress:true }); const fit = $('#fit').value;
    const quality = compress ? 0.6 : null;
    const orderedPages = $('#reversePdf').checked ? [...pages].reverse() : pages;
    for (let i = 0; i < orderedPages.length; i++) {
      if (i) pdf.addPage(format, orientation);
      const { img, format: imgFormat } = await imageData(orderedPages[i].file, quality, orderedPages[i].rotation);
      const w = pdf.internal.pageSize.getWidth(), h = pdf.internal.pageSize.getHeight();
      const ratio = fit === 'cover' ? Math.max(w / img.naturalWidth, h / img.naturalHeight) : Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * ratio, ih = img.naturalHeight * ratio;
      pdf.addImage(img, imgFormat, (w - iw) / 2, (h - ih) / 2, iw, ih, undefined, 'FAST');
    }
    pdf.save('image-order.pdf'); status.textContent = `Done — ${orderedPages.length} pages downloaded${$('#reversePdf').checked ? ' in reverse order' : ' in your chosen order'}.`;
  } catch (error) { console.error(error); status.textContent = 'Something went wrong while making the PDF. Please try again.'; }
  finally { downloadButton.disabled = false; }
}

$('#browseButton').addEventListener('click', (event) => { event.stopPropagation(); fileInput.click(); });
$('#addMoreButton').addEventListener('click', () => fileInput.click()); fileInput.addEventListener('change', (event) => { addFiles(event.target.files); fileInput.value = ''; });
dropZone.addEventListener('click', () => fileInput.click()); dropZone.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') fileInput.click(); });
['dragenter','dragover'].forEach(type => dropZone.addEventListener(type, event => { event.preventDefault(); dropZone.classList.add('dragging'); }));
['dragleave','drop'].forEach(type => dropZone.addEventListener(type, event => { event.preventDefault(); dropZone.classList.remove('dragging'); }));
dropZone.addEventListener('drop', event => addFiles(event.dataTransfer.files));
$('#sortButton').addEventListener('click', () => { pages.sort(naturalSort); render(); status.textContent = 'Pages sorted by filename.'; });
$('#reverseButton').addEventListener('click', () => { pages.reverse(); render(); status.textContent = 'Page order reversed — last image is now first.'; });
$('#clearButton').addEventListener('click', () => { pages.forEach(page => URL.revokeObjectURL(page.url)); pages = []; render(); status.textContent = 'All images cleared.'; });
downloadButton.addEventListener('click', makePdf);

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Re-encodes embedded JPEG images at a lower quality so "compress" actually
// shrinks the file, not just the internal PDF structure. Non-JPEG image
// streams (e.g. raw PNG data) are left untouched.
async function recompressPdfImages(pdfDoc, quality, maxDimension) {
  const { PDFName, PDFRawStream } = window.PDFLib;
  let count = 0;
  for (const page of pdfDoc.getPages()) {
    const resources = page.node.Resources();
    if (!resources) continue;
    const xObjects = resources.lookup(PDFName.of('XObject'));
    if (!xObjects || typeof xObjects.entries !== 'function') continue;
    for (const [name, ref] of xObjects.entries()) {
      let xObject;
      try { xObject = pdfDoc.context.lookup(ref); } catch { continue; }
      if (!(xObject instanceof PDFRawStream)) continue;
      const subtype = xObject.dict.get(PDFName.of('Subtype'));
      if (!subtype || subtype.toString() !== '/Image') continue;
      const filter = xObject.dict.get(PDFName.of('Filter'));
      if (!filter || !filter.toString().includes('/DCTDecode')) continue; // only re-encode JPEGs
      try {
        const originalBytes = xObject.getContents();
        const bitmap = await createImageBitmap(new Blob([originalBytes], { type: 'image/jpeg' }));
        const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const newBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        const newBytes = new Uint8Array(await newBlob.arrayBuffer());
        if (newBytes.length < originalBytes.length) {
          const embedded = await pdfDoc.embedJpg(newBytes);
          xObjects.set(name, embedded.ref);
          pdfDoc.context.delete(ref); // drop the old, larger image data so it isn't saved too
          count++;
        }
      } catch (imgError) {
        console.warn('Skipped an image during compression:', imgError);
      }
    }
  }
  return count;
}

const pdfInput = $('#pdfInput');
const choosePdfButton = $('#choosePdfButton');
const pdfFileName = $('#pdfFileName');
const reversePdfFileButton = $('#reversePdfFileButton');
const pdfStatus = $('#pdfStatus');
let selectedPdfFile = null;

choosePdfButton.addEventListener('click', () => pdfInput.click());
pdfInput.addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (!file) return;
  selectedPdfFile = file;
  pdfFileName.textContent = file.name;
  reversePdfFileButton.disabled = false;
  pdfStatus.textContent = '';
});

reversePdfFileButton.addEventListener('click', async () => {
  if (!selectedPdfFile || !window.PDFLib) { pdfStatus.textContent = 'PDF library could not load. Check your internet connection and try again.'; return; }
  const compress = confirm('Compress the PDF to reduce file size? (Shrinks oversized photos and re-encodes them at lower quality — page layout and text are untouched)');
  reversePdfFileButton.disabled = true; pdfStatus.textContent = compress ? 'Reversing your PDF…' : 'Reversing your PDF…';
  try {
    const { PDFDocument } = window.PDFLib;
    const bytes = await selectedPdfFile.arrayBuffer();
    const srcDoc = await PDFDocument.load(bytes);
    const newDoc = await PDFDocument.create();
    const pageCount = srcDoc.getPageCount();
    const reversedIndices = [...Array(pageCount).keys()].reverse();
    const copiedPages = await newDoc.copyPages(srcDoc, reversedIndices);
    copiedPages.forEach((page) => newDoc.addPage(page));
    let imagesCompressed = 0;
    if (compress) {
      pdfStatus.textContent = 'Compressing images…';
      imagesCompressed = await recompressPdfImages(newDoc, 0.4, 1600);
    }
    const outBytes = await newDoc.save({ useObjectStreams: true });
    const blob = new Blob([outBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `${selectedPdfFile.name.replace(/\.pdf$/i, '')}-reversed.pdf`;
    document.body.append(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
    const sizeNote = compress
      ? (imagesCompressed
          ? ` — ${imagesCompressed} image${imagesCompressed === 1 ? '' : 's'} compressed (${formatBytes(bytes.byteLength)} → ${formatBytes(outBytes.byteLength)})`
          : ' — no compressible (JPEG) images found, saved as-is')
      : '';
    pdfStatus.textContent = `Done — ${pageCount} pages reversed and downloaded${sizeNote}.`;
  } catch (error) {
    console.error(error);
    pdfStatus.textContent = 'Something went wrong while reversing the PDF. Please try again.';
  } finally {
    reversePdfFileButton.disabled = false;
  }
});

// ---------- Merge PDFs ----------
const mergeDrop = $('#mergeDrop');
const mergeFileInput = $('#mergeFileInput');
const mergeFolderInput = $('#mergeFolderInput');
const mergeList = $('#mergeList');
const mergeButton = $('#mergeButton');
const mergeStatus = $('#mergeStatus');
let mergeItems = [];
let mergeDragId = null;

const pathSort = (a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' });
const isPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

function addMergeEntries(entries) {
  const pdfs = entries.filter((e) => isPdf(e.file));
  if (!pdfs.length) { mergeStatus.textContent = 'No PDFs found.'; return; }
  for (const e of pdfs) mergeItems.push({ id: crypto.randomUUID(), file: e.file, path: e.path });
  mergeItems.sort(pathSort);
  renderMerge();
  mergeStatus.textContent = `${pdfs.length} PDF${pdfs.length === 1 ? '' : 's'} added and sorted.`;
}

function addMergeFromInput(files) {
  addMergeEntries([...files].map((file) => ({ file, path: file.webkitRelativePath || file.name })));
}

async function readEntry(entry, out) {
  if (entry.isFile) {
    const file = await new Promise((res, rej) => entry.file(res, rej));
    out.push({ file, path: entry.fullPath.replace(/^\//, '') });
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    let batch;
    do { // readEntries returns ~100 at a time, so loop until empty
      batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      for (const child of batch) await readEntry(child, out);
    } while (batch.length);
  }
}

async function addMergeFromDrop(dataTransfer) {
  // grab entries synchronously, the items go stale after the first await
  const entries = [...dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.length) { addMergeFromInput(dataTransfer.files); return; }
  mergeStatus.textContent = 'Reading folders…';
  const out = [];
  for (const entry of entries) await readEntry(entry, out);
  addMergeEntries(out);
}

function renderMerge() {
  mergeList.innerHTML = '';
  const frag = document.createDocumentFragment();
  mergeItems.forEach((item, i) => {
    const li = document.createElement('li');
    li.className = 'merge-row'; li.draggable = true; li.dataset.id = item.id;
    li.innerHTML = `<span class="merge-num">${i + 1}</span><span class="merge-path"></span><span class="merge-size">${formatBytes(item.file.size)}</span><button class="merge-remove" type="button" aria-label="Remove">×</button>`;
    li.querySelector('.merge-path').textContent = item.path;
    li.querySelector('.merge-path').title = item.path;
    frag.append(li);
  });
  mergeList.append(frag);
  $('#mergeCount').textContent = `${mergeItems.length} PDF${mergeItems.length === 1 ? '' : 's'}`;
  $('#mergeArea').hidden = mergeItems.length === 0;
  mergeDrop.hidden = mergeItems.length > 0;
  mergeButton.disabled = mergeItems.length === 0;
}

// row events (delegated so thousands of rows stay fast)
mergeList.addEventListener('dragstart', (e) => {
  const row = e.target.closest('.merge-row'); if (!row) return;
  mergeDragId = row.dataset.id; row.classList.add('drag-source');
});
mergeList.addEventListener('dragend', () => {
  mergeDragId = null;
  mergeList.querySelectorAll('.drag-source, .drag-over').forEach((r) => r.classList.remove('drag-source', 'drag-over'));
});
mergeList.addEventListener('dragover', (e) => {
  const row = e.target.closest('.merge-row'); if (!row) return;
  e.preventDefault();
  mergeList.querySelectorAll('.drag-over').forEach((r) => r.classList.remove('drag-over'));
  if (row.dataset.id !== mergeDragId) row.classList.add('drag-over');
});
mergeList.addEventListener('drop', (e) => {
  const row = e.target.closest('.merge-row'); if (!row || !mergeDragId) return;
  e.preventDefault();
  const from = mergeItems.findIndex((p) => p.id === mergeDragId);
  const to = mergeItems.findIndex((p) => p.id === row.dataset.id);
  if (from < 0 || to < 0 || from === to) return;
  mergeItems.splice(to, 0, mergeItems.splice(from, 1)[0]);
  renderMerge();
});
mergeList.addEventListener('click', (e) => {
  const btn = e.target.closest('.merge-remove'); if (!btn) return;
  const id = btn.closest('.merge-row').dataset.id;
  mergeItems = mergeItems.filter((p) => p.id !== id);
  renderMerge();
});

// inputs + buttons
$('#mergeBrowseFiles').addEventListener('click', (e) => { e.stopPropagation(); mergeFileInput.click(); });
$('#mergeBrowseFolder').addEventListener('click', (e) => { e.stopPropagation(); mergeFolderInput.click(); });
$('#mergeAddFiles').addEventListener('click', () => mergeFileInput.click());
$('#mergeAddFolder').addEventListener('click', () => mergeFolderInput.click());
mergeFileInput.addEventListener('change', (e) => { addMergeFromInput(e.target.files); mergeFileInput.value = ''; });
mergeFolderInput.addEventListener('change', (e) => { addMergeFromInput(e.target.files); mergeFolderInput.value = ''; });
mergeDrop.addEventListener('click', () => mergeFileInput.click());
mergeDrop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') mergeFileInput.click(); });
['dragenter', 'dragover'].forEach((t) => mergeDrop.addEventListener(t, (e) => { e.preventDefault(); mergeDrop.classList.add('dragging'); }));
['dragleave', 'drop'].forEach((t) => mergeDrop.addEventListener(t, (e) => { e.preventDefault(); mergeDrop.classList.remove('dragging'); }));
mergeDrop.addEventListener('drop', (e) => addMergeFromDrop(e.dataTransfer));
$('#mergeSort').addEventListener('click', () => { mergeItems.sort(pathSort); renderMerge(); mergeStatus.textContent = 'Sorted by path.'; });
$('#mergeReverse').addEventListener('click', () => { mergeItems.reverse(); renderMerge(); mergeStatus.textContent = 'Order reversed.'; });
$('#mergeClear').addEventListener('click', () => { mergeItems = []; renderMerge(); mergeStatus.textContent = 'All PDFs cleared.'; });

// title pages
async function drawTitlePage(doc, font, rawTitle) {
  const { rgb } = window.PDFLib;
  const title = rawTitle.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?'); // built-in font is Latin only
  const W = 595.28, H = 841.89, maxW = W - 120;
  const page = doc.addPage([W, H]);
  const wrap = (s) => {
    const lines = []; let line = '';
    for (const word of title.split(/\s+/)) {
      const t = line ? line + ' ' + word : word;
      if (!line || font.widthOfTextAtSize(t, s) <= maxW) line = t;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
    return lines;
  };
  let size = 56, lines = wrap(size);
  while (lines.some((l) => font.widthOfTextAtSize(l, size) > maxW) && size > 16) { size -= 2; lines = wrap(size); }
  const lh = size * 1.25;
  let y = H / 2 + (lines.length * lh) / 2 - size;
  for (const l of lines) {
    page.drawText(l, { x: (W - font.widthOfTextAtSize(l, size)) / 2, y, size, font, color: rgb(0, 0, 0) });
    y -= lh;
  }
}

// merge
mergeButton.addEventListener('click', async () => {
  if (!mergeItems.length || !window.PDFLib) { mergeStatus.textContent = 'PDF library could not load. Check your internet connection and try again.'; return; }
  mergeButton.disabled = true;
  const { PDFDocument, StandardFonts } = window.PDFLib;
  const failed = [];
  let pageTotal = 0;
  try {
    const out = await PDFDocument.create();
    const font = await out.embedFont(StandardFonts.HelveticaBold);
    const coverTitle = $('#mergeTitle').value.trim();
    const eachTitle = $('#mergeEachTitle').checked;
    if (coverTitle) { await drawTitlePage(out, font, coverTitle); pageTotal++; }
    for (let i = 0; i < mergeItems.length; i++) {
      mergeStatus.textContent = `Merging ${i + 1} / ${mergeItems.length}…`;
      try {
        const src = await PDFDocument.load(await mergeItems[i].file.arrayBuffer(), { ignoreEncryption: true });
        const copied = await out.copyPages(src, src.getPageIndices());
        if (eachTitle) { await drawTitlePage(out, font, mergeItems[i].file.name.replace(/\.pdf$/i, '')); pageTotal++; }
        copied.forEach((p) => out.addPage(p));
        pageTotal += copied.length;
      } catch (err) {
        console.warn('Skipped', mergeItems[i].path, err);
        failed.push(mergeItems[i].path);
      }
      if (i % 5 === 0) await new Promise((r) => setTimeout(r, 0)); // let the UI repaint
    }
    mergeStatus.textContent = 'Saving…';
    const bytes = await out.save({ useObjectStreams: true });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'merged.pdf';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    mergeStatus.textContent = `Done — ${mergeItems.length - failed.length} PDFs, ${pageTotal} pages merged (${formatBytes(bytes.byteLength)})` + (failed.length ? `. Skipped ${failed.length} unreadable: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}` : '.');
  } catch (error) {
    console.error(error);
    mergeStatus.textContent = 'Something went wrong while merging. Try fewer files at once.';
  } finally {
    mergeButton.disabled = mergeItems.length === 0;
  }
});

// ---------- Docs to PDF ----------
const docDrop = $('#docDrop');
const docFileInput = $('#docFileInput');
const docFolderInput = $('#docFolderInput');
const docList = $('#docList');
const docButton = $('#docButton');
const docStatus = $('#docStatus');
let docItems = [];
let docDragId = null;

const isDocx = (file) => /\.docx$/i.test(file.name) && !file.name.startsWith('~$'); // skip Word temp files

function addDocEntries(entries) {
  const docs = entries.filter((e) => isDocx(e.file));
  if (!docs.length) { docStatus.textContent = 'No .docx files found. Old .doc files need to be re-saved as .docx first.'; return; }
  for (const e of docs) docItems.push({ id: crypto.randomUUID(), file: e.file, path: e.path });
  docItems.sort(pathSort);
  renderDocs();
  docStatus.textContent = `${docs.length} doc${docs.length === 1 ? '' : 's'} added and sorted.`;
}

function addDocFromInput(files) {
  addDocEntries([...files].map((file) => ({ file, path: file.webkitRelativePath || file.name })));
}

async function addDocFromDrop(dataTransfer) {
  const entries = [...dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.length) { addDocFromInput(dataTransfer.files); return; }
  docStatus.textContent = 'Reading folders…';
  const out = [];
  for (const entry of entries) await readEntry(entry, out);
  addDocEntries(out);
}

function renderDocs() {
  docList.innerHTML = '';
  const frag = document.createDocumentFragment();
  docItems.forEach((item, i) => {
    const li = document.createElement('li');
    li.className = 'merge-row'; li.draggable = true; li.dataset.id = item.id;
    li.innerHTML = `<span class="merge-num">${i + 1}</span><span class="merge-path"></span><span class="merge-size">${formatBytes(item.file.size)}</span><button class="merge-remove" type="button" aria-label="Remove">×</button>`;
    li.querySelector('.merge-path').textContent = item.path;
    li.querySelector('.merge-path').title = item.path;
    frag.append(li);
  });
  docList.append(frag);
  $('#docCount').textContent = `${docItems.length} doc${docItems.length === 1 ? '' : 's'}`;
  $('#docArea').hidden = docItems.length === 0;
  docDrop.hidden = docItems.length > 0;
  docButton.disabled = docItems.length === 0;
  $('#docButtonLabel').textContent = docItems.length > 1 ? 'Convert & Merge' : 'Convert & Download';
}

docList.addEventListener('dragstart', (e) => {
  const row = e.target.closest('.merge-row'); if (!row) return;
  docDragId = row.dataset.id; row.classList.add('drag-source');
});
docList.addEventListener('dragend', () => {
  docDragId = null;
  docList.querySelectorAll('.drag-source, .drag-over').forEach((r) => r.classList.remove('drag-source', 'drag-over'));
});
docList.addEventListener('dragover', (e) => {
  const row = e.target.closest('.merge-row'); if (!row) return;
  e.preventDefault();
  docList.querySelectorAll('.drag-over').forEach((r) => r.classList.remove('drag-over'));
  if (row.dataset.id !== docDragId) row.classList.add('drag-over');
});
docList.addEventListener('drop', (e) => {
  const row = e.target.closest('.merge-row'); if (!row || !docDragId) return;
  e.preventDefault();
  const from = docItems.findIndex((p) => p.id === docDragId);
  const to = docItems.findIndex((p) => p.id === row.dataset.id);
  if (from < 0 || to < 0 || from === to) return;
  docItems.splice(to, 0, docItems.splice(from, 1)[0]);
  renderDocs();
});
docList.addEventListener('click', (e) => {
  const btn = e.target.closest('.merge-remove'); if (!btn) return;
  const id = btn.closest('.merge-row').dataset.id;
  docItems = docItems.filter((p) => p.id !== id);
  renderDocs();
});

$('#docBrowseFiles').addEventListener('click', (e) => { e.stopPropagation(); docFileInput.click(); });
$('#docBrowseFolder').addEventListener('click', (e) => { e.stopPropagation(); docFolderInput.click(); });
$('#docAddFiles').addEventListener('click', () => docFileInput.click());
$('#docAddFolder').addEventListener('click', () => docFolderInput.click());
docFileInput.addEventListener('change', (e) => { addDocFromInput(e.target.files); docFileInput.value = ''; });
docFolderInput.addEventListener('change', (e) => { addDocFromInput(e.target.files); docFolderInput.value = ''; });
docDrop.addEventListener('click', () => docFileInput.click());
docDrop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') docFileInput.click(); });
['dragenter', 'dragover'].forEach((t) => docDrop.addEventListener(t, (e) => { e.preventDefault(); docDrop.classList.add('dragging'); }));
['dragleave', 'drop'].forEach((t) => docDrop.addEventListener(t, (e) => { e.preventDefault(); docDrop.classList.remove('dragging'); }));
docDrop.addEventListener('drop', (e) => addDocFromDrop(e.dataTransfer));
$('#docSort').addEventListener('click', () => { docItems.sort(pathSort); renderDocs(); docStatus.textContent = 'Sorted by path.'; });
$('#docReverse').addEventListener('click', () => { docItems.reverse(); renderDocs(); docStatus.textContent = 'Order reversed.'; });
$('#docClear').addEventListener('click', () => { docItems = []; renderDocs(); docStatus.textContent = 'All docs cleared.'; });

// renders one .docx in the hidden host and returns one JPEG data URL per Word page
async function renderDocxPages(file) {
  const host = $('#docRender');
  host.innerHTML = '';
  try {
    await window.docx.renderAsync(await file.arrayBuffer(), host, null, { inWrapper: false, breakPages: true });
    await Promise.all([...host.querySelectorAll('img')].map((img) => img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; })));
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const sections = [...host.querySelectorAll('section.docx')];
    if (!sections.length) throw new Error('No pages rendered');
    const result = [];
    for (const sec of sections) {
      const canvas = await window.html2canvas(sec, {
        scale: 2, backgroundColor: '#ffffff', useCORS: true,
        onclone: (d) => { const h = d.getElementById('docRender'); if (h) { h.style.left = '0'; h.style.top = '0'; } }
      });
      result.push({ url: canvas.toDataURL('image/jpeg', 0.85), w: sec.offsetWidth * 0.75, h: sec.offsetHeight * 0.75 });
    }
    return result;
  } finally {
    host.innerHTML = '';
  }
}

docButton.addEventListener('click', async () => {
  if (!docItems.length) return;
  const missing = [['docx-preview', window.docx], ['html2canvas', window.html2canvas], ['pdf-lib', window.PDFLib]].filter(([, v]) => !v).map(([n]) => n);
  if (missing.length) { docStatus.textContent = `Could not load: ${missing.join(', ')}. Hard refresh (Ctrl+F5) and try again.`; return; }
  docButton.disabled = true;
  const { PDFDocument, StandardFonts } = window.PDFLib;
  const single = docItems.length === 1;
  const failed = [];
  let pageTotal = 0;
  try {
    const out = await PDFDocument.create();
    const font = await out.embedFont(StandardFonts.HelveticaBold);
    const coverTitle = single ? '' : $('#docTitle').value.trim();
    const eachTitle = !single && $('#docEachTitle').checked;
    if (coverTitle) { await drawTitlePage(out, font, coverTitle); pageTotal++; }
    for (let i = 0; i < docItems.length; i++) {
      docStatus.textContent = single ? 'Converting…' : `Converting ${i + 1} / ${docItems.length}…`;
      await new Promise((r) => setTimeout(r, 0)); // let the UI repaint
      try {
        const rendered = await renderDocxPages(docItems[i].file);
        if (eachTitle) { await drawTitlePage(out, font, docItems[i].file.name.replace(/\.docx$/i, '')); pageTotal++; }
        for (const p of rendered) {
          const img = await out.embedJpg(p.url);
          const page = out.addPage([p.w, p.h]);
          page.drawImage(img, { x: 0, y: 0, width: p.w, height: p.h });
          pageTotal++;
        }
      } catch (err) {
        console.warn('Skipped', docItems[i].path, err);
        failed.push(docItems[i].path);
      }
    }
    if (!out.getPageCount()) { docStatus.textContent = 'Nothing could be converted. The file may be corrupted or password-protected.'; return; }
    docStatus.textContent = 'Saving…';
    const bytes = await out.save({ useObjectStreams: true });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url; link.download = single ? docItems[0].file.name.replace(/\.docx$/i, '') + '.pdf' : 'merged-docs.pdf';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    docStatus.textContent = `Done — ${docItems.length - failed.length} doc${docItems.length - failed.length === 1 ? '' : 's'}, ${pageTotal} pages (${formatBytes(bytes.byteLength)})` + (failed.length ? `. Skipped ${failed.length} unreadable: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}` : '.');
  } catch (error) {
    console.error(error);
    docStatus.textContent = 'Something went wrong while converting. Try fewer docs at once.';
  } finally {
    docButton.disabled = docItems.length === 0;
  }
});

// ---------- Photos to Doc (.docx) ----------
const photoDocInput = $('#photoDocInput');
const photoDocDrop = $('#photoDocDrop');
const photoDocArea = $('#photoDocArea');
const photoDocList = $('#photoDocList');
const photoDocButton = $('#photoDocButton');
const photoDocStatus = $('#photoDocStatus');
let photoDocPages = [];
let photoDocDraggedId = null;

function addPhotoDocFiles(files) {
  const images = [...files].filter((file) => file.type.startsWith('image/'));
  if (!images.length) { photoDocStatus.textContent = 'Please choose image files.'; return; }
  photoDocPages.push(...images.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), rotation: 0 })));
  photoDocPages.sort(naturalSort);
  renderPhotoDoc();
  photoDocStatus.textContent = `${images.length} photo${images.length === 1 ? '' : 's'} added and sorted.`;
}

function renderPhotoDoc() {
  photoDocList.innerHTML = '';
  photoDocPages.forEach((page, index) => {
    const card = document.createElement('li');
    card.className = 'page-card'; card.draggable = true; card.dataset.id = page.id;
    card.innerHTML = `<div class="thumb"><img src="${page.url}" alt="Photo ${index + 1} preview" style="transform:rotate(${page.rotation}deg)${page.rotation % 180 ? ' scale(.7)' : ''}"></div><div class="card-meta"><span class="page-number">${index + 1}</span><span class="filename" title="${page.file.name}">${page.file.name}</span></div><button class="rotate" type="button" aria-label="Rotate ${page.file.name}">↻</button><button class="remove" type="button" aria-label="Remove ${page.file.name}">×</button>`;
    card.addEventListener('dragstart', () => { photoDocDraggedId = page.id; card.classList.add('drag-source'); });
    card.addEventListener('dragend', () => { photoDocDraggedId = null; photoDocList.querySelectorAll('.page-card').forEach((c) => c.classList.remove('drag-source', 'drag-over')); });
    card.addEventListener('dragover', (event) => { event.preventDefault(); if (photoDocDraggedId !== page.id) card.classList.add('drag-over'); });
    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
    card.addEventListener('drop', (event) => { event.preventDefault(); movePhotoDocPage(photoDocDraggedId, page.id); });
    card.querySelector('.remove').addEventListener('click', () => removePhotoDocPage(page.id));
    card.querySelector('.rotate').addEventListener('click', (e) => { e.stopPropagation(); page.rotation = (page.rotation + 90) % 360; renderPhotoDoc(); });
    photoDocList.append(card);
  });
  $('#photoDocCount').textContent = `${photoDocPages.length} photo${photoDocPages.length === 1 ? '' : 's'}`;
  photoDocArea.hidden = photoDocPages.length === 0;
  photoDocDrop.hidden = photoDocPages.length > 0;
  photoDocButton.disabled = photoDocPages.length === 0;
}

function movePhotoDocPage(fromId, toId) {
  const from = photoDocPages.findIndex((p) => p.id === fromId);
  const to = photoDocPages.findIndex((p) => p.id === toId);
  if (from < 0 || to < 0 || from === to) return;
  photoDocPages.splice(to, 0, photoDocPages.splice(from, 1)[0]);
  renderPhotoDoc();
}

function removePhotoDocPage(id) {
  const page = photoDocPages.find((p) => p.id === id);
  if (page) URL.revokeObjectURL(page.url);
  photoDocPages = photoDocPages.filter((p) => p.id !== id);
  renderPhotoDoc();
}

async function photoToJpegBytes(file, rotation = 0) {
  const bitmap = await createImageBitmap(file);
  const turn = rotation % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = turn ? bitmap.height : bitmap.width;
  canvas.height = turn ? bitmap.width : bitmap.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

async function makePhotoDocx() {
  if (!photoDocPages.length || !window.JSZip) {
    photoDocStatus.textContent = 'ZIP library could not load. Check your internet connection and try again.';
    return;
  }
  photoDocButton.disabled = true;
  photoDocStatus.textContent = 'Building your Word document…';
  try {
    const zip = new window.JSZip();
    const size = $('#photoDocSize').value;
    const orientation = $('#photoDocOrientation').value;
    const ordered = $('#photoDocReverseOut').checked ? [...photoDocPages].reverse() : photoDocPages;

    // Page dimensions in twips (1 inch = 1440 twips)
    let pageW = size === 'letter' ? 12240 : 11906;
    let pageH = size === 'letter' ? 15840 : 16838;
    if (orientation === 'landscape') [pageW, pageH] = [pageH, pageW];
    const margin = 720; // 0.5 inch
    const maxW = (pageW - margin * 2) * 635; // twips -> EMUs
    const maxH = (pageH - margin * 2) * 635;

    const rels = [];
    const paragraphs = [];

    for (let i = 0; i < ordered.length; i++) {
      photoDocStatus.textContent = `Processing photo ${i + 1} / ${ordered.length}…`;
      const { bytes, width, height } = await photoToJpegBytes(ordered[i].file, ordered[i].rotation);
      const id = i + 1;
      const rId = `rId${id}`;
      zip.file(`word/media/image${id}.jpg`, bytes);
      rels.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${id}.jpg"/>`);

      const ratio = Math.min(maxW / width, maxH / height);
      const cx = Math.round(width * ratio);
      const cy = Math.round(height * ratio);

      paragraphs.push(
        `<w:p>` +
          `<w:pPr>${i > 0 ? '<w:pageBreakBefore/>' : ''}<w:jc w:val="center"/></w:pPr>` +
          `<w:r><w:drawing>` +
            `<wp:inline distT="0" distB="0" distL="0" distR="0">` +
              `<wp:extent cx="${cx}" cy="${cy}"/>` +
              `<wp:docPr id="${id}" name="Photo ${id}"/>` +
              `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
                `<pic:pic>` +
                  `<pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.jpg"/><pic:cNvPicPr/></pic:nvPicPr>` +
                  `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
                  `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
                `</pic:pic>` +
              `</a:graphicData></a:graphic>` +
            `</wp:inline>` +
          `</w:drawing></w:r>` +
        `</w:p>`
      );
    }

    zip.file('[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Default Extension="jpg" ContentType="image/jpeg"/>` +
        `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
      `</Types>`
    );

    zip.file('_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
      `</Relationships>`
    );

    zip.file('word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`
    );

    zip.file('word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
        `<w:body>` +
          paragraphs.join('') +
          `<w:sectPr>` +
            `<w:pgSz w:w="${pageW}" w:h="${pageH}"${orientation === 'landscape' ? ' w:orient="landscape"' : ''}/>` +
            `<w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/>` +
          `</w:sectPr>` +
        `</w:body>` +
      `</w:document>`
    );

    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'photos.docx';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    photoDocStatus.textContent = `Done — ${ordered.length} photo${ordered.length === 1 ? '' : 's'} saved to photos.docx (${formatBytes(blob.size)}).`;
  } catch (error) {
    console.error(error);
    photoDocStatus.textContent = 'Something went wrong while making the Word document. Please try again.';
  } finally {
    photoDocButton.disabled = photoDocPages.length === 0;
  }
}

$('#photoDocBrowse').addEventListener('click', (e) => { e.stopPropagation(); photoDocInput.click(); });
$('#photoDocAddMore').addEventListener('click', () => photoDocInput.click());
photoDocInput.addEventListener('change', (e) => { addPhotoDocFiles(e.target.files); photoDocInput.value = ''; });
photoDocDrop.addEventListener('click', () => photoDocInput.click());
photoDocDrop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') photoDocInput.click(); });
['dragenter', 'dragover'].forEach((t) => photoDocDrop.addEventListener(t, (e) => { e.preventDefault(); photoDocDrop.classList.add('dragging'); }));
['dragleave', 'drop'].forEach((t) => photoDocDrop.addEventListener(t, (e) => { e.preventDefault(); photoDocDrop.classList.remove('dragging'); }));
photoDocDrop.addEventListener('drop', (e) => addPhotoDocFiles(e.dataTransfer.files));
$('#photoDocSort').addEventListener('click', () => { photoDocPages.sort(naturalSort); renderPhotoDoc(); photoDocStatus.textContent = 'Photos sorted by filename.'; });
$('#photoDocReverse').addEventListener('click', () => { photoDocPages.reverse(); renderPhotoDoc(); photoDocStatus.textContent = 'Photo order reversed.'; });
$('#photoDocClear').addEventListener('click', () => { photoDocPages.forEach((p) => URL.revokeObjectURL(p.url)); photoDocPages = []; renderPhotoDoc(); photoDocStatus.textContent = 'All photos cleared.'; });
photoDocButton.addEventListener('click', makePhotoDocx);

// ---------- Cover Page Generator ----------
const coverSingle = $('#coverSingle');
const coverGroupEl = $('#coverGroup');
const coverMembersList = $('#coverMembersList');
const coverButton = $('#coverButton');
const coverStatus = $('#coverStatus');
let coverMembers = [];

function addCoverMember() {
  coverMembers.push({ uid: crypto.randomUUID(), name: '', id: '' });
  renderCoverMembers();
}
function removeCoverMember(uid) {
  coverMembers = coverMembers.filter((m) => m.uid !== uid);
  renderCoverMembers();
}
function renderCoverMembers() {
  coverMembersList.innerHTML = '';
  const frag = document.createDocumentFragment();
  coverMembers.forEach((m, i) => {
    const li = document.createElement('li');
    li.className = 'cover-member-row';
    li.innerHTML = `<span class="merge-num">${i + 1}</span><input type="text" class="member-name" placeholder="Name" /><input type="text" class="member-id" placeholder="ID" /><button class="merge-remove" type="button" aria-label="Remove member">×</button>`;
    li.querySelector('.member-name').value = m.name;
    li.querySelector('.member-id').value = m.id;
    li.querySelector('.member-name').addEventListener('input', (e) => { m.name = e.target.value; });
    li.querySelector('.member-id').addEventListener('input', (e) => { m.id = e.target.value; });
    li.querySelector('.merge-remove').addEventListener('click', () => removeCoverMember(m.uid));
    frag.append(li);
  });
  coverMembersList.append(frag);
}

document.querySelectorAll('input[name="coverMode"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    const isGroup = $('input[name="coverMode"]:checked').value === 'group';
    coverSingle.hidden = isGroup;
    coverGroupEl.hidden = !isGroup;
    if (isGroup && !coverMembers.length) addCoverMember();
  });
});
$('#coverAddMember').addEventListener('click', addCoverMember);

// A stylised, hand-drawn stand-in for the university seal — not a reproduction
// of any institution's actual logo artwork, just a circular emblem in the
// same spirit as the sample cover page.
function drawCoverSeal(doc, cx, cy, r) {
  doc.setDrawColor(26, 82, 118);
  doc.setLineWidth(1.4);
  doc.circle(cx, cy, r, 'S');
  doc.setDrawColor(150, 150, 150);
  doc.setLineWidth(0.9);
  doc.line(cx - r * 0.5, cy + r * 0.42, cx, cy + r * 0.66);
  doc.line(cx, cy + r * 0.66, cx + r * 0.5, cy + r * 0.42);
  doc.setFont('times', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(26, 82, 118);
  doc.text('UNIVERSITY', cx, cy - 2, { align: 'center' });
  doc.setFont('times', 'italic');
  doc.setFontSize(6.5);
  doc.setTextColor(120, 120, 120);
  doc.text('SEAL', cx, cy + r * 0.86, { align: 'center' });
}

function coverVal(id) { return $(id).value.trim(); }

async function makeCoverPage() {
  if (!window.jspdf) { coverStatus.textContent = 'PDF library could not load. Check your internet connection and try again.'; return; }
  coverButton.disabled = true; coverStatus.textContent = 'Building your cover page…';
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    const cx = W / 2;
    const marginX = 85;
    let y = 90;
    let any = false;

    const uni = coverVal('#coverUni');
    const dept = coverVal('#coverDept');
    const docType = coverVal('#coverDocType');
    const title = coverVal('#coverTitle');
    const code = coverVal('#coverCode');
    const assignNum = coverVal('#coverAssignNum');
    const facName = coverVal('#coverFacName');
    const facInitial = coverVal('#coverFacInitial');
    const date = coverVal('#coverDate');
    const mode = $('input[name="coverMode"]:checked').value;
    const name = coverVal('#coverName'), id = coverVal('#coverId'), section = coverVal('#coverSection');
    const members = mode === 'group' ? coverMembers.filter((m) => m.name.trim() || m.id.trim()) : [];

    if (uni) {
      drawCoverSeal(doc, cx, y, 40);
      y += 64;
      doc.setFont('times', 'bold'); doc.setFontSize(21); doc.setTextColor(20, 60, 90);
      doc.text(uni, cx, y, { align: 'center' }); y += 22;
      any = true;
    }
    if (dept) {
      doc.setFont('times', 'normal'); doc.setFontSize(12.5); doc.setTextColor(46, 110, 150);
      doc.text(dept, cx, y, { align: 'center' }); y += 18;
      any = true;
    }
    if (uni || dept) {
      y += 10;
      doc.setDrawColor(26, 82, 118); doc.setLineWidth(1);
      doc.line(marginX, y, W - marginX, y);
      y += 40;
    }

    if (docType) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(130, 130, 130);
      doc.text(docType.toUpperCase(), cx, y, { align: 'center' }); y += 26;
      any = true;
    }
    if (title) {
      doc.setFont('times', 'bold'); doc.setFontSize(26); doc.setTextColor(20, 60, 90);
      const lines = doc.splitTextToSize(title, W - 150);
      lines.forEach((l) => { doc.text(l, cx, y, { align: 'center' }); y += 30; });
      any = true;
    }
    if (code) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(46, 110, 150);
      doc.text(code, cx, y, { align: 'center' }); y += 24;
      any = true;
    }
    if (title || code || docType) {
      y += 16;
      doc.setDrawColor(26, 82, 118); doc.setLineWidth(1);
      doc.line(marginX, y, W - marginX, y);
      y += 40;
    }

    const hasSubmitter = mode === 'group' ? members.length > 0 : Boolean(name || id || section);
    if (hasSubmitter) {
      doc.setFont('times', 'italic'); doc.setFontSize(11); doc.setTextColor(90, 90, 90);
      doc.text(mode === 'group' ? 'Submitted By (Group)' : 'Submitted By', cx, y, { align: 'center' }); y += 20;

      if (mode === 'group') {
        members.forEach((m) => {
          doc.setFont('times', 'bold'); doc.setFontSize(13.5); doc.setTextColor(20, 20, 20);
          const line = [m.name.trim(), m.id.trim() ? `ID: ${m.id.trim()}` : ''].filter(Boolean).join('   ·   ');
          doc.text(line, cx, y, { align: 'center' }); y += 18;
        });
      } else {
        if (name) { doc.setFont('times', 'bold'); doc.setFontSize(16); doc.setTextColor(20, 20, 20); doc.text(name, cx, y, { align: 'center' }); y += 19; }
        if (id) { doc.setFont('times', 'normal'); doc.setFontSize(12); doc.setTextColor(60, 60, 60); doc.text(`ID: ${id}`, cx, y, { align: 'center' }); y += 16; }
        if (section) { doc.setFont('times', 'normal'); doc.setFontSize(12); doc.setTextColor(60, 60, 60); doc.text(`Section: ${section}`, cx, y, { align: 'center' }); y += 16; }
      }
      y += 20;
      any = true;
    }

    if (facName || facInitial) {
      doc.setFont('times', 'italic'); doc.setFontSize(11); doc.setTextColor(90, 90, 90);
      doc.text('Submitted To', cx, y, { align: 'center' }); y += 18;
      doc.setFont('times', 'normal'); doc.setFontSize(13); doc.setTextColor(20, 20, 20);
      const facLine = [facName, facInitial ? `(${facInitial})` : ''].filter(Boolean).join(' ');
      doc.text(facLine, cx, y, { align: 'center' }); y += 24;
      any = true;
    }

    if (assignNum) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(11.5); doc.setTextColor(60, 60, 60);
      doc.text(assignNum, cx, y, { align: 'center' }); y += 20;
      any = true;
    }

    if (date) {
      doc.setFont('times', 'italic'); doc.setFontSize(11); doc.setTextColor(90, 90, 90);
      doc.text(date, cx, y, { align: 'center' }); y += 20;
      any = true;
    }

    if (!any) {
      coverStatus.textContent = 'Fill in at least one field first — an all-blank page has nothing to show.';
      return;
    }

    doc.save('cover-page.pdf');
    coverStatus.textContent = 'Done — cover-page.pdf downloaded.';
  } catch (error) {
    console.error(error);
    coverStatus.textContent = 'Something went wrong while making the cover page. Please try again.';
  } finally {
    coverButton.disabled = false;
  }
}

coverButton.addEventListener('click', makeCoverPage);