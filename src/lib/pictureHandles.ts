/**
 * Dragging a picture bigger or smaller on the page.
 *
 * The same idea as boxHandles.ts, and the same outline, but a button's size is in
 * pixels and a picture's can't be: it has to fit a phone too. So the width is a
 * share of the page, and the height a share of the width.
 *
 * Runs inside the preview frame. ES5-ish, no template literals.
 */
export function pictureHandlesScript(): string {
  return `<script>
(function () {
  // Shares of the page people mean when they get close to one, in percent.
  var STOPS = [25, 33, 50, 67, 75, 100];
  var NEAR = 1.5;

  var box = document.createElement("div");
  box.className = "sb-box sb-box--picture";
  box.hidden = true;
  [
    ["left", "Make the picture bigger or smaller"],
    ["right", "Make the picture bigger or smaller"],
    ["tall", "Make the picture taller or shorter"]
  ].forEach(function (spec) {
    var handle = document.createElement("div");
    handle.className = "sb-bh sb-bh--" + spec[0];
    handle.setAttribute("data-ph", spec[0]);
    handle.setAttribute("aria-label", spec[1]);
    handle.setAttribute("role", "button");
    box.appendChild(handle);
  });
  var size = document.createElement("div");
  size.className = "sb-size";
  size.hidden = true;
  box.appendChild(size);
  document.body.appendChild(box);

  function target() {
    var selected = document.querySelector('[data-block-id][data-selected="true"]');
    return selected ? selected.querySelector("figure[data-size]") : null;
  }

  function place() {
    var figure = target();
    var rect = figure && figure.querySelector("img").getBoundingClientRect();
    // Nothing to hold until the picture has arrived.
    box.hidden = !rect || rect.height < 8;
    if (box.hidden) return;
    box.style.left = rect.left + window.scrollX + "px";
    box.style.top = rect.top + window.scrollY + "px";
    box.style.width = rect.width + "px";
    box.style.height = rect.height + "px";
  }

  var drag = null;

  function between(low, n, high) {
    return Math.min(high, Math.max(low, n));
  }

  box.addEventListener("pointerdown", function (e) {
    var handle = e.target.closest("[data-ph]");
    var figure = target();
    if (!handle || !figure) return;
    e.preventDefault();
    var img = figure.querySelector("img");
    var rect = img.getBoundingClientRect();
    drag = {
      kind: handle.getAttribute("data-ph"),
      figure: figure,
      img: img,
      id: figure.closest("[data-block-id]").getAttribute("data-block-id"),
      side: figure.getAttribute("data-size"),
      page: figure.parentElement.getBoundingClientRect().width,
      sx: e.clientX,
      sy: e.clientY,
      w: rect.width,
      h: rect.height
    };
    try {
      handle.setPointerCapture(e.pointerId);
    } catch (err) {}
    parent.postMessage({ type: "sb:dragging", active: true }, "*");
  });

  box.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var patch;
    if (drag.kind === "tall") {
      var tall = between(10, Math.round((drag.h + e.clientY - drag.sy) / drag.w * 100), 300);
      patch = { tall: tall };
      drag.img.style.aspectRatio = "100/" + tall;
      drag.img.style.objectFit = "cover";
      drag.img.style.height = "100%";
      size.textContent = Math.round(drag.w * tall / 100) + " px tall";
    } else {
      var out = drag.kind === "left" ? drag.sx - e.clientX : e.clientX - drag.sx;
      // One in the middle grows on both sides, so the corner stays under the pointer.
      if (drag.side === "center") out *= 2;
      var share = (drag.w + out) / drag.page * 100;
      for (var i = 0; i < STOPS.length; i++) {
        if (Math.abs(share - STOPS[i]) <= NEAR) share = STOPS[i];
      }
      share = between(10, Math.round(share), 100);
      patch = { width: share };
      drag.figure.style.maxWidth = share + "%";
      drag.figure.style.marginInline = drag.side === "left" ? "0 auto" : drag.side === "right" ? "auto 0" : "auto";
      size.textContent = share + "% wide";
    }
    size.hidden = false;
    place();
    parent.postMessage({ type: "sb:size", block: drag.id, patch: patch }, "*");
  });

  function endDrag() {
    if (!drag) return;
    drag = null;
    size.hidden = true;
    parent.postMessage({ type: "sb:dragging", active: false }, "*");
    place();
  }
  box.addEventListener("pointerup", endDrag);
  box.addEventListener("pointercancel", endDrag);

  window.addEventListener("message", function (e) {
    if (e.data && e.data.type === "sb:cmd" && e.data.cmd === "select") setTimeout(place, 0);
  });
  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", place);
  setTimeout(place, 0);
  // Pictures arrive late, and push everything under them down. A picture's own
  // "load" doesn't bubble, so it's caught on the way in, and never gets to the window.
  document.addEventListener("load", place, true);
  window.addEventListener("load", place);
})();
</script>
`;
}
