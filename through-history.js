const nextHand = document.querySelector("#next-hand");
const assignments = document.querySelectorAll("#street-assignments td");
const label = document.querySelector("#hand-label");
const description = document.querySelector("#hand-description");

let hand = 1;
nextHand.hidden = false;
nextHand.addEventListener("click", () => {
  hand += 1;
  const first = hand % 2 ? "Partner A" : "Partner B";
  const second = hand % 2 ? "Partner B" : "Partner A";
  label.textContent = "Hand " + hand;
  assignments.forEach((cell, index) => {
    cell.textContent = index % 2 ? second : first;
  });
  description.textContent = first + " plays preflop and the turn. " + second + " gets the flop and river.";
});
