import { FONT_STACKS, WEB_FONTS, webFontUrl } from "./blocks";

/**
 * The editing engine, injected into the editor's preview frame.
 *
 * It has to live *inside* the frame: the preview is sandboxed, so the app can't
 * reach its DOM, its selection, or its caret. The app sends commands down and
 * gets edits and selection state back, both by postMessage.
 *
 * Written as a plain string of ES5-ish JavaScript with no template literals, so
 * it can sit inside the template literal that builds the document.
 */
export function inlineEditorScript(): string {
  return `<script>
(function () {
  var STACKS = ${JSON.stringify(FONT_STACKS)};
  var FROM_WEB = ${JSON.stringify(Object.fromEntries(Object.keys(WEB_FONTS).map((key) => [key, webFontUrl([key])])))};

  Array.prototype.forEach.call(document.querySelectorAll("[data-edit]"), function (el) {
    el.setAttribute("contenteditable", "true");
    el.setAttribute("spellcheck", "true");
  });

  function fieldOf(node) {
    if (!node) return null;
    var el = node.nodeType === 3 ? node.parentElement : node;
    return el && el.closest ? el.closest("[data-edit]") : null;
  }

  function isPlain(field) {
    return field.getAttribute("data-edit-kind") === "plain";
  }

  function report(field) {
    var block = field.closest("[data-block-id]");
    parent.postMessage({
      type: "sb:edit",
      block: block ? block.getAttribute("data-block-id") : null,
      path: field.getAttribute("data-edit"),
      kind: isPlain(field) ? "plain" : "rich",
      value: isPlain(field) ? field.textContent : field.innerHTML
    }, "*");
  }

  // The app needs to know when someone is typing in here, so it never replaces
  // this document mid-word.
  document.addEventListener("focusin", function (e) {
    if (fieldOf(e.target)) parent.postMessage({ type: "sb:editing", active: true }, "*");
  });
  document.addEventListener("focusout", function (e) {
    if (fieldOf(e.target)) parent.postMessage({ type: "sb:editing", active: false }, "*");
  });

  document.addEventListener("input", function (e) {
    var field = fieldOf(e.target);
    if (field) report(field);
  });

  document.addEventListener("keydown", function (e) {
    var field = fieldOf(e.target);
    if (!field) return;
    // One-line fields stay one line.
    if (isPlain(field) && e.key === "Enter") e.preventDefault();
    if (e.key === "Escape") field.blur();
  });

  // The browser's own undo only knows about typing, and forgets even that each
  // time this document is replaced. The app remembers everything, so ask it.
  document.addEventListener("keydown", function (e) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    var key = e.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    e.preventDefault();
    var active = document.activeElement;
    if (active && active.blur) active.blur();
    parent.postMessage({ type: "sb:history", redo: key === "y" || e.shiftKey }, "*");
  });

  // The other shortcuts, which the app never hears from in here either. Only
  // saving makes sense while there's a caret in some text.
  document.addEventListener("keydown", function (e) {
    var key = e.key.toLowerCase();
    var command = e.metaKey || e.ctrlKey;
    var press = null;
    var words = window.getSelection();
    if (command && (e.altKey || e.shiftKey)) return;
    if (command && key === "s") press = "save";
    else if (command && key === "k") press = "link";
    else if (!fieldOf(e.target)) {
      if (command && key === "d") press = "duplicate";
      // Words picked out on the page are what somebody means to copy.
      else if (command && (key === "c" || key === "x")) {
        if (words && !words.isCollapsed) return;
        press = key === "c" ? "copy" : "cut";
      }
      else if (key === "escape") press = "deselect";
      else if (!command && (key === "delete" || key === "backspace")) press = "delete";
    }
    if (!press) return;
    e.preventDefault();
    parent.postMessage({ type: "sb:key", press: press }, "*");
  });

  // Safari only pastes outside a text box on a page that says it wants it.
  document.addEventListener("beforepaste", function (e) { e.preventDefault(); });

  document.addEventListener("paste", function (e) {
    var field = fieldOf(e.target);
    var data = e.clipboardData || window.clipboardData;
    e.preventDefault();
    var text = data.getData("text/plain");
    var file = null;
    for (var i = 0; i < data.files.length && !file; i++) {
      if (data.files[i].type.indexOf("image/") === 0) file = data.files[i];
    }
    // A copied picture can bring its address along as words, and a spreadsheet
    // brings a picture of its cells. Only the first is meant as a picture.
    if (field && (!file || (text && !/^\\s*(https?|file):\\S+\\s*$/i.test(text)))) {
      // Paste the words, not the source site's markup.
      document.execCommand("insertText", false, text);
      return;
    }
    var block = field && field.closest("[data-block-id]");
    parent.postMessage({
      type: "sb:paste",
      file: file,
      html: data.getData("text/html"),
      text: text,
      block: block ? block.getAttribute("data-block-id") : null
    }, "*");
  });

  // ---- what the caret is sitting in ----

  function fontKeyFor(family) {
    var normalise = function (v) {
      return v.replace(/["']/g, "").replace(/\\s+/g, " ").trim().toLowerCase();
    };
    var target = normalise(family);
    if (!target || target === "inherit") return "";
    var keys = Object.keys(STACKS);
    for (var i = 0; i < keys.length; i++) {
      if (normalise(STACKS[keys[i]]) === target) return keys[i];
    }
    for (var j = 0; j < keys.length; j++) {
      if (normalise(STACKS[keys[j]]).split(",")[0] === target.split(",")[0]) return keys[j];
    }
    return "";
  }

  /** The link the caret is inside, if any — so the bar can offer to change it. */
  function linkAt(field, node) {
    var walk = node && node.nodeType === 3 ? node.parentElement : node;
    while (walk && walk !== field) {
      if (walk.tagName === "A") return walk;
      walk = walk.parentElement;
    }
    return null;
  }

  function readFormatting(field, node) {
    var font = "";
    var size = "0";
    var fontFound = false;
    var sizeFound = false;
    var walk = node && node.nodeType === 3 ? node.parentElement : node;
    while (walk && walk !== field) {
      if (!fontFound && walk.style && walk.style.fontFamily) {
        fontFound = true;
        font = fontKeyFor(walk.style.fontFamily);
      }
      if (!sizeFound && walk.style && walk.style.fontSize) {
        sizeFound = true;
        var px = parseFloat(walk.style.fontSize);
        size = isFinite(px) ? String(Math.round(px)) : "0";
      }
      walk = walk.parentElement;
    }
    return { font: font, size: size };
  }

  function sendSelection() {
    var selection = document.getSelection();
    var field = selection && selection.rangeCount ? fieldOf(selection.focusNode) : null;
    if (!field) {
      parent.postMessage({ type: "sb:sel", active: false }, "*");
      return;
    }
    var range = selection.getRangeAt(0);
    var rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) rect = field.getBoundingClientRect();
    var format = readFormatting(field, selection.focusNode);
    parent.postMessage({
      type: "sb:sel",
      active: true,
      rich: !isPlain(field),
      collapsed: selection.isCollapsed,
      rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
      font: format.font,
      size: format.size,
      link: describeLink(linkAt(field, selection.focusNode))
    }, "*");
  }

  document.addEventListener("selectionchange", sendSelection);
  document.addEventListener("scroll", sendSelection, true);

  // ---- styling the selection ----

  function stripOrUnwrap(span, property) {
    span.style.removeProperty(property);
    if (!span.getAttribute("style")) {
      var parentNode = span.parentNode;
      while (span.firstChild) parentNode.insertBefore(span.firstChild, span);
      parentNode.removeChild(span);
    }
  }

  function nearestStyled(range, root, property) {
    var node = range.commonAncestorContainer;
    var walk = node.nodeType === 3 ? node.parentElement : node;
    while (walk && walk !== root) {
      if (walk.style && walk.style.getPropertyValue(property)) return walk;
      walk = walk.parentElement;
    }
    return null;
  }

  // Grow the range to swallow any span it already covers completely. Compare
  // the text, not boundary points: (span, 0) and (textNode, 0) are the same
  // position but never compare equal.
  function expandToWholeSpans(range, root) {
    for (;;) {
      var node = range.commonAncestorContainer;
      var parentEl = node.nodeType === 3 ? node.parentElement : node;
      if (!parentEl || parentEl === root || parentEl.tagName !== "SPAN") return;
      if (range.toString() !== (parentEl.textContent || "")) return;
      range.selectNode(parentEl);
    }
  }

  // Cut a span into up to three, so it ends up wrapping exactly the selection.
  // The part after the selection goes first: taking the part before would move
  // the nodes the range's end still points at.
  function splitAround(styled, range) {
    var afterRange = document.createRange();
    afterRange.selectNodeContents(styled);
    afterRange.setStart(range.endContainer, range.endOffset);
    var afterFragment = afterRange.extractContents();

    var beforeRange = document.createRange();
    beforeRange.selectNodeContents(styled);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    var beforeFragment = beforeRange.extractContents();

    var host = styled.parentNode;
    if (!host) return;
    if (beforeFragment.textContent) {
      var before = styled.cloneNode(false);
      before.appendChild(beforeFragment);
      host.insertBefore(before, styled);
    }
    if (afterFragment.textContent) {
      var after = styled.cloneNode(false);
      after.appendChild(afterFragment);
      host.insertBefore(after, styled.nextSibling);
    }
  }

  function liveRange(field) {
    var selection = document.getSelection();
    if (!selection || !selection.rangeCount || selection.isCollapsed) return null;
    var range = selection.getRangeAt(0);
    return field.contains(range.commonAncestorContainer) ? range : null;
  }

  function reselect(range) {
    var selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function describeLink(el) {
    if (!el) return null;
    return { href: el.getAttribute("href") || "", look: el.getAttribute("class") === "link-btn" };
  }

  function setLook(el, look) {
    if (look) el.setAttribute("class", "link-btn");
    else el.removeAttribute("class");
  }

  /**
   * Turn the selected words into a link, or retarget the one the caret is in.
   *
   * Any link already inside the selection is undone first: an <a> inside an <a>
   * is not something a browser will keep, and the sanitiser would flatten it
   * into something nobody asked for.
   */
  function applyLink(field, href, look) {
    var selection = document.getSelection();
    if (!liveRange(field)) {
      var existing = linkAt(field, selection && selection.focusNode);
      if (existing) {
        existing.setAttribute("href", href);
        setLook(existing, look);
      }
      return;
    }
    document.execCommand("unlink");
    var range = liveRange(field);
    if (!range) return;
    var a = document.createElement("a");
    a.setAttribute("href", href);
    setLook(a, look);
    a.appendChild(range.extractContents());
    range.insertNode(a);
    var after = document.createRange();
    after.selectNodeContents(a);
    reselect(after);
  }

  function wrapStyle(field, style) {
    var range = liveRange(field);
    if (!range) return;
    var span = document.createElement("span");
    for (var key in style) span.style[key] = style[key];
    span.appendChild(range.extractContents());
    range.insertNode(span);
    var after = document.createRange();
    after.selectNodeContents(span);
    reselect(after);
  }

  function clearStyle(field, property) {
    var range = liveRange(field);
    if (!range) return;
    expandToWholeSpans(range, field);

    var holder = document.createElement("div");
    holder.appendChild(range.extractContents());
    Array.prototype.forEach.call(holder.querySelectorAll("span"), function (span) {
      stripOrUnwrap(span, property);
    });
    var fragment = document.createDocumentFragment();
    while (holder.firstChild) fragment.appendChild(holder.firstChild);
    var first = fragment.firstChild;
    var last = fragment.lastChild;
    range.insertNode(fragment);
    if (first && last) {
      range.setStartBefore(first);
      range.setEndAfter(last);
    }

    var styled = nearestStyled(range, field, property);
    if (styled) {
      splitAround(styled, range);
      Array.prototype.forEach.call(styled.querySelectorAll("span"), function (span) {
        stripOrUnwrap(span, property);
      });
      var contents = document.createRange();
      contents.selectNodeContents(styled);
      stripOrUnwrap(styled, property);
      reselect(contents);
      return;
    }
    reselect(range);
  }

  /** This page only asked for the fonts it had, and it isn't rebuilt for a change made in it. */
  function fetchFont(key) {
    if (!FROM_WEB[key]) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = FROM_WEB[key];
    document.head.appendChild(link);
    delete FROM_WEB[key];
  }

  // ---- commands from the app ----

  window.addEventListener("message", function (e) {
    var data = e.data;
    if (!data || data.type !== "sb:cmd") return;

    // A rich field edited in the side panel: update that one element, rather
    // than rebuilding the document around whatever else is going on.
    if (data.cmd === "setField") {
      var host = document.querySelector('[data-block-id="' + CSS.escape(data.block) + '"]');
      var target = host && host.querySelector('[data-edit="' + CSS.escape(data.path) + '"]');
      // If it's focused, the person is typing in it — leave it alone.
      if (target && target !== document.activeElement && target.innerHTML !== data.value) {
        target.innerHTML = data.value;
      }
      return;
    }

    // Moving the selected-block outline must not need a whole new document —
    // rebuilding one would throw away the caret the click just placed.
    // Only if it's out of sight: a page that jumps about is hard to look at.
    if (data.cmd === "reveal") {
      Array.prototype.forEach.call(document.querySelectorAll("[data-block-id]"), function (el) {
        if (el.getAttribute("data-block-id") !== data.value) return;
        const box = el.getBoundingClientRect();
        if (box.top < 0 || box.top > window.innerHeight - Math.min(box.height, 160)) {
          el.scrollIntoView({ behavior: "smooth", block: box.height > window.innerHeight ? "start" : "center" });
        }
      });
      return;
    }
    if (data.cmd === "select") {
      Array.prototype.forEach.call(document.querySelectorAll("[data-block-id]"), function (el) {
        if (el.getAttribute("data-block-id") === data.value) {
          el.setAttribute("data-selected", "true");
        } else {
          el.removeAttribute("data-selected");
        }
      });
      return;
    }

    var selection = document.getSelection();
    var field = selection && selection.rangeCount ? fieldOf(selection.focusNode) : null;
    if (!field) return;

    // The toolbar lives in the parent, so this frame isn't the focused one and
    // execCommand would quietly do nothing. Focusing an element that lost focus
    // also restores its *previous* caret, so put the selection back afterwards.
    var saved = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    window.focus();
    field.focus();
    if (saved) reselect(saved);

    if (data.cmd === "exec") {
      document.execCommand("styleWithCSS", false, "false");
      document.execCommand(data.value, false, null);
    } else if (data.cmd === "font") {
      fetchFont(data.value);
      if (data.value) wrapStyle(field, { fontFamily: STACKS[data.value] });
      else clearStyle(field, "font-family");
    } else if (data.cmd === "size") {
      if (data.value === "0") clearStyle(field, "font-size");
      else wrapStyle(field, { fontSize: data.value + "px" });
    } else if (data.cmd === "color") {
      wrapStyle(field, { color: data.value });
    } else if (data.cmd === "link") {
      applyLink(field, data.value.href, !!data.value.look);
    } else if (data.cmd === "unlink") {
      document.execCommand("unlink");
    }

    report(field);
    sendSelection();
  });
})();
</script>
`;
}
