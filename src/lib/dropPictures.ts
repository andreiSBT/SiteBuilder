/**
 * Dropping a picture from the computer straight onto the page.
 *
 * Runs inside the preview frame, because that's what the file lands on. It only
 * works out what was meant and hands the file up — the app does the uploading.
 * Written like inlineEditor.ts: ES5-ish, no template literals.
 */
export function dropPicturesScript(): string {
  return `<script>
(function () {
  function hasFiles(e) {
    return !!e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") !== -1;
  }

  document.addEventListener("dragover", function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });

  document.addEventListener("drop", function (e) {
    if (!hasFiles(e)) return;
    // Without this the browser opens the file and the page is gone.
    e.preventDefault();
    var file = e.dataTransfer.files[0];
    if (!file) return;
    var target = e.target.nodeType === 3 ? e.target.parentElement : e.target;
    var block = target.closest("[data-block-id]");
    parent.postMessage({
      type: "sb:file",
      file: file,
      block: block ? block.getAttribute("data-block-id") : null
    }, "*");
  });
})();
</script>
`;
}
