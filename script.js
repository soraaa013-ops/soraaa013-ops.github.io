document.getElementById("year").textContent = new Date().getFullYear();
const header = document.querySelector(".site-header");
const updateHeader = () => header.classList.toggle("scrolled", window.scrollY > 16);
window.addEventListener("scroll", updateHeader, { passive: true }); updateHeader();

const portraitLink = document.querySelector("#show-portrait");
const dialog = document.querySelector("#portrait-dialog");
const stage = document.querySelector("#portrait-stage");

portraitLink.addEventListener("click", (event) => {
  if (!dialog.showModal || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const frame = document.createElement("iframe");
  frame.src = portraitLink.href;
  frame.title = "Sora 的互动立绘";
  stage.replaceChildren(frame);
  dialog.showModal();
});
dialog.querySelector("button").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) {
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  }
});
dialog.addEventListener("close", () => {
  if (dialog.open) return;
  stage.replaceChildren();
  portraitLink.focus({ preventScroll: true });
});

const sectionLinks = [...header.querySelectorAll('nav a[href^="#"]')];
function markCurrentSection() {
  const readingLine = header.getBoundingClientRect().bottom + window.innerHeight * 0.25;
  let current;
  for (const link of sectionLinks) {
    const bounds = document.querySelector(link.hash).getBoundingClientRect();
    if (bounds.top <= readingLine && bounds.bottom > readingLine) current = link;
  }
  for (const link of sectionLinks) {
    if (link === current) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("scroll", markCurrentSection, { passive: true });
window.addEventListener("resize", markCurrentSection);
markCurrentSection();
