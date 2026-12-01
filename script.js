document.getElementById("year").textContent = new Date().getFullYear();
const header = document.querySelector(".site-header");
const updateHeader = () => header.classList.toggle("scrolled", window.scrollY > 16);
window.addEventListener("scroll", updateHeader, { passive: true }); updateHeader();

const hero = document.querySelector(".hero");
const portrait = hero.querySelector(".live-portrait");
const clampGaze = (value) => Math.max(-1, Math.min(1, value));

function sendGaze(x, y) {
  if (window.location.origin === "null") return;
  portrait.contentWindow?.postMessage({ type: "sora:gaze", x, y }, window.location.origin);
}

hero.addEventListener("pointermove", (event) => {
  if (event.pointerType === "touch") return;
  const bounds = portrait.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  sendGaze(
    clampGaze(((event.clientX - bounds.left) / bounds.width) * 2 - 1),
    clampGaze(((event.clientY - bounds.top) / bounds.height) * 2 - 1)
  );
}, { passive: true });

hero.addEventListener("pointerleave", () => {
  sendGaze(0, 0);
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
