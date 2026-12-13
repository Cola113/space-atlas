import './lab-guide.css';

// A shortcut to a real experiment control, not a second tutorial state.
// Render the comparison from the same state as the graph, including after
// dragging or pressing a native preset. Announce changes, not clock ticks.
export function createLabGuide(before, question, onClick) {
  const guide = document.createElement('div');
  guide.className = 'lab-guide';
  guide.innerHTML = '<span class="lab-guide-copy"><span class="lab-guide-question"></span>' +
    '<span class="lab-guide-result" role="status" aria-atomic="true"></span></span>' +
    '<button type="button" class="lab-guide-action"></button>';
  const button = guide.querySelector('button');
  const result = guide.querySelector('.lab-guide-result');
  // Only one experiment is mounted at a time.
  guide.querySelector('.lab-guide-copy').id = 'lab-guide-context';
  button.setAttribute('aria-describedby', 'lab-guide-context');
  guide.querySelector('.lab-guide-question').textContent = question;
  button.addEventListener('click', onClick);
  before.parentElement.classList.add('has-lab-guide');
  before.before(guide);
  return (action, observation) => {
    if (button.textContent !== action) button.textContent = action;
    if (result.textContent !== observation) result.textContent = observation;
  };
}
