import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (!root) throw new Error('CoachMe root element is missing');

createRoot(root).render(
  <main>
    <h1>CoachMe</h1>
  </main>,
);
