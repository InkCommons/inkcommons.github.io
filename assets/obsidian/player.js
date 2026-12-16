const video = document.querySelector('#demo video');
const chapters = document.querySelectorAll('#demo button[data-start]');
for (const button of chapters) {
  button.addEventListener('click', () => {
    video.currentTime = Number(button.dataset.start);
    video.play().catch(() => video.focus());
    video.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });
}
video.addEventListener('timeupdate', () => {
  const active = Array.from(chapters).reverse().find(button => Number(button.dataset.start) <= video.currentTime);
  for (const button of chapters) {
    if (button === active) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
});
