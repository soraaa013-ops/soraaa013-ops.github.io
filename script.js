document.getElementById("year").textContent = new Date().getFullYear();
const header = document.querySelector(".site-header");
const updateHeader = () => header.classList.toggle("scrolled", window.scrollY > 16);
window.addEventListener("scroll", updateHeader, { passive: true }); updateHeader();

const sectionLinks = [...header.querySelectorAll('nav a[href^="#"]')];
function markCurrentSection() {
  const readingLine = header.getBoundingClientRect().bottom + window.innerHeight * 0.25;
  const atBottom = Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
  let current;
  for (const link of sectionLinks) {
    const bounds = document.querySelector(link.hash).getBoundingClientRect();
    if (atBottom && link.hash === location.hash && bounds.bottom > header.offsetHeight && bounds.top < window.innerHeight) {
      current = link;
      break;
    }
    if (bounds.top <= readingLine && bounds.bottom > readingLine) current = link;
  }
  for (const link of sectionLinks) {
    if (link === current) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("scroll", markCurrentSection, { passive: true });
window.addEventListener("resize", markCurrentSection);
window.addEventListener("hashchange", markCurrentSection);
markCurrentSection();
