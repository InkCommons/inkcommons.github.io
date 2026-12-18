import { lists } from "../prompts.js";
import { createPlayer } from "./player.js";

const player = createPlayer(document.querySelector(".school"));
const word = document.querySelector("#reference");
const prompt = document.querySelector("#prompt");
for (const [language, label] of [["fr", "Français"], ["en", "English"]]) {
  const group = document.createElement("optgroup");
  group.label = label;
  group.lang = language;
  for (const text of lists[language]) group.append(new Option(text, text));
  prompt.append(group);
}

word.addEventListener("input", () => {
  prompt.value = "";
  player.clear();
});
prompt.addEventListener("change", () => {
  if (!prompt.value) return;
  word.value = prompt.value;
  player.show({ text: word.value });
});
document.querySelector("#choose-word").addEventListener("submit", event => {
  event.preventDefault();
  player.show({ text: word.value });
});
player.show({ text: word.value }, false);
