(function () {
  let selectingWithMouse = false;
  let selectionTimer;
  let request;
  let activeResults;
  let activeWord;
  let popover;
  let touchStart;
  let hoveredWord;
  let hoverRect;
  let hoverTarget;
  let selectionPreview;
  let clickedSelectionTimer;
  const cachedResults = new Map();
  const segmenter = Intl.Segmenter && new Intl.Segmenter("ja", { granularity: "word" });

  function sourceFor(node) {
    return (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)
      ?.closest("[data-vocab-source]");
  }

  function clearResults() {
    request?.abort();
    request = null;
    popover?.hide();
    popover?.dispose();
    popover = null;
    activeResults = null;
    activeWord = null;
  }

  function resultList(entries, emptyMessage) {
    if (entries.length === 0) return emptyMessage;

    const list = document.createElement("ul");
    list.className = "vocab-lookup-list list-unstyled mb-0";

    entries.forEach(function (entry) {
      const item = document.createElement("li");
      item.className = "vocab-lookup-entry";
      if (entry.reading) {
        const reading = document.createElement("div");
        reading.className = "vocab-lookup-reading";
        reading.lang = "ja";
        reading.textContent = entry.reading;
        item.append(reading);
      }

      const link = document.createElement("a");
      link.className = "vocab-lookup-word";
      link.lang = "ja";
      link.href = entry.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = entry.word;
      item.append(link);

      if (entry.meaning) {
        const meaning = document.createElement("div");
        meaning.className = "vocab-lookup-meaning";
        meaning.textContent = entry.meaning;
        item.append(meaning);
      }
      list.append(item);
    });

    return list;
  }

  function showPopover(source, range, results, content) {
    if (!source.getClientRects().length) {
      clearResults();
      return;
    }

    popover = new bootstrap.Popover(source, {
      animation: false,
      container: results.parentElement,
      content: content,
      customClass: "vocab-lookup-popover rounded-0 text-wrap",
      html: typeof content !== "string",
      placement: "bottom",
      offset: [0, window.matchMedia("(pointer: coarse)").matches ? 20 : 8],
      popperConfig: config => ({
        ...config,
        modifiers: [...config.modifiers, {
          name: "vocabSelectionReference",
          enabled: true,
          phase: "beforeRead",
          effect({ state }) {
            state.elements.reference = {
              contextElement: source,
              getBoundingClientRect: () => range.getBoundingClientRect(),
            };
          },
        }],
      }),
      trigger: "manual",
    });
    popover.show();
  }

  async function lookupRange(range) {
    const source = sourceFor(range.startContainer);
    if (!source || source !== sourceFor(range.endContainer) || !source.getClientRects().length) return;

    const fragment = range.cloneContents();
    fragment.querySelectorAll("rt, rp").forEach(function (node) { node.remove(); });
    const word = fragment.textContent.trim();
    if (!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々・～〜（）()0-9０-９A-Za-zＡ-Ｚａ-ｚ]{1,64}$/u.test(word)) return;

    const results = source.closest("[data-vocab-lookup]").querySelector("[data-vocab-results]");
    if (results === activeResults && word === activeWord) return;
    clearResults();
    activeResults = results;
    activeWord = word;

    if (cachedResults.has(word)) {
      showPopover(source, range, results, resultList(cachedResults.get(word), results.dataset.empty));
      return;
    }

    const controller = new AbortController();
    request = controller;
    const url = new URL(results.dataset.url, window.location.href);
    url.searchParams.set("q", word);

    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Vocabulary lookup failed");
      const entries = await response.json();
      if (request === controller && results.isConnected) {
        if (cachedResults.size >= 40) cachedResults.delete(cachedResults.keys().next().value);
        cachedResults.set(word, entries);
        showPopover(source, range, results, resultList(entries, results.dataset.empty));
      }
    } catch (error) {
      if (request !== controller || !results.isConnected) return;

      activeWord = null;
      showPopover(source, range, results, results.dataset.error);
    } finally {
      if (request === controller) request = null;
    }
  }

  function wordAtPoint(event) {
    if (!segmenter) return;

    const { clientX: x, clientY: y } = event;
    const caret = document.caretPositionFromPoint?.(x, y);
    const fallback = caret ? null : document.caretRangeFromPoint?.(x, y);
    const node = caret?.offsetNode ?? fallback?.startContainer;
    const offset = caret?.offset ?? fallback?.startOffset;
    if (node?.nodeType !== Node.TEXT_NODE || !sourceFor(node) || node.parentElement.closest("rt, rp")) return;

    const segments = segmenter.segment(node.data);
    const range = document.createRange();
    for (const index of [offset, offset - 1]) {
      const word = segments.containing(index);
      if (!word?.isWordLike) continue;

      range.setStart(node, word.index);
      range.setEnd(node, word.index + word.segment.length);
      const rects = Array.from(range.getClientRects());
      if (rects.some(rect => containsPoint(rect, event))) {
        return { range, rects, word: word.segment, element: node.parentElement };
      }
    }
  }

  function lookupWordAtPoint(event) {
    const hit = wordAtPoint(event);
    if (hit) lookupRange(hit.range);
  }

  function clearSelectionPreview() {
    selectionPreview?.remove();
    selectionPreview = null;
  }

  function selectClickedWord(event) {
    const clickedAt = performance.now();
    const hit = wordAtPoint(event);
    if (!hit) return;

    hideHoveredWord();
    lookupRange(hit.range);
    const selection = window.getSelection();
    const selectWord = () => {
      if (!selection.isCollapsed || !hit.range.startContainer.isConnected) return;

      selection.removeAllRanges();
      selection.addRange(hit.range);
      if (!selection.rangeCount) return;

      const clickedRange = selection.getRangeAt(0);
      clearTimeout(clickedSelectionTimer);
      clickedSelectionTimer = setTimeout(() => {
        if (selection.rangeCount === 1 && selection.getRangeAt(0) === clickedRange) {
          selection.removeAllRanges();
        }
      }, Math.max(0, 500 - (performance.now() - clickedAt)));
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      selectWord();
      return;
    }

    clearSelectionPreview();
    const preview = document.createElement("div");
    preview.className = "vocab-lookup-selection";
    preview.setAttribute("aria-hidden", "true");
    selectionPreview = preview;
    document.body.append(preview);
    const animations = hit.rects.map(rect => {
      const part = document.createElement("span");
      Object.assign(part.style, {
        left: rect.left + "px",
        top: rect.top + "px",
        width: rect.width + "px",
        height: rect.height + "px",
      });
      preview.append(part);
      return part.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
        duration: 180,
        easing: "ease-out",
        fill: "forwards",
      });
    });

    Promise.all(animations.map(animation => animation.finished)).then(() => {
      if (selectionPreview !== preview) return;

      clearSelectionPreview();
      selectWord();
    });
  }

  function containsPoint(rect, event) {
    return rect && event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom;
  }

  function hideHoveredWord() {
    hoverRect = null;
    hoverTarget = null;
    if (hoveredWord) hoveredWord.hidden = true;
  }

  document.addEventListener("pointermove", function (event) {
    if (event.pointerType !== "mouse" || event.buttons || selectionPreview ||
        !event.target.closest("[data-vocab-source]") ||
        event.target.closest("a, button") || !window.getSelection()?.isCollapsed) {
      hideHoveredWord();
      return;
    }

    if (hoverTarget === event.target && containsPoint(hoverRect, event)) return;

    hideHoveredWord();
    const hit = wordAtPoint(event);
    if (!hit || hit.rects.length !== 1) {
      hideHoveredWord();
      return;
    }

    if (!hoveredWord?.isConnected) {
      hoveredWord = document.createElement("span");
      hoveredWord.className = "vocab-lookup-hover";
      hoveredWord.setAttribute("aria-hidden", "true");
      document.body.append(hoveredWord);
    }

    const [rect] = hit.rects;
    const style = window.getComputedStyle(hit.element);
    Object.assign(hoveredWord.style, {
      left: rect.left + "px",
      top: rect.top + "px",
      width: rect.width + "px",
      height: rect.height + "px",
      font: style.font,
      color: style.color,
    });
    hoveredWord.textContent = hit.word;
    hoveredWord.hidden = false;
    hoverRect = rect;
    hoverTarget = event.target;
  });

  window.addEventListener("scroll", hideHoveredWord, true);
  window.addEventListener("scroll", clearSelectionPreview, true);
  document.documentElement.addEventListener("pointerleave", hideHoveredWord);

  function scheduleSelectionLookup() {
    clearTimeout(selectionTimer);
    if (selectingWithMouse) return;

    selectionTimer = setTimeout(() => {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.rangeCount === 1) {
        lookupRange(selection.getRangeAt(0).cloneRange());
      }
    }, 350);
  }

  document.addEventListener("pointerdown", function (event) {
    clearSelectionPreview();
    hideHoveredWord();
    clearTimeout(selectionTimer);
    if (event.pointerType === "mouse" && event.button === 0) selectingWithMouse = true;
    if (event.pointerType === "touch" && event.isPrimary) {
      touchStart = event.target.closest("[data-vocab-source]") && !event.target.closest("a, button")
        ? event : null;
    }
  });
  window.addEventListener("pointerup", function (event) {
    if (event.pointerType === "mouse" && event.button === 0) {
      selectingWithMouse = false;
      scheduleSelectionLookup();
    }
    if (event.pointerType === "touch" && event.isPrimary) {
      const start = touchStart;
      touchStart = null;
      if (start && event.timeStamp - start.timeStamp < 350 && window.getSelection()?.isCollapsed &&
          Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 10) {
        lookupWordAtPoint(event);
      }
    }
  });
  window.addEventListener("pointercancel", function () {
    touchStart = null;
    selectingWithMouse = false;
  });
  window.addEventListener("blur", function () {
    selectingWithMouse = false;
    clearTimeout(selectionTimer);
    clearSelectionPreview();
    hideHoveredWord();
  });
  document.addEventListener("selectionchange", function () {
    hideHoveredWord();
    scheduleSelectionLookup();
  });
  document.addEventListener("click", function (event) {
    if (event.target.closest(".vocab-lookup-popover")) return;
    if (event.target.closest("[data-vocab-source]")) {
      const mouseClick = event.pointerType === "mouse" ||
        (!event.pointerType && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
      if (mouseClick && event.detail > 0 && !event.target.closest("a, button") &&
          window.getSelection()?.isCollapsed) {
        selectClickedWord(event);
      }
      return;
    }
    if (!activeResults) return;
    clearTimeout(selectionTimer);
    clearResults();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      clearTimeout(selectionTimer);
      clearSelectionPreview();
      hideHoveredWord();
      clearResults();
    }
  });
  document.addEventListener("turbo:before-cache", function () {
    selectingWithMouse = false;
    clearTimeout(selectionTimer);
    clearSelectionPreview();
    hideHoveredWord();
    hoveredWord?.remove();
    cachedResults.clear();
    clearTimeout(clickedSelectionTimer);
    clearResults();
  });
})();
