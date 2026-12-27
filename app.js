(() => {
  "use strict";
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }

  const $ = (selector, root = document) => root.querySelector(selector);

  function setStatus(nodeOrId, message, kind = "") {
    const node = typeof nodeOrId === "string" ? document.getElementById(nodeOrId) : nodeOrId;
    if (!node) return;
    node.textContent = message;
    node.className = "status" + (kind ? " " + kind : "");
  }

  function safeBaseName(value, fallback) {
    const result = (value || fallback).trim().replace(/\.pdf$/i, "").replace(/[^a-z0-9 _-]/gi, "").replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 80);
    return result || fallback;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ---------- Tabs ----------
  function activateTab(tab) {
    document.querySelectorAll(".tool-tab").forEach((item) => {
      const active = item === tab;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
      item.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(item.dataset.panel);
      panel.hidden = !active;
      panel.classList.toggle("active", active);
    });
  }

  document.querySelectorAll(".tool-tab").forEach((tab, index, tabs) => {
    tab.tabIndex = index === 0 ? 0 : -1;
    tab.addEventListener("click", () => activateTab(tab));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const next =
        event.key === "Home" ? 0
          : event.key === "End" ? tabs.length - 1
            : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      activateTab(tabs[next]);
      tabs[next].focus();
    });
  });

  // ---------- 01: Images to PDF (original logic) ----------
  const fileInput = $("#fileInput");
  const dropZone = $("#dropZone");
  const pagesArea = $("#pagesArea");
  const imageList = $("#imageList");
  const downloadButton = $("#downloadButton");
  const status = $("#status");
  let pages = [];
  let draggedId = null;

  function naturalSort(a, b) {
    return a.file.name.localeCompare(b.file.name, undefined, { numeric: true, sensitivity: "base" });
  }

  function addFiles(files) {
    const images = [...files].filter((file) => file.type.startsWith("image/"));
    if (!images.length) { setStatus(status, "Please choose image files.", "error"); return; }
    pages.push(...images.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), rotation: 0 })));
    pages.sort(naturalSort); // auto-order: 1, 2, 3, ... 10, 11
    render();
    setStatus(status, `${images.length} image${images.length === 1 ? "" : "s"} added and sorted.`);
  }

  function render() {
    imageList.innerHTML = "";
    pages.forEach((page, index) => {
      const card = document.createElement("li");
      card.className = "page-card";
      card.draggable = true;
      card.dataset.id = page.id;

      const thumb = document.createElement("div");
      thumb.className = "thumb";
      const img = document.createElement("img");
      img.src = page.url;
      img.alt = `Page ${index + 1} preview`;
      img.style.transform = `rotate(${page.rotation}deg)${page.rotation % 180 ? " scale(.7)" : ""}`;
      thumb.append(img);

      const meta = document.createElement("div");
      meta.className = "card-meta";
      const num = document.createElement("span");
      num.className = "page-number";
      num.textContent = index + 1;
      const fname = document.createElement("span");
      fname.className = "filename";
      fname.title = page.file.name;
      fname.textContent = page.file.name;
      meta.append(num, fname);

      const rotate = document.createElement("button");
      rotate.className = "rotate";
      rotate.type = "button";
      rotate.setAttribute("aria-label", `Rotate ${page.file.name}`);
      rotate.textContent = "↻";

      const remove = document.createElement("button");
      remove.className = "remove";
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${page.file.name}`);
      remove.textContent = "×";

      const actions = document.createElement("div");
      actions.className = "page-card-actions";
      const leftBtn = document.createElement("button");
      leftBtn.className = "move-btn";
      leftBtn.type = "button";
      leftBtn.textContent = "←";
      leftBtn.disabled = index === 0;
      leftBtn.setAttribute("aria-label", `Move ${page.file.name} earlier`);
      leftBtn.addEventListener("click", (e) => { e.stopPropagation(); if (index > 0) { [pages[index - 1], pages[index]] = [pages[index], pages[index - 1]]; render(); } });
      const rightBtn = document.createElement("button");
      rightBtn.className = "move-btn";
      rightBtn.type = "button";
      rightBtn.textContent = "→";
      rightBtn.disabled = index === pages.length - 1;
      rightBtn.setAttribute("aria-label", `Move ${page.file.name} later`);
      rightBtn.addEventListener("click", (e) => { e.stopPropagation(); if (index < pages.length - 1) { [pages[index], pages[index + 1]] = [pages[index + 1], pages[index]]; render(); } });
      actions.append(leftBtn, rightBtn, rotate, remove);
      card.append(thumb, meta, actions);
      card.addEventListener("dragstart", () => { draggedId = page.id; card.classList.add("drag-source"); });
      card.addEventListener("dragend", () => { draggedId = null; imageList.querySelectorAll(".page-card").forEach((c) => c.classList.remove("drag-source", "drag-over")); });
      card.addEventListener("dragover", (event) => { event.preventDefault(); if (draggedId !== page.id) card.classList.add("drag-over"); });
      card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
      card.addEventListener("drop", (event) => { event.preventDefault(); movePage(draggedId, page.id); });
      remove.addEventListener("click", () => removePage(page.id));
      rotate.addEventListener("click", (e) => { e.stopPropagation(); page.rotation = (page.rotation + 90) % 360; render(); });
      imageList.append(card);
    });
    $("#pageCount").textContent = `${pages.length} page${pages.length === 1 ? "" : "s"}`;
    pagesArea.hidden = pages.length === 0;
    dropZone.hidden = pages.length > 0;
    downloadButton.disabled = pages.length === 0;
  }

  function movePage(fromId, toId) {
    const from = pages.findIndex((p) => p.id === fromId);
    const to = pages.findIndex((p) => p.id === toId);
    if (from < 0 || to < 0 || from === to) return;
    pages.splice(to, 0, pages.splice(from, 1)[0]);
    render();
  }

  function removePage(id) {
    const page = pages.find((p) => p.id === id);
    if (page) URL.revokeObjectURL(page.url);
    pages = pages.filter((p) => p.id !== id);
    render();
  }

  function pdfImageFormat(file) {
    if (file.type === "image/png") return "PNG";
    if (file.type === "image/webp") return "WEBP";
    return "JPEG";
  }

  async function imageData(file, quality, rotation = 0) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          if (!quality && !rotation) { resolve({ img, format: pdfImageFormat(file) }); return; }
          const turn = rotation % 180 !== 0;
          const canvas = document.createElement("canvas");
          canvas.width = turn ? img.naturalHeight : img.naturalWidth;
          canvas.height = turn ? img.naturalWidth : img.naturalHeight;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.translate(canvas.width / 2, canvas.height / 2);
          ctx.rotate((rotation * Math.PI) / 180);
          ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
          const out = new Image();
          out.onload = () => resolve({ img: out, format: "JPEG" });
          out.onerror = reject;
          out.src = canvas.toDataURL("image/jpeg", quality || 0.92);
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function makePdf() {
    if (!pages.length || !window.jspdf) {
      setStatus(status, "PDF library could not load. Check your internet connection and try again.", "error");
      return;
    }
    const compress = $("#imgCompress").checked;
    downloadButton.disabled = true;
    setStatus(status, compress ? "Compressing and building your PDF…" : "Building your PDF…");
    try {
      const { jsPDF } = window.jspdf;
      const format = $("#pageSize").value;
      const orientation = $("#orientation").value;
      const pdf = new jsPDF({ orientation, unit: "mm", format, compress: true });
      const fit = $("#fit").value;
      const quality = compress ? 0.6 : null;
      const orderedPages = $("#reversePdf").checked ? [...pages].reverse() : pages;
      for (let i = 0; i < orderedPages.length; i++) {
        if (i) pdf.addPage(format, orientation);
        const { img, format: imgFormat } = await imageData(orderedPages[i].file, quality, orderedPages[i].rotation);
        const w = pdf.internal.pageSize.getWidth();
        const h = pdf.internal.pageSize.getHeight();
        const ratio = fit === "cover"
          ? Math.max(w / img.naturalWidth, h / img.naturalHeight)
          : Math.min(w / img.naturalWidth, h / img.naturalHeight);
        const iw = img.naturalWidth * ratio;
        const ih = img.naturalHeight * ratio;
        pdf.addImage(img, imgFormat, (w - iw) / 2, (h - ih) / 2, iw, ih, undefined, "FAST");
      }
      pdf.save("image-order.pdf");
      setStatus(status, `Done — ${orderedPages.length} pages downloaded${$("#reversePdf").checked ? " in reverse order" : " in your chosen order"}.`, "success");
    } catch (error) {
      console.error(error);
      setStatus(status, "Something went wrong while making the PDF. Please try again.", "error");
    } finally {
      downloadButton.disabled = pages.length === 0;
    }
  }

  $("#browseButton").addEventListener("click", (event) => { event.stopPropagation(); fileInput.click(); });
  $("#addMoreButton").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", (event) => { addFiles(event.target.files); fileInput.value = ""; });
  dropZone.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fileInput.click(); } });
  ["dragenter", "dragover"].forEach((type) => dropZone.addEventListener(type, (event) => { event.preventDefault(); dropZone.classList.add("dragging"); }));
  ["dragleave", "drop"].forEach((type) => dropZone.addEventListener(type, (event) => { event.preventDefault(); dropZone.classList.remove("dragging"); }));
  dropZone.addEventListener("drop", (event) => addFiles(event.dataTransfer.files));
  $("#sortButton").addEventListener("click", () => { pages.sort(naturalSort); render(); setStatus(status, "Pages sorted by filename."); });
  $("#reverseButton").addEventListener("click", () => { pages.reverse(); render(); setStatus(status, "Page order reversed — last image is now first."); });
  $("#clearButton").addEventListener("click", () => { pages.forEach((page) => URL.revokeObjectURL(page.url)); pages = []; render(); setStatus(status, "All images cleared."); });
  downloadButton.addEventListener("click", makePdf);

  // ---------- 02: Reverse a PDF (original logic) ----------
  // Re-encodes embedded JPEG images at a lower quality so "compress" actually
  // shrinks the file, not just the internal PDF structure. Non-JPEG image
  // streams (e.g. raw PNG data) are left untouched.
  async function recompressPdfImages(pdfDoc, quality, maxDimension) {
    const { PDFName, PDFRawStream } = window.PDFLib;
    let count = 0;
    for (const page of pdfDoc.getPages()) {
      const resources = page.node.Resources();
      if (!resources) continue;
      const xObjects = resources.lookup(PDFName.of("XObject"));
      if (!xObjects || typeof xObjects.entries !== "function") continue;
      for (const [name, ref] of xObjects.entries()) {
        let xObject;
        try { xObject = pdfDoc.context.lookup(ref); } catch { continue; }
        if (!(xObject instanceof PDFRawStream)) continue;
        const subtype = xObject.dict.get(PDFName.of("Subtype"));
        if (!subtype || subtype.toString() !== "/Image") continue;
        const filter = xObject.dict.get(PDFName.of("Filter"));
        if (!filter || !filter.toString().includes("/DCTDecode")) continue; // only re-encode JPEGs
        try {
          const originalBytes = xObject.getContents();
          const bitmap = await createImageBitmap(new Blob([originalBytes], { type: "image/jpeg" }));
          const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const newBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
          const newBytes = new Uint8Array(await newBlob.arrayBuffer());
          if (newBytes.length < originalBytes.length) {
            const embedded = await pdfDoc.embedJpg(newBytes);
            xObjects.set(name, embedded.ref);
            pdfDoc.context.delete(ref); // drop the old, larger image data so it isn't saved too
            count++;
          }
        } catch (imgError) {
          console.warn("Skipped an image during compression:", imgError);
        }
      }
    }
    return count;
  }

  const pdfInput = $("#pdfInput");
  const pdfDropZone = $("#pdfDropZone");
  const choosePdfButton = $("#choosePdfButton");
  const pdfFileName = $("#pdfFileName");
  const pdfFileMeta = $("#pdfFileMeta");
  const clearReversePdf = $("#clearReversePdf");
  const reversePdfFileButton = $("#reversePdfFileButton");
  const pdfStatus = $("#pdfStatus");
  let selectedPdfFile = null;

  const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

  function setReversePdfFile(file) {
    if (!file) return;
    if (!isPdf(file)) { setStatus(pdfStatus, "Choose a PDF file to continue.", "error"); return; }
    selectedPdfFile = file;
    pdfFileName.textContent = file.name;
    pdfFileMeta.textContent = `${formatBytes(file.size)} · ready to reverse`;
    clearReversePdf.hidden = false;
    reversePdfFileButton.disabled = false;
    setStatus(pdfStatus, "");
  }

  choosePdfButton.addEventListener("click", (e) => { e.stopPropagation(); pdfInput.click(); });
  pdfDropZone.addEventListener("click", () => pdfInput.click());
  pdfDropZone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pdfInput.click(); } });
  ["dragenter", "dragover"].forEach((t) => pdfDropZone.addEventListener(t, (e) => { e.preventDefault(); pdfDropZone.classList.add("dragging"); }));
  ["dragleave", "drop"].forEach((t) => pdfDropZone.addEventListener(t, (e) => { e.preventDefault(); pdfDropZone.classList.remove("dragging"); }));
  pdfDropZone.addEventListener("drop", (e) => { if (e.dataTransfer.files[0]) setReversePdfFile(e.dataTransfer.files[0]); });
  pdfInput.addEventListener("change", (event) => {
    if (event.target.files[0]) setReversePdfFile(event.target.files[0]);
    pdfInput.value = "";
  });
  clearReversePdf.addEventListener("click", () => {
    selectedPdfFile = null;
    pdfFileName.textContent = "No file selected";
    pdfFileMeta.textContent = "Choose a PDF to begin";
    clearReversePdf.hidden = true;
    reversePdfFileButton.disabled = true;
    setStatus(pdfStatus, "");
  });

  reversePdfFileButton.addEventListener("click", async () => {
    if (!selectedPdfFile || !window.PDFLib) {
      setStatus(pdfStatus, "PDF library could not load. Check your internet connection and try again.", "error");
      return;
    }
    const compress = $("#reverseCompress").checked;
    reversePdfFileButton.disabled = true;
    setStatus(pdfStatus, "Reversing your PDF…");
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
        setStatus(pdfStatus, "Compressing images…");
        imagesCompressed = await recompressPdfImages(newDoc, 0.4, 1600);
      }
      const outBytes = await newDoc.save({ useObjectStreams: true });
      downloadBlob(new Blob([outBytes], { type: "application/pdf" }), `${selectedPdfFile.name.replace(/\.pdf$/i, "")}-reversed.pdf`);
      const sizeNote = compress
        ? (imagesCompressed
            ? ` — ${imagesCompressed} image${imagesCompressed === 1 ? "" : "s"} compressed (${formatBytes(bytes.byteLength)} → ${formatBytes(outBytes.byteLength)})`
            : " — no compressible (JPEG) images found, saved as-is")
        : "";
      setStatus(pdfStatus, `Done — ${pageCount} pages reversed and downloaded${sizeNote}.`, "success");
    } catch (error) {
      console.error(error);
      setStatus(pdfStatus, "Something went wrong while reversing the PDF. Please try again.", "error");
    } finally {
      reversePdfFileButton.disabled = !selectedPdfFile;
    }
  });

  // ---------- 03: Merge PDFs (original logic) ----------
  const mergeDrop = $("#mergeDrop");
  const mergeFileInput = $("#mergeFileInput");
  const mergeFolderInput = $("#mergeFolderInput");
  const mergeList = $("#mergeList");
  const mergeButton = $("#mergeButton");
  const mergeStatus = $("#mergeStatus");
  let mergeItems = [];
  let mergeDragId = null;

  const pathSort = (a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" });

  function addMergeEntries(entries) {
    const pdfs = entries.filter((e) => isPdf(e.file));
    if (!pdfs.length) { setStatus(mergeStatus, "No PDFs found.", "error"); return; }
    for (const e of pdfs) mergeItems.push({ id: crypto.randomUUID(), file: e.file, path: e.path });
    mergeItems.sort(pathSort);
    renderMerge();
    setStatus(mergeStatus, `${pdfs.length} PDF${pdfs.length === 1 ? "" : "s"} added and sorted.`);
  }

  function addMergeFromInput(files) {
    addMergeEntries([...files].map((file) => ({ file, path: file.webkitRelativePath || file.name })));
  }

  async function readEntry(entry, out) {
    if (entry.isFile) {
      const file = await new Promise((res, rej) => entry.file(res, rej));
      out.push({ file, path: entry.fullPath.replace(/^\//, "") });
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
    setStatus(mergeStatus, "Reading folders…");
    const out = [];
    for (const entry of entries) await readEntry(entry, out);
    addMergeEntries(out);
  }

  function renderMerge() {
    mergeList.innerHTML = "";
    const frag = document.createDocumentFragment();
    mergeItems.forEach((item, i) => {
      const li = document.createElement("li");
      li.className = "merge-row";
      li.draggable = true;
      li.dataset.id = item.id;
      li.innerHTML = `<span class="merge-num">${i + 1}</span><span class="merge-path"></span><span class="merge-size">${formatBytes(item.file.size)}</span><span class="row-actions"><button class="move-btn merge-up" type="button" aria-label="Move up"${i === 0 ? " disabled" : ""}>↑</button><button class="move-btn merge-down" type="button" aria-label="Move down"${i === mergeItems.length - 1 ? " disabled" : ""}>↓</button><button class="merge-remove" type="button" aria-label="Remove">×</button></span>`;
      li.querySelector(".merge-path").textContent = item.path;
      li.querySelector(".merge-path").title = item.path;
      frag.append(li);
    });
    mergeList.append(frag);
    $("#mergeCount").textContent = `${mergeItems.length} PDF${mergeItems.length === 1 ? "" : "s"}`;
    $("#mergeArea").hidden = mergeItems.length === 0;
    mergeDrop.hidden = mergeItems.length > 0;
    mergeButton.disabled = mergeItems.length === 0;
  }

  mergeList.addEventListener("dragstart", (e) => {
    const row = e.target.closest(".merge-row");
    if (!row) return;
    mergeDragId = row.dataset.id;
    row.classList.add("drag-source");
  });
  mergeList.addEventListener("dragend", () => {
    mergeDragId = null;
    mergeList.querySelectorAll(".drag-source, .drag-over").forEach((r) => r.classList.remove("drag-source", "drag-over"));
  });
  mergeList.addEventListener("dragover", (e) => {
    const row = e.target.closest(".merge-row");
    if (!row) return;
    e.preventDefault();
    mergeList.querySelectorAll(".drag-over").forEach((r) => r.classList.remove("drag-over"));
    if (row.dataset.id !== mergeDragId) row.classList.add("drag-over");
  });
  mergeList.addEventListener("drop", (e) => {
    const row = e.target.closest(".merge-row");
    if (!row || !mergeDragId) return;
    e.preventDefault();
    const from = mergeItems.findIndex((p) => p.id === mergeDragId);
    const to = mergeItems.findIndex((p) => p.id === row.dataset.id);
    if (from < 0 || to < 0 || from === to) return;
    mergeItems.splice(to, 0, mergeItems.splice(from, 1)[0]);
    renderMerge();
  });
  mergeList.addEventListener("click", (e) => {
    const row = e.target.closest(".merge-row");
    if (!row) return;
    const id = row.dataset.id;
    const idx = mergeItems.findIndex((p) => p.id === id);
    if (e.target.closest(".merge-up") && idx > 0) {
      [mergeItems[idx - 1], mergeItems[idx]] = [mergeItems[idx], mergeItems[idx - 1]];
      renderMerge();
      return;
    }
    if (e.target.closest(".merge-down") && idx >= 0 && idx < mergeItems.length - 1) {
      [mergeItems[idx], mergeItems[idx + 1]] = [mergeItems[idx + 1], mergeItems[idx]];
      renderMerge();
      return;
    }
    if (e.target.closest(".merge-remove")) {
      mergeItems = mergeItems.filter((p) => p.id !== id);
      renderMerge();
    }
  });

  $("#mergeBrowseFiles").addEventListener("click", (e) => { e.stopPropagation(); mergeFileInput.click(); });
  $("#mergeBrowseFolder").addEventListener("click", (e) => { e.stopPropagation(); mergeFolderInput.click(); });
  $("#mergeAddFiles").addEventListener("click", () => mergeFileInput.click());
  $("#mergeAddFolder").addEventListener("click", () => mergeFolderInput.click());
  mergeFileInput.addEventListener("change", (e) => { addMergeFromInput(e.target.files); mergeFileInput.value = ""; });
  mergeFolderInput.addEventListener("change", (e) => { addMergeFromInput(e.target.files); mergeFolderInput.value = ""; });
  mergeDrop.addEventListener("click", () => mergeFileInput.click());
  mergeDrop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); mergeFileInput.click(); } });
  ["dragenter", "dragover"].forEach((t) => mergeDrop.addEventListener(t, (e) => { e.preventDefault(); mergeDrop.classList.add("dragging"); }));
  ["dragleave", "drop"].forEach((t) => mergeDrop.addEventListener(t, (e) => { e.preventDefault(); mergeDrop.classList.remove("dragging"); }));
  mergeDrop.addEventListener("drop", (e) => addMergeFromDrop(e.dataTransfer));
  $("#mergeSort").addEventListener("click", () => { mergeItems.sort(pathSort); renderMerge(); setStatus(mergeStatus, "Sorted by path."); });
  $("#mergeReverse").addEventListener("click", () => { mergeItems.reverse(); renderMerge(); setStatus(mergeStatus, "Order reversed."); });
  $("#mergeClear").addEventListener("click", () => { mergeItems = []; renderMerge(); setStatus(mergeStatus, "All PDFs cleared."); });

  async function drawTitlePage(doc, font, rawTitle) {
    const { rgb } = window.PDFLib;
    const title = rawTitle.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "?"); // built-in font is Latin only
    const W = 595.28;
    const H = 841.89;
    const maxW = W - 120;
    const page = doc.addPage([W, H]);
    const wrap = (s) => {
      const lines = [];
      let line = "";
      for (const word of title.split(/\s+/)) {
        const t = line ? line + " " + word : word;
        if (!line || font.widthOfTextAtSize(t, s) <= maxW) line = t;
        else { lines.push(line); line = word; }
      }
      lines.push(line);
      return lines;
    };
    let size = 56;
    let lines = wrap(size);
    while (lines.some((l) => font.widthOfTextAtSize(l, size) > maxW) && size > 16) {
      size -= 2;
      lines = wrap(size);
    }
    const lh = size * 1.25;
    let y = H / 2 + (lines.length * lh) / 2 - size;
    for (const l of lines) {
      page.drawText(l, { x: (W - font.widthOfTextAtSize(l, size)) / 2, y, size, font, color: rgb(0, 0, 0) });
      y -= lh;
    }
  }

  mergeButton.addEventListener("click", async () => {
    if (!mergeItems.length || !window.PDFLib) {
      setStatus(mergeStatus, "PDF library could not load. Check your internet connection and try again.", "error");
      return;
    }
    mergeButton.disabled = true;
    const { PDFDocument, StandardFonts } = window.PDFLib;
    const failed = [];
    let pageTotal = 0;
    try {
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.HelveticaBold);
      const coverTitle = $("#mergeTitle").value.trim();
      const eachTitle = $("#mergeEachTitle").checked;
      if (coverTitle) { await drawTitlePage(out, font, coverTitle); pageTotal++; }
      for (let i = 0; i < mergeItems.length; i++) {
        setStatus(mergeStatus, `Merging ${i + 1} / ${mergeItems.length}…`);
        try {
          const src = await PDFDocument.load(await mergeItems[i].file.arrayBuffer(), { ignoreEncryption: true });
          const copied = await out.copyPages(src, src.getPageIndices());
          if (eachTitle) { await drawTitlePage(out, font, mergeItems[i].file.name.replace(/\.pdf$/i, "")); pageTotal++; }
          copied.forEach((p) => out.addPage(p));
          pageTotal += copied.length;
        } catch (err) {
          console.warn("Skipped", mergeItems[i].path, err);
          failed.push(mergeItems[i].path);
        }
        if (i % 5 === 0) await new Promise((r) => setTimeout(r, 0)); // let the UI repaint
      }
      setStatus(mergeStatus, "Saving…");
      const bytes = await out.save({ useObjectStreams: true });
      downloadBlob(new Blob([bytes], { type: "application/pdf" }), "merged.pdf");
      setStatus(
        mergeStatus,
        `Done — ${mergeItems.length - failed.length} PDFs, ${pageTotal} pages merged (${formatBytes(bytes.byteLength)})` +
          (failed.length ? `. Skipped ${failed.length} unreadable: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}` : "."),
        "success"
      );
    } catch (error) {
      console.error(error);
      setStatus(mergeStatus, "Something went wrong while merging. Try fewer files at once.", "error");
    } finally {
      mergeButton.disabled = mergeItems.length === 0;
    }
  });

  // ---------- 04: Docs to PDF (original logic) ----------
  const docDrop = $("#docDrop");
  const docFileInput = $("#docFileInput");
  const docFolderInput = $("#docFolderInput");
  const docList = $("#docList");
  const docButton = $("#docButton");
  const docStatus = $("#docStatus");
  let docItems = [];
  let docDragId = null;

  const isDocx = (file) => /\.docx$/i.test(file.name) && !file.name.startsWith("~$"); // skip Word temp files

  function addDocEntries(entries) {
    const docs = entries.filter((e) => isDocx(e.file));
    if (!docs.length) {
      setStatus(docStatus, "No .docx files found. Old .doc files need to be re-saved as .docx first.", "error");
      return;
    }
    for (const e of docs) docItems.push({ id: crypto.randomUUID(), file: e.file, path: e.path });
    docItems.sort(pathSort);
    renderDocs();
    setStatus(docStatus, `${docs.length} doc${docs.length === 1 ? "" : "s"} added and sorted.`);
  }

  function addDocFromInput(files) {
    addDocEntries([...files].map((file) => ({ file, path: file.webkitRelativePath || file.name })));
  }

  async function addDocFromDrop(dataTransfer) {
    const entries = [...dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (!entries.length) { addDocFromInput(dataTransfer.files); return; }
    setStatus(docStatus, "Reading folders…");
    const out = [];
    for (const entry of entries) await readEntry(entry, out);
    addDocEntries(out);
  }

  function renderDocs() {
    docList.innerHTML = "";
    const frag = document.createDocumentFragment();
    docItems.forEach((item, i) => {
      const li = document.createElement("li");
      li.className = "merge-row";
      li.draggable = true;
      li.dataset.id = item.id;
      li.innerHTML = `<span class="merge-num">${i + 1}</span><span class="merge-path"></span><span class="merge-size">${formatBytes(item.file.size)}</span><span class="row-actions"><button class="move-btn doc-up" type="button" aria-label="Move up"${i === 0 ? " disabled" : ""}>↑</button><button class="move-btn doc-down" type="button" aria-label="Move down"${i === docItems.length - 1 ? " disabled" : ""}>↓</button><button class="merge-remove" type="button" aria-label="Remove">×</button></span>`;
      li.querySelector(".merge-path").textContent = item.path;
      li.querySelector(".merge-path").title = item.path;
      frag.append(li);
    });
    docList.append(frag);
    $("#docCount").textContent = `${docItems.length} doc${docItems.length === 1 ? "" : "s"}`;
    $("#docArea").hidden = docItems.length === 0;
    docDrop.hidden = docItems.length > 0;
    docButton.disabled = docItems.length === 0;
    $("#docButtonLabel").textContent = docItems.length > 1 ? "Convert & Merge" : "Convert & Download";
  }

  docList.addEventListener("dragstart", (e) => {
    const row = e.target.closest(".merge-row");
    if (!row) return;
    docDragId = row.dataset.id;
    row.classList.add("drag-source");
  });
  docList.addEventListener("dragend", () => {
    docDragId = null;
    docList.querySelectorAll(".drag-source, .drag-over").forEach((r) => r.classList.remove("drag-source", "drag-over"));
  });
  docList.addEventListener("dragover", (e) => {
    const row = e.target.closest(".merge-row");
    if (!row) return;
    e.preventDefault();
    docList.querySelectorAll(".drag-over").forEach((r) => r.classList.remove("drag-over"));
    if (row.dataset.id !== docDragId) row.classList.add("drag-over");
  });
  docList.addEventListener("drop", (e) => {
    const row = e.target.closest(".merge-row");
    if (!row || !docDragId) return;
    e.preventDefault();
    const from = docItems.findIndex((p) => p.id === docDragId);
    const to = docItems.findIndex((p) => p.id === row.dataset.id);
    if (from < 0 || to < 0 || from === to) return;
    docItems.splice(to, 0, docItems.splice(from, 1)[0]);
    renderDocs();
  });
  docList.addEventListener("click", (e) => {
    const row = e.target.closest(".merge-row");
    if (!row) return;
    const id = row.dataset.id;
    const idx = docItems.findIndex((p) => p.id === id);
    if (e.target.closest(".doc-up") && idx > 0) {
      [docItems[idx - 1], docItems[idx]] = [docItems[idx], docItems[idx - 1]];
      renderDocs();
      return;
    }
    if (e.target.closest(".doc-down") && idx >= 0 && idx < docItems.length - 1) {
      [docItems[idx], docItems[idx + 1]] = [docItems[idx + 1], docItems[idx]];
      renderDocs();
      return;
    }
    if (e.target.closest(".merge-remove")) {
      docItems = docItems.filter((p) => p.id !== id);
      renderDocs();
    }
  });

  $("#docBrowseFiles").addEventListener("click", (e) => { e.stopPropagation(); docFileInput.click(); });
  $("#docBrowseFolder").addEventListener("click", (e) => { e.stopPropagation(); docFolderInput.click(); });
  $("#docAddFiles").addEventListener("click", () => docFileInput.click());
  $("#docAddFolder").addEventListener("click", () => docFolderInput.click());
  docFileInput.addEventListener("change", (e) => { addDocFromInput(e.target.files); docFileInput.value = ""; });
  docFolderInput.addEventListener("change", (e) => { addDocFromInput(e.target.files); docFolderInput.value = ""; });
  docDrop.addEventListener("click", () => docFileInput.click());
  docDrop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); docFileInput.click(); } });
  ["dragenter", "dragover"].forEach((t) => docDrop.addEventListener(t, (e) => { e.preventDefault(); docDrop.classList.add("dragging"); }));
  ["dragleave", "drop"].forEach((t) => docDrop.addEventListener(t, (e) => { e.preventDefault(); docDrop.classList.remove("dragging"); }));
  docDrop.addEventListener("drop", (e) => addDocFromDrop(e.dataTransfer));
  $("#docSort").addEventListener("click", () => { docItems.sort(pathSort); renderDocs(); setStatus(docStatus, "Sorted by path."); });
  $("#docReverse").addEventListener("click", () => { docItems.reverse(); renderDocs(); setStatus(docStatus, "Order reversed."); });
  $("#docClear").addEventListener("click", () => { docItems = []; renderDocs(); setStatus(docStatus, "All docs cleared."); });

  async function renderDocxPages(file) {
    const host = $("#docRender");
    host.innerHTML = "";
    try {
      await window.docx.renderAsync(await file.arrayBuffer(), host, null, { inWrapper: false, breakPages: true });
      await Promise.all([...host.querySelectorAll("img")].map((img) => img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; })));
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const sections = [...host.querySelectorAll("section.docx")];
      if (!sections.length) throw new Error("No pages rendered");
      const result = [];
      for (const sec of sections) {
        const canvas = await window.html2canvas(sec, {
          scale: 2,
          backgroundColor: "#ffffff",
          useCORS: true,
          onclone: (d) => { const h = d.getElementById("docRender"); if (h) { h.style.left = "0"; h.style.top = "0"; } }
        });
        result.push({ url: canvas.toDataURL("image/jpeg", 0.85), w: sec.offsetWidth * 0.75, h: sec.offsetHeight * 0.75 });
      }
      return result;
    } finally {
      host.innerHTML = "";
    }
  }

  docButton.addEventListener("click", async () => {
    if (!docItems.length) return;
    const missing = [["docx-preview", window.docx], ["html2canvas", window.html2canvas], ["pdf-lib", window.PDFLib]].filter(([, v]) => !v).map(([n]) => n);
    if (missing.length) {
      setStatus(docStatus, `Could not load: ${missing.join(", ")}. Hard refresh (Ctrl+F5) and try again.`, "error");
      return;
    }
    docButton.disabled = true;
    const { PDFDocument, StandardFonts } = window.PDFLib;
    const single = docItems.length === 1;
    const failed = [];
    let pageTotal = 0;
    try {
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.HelveticaBold);
      const coverTitle = single ? "" : $("#docTitle").value.trim();
      const eachTitle = !single && $("#docEachTitle").checked;
      if (coverTitle) { await drawTitlePage(out, font, coverTitle); pageTotal++; }
      for (let i = 0; i < docItems.length; i++) {
        setStatus(docStatus, single ? "Converting…" : `Converting ${i + 1} / ${docItems.length}…`);
        await new Promise((r) => setTimeout(r, 0));
        try {
          const rendered = await renderDocxPages(docItems[i].file);
          if (eachTitle) { await drawTitlePage(out, font, docItems[i].file.name.replace(/\.docx$/i, "")); pageTotal++; }
          for (const p of rendered) {
            const img = await out.embedJpg(p.url);
            const page = out.addPage([p.w, p.h]);
            page.drawImage(img, { x: 0, y: 0, width: p.w, height: p.h });
            pageTotal++;
          }
        } catch (err) {
          console.warn("Skipped", docItems[i].path, err);
          failed.push(docItems[i].path);
        }
      }
      if (!out.getPageCount()) {
        setStatus(docStatus, "Nothing could be converted. The file may be corrupted or password-protected.", "error");
        return;
      }
      setStatus(docStatus, "Saving…");
      const bytes = await out.save({ useObjectStreams: true });
      downloadBlob(
        new Blob([bytes], { type: "application/pdf" }),
        single ? docItems[0].file.name.replace(/\.docx$/i, "") + ".pdf" : "merged-docs.pdf"
      );
      setStatus(
        docStatus,
        `Done — ${docItems.length - failed.length} doc${docItems.length - failed.length === 1 ? "" : "s"}, ${pageTotal} pages (${formatBytes(bytes.byteLength)})` +
          (failed.length ? `. Skipped ${failed.length} unreadable: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}` : "."),
        "success"
      );
    } catch (error) {
      console.error(error);
      setStatus(docStatus, "Something went wrong while converting. Try fewer docs at once.", "error");
    } finally {
      docButton.disabled = docItems.length === 0;
    }
  });

  // ---------- 05: Photos to Doc (.docx) (original logic) ----------
  const photoDocInput = $("#photoDocInput");
  const photoDocDrop = $("#photoDocDrop");
  const photoDocArea = $("#photoDocArea");
  const photoDocList = $("#photoDocList");
  const photoDocButton = $("#photoDocButton");
  const photoDocStatus = $("#photoDocStatus");
  let photoDocPages = [];
  let photoDocDraggedId = null;

  function addPhotoDocFiles(files) {
    const images = [...files].filter((file) => file.type.startsWith("image/"));
    if (!images.length) { setStatus(photoDocStatus, "Please choose image files.", "error"); return; }
    photoDocPages.push(...images.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file), rotation: 0 })));
    photoDocPages.sort(naturalSort);
    renderPhotoDoc();
    setStatus(photoDocStatus, `${images.length} photo${images.length === 1 ? "" : "s"} added and sorted.`);
  }

  function renderPhotoDoc() {
    photoDocList.innerHTML = "";
    photoDocPages.forEach((page, index) => {
      const card = document.createElement("li");
      card.className = "page-card";
      card.draggable = true;
      card.dataset.id = page.id;

      const thumb = document.createElement("div");
      thumb.className = "thumb";
      const img = document.createElement("img");
      img.src = page.url;
      img.alt = `Photo ${index + 1} preview`;
      img.style.transform = `rotate(${page.rotation}deg)${page.rotation % 180 ? " scale(.7)" : ""}`;
      thumb.append(img);

      const meta = document.createElement("div");
      meta.className = "card-meta";
      const num = document.createElement("span");
      num.className = "page-number";
      num.textContent = index + 1;
      const fname = document.createElement("span");
      fname.className = "filename";
      fname.title = page.file.name;
      fname.textContent = page.file.name;
      meta.append(num, fname);

      const rotate = document.createElement("button");
      rotate.className = "rotate";
      rotate.type = "button";
      rotate.setAttribute("aria-label", `Rotate ${page.file.name}`);
      rotate.textContent = "↻";

      const remove = document.createElement("button");
      remove.className = "remove";
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${page.file.name}`);
      remove.textContent = "×";

      const actions = document.createElement("div");
      actions.className = "page-card-actions";
      const leftBtn = document.createElement("button");
      leftBtn.className = "move-btn";
      leftBtn.type = "button";
      leftBtn.textContent = "←";
      leftBtn.disabled = index === 0;
      leftBtn.setAttribute("aria-label", `Move ${page.file.name} earlier`);
      leftBtn.addEventListener("click", (e) => { e.stopPropagation(); if (index > 0) { [photoDocPages[index - 1], photoDocPages[index]] = [photoDocPages[index], photoDocPages[index - 1]]; renderPhotoDoc(); } });
      const rightBtn = document.createElement("button");
      rightBtn.className = "move-btn";
      rightBtn.type = "button";
      rightBtn.textContent = "→";
      rightBtn.disabled = index === photoDocPages.length - 1;
      rightBtn.setAttribute("aria-label", `Move ${page.file.name} later`);
      rightBtn.addEventListener("click", (e) => { e.stopPropagation(); if (index < photoDocPages.length - 1) { [photoDocPages[index], photoDocPages[index + 1]] = [photoDocPages[index + 1], photoDocPages[index]]; renderPhotoDoc(); } });
      actions.append(leftBtn, rightBtn, rotate, remove);
      card.append(thumb, meta, actions);
      card.addEventListener("dragstart", () => { photoDocDraggedId = page.id; card.classList.add("drag-source"); });
      card.addEventListener("dragend", () => { photoDocDraggedId = null; photoDocList.querySelectorAll(".page-card").forEach((c) => c.classList.remove("drag-source", "drag-over")); });
      card.addEventListener("dragover", (event) => { event.preventDefault(); if (photoDocDraggedId !== page.id) card.classList.add("drag-over"); });
      card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
      card.addEventListener("drop", (event) => { event.preventDefault(); movePhotoDocPage(photoDocDraggedId, page.id); });
      remove.addEventListener("click", () => removePhotoDocPage(page.id));
      rotate.addEventListener("click", (e) => { e.stopPropagation(); page.rotation = (page.rotation + 90) % 360; renderPhotoDoc(); });
      photoDocList.append(card);
    });
    $("#photoDocCount").textContent = `${photoDocPages.length} photo${photoDocPages.length === 1 ? "" : "s"}`;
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
    const canvas = document.createElement("canvas");
    canvas.width = turn ? bitmap.height : bitmap.width;
    canvas.height = turn ? bitmap.width : bitmap.height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
  }

  async function makePhotoDocx() {
    if (!photoDocPages.length || !window.JSZip) {
      setStatus(photoDocStatus, "ZIP library could not load. Check your internet connection and try again.", "error");
      return;
    }
    photoDocButton.disabled = true;
    setStatus(photoDocStatus, "Building your Word document…");
    try {
      const zip = new window.JSZip();
      const size = $("#photoDocSize").value;
      const orientation = $("#photoDocOrientation").value;
      const ordered = $("#photoDocReverseOut").checked ? [...photoDocPages].reverse() : photoDocPages;

      // Page dimensions in twips (1 inch = 1440 twips)
      let pageW = size === "letter" ? 12240 : 11906;
      let pageH = size === "letter" ? 15840 : 16838;
      if (orientation === "landscape") [pageW, pageH] = [pageH, pageW];
      const margin = 720; // 0.5 inch
      const maxW = (pageW - margin * 2) * 635; // twips -> EMUs
      const maxH = (pageH - margin * 2) * 635;

      const rels = [];
      const paragraphs = [];

      for (let i = 0; i < ordered.length; i++) {
        setStatus(photoDocStatus, `Processing photo ${i + 1} / ${ordered.length}…`);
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
            `<w:pPr>${i > 0 ? "<w:pageBreakBefore/>" : ""}<w:jc w:val="center"/></w:pPr>` +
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

      zip.file(
        "[Content_Types].xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Default Extension="jpg" ContentType="image/jpeg"/>` +
          `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
        `</Types>`
      );
      zip.file(
        "_rels/.rels",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
        `</Relationships>`
      );
      zip.file(
        "word/_rels/document.xml.rels",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`
      );
      zip.file(
        "word/document.xml",
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
          `<w:body>` +
            paragraphs.join("") +
            `<w:sectPr>` +
              `<w:pgSz w:w="${pageW}" w:h="${pageH}"${orientation === "landscape" ? ' w:orient="landscape"' : ""}/>` +
              `<w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/>` +
            `</w:sectPr>` +
          `</w:body>` +
        `</w:document>`
      );

      const blob = await zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
      downloadBlob(blob, "photos.docx");
      setStatus(photoDocStatus, `Done — ${ordered.length} photo${ordered.length === 1 ? "" : "s"} saved to photos.docx (${formatBytes(blob.size)}).`, "success");
    } catch (error) {
      console.error(error);
      setStatus(photoDocStatus, "Something went wrong while making the Word document. Please try again.", "error");
    } finally {
      photoDocButton.disabled = photoDocPages.length === 0;
    }
  }

  $("#photoDocBrowse").addEventListener("click", (e) => { e.stopPropagation(); photoDocInput.click(); });
  $("#photoDocAddMore").addEventListener("click", () => photoDocInput.click());
  photoDocInput.addEventListener("change", (e) => { addPhotoDocFiles(e.target.files); photoDocInput.value = ""; });
  photoDocDrop.addEventListener("click", () => photoDocInput.click());
  photoDocDrop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); photoDocInput.click(); } });
  ["dragenter", "dragover"].forEach((t) => photoDocDrop.addEventListener(t, (e) => { e.preventDefault(); photoDocDrop.classList.add("dragging"); }));
  ["dragleave", "drop"].forEach((t) => photoDocDrop.addEventListener(t, (e) => { e.preventDefault(); photoDocDrop.classList.remove("dragging"); }));
  photoDocDrop.addEventListener("drop", (e) => addPhotoDocFiles(e.dataTransfer.files));
  $("#photoDocSort").addEventListener("click", () => { photoDocPages.sort(naturalSort); renderPhotoDoc(); setStatus(photoDocStatus, "Photos sorted by filename."); });
  $("#photoDocReverse").addEventListener("click", () => { photoDocPages.reverse(); renderPhotoDoc(); setStatus(photoDocStatus, "Photo order reversed."); });
  $("#photoDocClear").addEventListener("click", () => { photoDocPages.forEach((p) => URL.revokeObjectURL(p.url)); photoDocPages = []; renderPhotoDoc(); setStatus(photoDocStatus, "All photos cleared."); });
  photoDocButton.addEventListener("click", makePhotoDocx);

  // ---------- 06: Cover Page Generator (original logic + synced live preview) ----------
  const BRAC_LOGO_DATA_URL = "data:image/png;base64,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";
  const coverSingle = $("#coverSingle");
  const coverGroupEl = $("#coverGroup");
  const coverMembersList = $("#coverMembersList");
  const coverButton = $("#coverButton");
  const coverStatus = $("#coverStatus");
  const previewLogo = $("#previewLogo");
  let coverMembers = [];

  if (previewLogo) previewLogo.src = BRAC_LOGO_DATA_URL;

  function coverVal(id) { return $(id).value.trim(); }

  function updateCoverPreview() {
    const uni = coverVal("#coverUni");
    const dept = coverVal("#coverDept");
    const docType = coverVal("#coverDocType");
    const title = coverVal("#coverTitle");
    const code = coverVal("#coverCode");
    const assignNum = coverVal("#coverAssignNum");
    const facName = coverVal("#coverFacName");
    const facInitial = coverVal("#coverFacInitial");
    const date = coverVal("#coverDate");
    const mode = $('input[name="coverMode"]:checked').value;
    const name = coverVal("#coverName");
    const id = coverVal("#coverId");
    const section = coverVal("#coverSection");
    const members = mode === "group" ? coverMembers.filter((m) => m.name.trim() || m.id.trim()) : [];

    previewLogo.hidden = !uni;
    $("#previewUni").hidden = !uni;
    $("#previewUni").textContent = uni;
    $("#previewDept").hidden = !dept;
    $("#previewDept").textContent = dept ? `Dept- ${dept}` : "";
    $("#previewDivider1").hidden = !(uni || dept);

    $("#previewDocType").hidden = !docType;
    $("#previewDocType").textContent = docType.toUpperCase();
    $("#previewTitle").hidden = !title && Boolean(docType || code);
    $("#previewTitle").textContent = title || "Course / assignment title";
    $("#previewCode").hidden = !code;
    $("#previewCode").textContent = code;
    $("#previewDivider2").hidden = !(title || code || docType);

    const hasSubmitter = mode === "group" ? members.length > 0 : Boolean(name || id || section);
    $("#previewSubLabel").hidden = !hasSubmitter;
    $("#previewSubLabel").textContent = mode === "group" ? "Submitted By (Group)" : "Submitted By";
    $("#previewSubmitter").hidden = !hasSubmitter;
    if (mode === "group") {
      $("#previewSubmitter").textContent = members.map((m) => [m.name.trim(), m.id.trim() ? `ID: ${m.id.trim()}` : ""].filter(Boolean).join(" · ")).join("\n");
    } else {
      $("#previewSubmitter").textContent = [name, id ? `ID: ${id}` : "", section ? `Section: ${section}` : ""].filter(Boolean).join("\n");
    }

    const facLine = [facName, facInitial ? `(${facInitial})` : ""].filter(Boolean).join(" ");
    $("#previewFacLabel").hidden = !facLine;
    $("#previewFac").hidden = !facLine;
    $("#previewFac").textContent = facLine;
    $("#previewAssign").hidden = !assignNum;
    $("#previewAssign").textContent = assignNum;
    $("#previewDate").hidden = !date;
    $("#previewDate").textContent = date;
  }

  function addCoverMember() {
    coverMembers.push({ uid: crypto.randomUUID(), name: "", id: "" });
    renderCoverMembers();
    updateCoverPreview();
  }
  function removeCoverMember(uid) {
    coverMembers = coverMembers.filter((m) => m.uid !== uid);
    renderCoverMembers();
    updateCoverPreview();
  }
  function renderCoverMembers() {
    coverMembersList.innerHTML = "";
    const frag = document.createDocumentFragment();
    coverMembers.forEach((m, i) => {
      const li = document.createElement("li");
      li.className = "cover-member-row";
      li.innerHTML = `<span class="merge-num">${i + 1}</span><input type="text" class="member-name" placeholder="Name"><input type="text" class="member-id" placeholder="ID"><button class="merge-remove" type="button" aria-label="Remove member">×</button>`;
      li.querySelector(".member-name").value = m.name;
      li.querySelector(".member-id").value = m.id;
      li.querySelector(".member-name").addEventListener("input", (e) => { m.name = e.target.value; updateCoverPreview(); });
      li.querySelector(".member-id").addEventListener("input", (e) => { m.id = e.target.value; updateCoverPreview(); });
      li.querySelector(".merge-remove").addEventListener("click", () => removeCoverMember(m.uid));
      frag.append(li);
    });
    coverMembersList.append(frag);
  }

  document.querySelectorAll('input[name="coverMode"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      const isGroup = $('input[name="coverMode"]:checked').value === "group";
      coverSingle.hidden = isGroup;
      coverGroupEl.hidden = !isGroup;
      if (isGroup && !coverMembers.length) addCoverMember();
      updateCoverPreview();
    });
  });
  $("#coverAddMember").addEventListener("click", addCoverMember);
  ["#coverUni", "#coverDept", "#coverDocType", "#coverTitle", "#coverCode", "#coverAssignNum", "#coverFacName", "#coverFacInitial", "#coverDate", "#coverName", "#coverId", "#coverSection"].forEach((sel) => {
    $(sel).addEventListener("input", updateCoverPreview);
  });
  updateCoverPreview();

  function drawCoverLogo(doc, cx, cy, width) {
    const ratio = 428 / 467;
    const height = width * ratio;
    doc.addImage(BRAC_LOGO_DATA_URL, "PNG", cx - width / 2, cy - height / 2, width, height);
    return height;
  }

  function layoutCoverPage(doc, fields, startY, draw) {
    const W = doc.internal.pageSize.getWidth();
    const cx = W / 2;
    const marginX = 85;
    let y = startY;
    let any = false;
    const { uni, dept, docType, title, code, assignNum, facName, facInitial, date, mode, name, id, section, members } = fields;

    const text = (s, opts) => { if (draw) doc.text(s, cx, y, { align: "center", ...opts }); };
    const hr = () => { if (draw) { doc.setDrawColor(26, 82, 118); doc.setLineWidth(1); doc.line(marginX, y, W - marginX, y); } };

    if (uni) {
      const logoWidth = 110;
      const logoHeight = draw ? drawCoverLogo(doc, cx, y, logoWidth) : logoWidth * (428 / 467);
      y += logoHeight / 2 + 22;
      doc.setFont("times", "bold"); doc.setFontSize(21); doc.setTextColor(20, 60, 90);
      text(uni); y += 22;
      any = true;
    }
    if (dept) {
      doc.setFont("times", "normal"); doc.setFontSize(12.5); doc.setTextColor(46, 110, 150);
      text(`Dept- ${dept}`); y += 18;
      any = true;
    }
    if (uni || dept) { y += 10; hr(); y += 40; }

    if (docType) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(10.5); doc.setTextColor(130, 130, 130);
      text(docType.toUpperCase()); y += 26;
      any = true;
    }
    if (title) {
      doc.setFont("times", "bold"); doc.setFontSize(26); doc.setTextColor(20, 60, 90);
      const lines = doc.splitTextToSize(title, W - 150);
      lines.forEach((l) => { text(l); y += 30; });
      any = true;
    }
    if (code) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(12.5); doc.setTextColor(46, 110, 150);
      text(code); y += 24;
      any = true;
    }
    if (title || code || docType) { y += 16; hr(); y += 40; }

    const hasSubmitter = mode === "group" ? members.length > 0 : Boolean(name || id || section);
    if (hasSubmitter) {
      doc.setFont("times", "italic"); doc.setFontSize(11); doc.setTextColor(90, 90, 90);
      text(mode === "group" ? "Submitted By (Group)" : "Submitted By"); y += 20;

      if (mode === "group") {
        members.forEach((m) => {
          doc.setFont("times", "bold"); doc.setFontSize(13.5); doc.setTextColor(20, 20, 20);
          const line = [m.name.trim(), m.id.trim() ? `ID: ${m.id.trim()}` : ""].filter(Boolean).join("   ·   ");
          text(line); y += 18;
        });
      } else {
        if (name) { doc.setFont("times", "bold"); doc.setFontSize(16); doc.setTextColor(20, 20, 20); text(name); y += 19; }
        if (id) { doc.setFont("times", "normal"); doc.setFontSize(12); doc.setTextColor(60, 60, 60); text(`ID: ${id}`); y += 16; }
        if (section) { doc.setFont("times", "normal"); doc.setFontSize(12); doc.setTextColor(60, 60, 60); text(`Section: ${section}`); y += 16; }
      }
      y += 20;
      any = true;
    }

    if (facName || facInitial) {
      doc.setFont("times", "italic"); doc.setFontSize(11); doc.setTextColor(90, 90, 90);
      text("Submitted To"); y += 18;
      doc.setFont("times", "normal"); doc.setFontSize(13); doc.setTextColor(20, 20, 20);
      const facLine = [facName, facInitial ? `(${facInitial})` : ""].filter(Boolean).join(" ");
      text(facLine); y += 24;
      any = true;
    }
    if (assignNum) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(11.5); doc.setTextColor(60, 60, 60);
      text(assignNum); y += 20;
      any = true;
    }
    if (date) {
      doc.setFont("times", "italic"); doc.setFontSize(11); doc.setTextColor(90, 90, 90);
      text(date); y += 20;
      any = true;
    }

    return { endY: y, any };
  }

  async function makeCoverPage() {
    if (!window.jspdf) {
      setStatus(coverStatus, "PDF library could not load. Check your internet connection and try again.", "error");
      return;
    }
    coverButton.disabled = true;
    setStatus(coverStatus, "Building your cover page…");
    try {
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const H = doc.internal.pageSize.getHeight();

      const mode = $('input[name="coverMode"]:checked').value;
      const fields = {
        uni: coverVal("#coverUni"),
        dept: coverVal("#coverDept"),
        docType: coverVal("#coverDocType"),
        title: coverVal("#coverTitle"),
        code: coverVal("#coverCode"),
        assignNum: coverVal("#coverAssignNum"),
        facName: coverVal("#coverFacName"),
        facInitial: coverVal("#coverFacInitial"),
        date: coverVal("#coverDate"),
        mode,
        name: coverVal("#coverName"),
        id: coverVal("#coverId"),
        section: coverVal("#coverSection"),
        members: mode === "group" ? coverMembers.filter((m) => m.name.trim() || m.id.trim()) : []
      };

      const { endY: measuredEnd, any } = layoutCoverPage(doc, fields, 0, false);
      if (!any) {
        setStatus(coverStatus, "Fill in at least one field first — an all-blank page has nothing to show.", "error");
        return;
      }

      const startY = Math.max(70, (H - measuredEnd) / 2);
      layoutCoverPage(doc, fields, startY, true);

      doc.save("cover-page.pdf");
      setStatus(coverStatus, "Done — cover-page.pdf downloaded.", "success");
    } catch (error) {
      console.error(error);
      setStatus(coverStatus, "Something went wrong while making the cover page. Please try again.", "error");
    } finally {
      coverButton.disabled = false;
    }
  }

  coverButton.addEventListener("click", makeCoverPage);

  // ---------- 07: Split a PDF (original logic) ----------
  const splitPdfInput = $("#splitPdfInput");
  const splitDropZone = $("#splitDropZone");
  const splitChoosePdfButton = $("#splitChoosePdfButton");
  const splitPdfFileName = $("#splitPdfFileName");
  const splitArea = $("#splitArea");
  const splitPageCountEl = $("#splitPageCount");
  const splitAddRangeButton = $("#splitAddRange");
  const splitRangeList = $("#splitRangeList");
  const splitButton = $("#splitButton");
  const splitStatus = $("#splitStatus");
  const splitResultsList = $("#splitResultsList");
  const splitPreviewWrap = $("#splitPreviewWrap");
  const splitPdfPreview = $("#splitPdfPreview");
  const splitTogglePreview = $("#splitTogglePreview");

  let splitSelectedFile = null;
  let splitTotalPages = 0;
  let splitRanges = [];
  let splitResults = [];
  let splitPreviewUrl = null;

  function addSplitRange(start, end) {
    splitRanges.push({ id: crypto.randomUUID(), start, end });
    renderSplitRanges();
  }

  function renderSplitRanges() {
    splitRangeList.innerHTML = "";
    splitRanges.forEach((range, index) => {
      const row = document.createElement("li");
      row.className = "split-range-row";
      row.innerHTML = `<span class="split-num">PDF ${index + 1}</span>
        <label>from <input type="number" class="split-start" min="1" max="${splitTotalPages}" value="${range.start}"></label>
        <label>to <input type="number" class="split-end" min="1" max="${splitTotalPages}" placeholder="last page" value="${range.end ?? ""}"></label>
        <button class="split-range-remove" type="button" aria-label="Remove this range">×</button>`;
      row.querySelector(".split-start").addEventListener("input", (e) => { range.start = Number(e.target.value) || 1; });
      row.querySelector(".split-end").addEventListener("input", (e) => { range.end = e.target.value ? Number(e.target.value) : null; });
      const removeBtn = row.querySelector(".split-range-remove");
      removeBtn.disabled = splitRanges.length === 1;
      removeBtn.addEventListener("click", () => { splitRanges = splitRanges.filter((r) => r.id !== range.id); renderSplitRanges(); });
      splitRangeList.append(row);
    });
  }

  function clearSplitResults() {
    splitResults.forEach((r) => URL.revokeObjectURL(r.url));
    splitResults = [];
    splitResultsList.innerHTML = "";
    splitResultsList.hidden = true;
  }

  async function loadSplitPdf(file) {
    if (!file) return;
    if (!isPdf(file)) { setStatus(splitStatus, "Please choose a PDF file.", "error"); splitArea.hidden = false; return; }
    if (!window.PDFLib) { setStatus(splitStatus, "PDF library could not load. Check your internet connection and try again.", "error"); splitArea.hidden = false; return; }
    splitArea.hidden = false;
    setStatus(splitStatus, "Reading PDF…");
    try {
      const { PDFDocument } = window.PDFLib;
      const bytes = await file.arrayBuffer();
      const srcDoc = await PDFDocument.load(bytes);
      splitSelectedFile = file;
      splitTotalPages = srcDoc.getPageCount();
      splitPdfFileName.textContent = `${file.name} · ${formatBytes(file.size)}`;
      splitPageCountEl.textContent = `${splitTotalPages} page${splitTotalPages === 1 ? "" : "s"}`;
      splitRanges = [{ id: crypto.randomUUID(), start: 1, end: null }];
      renderSplitRanges();
      clearSplitResults();

      if (splitPreviewUrl) URL.revokeObjectURL(splitPreviewUrl);
      splitPreviewUrl = URL.createObjectURL(file);
      splitPdfPreview.src = splitPreviewUrl;
      splitPreviewWrap.hidden = false;
      splitPdfPreview.hidden = false;
      splitTogglePreview.textContent = "Hide Preview";

      splitButton.disabled = false;
      setStatus(splitStatus, "");
    } catch (error) {
      console.error(error);
      setStatus(splitStatus, "Could not read that PDF. Please try a different file.", "error");
    }
  }

  splitChoosePdfButton.addEventListener("click", (e) => { e.stopPropagation(); splitPdfInput.click(); });
  splitDropZone.addEventListener("click", () => splitPdfInput.click());
  splitDropZone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); splitPdfInput.click(); } });
  ["dragenter", "dragover"].forEach((t) => splitDropZone.addEventListener(t, (e) => { e.preventDefault(); splitDropZone.classList.add("dragging"); }));
  ["dragleave", "drop"].forEach((t) => splitDropZone.addEventListener(t, (e) => { e.preventDefault(); splitDropZone.classList.remove("dragging"); }));
  splitDropZone.addEventListener("drop", (e) => { if (e.dataTransfer.files[0]) loadSplitPdf(e.dataTransfer.files[0]); });
  splitPdfInput.addEventListener("change", (event) => {
    if (event.target.files[0]) loadSplitPdf(event.target.files[0]);
    splitPdfInput.value = "";
  });

  splitTogglePreview.addEventListener("click", () => {
    const nowHidden = !splitPdfPreview.hidden;
    splitPdfPreview.hidden = nowHidden;
    splitTogglePreview.textContent = nowHidden ? "Show Preview" : "Hide Preview";
  });

  splitAddRangeButton.addEventListener("click", () => {
    const last = splitRanges[splitRanges.length - 1];
    const nextStart = last ? (last.end ?? last.start) + 1 : 1;
    addSplitRange(Math.min(nextStart, splitTotalPages || 1), null);
  });

  splitButton.addEventListener("click", async () => {
    if (!splitSelectedFile || !window.PDFLib || !splitTotalPages) return;

    for (let i = 0; i < splitRanges.length; i++) {
      const { start, end } = splitRanges[i];
      const resolvedEnd = end ?? splitTotalPages;
      if (!start || start < 1 || start > splitTotalPages) {
        setStatus(splitStatus, `PDF ${i + 1}: start page must be between 1 and ${splitTotalPages}.`, "error");
        return;
      }
      if (resolvedEnd < start || resolvedEnd > splitTotalPages) {
        setStatus(splitStatus, `PDF ${i + 1}: end page must be between ${start} and ${splitTotalPages}.`, "error");
        return;
      }
    }

    splitButton.disabled = true;
    setStatus(splitStatus, "Splitting your PDF…");
    clearSplitResults();
    try {
      const { PDFDocument } = window.PDFLib;
      const bytes = await splitSelectedFile.arrayBuffer();
      const srcDoc = await PDFDocument.load(bytes);
      const baseName = splitSelectedFile.name.replace(/\.pdf$/i, "");
      const newResults = [];

      for (let i = 0; i < splitRanges.length; i++) {
        const { start, end } = splitRanges[i];
        const resolvedEnd = end ?? splitTotalPages;
        const indices = [];
        for (let p = start - 1; p <= resolvedEnd - 1; p++) indices.push(p);

        const newDoc = await PDFDocument.create();
        const copiedPages = await newDoc.copyPages(srcDoc, indices);
        copiedPages.forEach((page) => newDoc.addPage(page));
        const outBytes = await newDoc.save({ useObjectStreams: true });
        const blob = new Blob([outBytes], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        newResults.push({ name: `${baseName}-part${i + 1}-p${start}-${resolvedEnd}.pdf`, url, pageCount: indices.length });
      }

      splitResults = newResults;
      renderSplitResults();
      setStatus(splitStatus, `Done — ${splitResults.length} PDF${splitResults.length === 1 ? "" : "s"} generated. The original file is untouched.`, "success");
    } catch (error) {
      console.error(error);
      setStatus(splitStatus, "Something went wrong while splitting the PDF. Please try again.", "error");
    } finally {
      splitButton.disabled = false;
    }
  });

  function renderSplitResults() {
    splitResultsList.innerHTML = "";
    splitResults.forEach((result, index) => {
      const row = document.createElement("li");
      row.className = "split-result-row";

      const num = document.createElement("span");
      num.className = "split-num";
      num.textContent = `PDF ${index + 1}`;

      const name = document.createElement("span");
      name.className = "split-result-name";
      name.title = result.name;
      name.textContent = result.name;

      const meta = document.createElement("span");
      meta.className = "split-result-meta";
      meta.textContent = `${result.pageCount} page${result.pageCount === 1 ? "" : "s"}`;

      const actions = document.createElement("span");
      actions.className = "split-result-actions";
      const previewBtn = document.createElement("button");
      previewBtn.type = "button";
      previewBtn.className = "split-preview";
      previewBtn.textContent = "Preview";
      previewBtn.addEventListener("click", () => window.open(result.url, "_blank", "noopener"));

      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.className = "split-download";
      dlBtn.textContent = "Download";
      dlBtn.addEventListener("click", () => {
        const link = document.createElement("a");
        link.href = result.url;
        link.download = result.name;
        document.body.append(link);
        link.click();
        link.remove();
      });

      actions.append(previewBtn, dlBtn);
      row.append(num, name, meta, actions);
      splitResultsList.append(row);
    });
    splitResultsList.hidden = splitResults.length === 0;
  }

  // ---------- 08: PDF to Image (kept from current UI) ----------
  let imagePdf = null;
  const imageZone = $('[data-drop="image"]');
  const imageInput = $("#imagePdfFile");

  function setImagePdf(file) {
    if (!file) return;
    if (!isPdf(file)) { setStatus("imageStatus", "Choose a PDF file to continue.", "error"); return; }
    imagePdf = file;
    $("#imageName").textContent = file.name;
    $("#imageMeta").textContent = `${(file.size / 1024 / 1024).toFixed(2)} MB · ready to process`;
    $('[data-clear="image"]').hidden = false;
    $("#convertImage").disabled = false;
    setStatus("imageStatus", "");
  }

  imageZone.addEventListener("click", (e) => { if (!e.target.closest("button")) imageInput.click(); });
  imageZone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); imageInput.click(); } });
  ["dragenter", "dragover"].forEach((t) => imageZone.addEventListener(t, (e) => { e.preventDefault(); imageZone.classList.add("dragging"); }));
  ["dragleave", "drop"].forEach((t) => imageZone.addEventListener(t, (e) => { e.preventDefault(); imageZone.classList.remove("dragging"); }));
  imageZone.addEventListener("drop", (e) => { if (e.dataTransfer.files[0]) setImagePdf(e.dataTransfer.files[0]); });
  imageInput.addEventListener("change", () => { if (imageInput.files[0]) setImagePdf(imageInput.files[0]); imageInput.value = ""; });
  $('[data-browse="image"]').addEventListener("click", (e) => { e.stopPropagation(); imageInput.click(); });
  $('[data-clear="image"]').addEventListener("click", () => {
    imagePdf = null;
    $("#imageName").textContent = "No file selected";
    $("#imageMeta").textContent = "Choose a PDF to begin";
    $("#convertImage").disabled = true;
    $('[data-clear="image"]').hidden = true;
    setStatus("imageStatus", "");
  });

  $("#convertImage").addEventListener("click", async () => {
    if (!imagePdf) return;
    if (!window.pdfjsLib || !window.JSZip) {
      setStatus("imageStatus", "PDF.js or JSZip could not load. Check your internet connection and try again.", "error");
      return;
    }
    const button = $("#convertImage");
    button.disabled = true;
    const zip = new JSZip();
    try {
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await imagePdf.arrayBuffer()) }).promise;
      const scale = Number($("#imageScale").value);
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        setStatus("imageStatus", `Rendering page ${pageNumber} of ${pdf.numPages}…`);
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext("2d", { alpha: false }), viewport }).promise;
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error("PNG export failed");
        zip.file("page-" + String(pageNumber).padStart(3, "0") + ".png", blob);
        canvas.width = 0;
        canvas.height = 0;
      }
      setStatus("imageStatus", "Preparing ZIP…");
      const archive = await zip.generateAsync({ type: "blob" });
      downloadBlob(archive, safeBaseName(imagePdf.name, "pdf-pages") + "-png.zip");
      setStatus("imageStatus", `Done · ${pdf.numPages} PNG page${pdf.numPages === 1 ? "" : "s"} exported.`, "success");
    } catch (error) {
      console.error(error);
      setStatus("imageStatus", "Could not render this PDF. Try a smaller file or lower image quality.", "error");
    } finally {
      button.disabled = !imagePdf;
    }
  });

  // ---------- Hero Intro Video ----------
  const video = $("#heroVideo");
  const toggle = $("#videoToggle");
  const heroContent = $("#heroContent");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const hero = $(".hero");
  let introRevealed = false;
  function revealHero() {
    if (introRevealed) return;
    introRevealed = true;
    heroContent.classList.remove("intro-pending");
    heroContent.classList.add("intro-enter");
  }
  function beginIntro() {
    if (reduceMotion.matches) {
      video.pause();
      video.hidden = true;
      toggle.disabled = true;
      toggle.innerHTML = "<span>Reduced motion</span>";
      revealHero();
      return;
    }
    introRevealed = false;
    video.hidden = false;
    hero.classList.remove("intro-finished");
    heroContent.classList.remove("intro-enter");
    heroContent.classList.add("intro-pending");
    toggle.disabled = false;
    toggle.setAttribute("aria-pressed", "false");
    toggle.innerHTML = "Ⅱ <span>Pause motion</span>";
    video.currentTime = 0;
    video.play().catch(() => revealHero());
  }
  video.addEventListener("ended", () => {
    hero.classList.add("intro-finished");
    revealHero();
    toggle.setAttribute("aria-pressed", "true");
    toggle.innerHTML = "↺ <span>Replay intro</span>";
  });
  video.addEventListener("error", () => { video.hidden = true; revealHero(); });
  toggle.addEventListener("click", () => {
    if (video.ended) { beginIntro(); return; }
    if (video.paused) {
      video.play().catch(() => revealHero());
      toggle.setAttribute("aria-pressed", "false");
      toggle.innerHTML = "Ⅱ <span>Pause motion</span>";
    } else {
      video.pause();
      revealHero();
      toggle.setAttribute("aria-pressed", "true");
      toggle.innerHTML = "▶ <span>Resume intro</span>";
    }
  });
  reduceMotion.addEventListener?.("change", beginIntro);
  beginIntro();

  // ---------- Motion Suite (10 Non-invasive UI Interactions) ----------
  const prefersReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 1. Toggle Squash (checkboxes, radios, video toggle)
  document.addEventListener("change", (e) => {
    const input = e.target;
    if (input.matches?.(".checkbox-option input, .radio-option input") && !prefersReduced()) {
      input.classList.remove("is-squashing");
      void input.offsetWidth;
      input.classList.add("is-squashing");
    }
  });
  toggle.addEventListener("click", () => {
    if (prefersReduced()) return;
    toggle.classList.remove("is-squashing");
    void toggle.offsetWidth;
    toggle.classList.add("is-squashing");
  });

  // 2. Hold to Delete (on bulk Clear All buttons; preserves real click handlers)
  ["#clearButton", "#mergeClear", "#docClear", "#photoDocClear"].forEach((sel) => {
    const btn = $(sel);
    if (!btn) return;
    const originalText = btn.textContent.trim();
    const labelSpan = document.createElement("span");
    labelSpan.textContent = originalText;
    btn.textContent = "";
    btn.append(labelSpan);
    btn.classList.add("hold-delete");
    btn.title = "Press and hold to clear all";

    let timer = null;
    let allowRealClick = false;

    const cancelHold = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      btn.classList.remove("is-holding");
      labelSpan.textContent = originalText;
    };
    const startHold = (e) => {
      if (e.type === "pointerdown" && e.button !== 0) return;
      if (e.type === "keydown" && (e.repeat || (e.key !== "Enter" && e.key !== " "))) return;
      cancelHold();
      btn.classList.add("is-holding");
      labelSpan.textContent = "Hold…";
      timer = setTimeout(() => {
        timer = null;
        btn.classList.remove("is-holding");
        labelSpan.textContent = originalText;
        allowRealClick = true;
        btn.click();
        allowRealClick = false;
      }, 700);
    };

    btn.addEventListener("pointerdown", startHold);
    btn.addEventListener("pointerup", cancelHold);
    btn.addEventListener("pointerleave", cancelHold);
    btn.addEventListener("pointercancel", cancelHold);
    btn.addEventListener("keydown", startHold);
    btn.addEventListener("keyup", cancelHold);
    btn.addEventListener("blur", cancelHold);
    btn.addEventListener("click", (e) => {
      if (allowRealClick) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      labelSpan.textContent = "Hold to clear";
      btn.classList.remove("is-nudged");
      void btn.offsetWidth;
      btn.classList.add("is-nudged");
      setTimeout(() => { if (!timer) labelSpan.textContent = originalText; }, 1100);
    }, true);
  });

  // 3. Gliding Tab
  const tabList = $(".tool-tabs");
  const tabGlider = $("#tabGlider");
  function moveTabGlider(instant = false) {
    if (!tabList || !tabGlider) return;
    const activeTab = $(".tool-tab.active", tabList);
    if (!activeTab) return;
    const listRect = tabList.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    const x = tabRect.left - listRect.left;
    const y = tabRect.top - listRect.top;
    if (instant || prefersReduced()) tabGlider.style.transition = "none";
    tabGlider.style.width = `${tabRect.width}px`;
    tabGlider.style.height = `${tabRect.height}px`;
    tabGlider.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    if (instant || prefersReduced()) {
      void tabGlider.offsetWidth;
      tabGlider.style.transition = "";
    }
  }
  moveTabGlider(true);
  window.addEventListener("resize", () => moveTabGlider(true));
  if (window.ResizeObserver && tabList) new ResizeObserver(() => moveTabGlider(true)).observe(tabList);

  // 4. Menu from the Button (Tools ▾ quick jump menu)
  const toolsMenuBtn = $("#toolsMenuBtn");
  const toolsMenu = $("#toolsMenu");
  function syncMenuCurrent() {
    const active = $(".tool-tab.active");
    if (!toolsMenu || !active) return;
    toolsMenu.querySelectorAll("[data-jump-tab]").forEach((item) => {
      item.classList.toggle("is-current", item.dataset.jumpTab === active.id);
    });
  }
  function closeToolsMenu() {
    if (!toolsMenu || !toolsMenuBtn) return;
    toolsMenu.hidden = true;
    toolsMenuBtn.setAttribute("aria-expanded", "false");
  }
  if (toolsMenuBtn && toolsMenu) {
    toolsMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = toolsMenu.hidden;
      syncMenuCurrent();
      toolsMenu.hidden = !willOpen;
      toolsMenuBtn.setAttribute("aria-expanded", String(willOpen));
    });
    toolsMenu.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-jump-tab]");
      if (!btn) return;
      const targetTab = document.getElementById(btn.dataset.jumpTab);
      closeToolsMenu();
      if (targetTab) {
        targetTab.click();
        $("#workspace")?.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "start" });
      }
    });
    document.addEventListener("click", (e) => {
      if (!toolsMenu.hidden && !e.target.closest(".nav-menu-wrap")) closeToolsMenu();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !toolsMenu.hidden) { closeToolsMenu(); toolsMenuBtn.focus(); }
    });
  }

  // 5. Skeleton Handoff (on tab panel switch + Split PDF preview iframe)
  function runPanelSkeleton(panel) {
    if (!panel || prefersReduced()) return;
    let skel = panel.querySelector(".panel-skeleton");
    if (!skel) {
      skel = document.createElement("div");
      skel.className = "panel-skeleton";
      skel.setAttribute("aria-hidden", "true");
      skel.innerHTML = `<span class="skel-bar skel-sm"></span><span class="skel-bar skel-lg"></span><span class="skel-bar skel-box"></span>`;
      panel.append(skel);
    }
    skel.classList.add("is-active");
    clearTimeout(skel._hideTimer);
    skel._hideTimer = setTimeout(() => skel.classList.remove("is-active"), 160);
  }
  document.querySelectorAll(".tool-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      moveTabGlider(false);
      syncMenuCurrent();
      runPanelSkeleton(document.getElementById(tab.dataset.panel));
    });
    tab.addEventListener("keydown", () => setTimeout(() => { moveTabGlider(false); syncMenuCurrent(); }, 0));
  });
  const splitIframeEl = $("#splitPdfPreview");
  if (splitIframeEl) {
    splitIframeEl.addEventListener("load", () => $("#splitPreviewWrap")?.classList.remove("is-loading"));
    new MutationObserver(() => {
      if (splitIframeEl.getAttribute("src")) $("#splitPreviewWrap")?.classList.add("is-loading");
    }).observe(splitIframeEl, { attributes: true, attributeFilter: ["src"] });
  }

  // 6. Button to Progress (observes disabled + status text without altering tool logic)
  document.querySelectorAll(".tool-panel").forEach((panel) => {
    const btn = panel.querySelector(".action-button");
    const statusEl = panel.querySelector(".status");
    if (!btn || !statusEl) return;
    const syncProgress = () => {
      const text = statusEl.textContent.trim();
      const isErr = statusEl.classList.contains("error");
      const isOk = statusEl.classList.contains("success");
      const working = btn.disabled && Boolean(text) && !isErr && !isOk;
      btn.classList.toggle("is-working", working);
      if (isOk && !btn.dataset.doneFlashed) {
        btn.dataset.doneFlashed = "1";
        btn.classList.remove("is-done");
        void btn.offsetWidth;
        btn.classList.add("is-done");
        setTimeout(() => btn.classList.remove("is-done"), 420);
      } else if (!isOk) {
        delete btn.dataset.doneFlashed;
      }
    };
    const obs = new MutationObserver(syncProgress);
    obs.observe(btn, { attributes: true, attributeFilter: ["disabled"] });
    obs.observe(statusEl, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  });

  // 7. Search Unroll (live filter & jump across tool tabs)
  const searchWrap = $("#toolSearchWrap");
  const searchInput = $("#toolSearchInput");
  const searchToggle = $("#toolSearchToggle");
  if (searchWrap && searchInput && searchToggle) {
    const applySearch = () => {
      const q = searchInput.value.trim().toLowerCase();
      document.querySelectorAll(".tool-tab").forEach((tab) => {
        const hit = !q || tab.textContent.toLowerCase().includes(q);
        tab.classList.toggle("is-dimmed", Boolean(q && !hit));
        tab.classList.toggle("is-match", Boolean(q && hit));
      });
    };
    const setSearchOpen = (open) => {
      searchWrap.dataset.open = String(open);
      searchToggle.setAttribute("aria-expanded", String(open));
      if (open) setTimeout(() => searchInput.focus(), 60);
      else { searchInput.value = ""; applySearch(); }
    };
    searchToggle.addEventListener("click", () => setSearchOpen(searchWrap.dataset.open !== "true"));
    searchInput.addEventListener("input", applySearch);
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { setSearchOpen(false); searchToggle.focus(); }
      if (e.key === "Enter") {
        const first = $(".tool-tab.is-match");
        if (first) { first.click(); setSearchOpen(false); first.focus(); }
      }
    });
  }

  // 8. Drag Tilt (velocity-based subtle rotation on dragged cards and rows)
  let dragTiltEl = null;
  let lastDragX = null;
  let tiltTimer = null;
  document.addEventListener("dragstart", (e) => {
    const el = e.target.closest?.(".page-card, .merge-row");
    if (!el || prefersReduced()) return;
    dragTiltEl = el;
    lastDragX = e.clientX;
    el.classList.add("is-tilting");
  });
  document.addEventListener("dragover", (e) => {
    if (!dragTiltEl || prefersReduced() || !e.clientX) return;
    const dx = lastDragX === null ? 0 : e.clientX - lastDragX;
    lastDragX = e.clientX;
    const angle = Math.max(-7, Math.min(7, dx * 0.45));
    dragTiltEl.style.transform = `rotate(${angle.toFixed(2)}deg) scale(1.03)`;
    clearTimeout(tiltTimer);
    tiltTimer = setTimeout(() => {
      if (dragTiltEl) dragTiltEl.style.transform = "rotate(0deg) scale(1.02)";
    }, 80);
  });
  const endTilt = () => {
    clearTimeout(tiltTimer);
    if (dragTiltEl) {
      dragTiltEl.style.transform = "";
      dragTiltEl.classList.remove("is-tilting");
      dragTiltEl = null;
    }
    lastDragX = null;
  };
  document.addEventListener("dragend", endTilt);
  document.addEventListener("drop", endTilt);

  // 9. Elastic Pull (rubber-band damped pull toward pointer when dragging over dropzones)
  const damp = (v, max = 56) => v / (1 + Math.abs(v) / max);
  document.querySelectorAll(".drop-zone").forEach((zone) => {
    zone.addEventListener("dragover", (e) => {
      if (prefersReduced()) return;
      const r = zone.getBoundingClientRect();
      const dx = damp((e.clientX - (r.left + r.width / 2)) * 0.14, 14);
      const dy = damp((e.clientY - (r.top + r.height / 2)) * 0.14, 10);
      zone.classList.add("is-pulling");
      zone.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.015)`;
    });
    const resetPull = () => {
      zone.classList.remove("is-pulling");
      zone.style.transform = "";
    };
    zone.addEventListener("dragleave", resetPull);
    zone.addEventListener("drop", resetPull);
  });

  // 10. Liquid Heart (persisted locally in localStorage)
  const heartBtn = $("#liquidHeartBtn");
  if (heartBtn) {
    const label = heartBtn.querySelector(".heart-label");
    let saved = false;
    try { saved = localStorage.getItem("ihatepdf_loved") === "1"; } catch {}
    const paintHeart = (loved) => {
      heartBtn.classList.toggle("is-loved", loved);
      heartBtn.setAttribute("aria-pressed", String(loved));
      if (label) label.textContent = loved ? "Loved" : "Love it";
    };
    paintHeart(saved);
    heartBtn.addEventListener("click", () => {
      const next = !heartBtn.classList.contains("is-loved");
      paintHeart(next);
      try { localStorage.setItem("ihatepdf_loved", next ? "1" : "0"); } catch {}
      if (next && !prefersReduced()) {
        heartBtn.classList.remove("is-popping");
        void heartBtn.offsetWidth;
        heartBtn.classList.add("is-popping");
        setTimeout(() => heartBtn.classList.remove("is-popping"), 560);
      }
    });
  }
})();
